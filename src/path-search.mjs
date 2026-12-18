import {joinPath, unwrap} from './core.mjs';
import {normalizePath, parseFileFocus, sameFilePath, filePathKey} from './navigation.mjs';
import {createDirectoryPolicy} from './directory-policy.mjs';

export function pathMatcher(query){
  const pattern=query.replaceAll('\\','/').toLowerCase();
  let source='';
  for(let i=0;i<pattern.length;i++){
    const char=pattern[i];
    if(char==='*'){
      if(pattern[i+1]==='*'){i++;if(pattern[i+1]==='/'){i++;source+='(?:.*/)?';}else source+='.*';}
      else source+='[^/]*';
    }else if(char==='?')source+='[^/]';
    else source+='.^$+{}()|[]\\'.includes(char)?'\\'+char:char;
  }
  const expression=new RegExp(/[*?]/.test(pattern)?'(?:^|/)'+source+'$':source,'i');
  return path=>expression.test(path.replaceAll('\\','/'));
}

// Only metadata is searched. No file bodies or persistent index are created.
export async function searchPaths({query,cwd,sessionId,files,preferences,signal,maxDirectories=1000,maxResults=100,maxEntries=50000}){
  const check=()=>{if(signal?.aborted)throw signal.reason||new DOMException('Aborted','AbortError');};
  check();let text=query.trim();
  if((text.startsWith('"')&&text.endsWith('"'))||(text.startsWith("'")&&text.endsWith("'")))text=text.slice(1,-1);
  if(!text)return {results:[],exact:null,incomplete:false,failed:0};
  const wildcard=/[*?]/.test(text)&&!text.startsWith('file:')&&!text.startsWith('dsh-resource:');
  const target=parseFileFocus(text,sessionId,cwd).path;
  const slash=target.lastIndexOf('/');
  let base=target.slice(0,slash+1),pattern=target.slice(slash+1),initial;
  // Wildcards in a directory segment start at the last literal ancestor.
  if(wildcard){const first=target.search(/[*?]/),boundary=target.lastIndexOf('/',first);base=target.slice(0,boundary+1);pattern=target.slice(boundary+1);}
  if(!base)base=cwd;
  const list=async path=>{check();const value=unwrap(await files.list(sessionId,path,signal));check();return value;};
  if(sameFilePath(target,cwd)||/[\\/]$/.test(text)&&!wildcard){
    await list(target);return {results:[],exact:{path:target,type:'directory'},incomplete:false,failed:0};
  }
  initial=await list(base);
  const exact=!wildcard&&initial.entries.find(entry=>sameFilePath(joinPath(base,entry.name),target)&&entry.type!=='other');
  if(exact)return {results:[{path:target,type:exact.type}],exact:{path:target,type:exact.type},incomplete:!!initial.truncated,failed:0};
  const matches=pathMatcher(pattern),policy=createDirectoryPolicy(base,preferences);
  const queue=[{path:base,value:initial}],seen=new Set(),results=[];
  let directories=0,entries=0,failed=0,incomplete=false;
  while(queue.length&&results.length<maxResults&&directories<maxDirectories&&entries<maxEntries){
    check();const batch=queue.splice(0,Math.min(4,maxDirectories-directories));
    const values=await Promise.all(batch.map(async item=>{
      if(item.value)return item;
      try{return {...item,value:await list(item.path)};}catch(error){check();failed++;return null;}
    }));
    directories+=batch.length;
    for(const item of values){
      if(!item)continue;
      const key=filePathKey(item.path);if(seen.has(key))continue;seen.add(key);
      incomplete ||= !!item.value.truncated;
      for(const entry of item.value.entries){
        if(entries++>=maxEntries||results.length>=maxResults){incomplete=true;break;}
        const path=joinPath(item.path,entry.name),relative=normalizePath(path).slice(normalizePath(base).replace(/\/$/,'').length+1);
        if(entry.type==='other')continue;
        if(entry.type==='directory'&&!policy.allows(path))continue;
        if(matches(relative))results.push({path,type:entry.type});
        if(entry.type==='directory')queue.push({path});
      }
    }
  }
  check();incomplete ||= queue.length>0||failed>0;
  return {results,exact:null,incomplete,failed};
}
