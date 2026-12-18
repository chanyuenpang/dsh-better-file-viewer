import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDiagnostics, registerDiagnostics, sidebarPresentation, DIAGNOSTIC_BUILD } from '../src/diagnostics.mjs';
test('diagnostics retain request evidence across acknowledgement and unmount',()=>{
 const d=createDiagnostics();d.record('a','view-mounted',{mounted:true});d.record('a','workspace-request',{request:{view:'better-files',focus:'G:/x.md'}});d.record('a','preview-state',{selected:'G:/x.md'});d.record('a','view-props',{request:null});d.record('a','view-unmounted',{mounted:false});
 const result=d.snapshot('a');assert.equal(result.state.mounted,false);assert.equal(result.state.selected,'G:/x.md');assert.equal(result.events[1].request.focus,'G:/x.md');assert.equal(d.snapshot('b').observed,false);
});
test('diagnostic retention and sensitive fields are bounded',()=>{
 const d=createDiagnostics();for(let i=0;i<20;i++)d.record('a','event',{index:i,secret:'hide'});
 assert.equal(d.snapshot('a').events.length,12);assert.equal(d.snapshot('a').state.secret,'[redacted]');
 for(let i=0;i<20;i++)d.record('s'+i,'event');assert.equal(d.snapshot('a').observed,false);
});
test('optional Inspect provider reads Session state and page-local metadata without changing either',()=>{
 const d=createDiagnostics();d.record('current','view-props',{request:null});let registration;
 const scope={get:()=>({register:r=>{registration=r;return()=>{};}}),effect:fn=>fn()};registerDiagnostics({inject:(_keys,fn)=>fn(scope)},d);
 assert.equal(registration.manifest.id,'BetterFilesDiagnostics');
 const before=d.snapshot('current');assert.deepEqual(registration.query('snapshot',{}, {sessionId:'current'}),before);assert.deepEqual(d.snapshot('current'),before);
 assert.equal(registration.query('snapshot',{sessionId:'other'}, {sessionId:'current'}).observed,false);
});
test('recent image metadata is discoverable across Sessions and unscoped portals',()=>{
 const d=createDiagnostics();d.record('image-session','chat-image-click',{imageClick:{sourceKind:'host-file',localPath:'/a.png'}});
 assert.equal(d.snapshot('agent-session').observed,false);assert.equal(d.snapshot('agent-session').lastImageClick.sessionId,'image-session');
 assert.deepEqual(d.snapshot('agent-session').observedSessions,['image-session']);
 d.record(null,'chat-image-click',{imageClick:{sourceKind:'blob',region:null}});
 assert.equal(d.snapshot('agent-session').lastImageClick.sessionId,null);assert.equal(d.snapshot('agent-session').lastImageClick.sourceKind,'blob');
 assert.deepEqual(d.snapshot('agent-session').observedSessions,['image-session']);
});
test('presentation diagnostics read bounded geometry without text, credentials or sidebar actions',()=>{
 const box={x:100,y:10,width:420,height:600},node={getBoundingClientRect:()=>box,closest:()=>null,getAttribute:name=>({'data-sidebar-right-session':'s','data-sidebar-right-panel':'push'}[name]),hasAttribute:()=>false,querySelectorAll:()=>[]};
 const doc={defaultView:{location:{origin:'http://127.0.0.1:34019',search:'?token=never-read'},innerWidth:1200,innerHeight:800,getComputedStyle:()=>({display:'flex',visibility:'visible'})},querySelectorAll:selector=>selector==='[data-sidebar-right-panel]'?Array(10).fill(node):[]};
 const sidebar={mounted:{getSnapshot:()=> 's'},isExpanded:()=>false};
 const presentation=sidebarPresentation(sidebar,doc),snapshot=createDiagnostics({presentation}).snapshot('s');
 assert.equal(presentation.panel0.width,420);assert.equal(presentation.panel3.open,false);assert.equal(presentation.panel4,undefined);
 assert.equal(snapshot.runtime.presentation.panel0.mode,'push');assert.equal(snapshot.runtime.presentation.panel0.width,420);
 assert.doesNotMatch(JSON.stringify(presentation),/token|never-read/);assert.equal(sidebarPresentation(sidebar,null),null);
});
test('reported diagnostic build matches the installed package version',async()=>{
 const p=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));assert.equal(p.version,DIAGNOSTIC_BUILD);
});
test('initialization failures stay discoverable without being repeated in view state',()=>{
 globalThis.window={__betterFilesInitializationError:{message:'boom',stack:'Error: boom'}};
 try{
  const result=createDiagnostics().snapshot('s');
  assert.equal(result.initializationError.message,'boom');assert.equal(result.state,null);
 }finally{delete globalThis.window;}
 assert.equal(createDiagnostics().snapshot('s').initializationError,null);
});
