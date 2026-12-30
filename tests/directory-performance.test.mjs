import test from 'node:test';
import assert from 'node:assert/strict';
import {createDirectoryPolicy,normalizeFilterPreferences,DEFAULT_FILTER_PREFERENCES} from '../src/directory-policy.mjs';
import {createDirectoryTypeIndex} from '../src/directory-index.mjs';
import {createDirectoryScan} from '../src/directory-scan.mjs';
import {directoryMatchIndex} from '../src/directory-browser.mjs';
import {filePathKey as key} from '../src/navigation.mjs';
const root='G:/Work',dir=name=>({name,type:'directory'}),file=name=>({name,type:'file'}),ready=(entries=[],truncated=false)=>({status:'ready',entries,truncated});
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
test('filter policy skips dot folders, dependencies and build outputs without excluding the chosen root',()=>{
 const policy=createDirectoryPolicy(root);
 for(const name of ['.git','.claw','.github','node_modules','dist','build','coverage','target','__pycache__','venv'])assert.equal(policy.allows(root+'/'+name+'/child'),false,name);
 assert.equal(policy.allows(root),true);assert.equal(policy.allows(root+'/docs/a'),true);assert.equal(policy.allows(root+'/my-node_modules'),true);
 assert.equal(policy.allows('g:\\work\\NODE_MODULES'),false);assert.equal(policy.allows('G:/Work-other/docs'),false);
 assert.equal(createDirectoryPolicy('/home/.project').allows('/home/.project/docs'),true);
 assert.equal(createDirectoryPolicy('/work').allows('/work/DIST'),true);
});
test('exclusion preferences are bounded literal folder names and can be disabled or restored',()=>{
 assert.deepEqual(normalizeFilterPreferences(null),DEFAULT_FILTER_PREFERENCES);
 assert.deepEqual(normalizeFilterPreferences({skipDotFolders:false,excludedNames:[' docs ','docs','../x','a/b','a\\b','.','..','']}),{skipDotFolders:false,excludedNames:['docs']});
 const policy=createDirectoryPolicy(root,{skipDotFolders:false,excludedNames:[]});
 assert.equal(policy.allows(root+'/.git'),true);assert.equal(policy.allows(root+'/node_modules'),true);
 assert.equal(normalizeFilterPreferences({excludedNames:Array.from({length:80},(_,i)=>'d'+i)}).excludedNames.length,64);
});
test('one incremental memory index answers all types without additional classification',()=>{
 const index=createDirectoryTypeIndex();index.update(root,ready([dir('a'),dir('b')]));
 index.update(root+'/a',ready([file('x.MD'),file('x.json')]));index.update(root+'/b',ready([file('x.PNG'),file('x.WEBM')]));
 const before=index.stats();for(let i=0;i<100;i++){
  assert.equal(index.matches('markdown').get(root+'/a'),true);assert.equal(index.matches('image').get(root+'/a'),false);
  assert.equal(index.matches('json').get(root),true);assert.equal(index.matches('image').get(root),true);
  assert.equal(index.matches('video').get(root),true);assert.equal(index.matches('video').get(root+'/a'),false);
 }
 assert.deepEqual(index.stats(),before);assert.equal(before.classifiedEntries,6);
 index.update(root+'/b',ready([file('x.PNG')]));assert.equal(index.matches('video').get(root),false);
});
test('a leaf change only classifies that leaf and incrementally propagates additions and removals',()=>{
 const index=createDirectoryTypeIndex();index.update(root,ready([dir('a'),dir('b')]));index.update(root+'/a',ready([dir('leaf')]));index.update(root+'/a/leaf',ready());index.update(root+'/b',ready());
 assert.equal(index.matches('json').get(root),false);const before=index.stats();
 index.update(root+'/a/leaf',ready([file('added.json')]));
 assert.equal(index.matches('json').get(root),true);assert.equal(index.matches('json').get(root+'/b'),false);
 assert.equal(index.stats().classifiedEntries-before.classifiedEntries,1);
 assert.equal(index.stats().propagations-before.propagations,3);
 index.update(root+'/a/leaf',ready());assert.equal(index.matches('json').get(root),false);
 index.update(root+'/a/leaf',ready([file('old.json')]));index.update(root+'/a',ready());assert.equal(index.matches('json').get(root),false);
});
test('unknown, loading, failed and truncated states remain visible; stable entries are not reclassified',()=>{
 const index=createDirectoryTypeIndex(),entries=[file('x.md')];index.update(root,ready([dir('child')]));
 assert.equal(index.matches('json').get(root),true);
 index.update(root+'/child',ready(entries));assert.equal(index.matches('json').get(root),false);
 const before=index.stats().classifiedEntries;
 index.update(root+'/child',{status:'loading',entries});assert.equal(index.matches('json').get(root),true);
 index.update(root+'/child',ready(entries));assert.equal(index.stats().classifiedEntries,before);assert.equal(index.matches('json').get(root),false);
 for(const value of [{status:'failed'},ready([],true),{status:'idle'}]){index.update(root+'/child',value);assert.equal(index.matches('image').get(root),true);}
});
test('excluded branches cannot keep ancestors visible even if their metadata was cached',()=>{
 const policy=createDirectoryPolicy(root),index=createDirectoryTypeIndex(policy);
 index.update(root,ready([dir('.git'),dir('node_modules'),dir('docs')]));
 index.update(root+'/.git',ready([file('hidden.md')]));index.update(root+'/node_modules',ready([file('dep.json')]));index.update(root+'/docs',ready());
 assert.equal(index.matches('markdown').get(root),false);assert.equal(index.matches('json').get(root),false);
 assert.equal(index.matches('markdown').get(root+'/.git'),false);assert.equal(index.matches('all').get(root+'/.git'),true);
});
test('incremental type bits agree with the previous complete matcher across many changes',()=>{
 const levels={},index=createDirectoryTypeIndex(),paths=[root];let seed=173;
 const rand=n=>{seed=(seed*1664525+1013904223)>>>0;return seed%n;};
 for(let i=0;i<120;i++){const parent=paths[rand(paths.length)],path=parent+'/d'+i;paths.push(path);levels[key(parent)]??=ready();levels[key(parent)].entries.push(dir('d'+i));levels[key(path)]=ready([file('x.'+['md','json','png','txt'][rand(4)])]);}
 for(const [path,level]of Object.entries(levels))index.update(path,level);
 for(let i=0;i<80;i++){
  const path=paths[rand(paths.length)],previous=levels[key(path)];const entries=[...(previous.entries||[]).filter(e=>e.type==='directory'),file('new.'+['md','json','png','txt'][rand(4)])];
  levels[key(path)]={...ready(entries),status:i%13===0?'failed':'ready'};index.update(path,levels[key(path)]);
  for(const type of ['markdown','json','image']){const expected=directoryMatchIndex(levels,type);for(const p of paths)assert.equal(index.matches(type).get(p),expected.get(key(p))!==false,`${type}:${p}`);}
 }
});
test('continuous pool refills after a fast response without waiting for its slow peer',async()=>{
 const calls=[];const scan=createDirectoryScan({root,load:path=>new Promise(resolve=>calls.push({path,resolve}))});
 const promise=scan.run();calls[0].resolve(ready(Array.from({length:7},(_,i)=>dir('d'+i))));await tick();
 assert.equal(calls.length,5);assert.equal(calls[1].path,root+'/d0');
 calls[2].resolve(ready());await tick();assert.equal(calls.length,6);assert.equal(calls[5].path,root+'/d4');
 scan.cancel();const canceled=await promise;assert.equal(canceled.canceled,true);
 for(const call of calls)call.resolve(ready());await tick();assert.equal(scan.progress.canceled,true);
});
test('queued directories can be prioritized dynamically and skipped directories are never read',async()=>{
 const calls=[],policy=createDirectoryPolicy(root);const scan=createDirectoryScan({root,...policy,load:path=>new Promise(resolve=>calls.push({path,resolve}))});
 scan.prioritize([root+'/d4']);const promise=scan.run();calls[0].resolve(ready([dir('.git'),dir('node_modules'),...Array.from({length:7},(_,i)=>dir('d'+i))]));await tick();
 assert.equal(calls[1].path,root+'/d4');assert.equal(calls.length,5);assert.equal(scan.progress.excluded,2);
 scan.prioritize([root+'/d6']);calls[2].resolve(ready());await tick();assert.equal(calls[5].path,root+'/d6');
 scan.cancel();await promise;for(const call of calls)call.resolve(ready());
});
test('completed scan is reused across filter changes and force refresh starts a new generation',async()=>{
 let reads=0;const policy=createDirectoryPolicy(root);const scan=createDirectoryScan({root,...policy,load:async path=>{reads++;return path===root?ready([dir('docs'),dir('.git')]):ready([file('x.md')]);}});
 const first=await scan.run();assert.equal(first.complete,true);assert.equal(reads,2);
 await scan.run();await scan.run();assert.equal(reads,2);
 await scan.run({force:true});assert.equal(reads,4);assert.equal(scan.running,false);
});
test('cached continuous scan yields periodically and cancellation does not await noncooperative reads',async()=>{
 let scheduled=false;const scan=createDirectoryScan({root,load:async path=>ready([dir('d')]),onProgress:state=>{if(state.visited===1&&!scheduled){scheduled=true;setTimeout(()=>scan.cancel(),0);}}});
 const summary=await scan.run();assert.equal(summary.canceled,true);assert.ok(summary.visited<=32,summary.visited);
 const hanging=createDirectoryScan({root,load:()=>new Promise(()=>{})});const pending=hanging.run();hanging.cancel();assert.equal((await pending).canceled,true);
});
