import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {fileURLToPath} from 'node:url';
import {createConversationFileRoutes,routeConversationFileClick} from '../src/file-click-bridge.mjs';
import {createViewMenuRoutes,openFilesFromHeader} from '../src/view-navigation.mjs';
const result=await build({entryPoints:[fileURLToPath(new URL('../src/conversation-navigation.jsx',import.meta.url))],bundle:true,format:'cjs',platform:'node',write:false,jsx:'automatic',external:['react','react-dom','react/jsx-runtime']});
const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const {registerFileNavigation}=module.exports;
function fixture({folded=false}={}){
 const oldWindow=globalThis.window,oldDocument=globalThis.document;
 const {document,window}=parseHTML('<html><body><div id="frame"><div data-slot="conversation.header"><div id="utilities"></div><div data-conversation-tabs><button id="files" role="tab">文件</button></div><span class="x_viewsMoreAnchor_y" style="anchor-name: --menu-own"><span class="tooltip"><button id="more" aria-haspopup="menu" aria-expanded="false">more</button></span></span></div><div id="body" data-conversation-content data-conversation-session="s"></div></div><div id="portal" role="menu" style="position-anchor: --menu-own"></div><button role="tab">文件</button></body></html>');
 globalThis.window=window;globalThis.document=document;
 const roots=[],effects=[],entries=new Map(),routes=createConversationFileRoutes(),events=[],opened=[];
 const ctx={effect(fn){const dispose=fn();if(dispose)effects.push(dispose);},locale:{bind:()=>()=> '文件'},slots:{inject(name,fn){effects.push(fn());},register(options,component){entries.set(options.name,component);return()=>entries.delete(options.name);}}};
 registerFileNavigation(ctx,routes,{record:(...args)=>events.push(args)},()=>null);
 const mount=(component,props,container)=>{const root=createRoot(container);roots.push(root);flushSync(()=>root.render(React.createElement(component,props)));return root;};
 // These are the REAL utilities owner props: no selectView and no openView.
 mount(entries.get('conversation.session.header.utilities'),{sessionId:'s',useSessions:select=>select({byId:{s:{cwd:'G:/Work'}}})},document.getElementById('utilities'));
 const files=document.getElementById('files'),more=document.getElementById('more');
 files.addEventListener('click',()=>opened.push('tab'));
 if(folded)files.remove();
 let portalRoot;
 more.addEventListener('click',()=>{
  const open=more.getAttribute('aria-expanded')!=='true';more.setAttribute('aria-expanded',String(open));
  if(open){portalRoot=createRoot(document.getElementById('portal'));roots.push(portalRoot);portalRoot.render(React.createElement(entries.get('conversation.session.header.views.actions'),{entries:[{id:'better-files'}],onOpen:id=>opened.push(id),onDismiss:()=>more.setAttribute('aria-expanded','false')}));}
  else portalRoot?.render(null);
 });
 return {document,routes,events,opened,click(){const calls=[];const event={type:'click',button:0,isTrusted:true,preventDefault:()=>calls.push('prevent'),stopImmediatePropagation:()=>calls.push('stop')};const routed=routeConversationFileClick(event,routes,'s',document.getElementById('body'),'a.pdf');return {routed,calls};},dispose(){for(const root of roots.reverse())flushSync(()=>root.unmount());for(const fn of effects.reverse())fn();globalThis.document=oldDocument;
  // React 19's commit scheduler may still fire after the test and reads window.event;
  // keep the linkedom window installed when the host never had one.
  if(oldWindow!==undefined)globalThis.window=oldWindow;}};
}
test('real utilities component without selectView routes a local PDF via its own native tab',()=>{
 const f=fixture();try{assert.deepEqual(f.click(),{routed:true,calls:['prevent','stop']});assert.deepEqual(f.opened,['tab']);assert.ok(f.events.some(event=>event[1]==='navigation-source-mounted'));}finally{f.dispose();}
});
test('folded Files tab uses the matching portal public onOpen without touching pins',()=>{
 const f=fixture({folded:true});try{assert.equal(f.click().routed,true);assert.deepEqual(f.opened,['better-files']);}finally{f.dispose();}
});
test('unavailable or ambiguous UI preserves the original click',()=>{
 const f=fixture();try{f.document.getElementById('files').remove();f.document.getElementById('more').remove();assert.deepEqual(f.click(),{routed:false,calls:[]});}finally{f.dispose();}
});
test('native tab label ambiguity fails closed, never clicks an unrelated document tab',()=>{
 const f=fixture();try{const tab=f.document.getElementById('files');tab.parentElement.append(tab.cloneNode(true));assert.equal(f.click().routed,false);assert.deepEqual(f.opened,[]);}finally{f.dispose();}
});
test('menu routes are bound to CSS anchor identity and cleaned up safely',()=>{
 const menus=createViewMenuRoutes(),opened=[];const dispose=menus.register('--one',{entries:[{id:'better-files'}],onOpen:id=>opened.push(id)});
 assert.equal(menus.open('--other'),false);assert.equal(menus.open('--one'),true);dispose();assert.equal(menus.open('--one'),false);assert.deepEqual(opened,['better-files']);
});
test('a failed More route restores its closed state and falls back to native navigation',()=>{
 const f=fixture({folded:true});try{const more=f.document.getElementById('more'),anchor=f.document.querySelector('[data-better-files-navigation]');assert.equal(openFilesFromHeader(anchor,'文件',createViewMenuRoutes(),flushSync),false);assert.equal(more.getAttribute('aria-expanded'),'false');assert.deepEqual(f.opened,[]);}finally{f.dispose();}
});
