import {joinPath,IMAGE_RE} from './core.mjs';
import {videoMimeType} from './video.mjs';
import {normalizePath,filePathKey,sameFilePath} from './navigation.mjs';
// Only confirmed-empty branches are pruned; unknown/incomplete branches stay reachable.
export const FILE_FILTERS=Object.freeze(['all','markdown','json','image','video']);
export function matchesFileFilter(name,filter='all'){
  if(filter==='markdown')return /\.(md|markdown|mdx)$/i.test(name);
  if(filter==='json')return /\.json$/i.test(name);
  if(filter==='image')return IMAGE_RE.test(name);
  if(filter==='video')return !!videoMimeType(name);
  return true;
}
export function filterDirectoryEntries(entries=[],filter='all',path='',directoryMatches){
  return entries.filter(entry=>{
    if(filter==='all')return true;
    if(entry.type==='directory')return directoryMatches?.get(filePathKey(joinPath(path,entry.name)))!==false;
    return entry.type==='file'&&matchesFileFilter(entry.name,filter);
  });
}
// Linear bottom-up propagation rather than recursive per-row subtree walks.
// A false value proves that the complete known subtree contains no matching file.
export function directoryMatchIndex(levels,filter){
  const matches=new Map(),parents=new Map(),positive=[];
  for(const [key,level]of Object.entries(levels)){
    const visible=filter==='all'||level.status!=='ready'||!!level.truncated||(level.entries||[]).some(entry=>entry.type==='file'&&matchesFileFilter(entry.name,filter));
    matches.set(key,visible);if(visible)positive.push(key);
  }
  for(const [key,level]of Object.entries(levels)){
    for(const entry of level.entries||[]){
      if(entry.type!=='directory')continue;
      const child=filePathKey(joinPath(key,entry.name));
      if(!parents.has(child))parents.set(child,[]);parents.get(child).push(key);
      if(!matches.has(child)){matches.set(child,true);positive.push(child);}
    }
  }
  for(let index=0;index<positive.length;index++)for(const parent of parents.get(positive[index])||[]){
    if(matches.get(parent))continue;matches.set(parent,true);positive.push(parent);
  }
  return matches;
}
export function filteredDirectoryChain(paths,filter,directoryMatches){
  if(filter==='all')return paths;
  const hidden=paths.findIndex((path,index)=>index>0&&directoryMatches.get(filePathKey(path))===false);
  return hidden<0?paths:paths.slice(0,hidden);
}
// Iterative breadth-first traversal: bounded reads, no recursion-stack limit,
// and a browser turn between batches so Collapse all can interrupt cached trees.
export async function expandDirectoryTree({root,load,signal,onBatch=()=>{},concurrency=4,allows=()=>true}){
  const queue=[root],seen=new Set([filePathKey(root)]),summary={visited:0,failed:0,truncated:0};
  let cursor=0;
  while(cursor<queue.length&&!signal.aborted){
    const paths=queue.slice(cursor,cursor+concurrency);cursor+=paths.length;
    const results=await Promise.all(paths.map(async path=>{try{return await load(path);}catch{return {status:'failed'};}}));
    if(signal.aborted)break;
    for(let index=0;index<paths.length;index++){
      const level=results[index];summary.visited++;
      if(level?.status!=='ready'){summary.failed++;continue;}
      if(level.truncated)summary.truncated++;
      for(const entry of level.entries||[]){
        if(entry.type!=='directory')continue;
        const path=joinPath(paths[index],entry.name),key=filePathKey(path);
        if(seen.has(key)||!allows(path))continue;seen.add(key);queue.push(path);
      }
    }
    onBatch(paths,{...summary});
    if(cursor<queue.length&&!signal.aborted)await new Promise(resolve=>setTimeout(resolve,0));
  }
  return {...summary,canceled:signal.aborted};
}
// A directory chain maps to Miller columns: one list per level, never one
// vertically-indented list containing the entire expanded hierarchy.
export function directoryChain(cwd,folder){
  const root=normalizePath(cwd),current=normalizePath(folder);
  if(sameFilePath(root,current))return [cwd];
  const prefix=root.endsWith('/')?root:root+'/';
  if(!filePathKey(current).startsWith(filePathKey(prefix).replace(/\/$/,'')+'/'))return [cwd];
  let path=cwd;const chain=[cwd];
  for(const part of current.slice(prefix.length).split('/')){if(!part)continue;path=joinPath(path,part);chain.push(path);}
  return chain;
}
export function toggleExpanded(previous,path,mode='toggle'){
  const next=new Set(previous),key=filePathKey(path);
  if(mode==='close'||mode==='toggle'&&next.has(key))next.delete(key);else next.add(key);
  return next;
}
export function galleryState(level,imageCount){
  if(level?.status==='failed')return 'error';
  if(level?.status!=='ready')return 'loading';
  return imageCount>0?'gallery':'blank';
}
