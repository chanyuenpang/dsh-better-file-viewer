import test from 'node:test';
import assert from 'node:assert/strict';
import {readVideo,videoMimeType,VIDEO_LIMIT_MIB} from '../src/video.mjs';
import {matchesFileFilter} from '../src/directory-browser.mjs';

test('video filtering agrees with the preview MIME type, regardless of case',()=>{
  for(const ext of ['MP4','M4v','WebM','mov','ogv','mkv','avi','mpg','mpeg','3gp']){
    assert.match(videoMimeType('D:/file.'+ext),/^video\//);
    assert.equal(matchesFileFilter('file.'+ext,'video'),true);
  }
  for(const path of ['mp4','dir.mp4/README','clip.mp4.tmp','file.mp3','clip.json']){
    assert.equal(matchesFileFilter(path,'video'),false);
  }
});

const page=(offset,bytes,eof,extra={})=>({ok:true,value:{version:'v1',offset,data:Uint8Array.from(bytes),eof,...extra}});
test('read host-sized windows in order, with progress and a seekable video blob',async()=>{
  const {signal}=new AbortController(),progress=[],offsets=[];
  const files={async readBytes(session,path,options,received){
    assert.equal(session,'session');assert.equal(path,'/clip.MP4');assert.equal(received,signal);
    offsets.push(options.range.offset);
    return offsets.length===1?page(0,[1,2],false,{bytes:3}):page(2,[3],true,{bytes:3});
  }};
  const video=await readVideo(files,'session','/clip.MP4',signal,p=>progress.push(p));
  assert.deepEqual(offsets,[0,2]);assert.deepEqual(progress,[66]);
  assert.equal(video.type,'video/mp4');assert.deepEqual([...await video.bytes()],[1,2,3]);
});

test('do not combine changed, truncated, oversized or stalled reads',async()=>{
  const read=(...pages)=>readVideo({readBytes:()=>pages.shift()},'s','/a.mov',new AbortController().signal,()=>{});
  await assert.rejects(read(page(0,[1],false,{bytes:VIDEO_LIMIT_MIB*1024*1024+1})),/videoTooLarge/);
  await assert.rejects(read(page(0,[1],false),page(1,[2],true,{version:'v2'})),/videoChanged/);
  await assert.rejects(read(page(0,[1],true,{bytes:2})),/videoChanged/);
  await assert.rejects(read(page(0,[],false)),/videoChanged/);
  await assert.rejects(read(page(0,[],true)),/videoEmpty/);
  await assert.rejects(read({ok:false,error:{message:'Read denied'}}),/Read denied/);
  assert.equal((await read(page(0,[1],false),page(1,[],true))).size,1);
});

test('aborted preview discards late bytes and never requests another window',async()=>{
  const controller=new AbortController();let calls=0;
  const files={readBytes(){calls++;controller.abort();return page(0,[1],false,{bytes:2});}};
  await assert.rejects(readVideo(files,'s','/a.webm',controller.signal,assert.fail),{name:'AbortError'});
  assert.equal(calls,1);
});
