import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {FILE_FILTERS,matchesFileFilter,filterDirectoryEntries,expandDirectoryTree} from '../src/directory-browser.mjs';
import {createDirectoryLoader} from '../src/directory-loader.mjs';
import {filePathKey} from '../src/navigation.mjs';
import {IMAGE_RE} from '../src/core.mjs';
const file=name=>({name,type:'file'}),dir=name=>({name,type:'directory'});
const ready=(entries=[],truncated=false)=>({status:'ready',entries,truncated});
const root='G:/Work';
const entries=[dir('folder.json'),file('readme.MD'),file('guide.markdown'),file('page.MDX'),file('settings.JSON'),file('pic.PNG'),file('code.js'),file('settings.jsonc'),{name:'link.md',type:'other'}];
test('type filters preserve folders, ordering and original entries without mutation',()=>{
 assert.deepEqual(FILE_FILTERS,['all','markdown','json','image','video']);
 assert.deepEqual(filterDirectoryEntries(entries),entries);
 assert.notEqual(filterDirectoryEntries(entries),entries);
 assert.deepEqual(filterDirectoryEntries(entries,'markdown').map(e=>e.name),['folder.json','readme.MD','guide.markdown','page.MDX']);
 assert.deepEqual(filterDirectoryEntries(entries,'json').map(e=>e.name),['folder.json','settings.JSON']);
 assert.deepEqual(filterDirectoryEntries(entries,'image').map(e=>e.name),['folder.json','pic.PNG']);
 assert.deepEqual(filterDirectoryEntries([...entries,file('clip.Mp4'),file('clip.mp4.bak')],'video').map(e=>e.name),['folder.json','clip.Mp4']);
 assert.deepEqual(filterDirectoryEntries(undefined,'json'),[]);
 assert.equal(entries.length,9);
});
test('matches are extension-only and JSON does not silently include config/code files',()=>{
 for(const name of ['a.jsonc','a.json5','a.json.bak','json','a.yaml','README.md.txt'])assert.equal(matchesFileFilter(name,'json'),false,name);
 for(const name of ['a.md.bak','a.mdown','md'])assert.equal(matchesFileFilter(name,'markdown'),false,name);
 for(const name of ['a.png','a.JPG','a.jpeg','a.gif','a.webp','a.bmp','a.ico','a.SVG','a.avif','a.png.bak'])assert.equal(matchesFileFilter(name,'image'),IMAGE_RE.test(name),name);
 assert.equal(matchesFileFilter('anything','all'),true);
});
test('the same filter works at every lazy directory level and suppresses non-image galleries',()=>{
 const levels=[entries,[dir('deeper'),file('deep.md'),file('deep.json'),file('deep.jpg')],[file('leaf.json'),file('leaf.txt')]];
 for(const list of levels){
  const filtered=filterDirectoryEntries(list,'json');
  assert.ok(filtered.every(e=>e.type==='directory'||e.name.toLowerCase().endsWith('.json')));
  assert.equal(filtered.some(e=>e.type==='file'&&IMAGE_RE.test(e.name)),false);
 }
 for(const filter of ['markdown','json'])assert.equal(filterDirectoryEntries(entries,filter).filter(e=>e.type==='file'&&IMAGE_RE.test(e.name)).length,0);
});
test('expand all reads unloaded descendants once with normalized path identity',async()=>{
 const seen=[],batches=[];
 const tree=new Map([[filePathKey(root),ready([dir('A'),dir('a'),dir('B'),file('x.md')])],[filePathKey(root+'/A'),ready([dir('nested')])],[filePathKey(root+'/B'),ready()],[filePathKey(root+'/A/nested'),ready([file('leaf.json')])]]);
 const summary=await expandDirectoryTree({root,signal:new AbortController().signal,load:async path=>{seen.push(path);return tree.get(filePathKey(path));},onBatch:paths=>batches.push(...paths)});
 assert.deepEqual(seen,[root,root+'/A',root+'/B',root+'/A/nested']);assert.deepEqual(batches,seen);
 assert.deepEqual(summary,{visited:4,failed:0,truncated:0,canceled:false});
});
test('full expansion limits active directory reads to four',async()=>{
 let active=0,max=0;const paths=[];
 const result=await expandDirectoryTree({root,signal:new AbortController().signal,load:async path=>{
  active++;max=Math.max(max,active);paths.push(path);
  await new Promise(resolve=>setTimeout(resolve,1));active--;
  return path===root?ready(Array.from({length:11},(_,i)=>dir('folder'+i))):ready();
 }});
 assert.equal(max,4);assert.equal(active,0);assert.equal(paths.length,12);assert.equal(result.visited,12);
});
test('failed and truncated branches remain explicit without preventing healthy siblings',async()=>{
 const paths=[];const result=await expandDirectoryTree({root,signal:new AbortController().signal,load:async path=>{
  paths.push(path);if(path===root)return ready([dir('denied'),dir('ok'),dir('thrown')],true);
  if(path.endsWith('/denied'))return {status:'failed',error:'denied'};
  if(path.endsWith('/thrown'))throw new Error('offline');
  return ready();
 }});
 assert.deepEqual(result,{visited:4,failed:2,truncated:1,canceled:false});assert.equal(paths.length,4);
});
test('collapse during pending read prevents late expansion and any child traversal',async()=>{
 const controller=new AbortController();let resolve,called=0,published=0;
 const promise=expandDirectoryTree({root,signal:controller.signal,load:()=>{called++;return new Promise(done=>resolve=done);},onBatch:()=>published++});
 controller.abort();resolve(ready([dir('late')]));const result=await promise;
 assert.equal(result.canceled,true);assert.equal(called,1);assert.equal(published,0);
});
test('cancellation between cached batches stops descendants and already-aborted jobs read nothing',async()=>{
 const controller=new AbortController();let reads=0;
 const result=await expandDirectoryTree({root,signal:controller.signal,load:async()=>{reads++;return ready([dir('child')]);},onBatch:()=>controller.abort()});
 assert.equal(result.canceled,true);assert.equal(reads,1);
 await expandDirectoryTree({root,signal:controller.signal,load:()=>{throw new Error('must not read');}});
});
test('cached expansion yields a browser turn so scheduled collapse can stop further reads',async()=>{
 const controller=new AbortController();let reads=0;
 const result=await expandDirectoryTree({root,signal:controller.signal,load:async()=>{reads++;return ready([dir('child')]);},onBatch:()=>setTimeout(()=>controller.abort(),0)});
 assert.equal(result.canceled,true);assert.equal(reads,1);
});
test('bulk expansion reuses the live directory cache across repeated full expansion',async()=>{
 let reads=0;const files={list:async(_session,path)=>{reads++;return {ok:true,value:{entries:path===root?[dir('nested')]:[],truncated:false}};}};
 const loader=createDirectoryLoader({files,sessionId:'test'});loader.start();await loader.load(root);
 const first=await expandDirectoryTree({root,load:loader.load,signal:new AbortController().signal});
 assert.equal(reads,2);assert.equal(first.visited,2);
 await expandDirectoryTree({root,load:loader.load,signal:new AbortController().signal});assert.equal(reads,2);loader.stop();
});
test('UI uses the shared filter in tree, each column and gallery; tree-only icons have accessible actions',async()=>{
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 assert.match(source,/filterDirectoryEntries\(level.entries,fileFilter,path,directoryMatches\)/);
 assert.match(source,/filterDirectoryEntries\(level\?\.entries,fileFilter,path,directoryMatches\)/);
 assert.match(source,/filterDirectoryEntries\(folderLevel\?\.entries,fileFilter\)/);
 assert.match(source,/className="bfv-filter-select" aria-label=\{labels.filter\}/);
 assert.match(source,/FILE_FILTERS.map/);
 assert.match(source,/!vertical&&!focus&&<>.*onClick=\{expandAll\}.*aria-label=\{labels.expandAll\}.*onClick=\{collapseAll\}.*aria-label=\{labels.collapseAll\}/);
 assert.match(source,/function collapseAll\(\)\{cancelExpansion\(\);setExpanded\(new Set\(\[filePathKey\(cwd\)\]\)\)/);
 assert.match(source,/if\(vertical\|\|focus\)cancelExpansion\(\)/);
 assert.match(source,/useEffect\(\(\)=>\(\)=>\{expansionJob.current\?\.abort\(\)/);
 assert.match(source,/expansionJob.current!==controller\|\|controller.signal.aborted/);
 assert.match(source,/setFileFilter\(current=>matchesFileFilter\(target.path,current\)&&directoryLoader.allows\(target.folder\)\?current:'all'\)/);
 assert.match(source,/bfv-expansion-status" role="status"/);
 assert.match(source,/labels.noMatches/);
 const icons=await readFile(new URL('../src/icons.jsx',import.meta.url),'utf8');
 for(const name of ['filter',"'expand-all'","'collapse-all'"])assert.ok(icons.includes(name+':'));
});
