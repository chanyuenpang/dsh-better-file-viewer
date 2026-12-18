import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {conversationBodyForHeader,createConversationFileRoutes,createPendingFileRequests,observeConversationFileClicks} from '../src/file-click-bridge.mjs';
import {chatLinkPosition,createChatLinkSources} from '../src/chat-file-link.mjs';
import {consumeFileRequest} from '../src/navigation.mjs';
import {native} from './native-primitives.mjs';
function fixture(){
 const {document}=parseHTML('<html><body><div data-slot="main.conversation"><div id="frame"><div data-slot="conversation.header"><header><span id="anchor"></span></header></div><div id="content" data-conversation-content data-conversation-session="s" data-conversation-region="chat"><div data-chat-node-key="k" data-chat-flow-kind="assistant-step" data-chat-group-part="response"><div><div class="x_markdown_y"><button id="md" class="x_fileLink_y" title="docs/readme.md">MD</button><button id="json" class="x_fileLink_y" title="config.json">JSON</button><button id="linked" class="x_fileLink_y">photo</button><button id="inline" class="x_imageButton_y" title="Open image"><img src="blob:local-image" alt="not/a/path.png"></button></div></div></div><div id="nested" data-conversation-content data-conversation-session="s" data-conversation-region="chat"><button id="embedded" class="x_fileLink_y" title="embedded.json">nested</button></div></div></div></div></body></html>');
 const oldWindow=globalThis.window,oldDocument=globalThis.document,listeners=new Map();
 globalThis.window={addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:type=>listeners.delete(type)};globalThis.document=document;
 const origin=document.getElementById('content'),anchor=document.getElementById('anchor'),routes=createConversationFileRoutes(),pending=createPendingFileRequests(),sources=createChatLinkSources(),opened=[];
 sources.register('s',{nodes:new Map([['k',{key:'k',kind:'assistant-step',data:{status:'settled',blocks:[{kind:'text',text:'[MD](docs/readme.md) [JSON](config.json) [photo](assets/A%20B.png) ![not/a/path.png](assets/inline.png)'}]}}]])});
 // Exactly the live binding: header and body are siblings, resolved on gesture.
 routes.register(()=>conversationBodyForHeader(anchor,'s'),{sessionId:'s',cwd:'G:/Work',open(){const entry=pending.peek('s',origin);assert.ok(entry);opened.push(consumeFileRequest(entry.request,null,'s','G:/Work'));pending.acknowledge('s',entry.sequence);}});
 let dispose;observeConversationFileClicks({effect:fn=>{dispose=fn();}},pending,{record(){}},(facts,control,root)=>sources.resolve(facts.sessionId,chatLinkPosition(control,root,facts.imageButton?'image':'file'),native.collectNativeFileLinks).file,routes);
 function click(id,patch={}){const target=document.getElementById(id);let stopped=false,prevented=false;for(const type of ['pointerdown','click']){const event={type,target,button:0,isTrusted:true,defaultPrevented:false,composedPath:()=>[target],preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;},...patch};listeners.get(type)(event);}return {stopped,prevented};}
 return {document,origin,anchor,routes,pending,opened,click,dispose(){dispose();sources.clear();routes.clear();globalThis.window=oldWindow;globalThis.document=oldDocument;}};
}
test('rc3 sibling header routes MD, JSON, linked and inline local images into the exact file consumer',()=>{
 const f=fixture();try{
  assert.equal(f.anchor.closest('[data-conversation-session]'),null);assert.equal(conversationBodyForHeader(f.anchor,'s'),f.origin);
  for(const id of ['md','json','linked','inline'])assert.deepEqual(f.click(id),{stopped:true,prevented:true},id);
  assert.deepEqual(f.opened.map(target=>target.path),['G:/Work/docs/readme.md','G:/Work/config.json','G:/Work/assets/A B.png','G:/Work/assets/inline.png']);
 }finally{f.dispose();}
});
test('modifiers, untrusted gestures and embedded occurrences never hijack the main view',()=>{
 const f=fixture();try{
  for(const patch of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{button:1},{isTrusted:false}])assert.equal(f.click('md',patch).stopped,false);
  assert.equal(f.click('embedded').stopped,false);assert.equal(f.opened.length,0);
 }finally{f.dispose();}
});
test('header binding resolves late content and rejects missing or ambiguous sibling bodies',()=>{
 const f=fixture();try{
  f.origin.remove();assert.equal(conversationBodyForHeader(f.anchor,'s'),null);f.document.getElementById('frame').append(f.origin);assert.equal(f.click('json').stopped,true);
  const duplicate=f.origin.cloneNode(true);f.document.getElementById('frame').append(duplicate);assert.equal(conversationBodyForHeader(f.anchor,'s'),null);assert.equal(f.click('md').stopped,false);
 }finally{f.dispose();}
});
test('native inline-image collector keeps external positions but never turns captions or blob URLs into paths',()=>{
 const text='![same](local.png) ![same](https://example.com/remote.png) [![linked](thumb.png)](full.png) ![ref][x]\n\n[x]: other.png';
 assert.deepEqual(native.collectNativeFileLinks(text,'image'),[{path:'local.png'},null,{path:'other.png'}]);assert.deepEqual(native.collectNativeFileLinks(text),[{path:'full.png'}]);
});
