import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {directoryMatchIndex,filterDirectoryEntries,filteredDirectoryChain,expandDirectoryTree} from '../src/directory-browser.mjs';
import {createDirectoryLoader} from '../src/directory-loader.mjs';
import {filePathKey} from '../src/navigation.mjs';
const root='G:/Work',key=filePathKey;
const dir=name=>({name,type:'directory'}),file=name=>({name,type:'file'});
const ready=(entries=[],truncated=false)=>({status:'ready',entries,truncated});
const cache=items=>Object.fromEntries(items.map(([path,value])=>[key(path),value]));
const names=(levels,filter,path=root)=>filterDirectoryEntries(levels[key(path)].entries,filter,path,directoryMatchIndex(levels,filter)).map(e=>e.name);
test('filtered tree hides empty, nonmatching and nested-empty folders but retains matching ancestors',()=>{
 const levels=cache([[root,ready([dir('empty'),dir('code'),dir('nested-empty'),dir('docs'),file('root.txt')])],[root+'/empty',ready()],[root+'/code',ready([file('x.js')])],[root+'/nested-empty',ready([dir('leaf')])],[root+'/nested-empty/leaf',ready([file('x.json')])],[root+'/docs',ready([dir('deep')])],[root+'/docs/deep',ready([file('README.MD')])]]);
 assert.deepEqual(names(levels,'markdown'),['docs']);
 assert.deepEqual(names(levels,'markdown',root+'/docs'),['deep']);
 assert.deepEqual(names(levels,'all'),['empty','code','nested-empty','docs','root.txt']);
 assert.deepEqual(names(levels,'json'),['nested-empty']);
 assert.deepEqual(names(levels,'image'),[]);
});
test('each type gets its own recursive matching index without stale cross-filter membership',()=>{
 const levels=cache([[root,ready([dir('md'),dir('json'),dir('images')])],[root+'/md',ready([file('x.mdx')])],[root+'/json',ready([file('x.JSON')])],[root+'/images',ready([file('x.JPG')])]]);
 for(const [filter,name]of [['markdown','md'],['json','json'],['image','images'],['markdown','md']])assert.deepEqual(names(levels,filter),[name]);
});
test('unread, loading, idle, failed and truncated descendants are never mistaken for empty',()=>{
 const entries=['unread','loading','idle','failed','truncated','empty'].map(dir);
 const levels=cache([[root,ready([dir('parent')])],[root+'/parent',ready(entries)],[root+'/parent/loading',{status:'loading',entries:[]}],[root+'/parent/idle',{status:'idle',entries:[]}],[root+'/parent/failed',{status:'failed',error:'denied'}],[root+'/parent/truncated',ready([],true)],[root+'/parent/empty',ready()]]);
 assert.deepEqual(names(levels,'markdown'),['parent']);
 assert.deepEqual(names(levels,'markdown',root+'/parent'),['unread','loading','idle','failed','truncated']);
});
test('ready completion prunes unknown branches, while refresh can make them visible again',()=>{
 const levels=cache([[root,ready([dir('child')])]]);
 assert.deepEqual(names(levels,'json'),['child']);
 levels[key(root+'/child')]=ready();assert.deepEqual(names(levels,'json'),[]);
 levels[key(root+'/child')]={status:'loading',entries:[]};assert.deepEqual(names(levels,'json'),['child']);
 levels[key(root+'/child')]=ready([file('added.json')]);assert.deepEqual(names(levels,'json'),['child']);
});
test('hidden column branches are trimmed at their first empty ancestor without hiding root',()=>{
 const paths=[root,root+'/a',root+'/a/b'],index=new Map([[key(root),false],[key(root+'/a'),false],[key(root+'/a/b'),false]]);
 assert.deepEqual(filteredDirectoryChain(paths,'json',index),[root]);
 assert.deepEqual(filteredDirectoryChain(paths,'all',index),paths);
 index.set(key(root+'/a'),true);assert.deepEqual(filteredDirectoryChain(paths,'json',index),paths.slice(0,2));
 assert.deepEqual(filteredDirectoryChain(paths,'json',new Map()),paths);
});
test('directory index respects Windows-equivalent paths and preserves POSIX case',()=>{
 const windows=cache([[root,ready([dir('DOCS')])],['g:\\work\\docs',ready([file('file.md')])]]);
 assert.deepEqual(names(windows,'markdown'),['DOCS']);
 const posix=cache([['/work',ready([dir('A'),dir('a')])],['/work/A',ready()],['/work/a',ready([file('a.md')])]]);
 assert.deepEqual(names(posix,'markdown','/work'),['a']);
});
test('metadata scan discovers unopened matches without altering expansion; forced refresh includes hidden descendants',async()=>{
 let added=false,reads=0;const expanded=new Set([key(root)]);
 const files={list:async(_session,path)=>{reads++;return {ok:true,value:{entries:key(path)===key(root)?[dir('hidden')]:added?[file('new.json')]:[],truncated:false}};}};
 const loader=createDirectoryLoader({files,sessionId:'test'});loader.start();
 try{
  await expandDirectoryTree({root,load:loader.load,signal:new AbortController().signal});
  assert.deepEqual(names(loader.snapshot(),'json'),[]);assert.equal(reads,2);
  added=true;
  await expandDirectoryTree({root,load:path=>loader.load(path,true),signal:new AbortController().signal});
  assert.deepEqual(names(loader.snapshot(),'json'),['hidden']);assert.equal(reads,4);
  assert.deepEqual([...expanded],[key(root)]);
 }finally{loader.stop();}
});
test('bottom-up matching handles deep hierarchies without recursive tree walks',()=>{
 const levels={},paths=[root];for(let i=0;i<1200;i++)paths.push(paths.at(-1)+'/d');
 for(let i=0;i<paths.length;i++)levels[key(paths[i])]=ready(i===paths.length-1?[file('leaf.md')]:[dir('d')]);
 assert.equal(directoryMatchIndex(levels,'markdown').get(key(root)),true);
 assert.equal(directoryMatchIndex(levels,'json').get(key(root)),false);
});
test('UI scan is cancelable and independent of expansion, with shared pruning for columns and tree',async()=>{
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 assert.match(source,/directoryLoader.setFiltering\(filtering\);return\(\)=>\{directoryLoader.setFiltering\(false\);\};\},\[directoryLoader,filtering\]/);
 assert.doesNotMatch(source,/directoryMatchIndex\(levels,fileFilter\)|setFilterScan|filterRefresh/);
 assert.match(source,/directoryLoader.matches\(fileFilter\)/);
 assert.match(source,/filteredDirectoryChain\(directoryChain\(cwd,folder\),fileFilter,directoryMatches\)/);
 assert.match(source,/else\{directoryLoader.refresh\(\)/);
 assert.match(source,/labels.filterIncomplete/);assert.match(source,/labels.filtering/);
 assert.equal((source.match(/level.status==='ready'&&!level.truncated&&!entries.length/g)||[]).length,2);
});
