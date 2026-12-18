import test from 'node:test';
import assert from 'node:assert/strict';
import {fileFocusFromClick,createConversationFileRoutes,routeConversationFileClick} from '../src/file-click-bridge.mjs';
const facts={sessionId:'session-a',inConversation:true,tag:'BUTTON',fileButton:true,title:'G:/Project/config.JSON',button:0};
function clickEvent(patch={}){const calls=[];return {type:'click',isTrusted:true,button:0,preventDefault(){calls.push('prevent');},stopImmediatePropagation(){calls.push('stop');},calls,...patch};}
test('plain JSON click selects the occurrence view and suppresses only its host click',()=>{
 const routes=createConversationFileRoutes(),origin={},opened=[];
 routes.register(origin,{sessionId:'session-a',cwd:'G:/Project',open:()=>opened.push('files')});
 const focus=fileFocusFromClick(facts),event=clickEvent();
 assert.equal(routeConversationFileClick(event,routes,'session-a',origin,focus),true);
 assert.deepEqual(opened,['files']);assert.deepEqual(event.calls,['prevent','stop']);
});
test('JSON routing leaves modifiers, untrusted events, pointerdown and other destinations alone',()=>{
 const routes=createConversationFileRoutes(),origin={};let opened=0;
 routes.register(origin,{sessionId:'session-a',cwd:'G:/Project',open:()=>opened++});
 const focus=fileFocusFromClick(facts);
 for(const patch of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{isTrusted:false},{defaultPrevented:true},{type:'pointerdown'}]){
  const event=clickEvent(patch);assert.equal(routeConversationFileClick(event,routes,'session-a',origin,focus),false);assert.equal(event.calls.length,0);
 }
 for(const [session,root,target]of [['session-b',origin,focus],['session-a',{},focus],['session-a',origin,'https://example.com/x.json'],['session-a',origin,'dsh-resource://file/session/other/a.json']]){
  const event=clickEvent();assert.equal(routeConversationFileClick(event,routes,session,root,target),false);assert.equal(event.calls.length,0);
 }
 assert.equal(opened,0);
});
test('route unregister and replacement do not retain stale occurrence callbacks',()=>{
 const routes=createConversationFileRoutes(),origin={},focus='a.json';let opened=0;
 const dispose=routes.register(origin,{sessionId:'s',cwd:'G:/Project',open:()=>opened++});
 routes.register(origin,{sessionId:'s',cwd:'G:/Project',open:()=>opened+=2});dispose();
 assert.equal(routes.openFile('s',origin,focus),true);assert.equal(opened,2);routes.clear();assert.equal(routes.openFile('s',origin,focus),false);
});
test('failed view selection does not suppress native navigation',()=>{
 const routes=createConversationFileRoutes(),origin={},event=clickEvent();
 routes.register(origin,{sessionId:'s',cwd:'G:/Project',open(){throw new Error('unavailable');}});
 assert.throws(()=>routeConversationFileClick(event,routes,'s',origin,'a.json'),/unavailable/);assert.equal(event.calls.length,0);
});
