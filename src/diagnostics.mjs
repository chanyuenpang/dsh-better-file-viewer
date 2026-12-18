// Read-only, bounded diagnostics for this plugin's own view. No global click
// interception, sidebar writes, conversation text or file contents are collected.
export const DIAGNOSTIC_BUILD='0.1.23';
function safe(value,depth=0){
  if(value===null||typeof value==='boolean'||typeof value==='number')return value;
  if(typeof value==='string'){
    const text=value.slice(0,2048);
    if(/^https?:\/\//i.test(text)){try{const url=new URL(text);return url.origin+url.pathname;}catch{return '[URL]';}}
    return text;
  }
  if(value===undefined)return null;
  if(depth>=3)return '[nested]';
  if(Array.isArray(value))return value.slice(0,10).map(v=>safe(v,depth+1));
  if(typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,20).map(([k,v])=>[k,/token|secret|password|credential/i.test(k)?'[redacted]':safe(v,depth+1)]));
  return `[${typeof value}]`;
}
// Geometry/visibility only: never read text, file bodies, URL queries or storage.
export function sidebarPresentation(sidebar,doc=globalThis.document){
  if(!doc?.querySelectorAll)return null;
  const view=doc.defaultView,frame=doc.querySelector?.('[data-rightbar-collapsed], [data-rightbar-fullscreen]');
  const box=node=>{const rect=node.getBoundingClientRect(),style=view?.getComputedStyle(node);return {width:Math.round(rect.width),height:Math.round(rect.height),x:Math.round(rect.x),y:Math.round(rect.y),display:style?.display,visibility:style?.visibility,hiddenAncestor:!!node.closest('[hidden]')};};
  return {origin:view?.location?.origin,viewport:{width:view?.innerWidth,height:view?.innerHeight},mountedSession:sidebar.mounted.getSnapshot(),expanded:sidebar.isExpanded(),frame:frame?{...box(frame),columns:view?.getComputedStyle(frame).gridTemplateColumns}:null,
    ...Object.fromEntries([...doc.querySelectorAll('[data-sidebar-right-panel]')].slice(0,4).map((node,index)=>[`panel${index}`,{sessionId:node.getAttribute('data-sidebar-right-session'),mode:node.getAttribute('data-sidebar-right-panel'),open:node.hasAttribute('data-sidebar-right-open'),...box(node),panes:[...node.querySelectorAll('[data-dockkit-host]')].slice(0,3).map(pane=>JSON.stringify({host:pane.getAttribute('data-dockkit-host'),...box(pane)})).join('; ')}])),
    ...Object.fromEntries([...doc.querySelectorAll('[data-sidebar-right-expand]')].slice(0,4).map((node,index)=>[`expandButton${index}`,{disabled:node.disabled,...box(node)}]))};
}
export function createDiagnostics(runtime){
  const sessions=new Map();let sequence=0,lastImageClick=null;const recentImageClicks=[];
  function record(sessionId,event,patch={}){
    const data=safe(patch),id=++sequence;
    if(event==='chat-image-click'){lastImageClick={sequence:id,sessionId:sessionId||null,...data.imageClick};recentImageClicks.push(lastImageClick);if(recentImageClicks.length>6)recentImageClicks.shift();}
    if(!sessionId)return;
    const previous=sessions.get(sessionId)||{state:{},events:[]};
    const entry={sequence:id,event,...data};
    sessions.delete(sessionId);
    sessions.set(sessionId,{state:{...previous.state,...data},events:[...previous.events,entry].slice(-12)});
    // Keep only the most recently observed 16 sessions; no persistence.
    if(sessions.size>16)sessions.delete(sessions.keys().next().value);
  }
  function snapshot(sessionId){return {build:DIAGNOSTIC_BUILD,sessionId,initializationError:typeof window!=='undefined'&&window.__betterFilesInitializationError||null,observed:sessions.has(sessionId),observedSessions:[...sessions.keys()],lastImageClick,recentImageClicks:[...recentImageClicks],...(runtime?{runtime:safe(runtime)}:{}),...(sessions.get(sessionId)||{state:null,events:[]})};}
  return {record,snapshot};
}
export function registerDiagnostics(ctx,diagnostics){
  ctx.inject(['cordisInspect'],scope=>scope.effect(()=>{
    const registry=scope.get('cordisInspect');
    const manifest={id:'BetterFilesDiagnostics',description:'Read-only file-view and image-click metadata; no navigation or file-content reads.',methods:[{name:'snapshot',description:'Return Session state (12 events), 16 observed Session IDs, and this page’s last 6 image-click metadata records.',inputSchema:{type:'object',properties:{sessionId:{type:'string',description:'Optional viewed session ID; defaults to the requesting session.'}},additionalProperties:false},outputSchema:{description:'Build/runtime, Session state and recent image-click metadata including unscoped portals; no image bytes or conversation text.'}}]};
    const query=(method,input,request)=>{if(method!=='snapshot')throw new Error('Unknown diagnostics method');return diagnostics.snapshot(input?.sessionId||request.sessionId);};
    const dispose=registry.register({manifest,query});let focusedDispose;
    const focused=()=>{
      if(document.hasFocus()){if(!focusedDispose)focusedDispose=registry.register({manifest:{...manifest,id:'BetterFilesDiagnosticsFocused',description:'The focused page’s read-only file/image diagnostics; avoids a background tab answering first.'},query});}
      else{focusedDispose?.();focusedDispose=undefined;}
    };
    const browser=typeof window!=='undefined'&&typeof document!=='undefined';
    if(browser){window.addEventListener('focus',focused);window.addEventListener('blur',focused);focused();}
    return()=>{if(browser){window.removeEventListener('focus',focused);window.removeEventListener('blur',focused);}focusedDispose?.();dispose();};
  },'better-files: read-only view diagnostics'));
}
