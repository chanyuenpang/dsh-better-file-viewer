import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDirectoryModel} from '../src/directory-model.mjs';
import {expandDirectoryTree} from '../src/directory-browser.mjs';
import {filePathKey as key} from '../src/navigation.mjs';
const root='G:/Work',dir=name=>({name,type:'directory'}),file=name=>({name,type:'file'});
const value=entries=>({ok:true,value:{entries,truncated:false}});
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function immediate(tree){const calls=[];return {calls,files:{list:async(_session,path)=>{calls.push(path);return value(tree[key(path)]||[]);}}};}
test('one mounted model scans once for all types; completed mode switches make zero extra reads',async()=>{
 const io=immediate({[key(root)]:[dir('docs'),dir('pics'),dir('.git'),dir('node_modules')],[key(root+'/docs')]:[file('x.md'),file('x.json')],[key(root+'/pics')]:[file('x.png')]});
 const model=createDirectoryModel({root,files:io.files,sessionId:'s'});model.start();
 try{
  await model.setFiltering(true);assert.equal(io.calls.length,3);assert.equal(model.progress.excluded,2);
  const before=model.stats();for(let i=0;i<30;i++)for(const type of ['markdown','json','image'])model.matches(type).get(root);
  await model.setFiltering(false);await model.setFiltering(true);await model.setFiltering(true);
  assert.equal(io.calls.length,3);assert.equal(model.stats().classifiedEntries,before.classifiedEntries);
  assert.equal(model.matches('markdown').get(root+'/.git'),false);assert.equal(model.matches('all').get(root+'/.git'),true);
 }finally{model.stop();}
});
test('background directory events coalesce snapshots instead of publishing twice for every directory',async()=>{
 const count=400,tree={[key(root)]:Array.from({length:count},(_,i)=>dir('d'+i))};for(let i=0;i<count;i++)tree[key(root+'/d'+i)]=[file('x.json')];
 const io=immediate(tree),states=[];const model=createDirectoryModel({root,files:io.files,sessionId:'s',batchMs:100000,onChange:state=>states.push(state)});model.start();
 try{
  const before=states[0];await model.setFiltering(true);
  assert.equal(io.calls.length,count+1);assert.ok(states.length<=3,states.length);
  assert.equal(Object.keys(before.levels).length,0);assert.equal(Object.keys(states.at(-1).levels).length,count+1);
  assert.equal(model.stats().classifiedEntries,count*2);
 }finally{model.stop();}
});
test('changing exclusion preferences preserves loaded ancestors and does not replace the directory loader',async()=>{
 const io=immediate({[key(root)]:[dir('docs'),dir('.git')],[key(root+'/docs')]:[dir('deep')],[key(root+'/docs/deep')]:[file('x.md')],[key(root+'/.git')]:[file('hidden.json')]});
 const model=createDirectoryModel({root,files:io.files,sessionId:'s'});model.start();
 try{
  await model.setFiltering(true);const entries=model.snapshot().levels[key(root+'/docs/deep')].entries;
  model.configure({skipDotFolders:false,excludedNames:[]});await model.setFiltering(true);
  assert.equal(io.calls.length,4);assert.equal(model.snapshot().levels[key(root+'/docs/deep')].entries,entries);
  assert.equal(model.matches('json').get(root+'/.git'),true);
  model.configure(null);await model.setFiltering(true);assert.equal(io.calls.length,4);assert.equal(model.matches('json').get(root),false);
 }finally{model.stop();}
});
test('manual retry invalidates completed traversal and discovers newly revealed descendants',async()=>{
 let failed=true;const files={list:async(_session,path)=>{
  if(path===root)return value([dir('blocked')]);if(path===root+'/blocked'){if(failed)throw new Error('denied');return value([dir('deep')]);}
  return value([file('x.md')]);
 }};
 const model=createDirectoryModel({root,files,sessionId:'s'});model.start();
 try{await model.setFiltering(true);assert.equal(model.progress.failed,1);failed=false;await model.load(root+'/blocked',true);await model.setFiltering(true);assert.equal(model.progress.failed,0);assert.equal(model.matches('markdown').get(root+'/blocked/deep'),true);assert.ok(model.snapshot().levels[key(root+'/blocked/deep')]);}finally{model.stop();}
});
test('retry during an active scan merges new descendants and removes obsolete failure feedback',async()=>{
 let failed=true,resolveSlow;const reads=[];
 const files={list:async(_session,path)=>{reads.push(path);if(path===root)return value([dir('blocked'),dir('slow')]);if(path.endsWith('/slow'))return new Promise(resolve=>resolveSlow=resolve);if(path.endsWith('/blocked')){if(failed)throw new Error('denied');return value([dir('deep')]);}return value([file('found.md')]);}};
 const model=createDirectoryModel({root,files,sessionId:'s'});model.start();
 try{
  const pending=model.setFiltering(true);await tick();assert.equal(model.progress.failed,1);assert.equal(model.progress.running,true);
  failed=false;await model.load(root+'/blocked',true);await tick();assert.ok(reads.includes(root+'/blocked/deep'));assert.equal(model.progress.failed,0);
  resolveSlow(value([]));await pending;assert.equal(model.progress.complete,true);assert.equal(model.progress.failed,0);
  const count=reads.length;await model.setFiltering(true);assert.equal(reads.length,count);
 }finally{model.stop();}
});
test('filtered expand-all respects exclusions and uses background rather than per-directory UI publications',async()=>{
 const count=48,tree={[key(root)]:[dir('.git'),...Array.from({length:count},(_,i)=>dir('d'+i))]};
 const io=immediate(tree),states=[];const model=createDirectoryModel({root,files:io.files,sessionId:'s',batchMs:100000,onChange:state=>states.push(state)});model.start();
 try{
  await expandDirectoryTree({root,load:model.loadBackground,allows:model.allows,signal:new AbortController().signal});model.flush();
  assert.equal(io.calls.length,count+1);assert.ok(!io.calls.includes(root+'/.git'));assert.ok(states.length<=2,states.length);
  await expandDirectoryTree({root,load:model.loadBackground,signal:new AbortController().signal});model.flush();assert.ok(io.calls.includes(root+'/.git'));
 }finally{model.stop();}
});
test('refresh rechecks hidden empty branches while preserving excluded subtree boundaries',async()=>{
 let added=false;const calls=[],files={list:async(_session,path)=>{calls.push(path);return value(path===root?[dir('empty'),dir('.git')]:added?[file('new.json')]:[]);}};
 const model=createDirectoryModel({root,files,sessionId:'s'});model.start();
 try{await model.setFiltering(true);assert.equal(model.matches('json').get(root+'/empty'),false);added=true;await model.refresh();assert.equal(model.matches('json').get(root+'/empty'),true);assert.equal(calls.length,4);assert.ok(!calls.some(path=>path.includes('.git')));}finally{model.stop();}
});
test('ordinary browsing stays unfiltered and can explicitly read an excluded directory',async()=>{
 const io=immediate({[key(root)]:[dir('.git')],[key(root+'/.git')]:[file('HEAD')]});const model=createDirectoryModel({root,files:io.files,sessionId:'s'});model.start();
 try{await model.load(root);assert.equal(io.calls.length,1);assert.equal(model.progress,null);await model.load(root+'/.git');assert.equal(io.calls.length,2);assert.equal(model.matches('all').get(root+'/.git'),true);}finally{model.stop();}
});
test('unmount cancels timers, shared reads and late UI updates; strict effect replay can recover',async()=>{
 const calls=[],states=[],files={list:(_session,path,signal)=>new Promise(resolve=>calls.push({path,signal,resolve}))};
 const model=createDirectoryModel({root,files,sessionId:'s',onChange:state=>states.push(state)});model.start();const pending=model.setFiltering(true);await tick();
 model.stop();const before=states.length;assert.equal(calls[0].signal.aborted,true);calls[0].resolve(value([dir('old')]));await pending;await tick();assert.equal(states.length,before);
 model.start();const fresh=model.setFiltering(true);assert.equal(calls.length,2);calls[1].resolve(value([]));await fresh;assert.equal(model.progress.complete,true);assert.equal(model.snapshot().levels[key(root)].entries.length,0);model.stop();
});
test('directory index and scan modules contain no persistence or project writes; only settings are stored',async()=>{
 for(const name of ['directory-index','directory-model','directory-scan','directory-policy']){
  const source=await readFile(new URL(`../src/${name}.mjs`,import.meta.url),'utf8');assert.doesNotMatch(source,/localStorage|indexedDB|writeFile|mkdir|node:fs|readBytes/);
 }
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 assert.match(source,/localStorage.setItem\(FILTER_PREFERENCES_KEY,JSON.stringify\(next\)\)/);
 assert.match(source,/directoryLoader.configure\(filterPreferences\)/);assert.match(source,/aria-controls=\{filterSettingsId\}/);
 assert.match(source,/onChange=\{e=>\{cancelExpansion\(\);setFileFilter\(e.target.value\);\}\}/);
 assert.match(source,/load:directoryLoader.loadBackground,allows:path=>fileFilter==='all'\|\|directoryLoader.allows\(path\)/);
 assert.match(source,/cancelExpansion\(\);directoryLoader.configure\(filterPreferences\)/);
 assert.match(source,/\[directoryLoader,filtering\]/);assert.doesNotMatch(source,/directoryMatchIndex\(levels|filterRefresh/);
});
