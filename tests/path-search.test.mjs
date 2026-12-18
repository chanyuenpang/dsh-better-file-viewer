import test from 'node:test';
import assert from 'node:assert/strict';
import {searchPaths,pathMatcher} from '../src/path-search.mjs';
import {normalizePath,filePathKey} from '../src/navigation.mjs';
const entry=(name,type='file')=>({name,type});
const tree={'G:/Work':[entry('docs','directory'),entry('node_modules','directory'),entry('.claw','directory'),entry('package.json')],'G:/Work/docs':[entry('Deep','directory'),entry('A B.md'),entry('settings.JSON')],'G:/Work/docs/Deep':[entry('other.json')],'G:/Work/node_modules':[entry('hidden.json')],'G:/Work/.claw':[entry('hidden.json')],'H:/Other':[entry('outside.json')]};
function fixture(source=tree){const calls=[];return {calls,files:{async list(session,path,signal){assert.equal(session,'s');signal?.throwIfAborted();path=normalizePath(path);calls.push(path);const key=Object.keys(source).find(key=>filePathKey(key)===filePathKey(path));if(!key)return {ok:false,error:{message:'cannot list '+path}};return {ok:true,value:{entries:source[key],truncated:false}};}}};}
async function search(query,options={}){const f=fixture();return {...await searchPaths({query,cwd:'G:/Work',sessionId:'s',files:f.files,...options}),calls:f.calls};}
test('exact absolute/relative paths, quoted spaces and Windows case variants open directly',async()=>{
 for(const query of ['docs/A B.md','"G:\\Work\\docs\\A B.md"','g:/work/DOCS/a b.md','file:///G:/Work/docs/A%20B.md']){
  const result=await search(query);assert.equal(result.exact.type,'file');assert.equal(result.calls.length,1);
 }
});
test('exact folders, cwd, trailing separators and outside files are resolved with metadata',async()=>{
 for(const query of ['docs','docs/','G:/Work','H:/Other/outside.json'])assert.ok((await search(query)).exact);
});
test('partial names and recursive glob matching skip excluded branches',async()=>{
 const result=await search('json');assert.equal(result.results.length,3);assert.equal(result.exact,null);
 assert.ok(!result.calls.some(path=>/node_modules|\.claw/.test(path)));
 const glob=await search('docs/**/*.json');assert.equal(glob.results.length,2);
 const directoryGlob=await search('do*/**/*.json');assert.equal(directoryGlob.results.length,2);
});
test('explicit excluded path can still be opened; search respects configurable exclusions',async()=>{
 assert.equal((await search('.claw/hidden.json')).exact.type,'file');
 const result=await search('json',{preferences:{skipDotFolders:false,excludedNames:[]}});assert.equal(result.results.length,5);
});
test('literal regex characters are escaped and question wildcard works',()=>{
 assert.equal(pathMatcher('A[1]+.json')('A[1]+.json'),true);assert.equal(pathMatcher('A[1]+.json')('A1.json'),false);
 assert.equal(pathMatcher('*.json')('nested/data.json.bak'),false);assert.equal(pathMatcher('*.json')('nested/data.json'),true);
 assert.equal(pathMatcher('a?.md')('ab.md'),true);assert.equal(pathMatcher('a?.md')('a.md'),false);
});
test('no matches, search bounds, failures and truncation are visible',async()=>{
 assert.equal((await search('missing')).results.length,0);
 const limited=await search('json',{maxResults:1});assert.equal(limited.results.length,1);assert.equal(limited.incomplete,true);
 assert.equal((await search('json',{maxDirectories:1})).incomplete,true);
 assert.equal((await search('json',{maxEntries:1})).incomplete,true);
 await assert.rejects(search('missing/file.json'),/cannot list/);
 const f=fixture({'G:/Work':[entry('broken','directory')]});const result=await searchPaths({query:'json',cwd:'G:/Work',sessionId:'s',files:f.files});assert.equal(result.failed,1);assert.equal(result.incomplete,true);
 const truncated=await searchPaths({query:'json',cwd:'G:/Work',sessionId:'s',files:{list:async()=>({ok:true,value:{entries:[],truncated:true}})}});assert.equal(truncated.incomplete,true);
});
test('abort prevents stale results even if underlying transport ignores it',async()=>{
 const controller=new AbortController();let resolve;
 const promise=searchPaths({query:'json',cwd:'G:/Work',sessionId:'s',signal:controller.signal,files:{list:()=>new Promise(done=>resolve=done)}});
 controller.abort();resolve({ok:true,value:{entries:[]}});await assert.rejects(promise,{name:'AbortError'});
});
test('non-local and cross-session resource inputs are rejected before reads',async()=>{
 await assert.rejects(search('https://example.com/file.json'),/not a local file/);
 await assert.rejects(search('https://example.com/*.json'),/not a local file/);
 await assert.rejects(search('dsh-resource://file/session/other/test.json'),/another session/);
});
