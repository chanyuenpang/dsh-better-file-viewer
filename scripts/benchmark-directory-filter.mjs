// Synthetic metadata-only benchmark. Prints evidence; never writes an index or
// benchmark data into a browsed project. Not a real GUI/end-to-end speed claim.
import {performance} from 'node:perf_hooks';
import {directoryMatchIndex} from '../src/directory-browser.mjs';
import {createDirectoryTypeIndex} from '../src/directory-index.mjs';
import {createDirectoryModel} from '../src/directory-model.mjs';
import {filePathKey} from '../src/navigation.mjs';
const count=1200,filesPerDirectory=12,root='/synthetic-workspace';
const metadata=[[root,{status:'ready',entries:Array.from({length:count},(_,i)=>({type:'directory',name:'d'+i})),truncated:false}]];
for(let i=0;i<count;i++)metadata.push([root+'/d'+i,{status:'ready',entries:Array.from({length:filesPerDirectory},(_,j)=>({type:'file',name:j===filesPerDirectory-1?'readme.md':'file'+j+'.txt'})),truncated:false}]);
let levels={},start=performance.now();
for(const [path,level]of metadata){levels={...levels,[filePathKey(path)]:level};directoryMatchIndex(levels,'markdown');}
const oldMilliseconds=performance.now()-start;
const index=createDirectoryTypeIndex();start=performance.now();for(const [path,level]of metadata)index.update(path,level);
const incrementalMilliseconds=performance.now()-start;
for(const type of ['markdown','json','image']){
 const expected=directoryMatchIndex(levels,type);for(const [path]of metadata)if(index.matches(type).get(path)!==(expected.get(path)!==false))throw new Error('Index mismatch: '+path);
}
let reads=0;const files={list:async(_session,path)=>{reads++;const level=levels[filePathKey(path)];return {ok:true,value:{entries:level.entries,truncated:level.truncated}};}};
const model=createDirectoryModel({root,files,sessionId:'synthetic-only'});model.start();
try{
 await model.setFiltering(true);const firstReads=reads,first=model.stats();
 for(let i=0;i<100;i++)for(const type of ['markdown','json','image'])model.matches(type).get(root);
 await model.setFiltering(false);await model.setFiltering(true);
 console.log(JSON.stringify({workload:{directories:metadata.length,files:count*filesPerDirectory},globalRebuildEveryDirectoryMs:+oldMilliseconds.toFixed(2),incrementalAllTypesMs:+incrementalMilliseconds.toFixed(2),incrementalClassifiedEntries:index.stats().classifiedEntries,backgroundPublications:first.publications,legacyPublishCalls:metadata.length*2+1,listReadsFirstScan:firstReads,listReadsAfterTypeSwitches:reads-firstReads,indexDataPersistence:'none; process/view memory only',scope:'synthetic metadata, not real filesystem or browser timing'},null,2));
}finally{model.stop();}
