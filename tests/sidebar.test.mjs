import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SIDEBAR_ID,SIDEBAR_KIND,ROUTE_ID,ROUTE_KIND,CONTENT_ID,CONTENT_KIND,SIDEBAR_BODY,SIDEBAR_TITLE,sidebarFile,sidebarDefinitions,sidebarViewRequest,createSidebarCoordinator,registerSidebar} from '../src/sidebar.mjs';
import {consumeFileRequest} from '../src/navigation.mjs';
const address=(path='config.json',session='s')=>`dsh-resource://file/session/${session}/${path}`;
function observable(initial){let value=initial;const listeners=new Set();return {getSnapshot:()=>value,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},set(next){value=next;for(const fn of [...listeners])fn();}};}
function fixture(){
 const inventory=observable([]),mounted=observable('s'),panes=new Map(),controllers=new Map(),calls=[];
 let serial=0,expanded=true,focused;
 const emit=tabs=>inventory.set(tabs);
 function remove(session,id){const key=JSON.stringify([session,id]);controllers.get(key)?.abort();emit(inventory.getSnapshot().filter(t=>t.sessionId!==session||t.tabId!==id));calls.push(['close',session,id]);}
 function add(kind,{session='s',id=`t${++serial}`,pane='p1',contentId=address(),visible=true}={}){
  const controller=new AbortController();controllers.set(JSON.stringify([session,id]),controller);panes.set(JSON.stringify([session,id]),pane);
  emit([...inventory.getSnapshot(),{sessionId:session,tabId:id,kind,contentId}]);
  const tab={id,contentId,signal:controller.signal,visible,navigation:{revision:1,params:undefined}};
  tab.actions={openTab(kind,options){calls.push(['openTab',session,kind,options]);const existing=inventory.getSnapshot().find(t=>t.sessionId===session&&t.kind===kind&&panes.get(JSON.stringify([session,t.tabId]))===pane);if(existing){focused=existing.tabId;return;}add(kind,{session,pane,contentId:'page:'+kind});if(options.replaceTab)remove(session,id);},close(){remove(session,id);}};
  return tab;
 }
 const sidebar={openTabs:inventory,mounted,focus(id){calls.push(['focus',id]);if(sidebar.failFocus)throw new Error('focus failed');focused=id;},isExpanded:()=>expanded,toggleExpanded(){calls.push(['expand']);expanded=!expanded;},openResource(url,options){calls.push(['openResource',url,options]);const same=inventory.getSnapshot().find(t=>t.sessionId===mounted.getSnapshot()&&t.kind===options.kind&&t.contentId===url);if(same){focused=same.tabId;return;}const tab=add(options.kind,{contentId:url});focused=tab.id;}};
 const coordinator=createSidebarCoordinator(sidebar);const unsubscribe=inventory.subscribe(()=>coordinator.prune());
 return {add,sidebar,coordinator,inventory,mounted,calls,get focused(){return focused;},get expanded(){return expanded;},setExpanded(value){expanded=value;},dispose(){unsubscribe();coordinator.dispose();}};
}
test('official types separate one integrated files page, temporary routing, and explicit content',()=>{
 const defs=sidebarDefinitions(()=> 'Files',()=> 'Browse and preview together',()=>null);
 assert.deepEqual(defs.map(d=>[d.id,d.kind,d.priority]),[[SIDEBAR_ID,'files','extension'],[ROUTE_ID,ROUTE_KIND,'extension'],[CONTENT_ID,CONTENT_KIND,'extension']]);
 assert.equal(defs[0].patterns,undefined);assert.equal(defs[0].keepMounted,true);assert.equal(defs[0].guide.length,1);assert.equal(defs[0].guide[0].id,'workspace');
 assert.equal(defs[0].guide[0].commandId,'workspace.files');assert.equal(defs[1].patterns[0],'dsh-resource://file/**');
 assert.equal(defs[2].patterns,undefined);assert.equal(defs[2].keepMounted,true);assert.ok(defs.every(d=>d.kind!=='text'));
 for(const def of defs.slice(1))for(const url of [address(),address('.hidden/../a%20b.JSON'),address('C:/folder/file.md'),address('/tmp/file.md')])assert.equal(def.canOpen(url),true,url);
 for(const url of ['https://x/a.json','dsh-resource://terminal/x','dsh-resource://file/absolute/tmp/a.json',address('%GG'),address('%00x'),undefined])for(const def of defs.slice(1))assert.equal(def.canOpen(url),false,String(url));
 assert.equal(defs[1].title(address('hello%20world.md')),'hello world.md');
});
test('file carrier preserves source Session, URI spelling, encoding, and native line',()=>{
 const url=address('docs/../A%20B.md','other');const request=sidebarViewRequest(url,{params:{line:37}});
 assert.equal(request.sourceSession,'other');assert.deepEqual(JSON.parse(request.focus),{sessionId:'other',address:url,line:37});
 const target=consumeFileRequest(request,null,'other','G:/Work');assert.equal(target.path,'G:/Work/A B.md');assert.deepEqual(target.params,{line:37});
 assert.equal(sidebarViewRequest('https://x/a.md'),undefined);
 for(const line of [0,-1,NaN,Infinity,'9',1.5])assert.equal(JSON.parse(sidebarViewRequest(address(),{params:{line}}).focus).line,undefined);
 assert.equal(sidebarFile(address('a%2520b.json')).path,'a%20b.json');
});
test('first default file replaces the carrier with one browser, delivering the selected file',()=>{
 const f=fixture();try{const carrier=f.add(ROUTE_KIND);const request=sidebarViewRequest(address(),{params:{line:5}});
 assert.equal(f.coordinator.handoff('s',carrier,request),true);
 const tabs=f.inventory.getSnapshot();assert.equal(tabs.length,1);assert.equal(tabs[0].kind,SIDEBAR_KIND);assert.equal(carrier.signal.aborted,true);
 assert.equal(f.coordinator.source('s',tabs[0].tabId).getSnapshot(),request);
 assert.deepEqual(f.calls.find(c=>c[0]==='openTab').slice(1),['s','files',{replaceTab:true}]);
 }finally{f.dispose();}
});
test('ordinary opens across different panes reuse the same Session browser and do not touch content/terminal tabs',()=>{
 const f=fixture();try{
  const browser=f.add(SIDEBAR_KIND,{pane:'left'}),content=f.add(CONTENT_KIND,{pane:'right',contentId:address('pinned.md')}),terminal=f.add('terminal',{pane:'right'});
  for(let n=0;n<20;n++){
   const carrier=f.add(ROUTE_KIND,{pane:n%2?'left':'right',contentId:address(`file${n}.md`)}),request=sidebarViewRequest(carrier.contentId,{params:{line:n+1}});
   assert.equal(f.coordinator.handoff('s',carrier,request),true);assert.equal(f.focused,browser.id);
   assert.equal(f.coordinator.source('s',browser.id).getSnapshot(),request);
   assert.equal(f.inventory.getSnapshot().filter(t=>t.kind===SIDEBAR_KIND).length,1);
   assert.equal(f.inventory.getSnapshot().some(t=>t.kind===ROUTE_KIND),false);
  }
  assert.equal(content.signal.aborted,false);assert.equal(terminal.signal.aborted,false);assert.equal(f.inventory.getSnapshot().length,3);
 }finally{f.dispose();}
});
test('restored unmounted browser metadata is enough to reuse it and retain delivery for its later mount',()=>{
 const f=fixture();try{const browser=f.add(SIDEBAR_KIND,{id:'saved-browser',pane:'other'}),carrier=f.add(ROUTE_KIND);f.setExpanded(false);
 const request=sidebarViewRequest(address('restored.json'));f.coordinator.handoff('s',carrier,request);
 assert.equal(f.focused,browser.id);assert.equal(f.expanded,true);assert.equal(f.coordinator.source('s',browser.id).getSnapshot(),request);
 }finally{f.dispose();}
});
test('floating singleton does not expand an unrelated docked column',()=>{
 const f=fixture();try{const browser=f.add(SIDEBAR_KIND,{pane:'floating'}),unbind=f.coordinator.bind('s',browser.id,{isFloating:true});f.setExpanded(false);
 f.coordinator.handoff('s',f.add(ROUTE_KIND),sidebarViewRequest(address()));assert.equal(f.expanded,false);unbind();
 }finally{f.dispose();}
});
test('background, aborted, invisible and foreign-Session carriers do not steal focus or close anything',()=>{
 for(const mode of ['background','invisible','aborted']){const f=fixture();try{const carrier=f.add(ROUTE_KIND,{visible:mode!=='invisible'});if(mode==='background')f.mounted.set('other');if(mode==='aborted')carrier.actions.close();
 const before=f.calls.length;assert.equal(f.coordinator.handoff('s',carrier,sidebarViewRequest(address())),false);assert.equal(f.calls.length,before);
 }finally{f.dispose();}}
});
test('mailboxes isolate Sessions even when native tab ids are identical, and stale acknowledgment cannot clear a newer file',()=>{
 const f=fixture();try{const a=f.add(SIDEBAR_KIND,{id:'tab-1'}),b=f.add(SIDEBAR_KIND,{session:'other',id:'tab-1'});
 const first=sidebarViewRequest(address('first.json')),last=sidebarViewRequest(address('last.json'));
 f.coordinator.send('s',a.id,first);f.coordinator.send('s',a.id,last);f.coordinator.send('other',b.id,first);
 f.coordinator.acknowledge('s',a.id,first);assert.equal(f.coordinator.source('s',a.id).getSnapshot(),last);
 f.coordinator.acknowledge('s',a.id,last);assert.equal(f.coordinator.source('s',a.id).getSnapshot(),undefined);assert.equal(f.coordinator.source('other',b.id).getSnapshot(),first);
 }finally{f.dispose();}
});
test('explicit content opens use an opt-in kind and reveal same-file tabs instead of adding duplicates',()=>{
 const f=fixture();try{const browser=f.add(SIDEBAR_KIND);f.coordinator.openContent(address('pin.md'),{line:22});f.coordinator.openContent(address('pin.md'),{line:23});f.coordinator.openContent(address('other.md'));
 assert.equal(f.inventory.getSnapshot().filter(t=>t.kind===CONTENT_KIND).length,2);assert.equal(browser.signal.aborted,false);
 const options=f.calls.filter(c=>c[0]==='openResource').map(c=>c[2]);assert.equal(options[0].kind,CONTENT_KIND);assert.equal(options[0].revealIfOpened,true);assert.deepEqual(options[0].params,{line:22});
 assert.throws(()=>f.coordinator.openContent('https://x/file.md'),/Invalid Session/);
 }finally{f.dispose();}
});
test('content tabs also deduplicate Windows case/separators and dot spelling without conflating POSIX case or Sessions',()=>{
 const f=fixture();try{
  const first=address('G:/Demo/File.json');f.coordinator.openContent(first,{line:1});f.coordinator.openContent(address('g:/demo/file.json'),{line:2});f.coordinator.openContent(address('G:/Demo/./File.json'),{line:3});
  assert.equal(f.inventory.getSnapshot().filter(t=>t.kind===CONTENT_KIND).length,1);assert.equal(f.calls.filter(c=>c[0]==='openResource').at(-1)[1],first);
  f.coordinator.openContent(address('/tmp/A.json'));f.coordinator.openContent(address('/tmp/a.json'));f.coordinator.openContent(address('G:/Demo/File.json','other'));
  assert.equal(f.inventory.getSnapshot().filter(t=>t.kind===CONTENT_KIND).length,4);
 }finally{f.dispose();}
});
test('duplicate browser pages created manually in another pane fold into the first browser only',()=>{
 const f=fixture();try{const first=f.add(SIDEBAR_KIND,{pane:'first'}),second=f.add(SIDEBAR_KIND,{pane:'second'}),content=f.add(CONTENT_KIND);const request=sidebarViewRequest(address('pending.md'));
 f.coordinator.send('s',second.id,request);assert.equal(f.coordinator.collapseDuplicate('s',second),true);assert.equal(f.focused,first.id);assert.equal(second.signal.aborted,true);assert.equal(content.signal.aborted,false);assert.equal(f.coordinator.source('s',first.id).getSnapshot(),request);
 assert.equal(f.coordinator.collapseDuplicate('s',first),false);
 }finally{f.dispose();}
});
test('failed handoff preserves its file carrier for Retry',()=>{
 const f=fixture();try{f.add(SIDEBAR_KIND);const carrier=f.add(ROUTE_KIND);f.sidebar.failFocus=true;
 assert.throws(()=>f.coordinator.handoff('s',carrier,sidebarViewRequest(address())),/focus failed/);assert.equal(carrier.signal.aborted,false);assert.ok(f.inventory.getSnapshot().some(t=>t.tabId===carrier.id));
 assert.equal(f.coordinator.source('s',f.inventory.getSnapshot().find(t=>t.kind===SIDEBAR_KIND).tabId).getSnapshot(),undefined);
 f.sidebar.failFocus=false;assert.equal(f.coordinator.handoff('s',carrier,sidebarViewRequest(address())),true);
 }finally{f.dispose();}
});
function installEffects(fn){const disposers=[];try{const value=fn();if(typeof value==='function')disposers.push(value);else if(value)for(const dispose of value)disposers.push(dispose);}catch(error){for(const dispose of disposers.reverse())dispose();throw error;}let active=true;return()=>{if(!active)return;active=false;for(const dispose of disposers.reverse())dispose();};}
test('official registration and unload restore the builtin files type and retain fallback text',()=>{
 const cells=new Map(),types=new Map([['files',{id:'official-files',priority:'builtin'}],['text',{id:'official-text',priority:'fallback'}],['changes-review',{id:'official-review',priority:'builtin'}]]),effects=[];
 const ctx={effect(fn){const dispose=installEffects(fn);effects.push(dispose);return dispose;},slots:{inject(name,fn){assert.ok([SIDEBAR_BODY,SIDEBAR_TITLE].includes(name));return installEffects(fn);},register(options,Body){const key=options.name+options.key;assert.equal(cells.has(key),false);cells.set(key,Body);return()=>cells.delete(key);}},sidebarRightTabs:{register(def){assert.ok(cells.has(SIDEBAR_BODY+def.id));const before=types.get(def.kind);if(before)assert.equal(before.priority,'builtin');types.set(def.kind,def);return()=>{if(before)types.set(def.kind,before);else types.delete(def.kind);};}}};
 registerSidebar(ctx,{Browser(){},Route(){},Content(){},Title(){},icon(){},title:()=> 'Files',description:()=> 'All in one'});
 assert.equal(types.get('files').id,SIDEBAR_ID);assert.equal(types.get('text').id,'official-text');assert.equal(types.get('changes-review').id,'official-review');assert.equal(cells.size,6);
 for(const dispose of effects.reverse())dispose();assert.equal(cells.size,0);assert.equal(types.get('files').id,'official-files');assert.equal(types.get('changes-review').id,'official-review');assert.equal(types.size,3);
});
test('registration failure unwinds every previously registered type and cell transactionally',()=>{
 const cells=new Set(),types=new Set();
 const ctx={effect:installEffects,slots:{inject:(name,fn)=>installEffects(fn),register(options){const key=options.name+options.key;cells.add(key);return()=>cells.delete(key);}},sidebarRightTabs:{register(def){if(def.kind===ROUTE_KIND)throw new Error('conflict');types.add(def.kind);return()=>types.delete(def.kind);}}};
 assert.throws(()=>registerSidebar(ctx,{title:()=> 'Files',description:()=> ''}),/conflict/);assert.equal(cells.size,0);assert.equal(types.size,0);
});
test('directory navigation uses nested native-button lists instead of incomplete ARIA tree semantics',async()=>{
 const code=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 assert.match(code,/return <div role="listitem" key=\{full\}>/);assert.match(code,/isDir&&open&&<div role="list">\{renderLevel\(full,depth\+1\)\}/);
 assert.match(code,/aria-current=\{current\?'true':undefined\}/);assert.doesNotMatch(code,/role="treeitem"|role="tree"|role="group"/);
});
test('new-tab action is a pure icon with translated accessible name, and content-only UI contains no tree',async()=>{
 const code=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 assert.match(code,/selected&&onOpenContent&&<button[^>]+title=\{labels.openTab\} aria-label=\{labels.openTab\}><Icon name="open-tab"\/><\/button>/);
 const start=code.indexOf('function SidebarContent('),end=code.indexOf('function SidebarTitle(');const content=code.slice(start,end);
 assert.match(content,/<FilePreview .*visible=\{tab.visible\}/);assert.doesNotMatch(content,/FileWorkspace|PathSearch|renderLevel|bfv-tree|folder-toggle/);
 const dispatch=code.slice(code.indexOf('function FilePreview('),code.indexOf('function OfficialPreview('));
 for(const component of ['JsonPreview','VideoPreview','OfficialPreview'])assert.ok(dispatch.includes('<'+component));
 assert.equal((code.match(/<FilePreview /g)||[]).length,2);
 assert.match(code,/function FilesSurface/);assert.match(code,/surface="sidebar"/);assert.doesNotMatch(code,/observeConversationFileClicks|registerFileNavigation/);
});
