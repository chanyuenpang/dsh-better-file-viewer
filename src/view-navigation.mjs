import { VIEW_ID } from './core.mjs';
const classIs=(node,name)=>[...(node?.classList||[])].some(value=>new RegExp(`(?:^|_)${name}(?:_|$)`).test(value));
export function conversationHeader(anchor){return anchor?.closest('[data-slot="conversation.header"]');}
// The utilities slot does NOT inherit the header registrant's injected selectView.
// Use the public tab UI, or the More menu's public onOpen owner callback instead.
// DOM anchors below are pinned to rc3 and stay inside the clicked occurrence.
export function createViewMenuRoutes(){
  const routes=new Map();
  return {
    register(anchorName,route){if(!anchorName)return()=>{};routes.set(anchorName,route);return()=>{if(routes.get(anchorName)===route)routes.delete(anchorName);};},
    open(anchorName){const route=routes.get(anchorName);if(!route?.entries.some(entry=>entry.id===VIEW_ID)||typeof route.onOpen!=='function')return false;route.onOpen(VIEW_ID);route.onDismiss?.();return true;},
    clear(){routes.clear();}
  };
}
export function openFilesFromHeader(anchor,label,menus,flush=fn=>fn()){
  const header=conversationHeader(anchor);if(!header)return false;
  const owned=node=>node.closest('[data-slot="conversation.header"]')===header;
  const tabs=[...header.querySelectorAll('[data-conversation-tabs] button[role="tab"]')].filter(node=>owned(node)&&!node.disabled&&node.textContent.trim()===label);
  if(tabs.length===1){tabs[0].click();return true;}
  if(tabs.length)return false;
  const menuAnchorFor=node=>{for(let parent=node.parentElement;parent&&parent!==header;parent=parent.parentElement)if(classIs(parent,'viewsMoreAnchor'))return parent;return null;};
  const launchers=[...header.querySelectorAll('button[aria-haspopup="menu"]')].filter(node=>owned(node)&&!node.disabled&&menuAnchorFor(node));
  if(launchers.length!==1)return false;
  const launcher=launchers[0],menuAnchor=menuAnchorFor(launcher),name=menuAnchor.style.getPropertyValue('anchor-name');
  if(!name)return false;
  // Children mount only after the native More menu opens. Flush this UI action
  // before resolving its portal's position-anchor to a public owner callback.
  const wasOpen=launcher.getAttribute('aria-expanded')==='true';
  if(!wasOpen)flush(()=>launcher.click());
  const opened=menus.open(name);
  if(!opened&&!wasOpen&&launcher.getAttribute('aria-expanded')==='true')flush(()=>launcher.click());
  return opened;
}
