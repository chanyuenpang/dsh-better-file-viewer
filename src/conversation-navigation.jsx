import React, { useRef, useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { conversationBodyForHeader } from './file-click-bridge.mjs';
import { createViewMenuRoutes, openFilesFromHeader } from './view-navigation.mjs';
export function registerFileNavigation(ctx,fileRoutes,diagnostics,ChatLinkSource){
  const menus=createViewMenuRoutes();
  ctx.effect(()=>()=>menus.clear());
  function FileNavigationSource(props){
    const anchor=useRef(null),cwd=props.useSessions(s=>s.byId[props.sessionId]?.cwd);
    useLayoutEffect(()=>{
      if(!cwd)return;
      const dispose=fileRoutes.register(()=>conversationBodyForHeader(anchor.current,props.sessionId),{
        sessionId:props.sessionId,cwd,
        open:()=>openFilesFromHeader(anchor.current,ctx.locale.bind('betterFiles')('title'),menus,flushSync)
      });
      diagnostics.record(props.sessionId,'navigation-source-mounted',{navigationSourceReady:true});
      return()=>{dispose();diagnostics.record(props.sessionId,'navigation-source-unmounted',{navigationSourceReady:false});};
    },[props.sessionId,cwd]);
    return <><span hidden ref={anchor} data-better-files-navigation="true"/><ChatLinkSource {...props}/></>;
  }
  function ViewMenuNavigationSource(props){
    const anchor=useRef(null);
    useLayoutEffect(()=>{
      const menu=anchor.current?.closest('[role="menu"]'),name=menu?.style.getPropertyValue('position-anchor');
      return menus.register(name,props);
    },[props.entries,props.onOpen,props.onDismiss]);
    return <span hidden ref={anchor} data-better-files-menu-navigation="true"/>;
  }
  ctx.slots.inject('conversation.session.header.utilities',()=>ctx.slots.register({name:'conversation.session.header.utilities',id:'better-files-chat-source',order:1000},FileNavigationSource));
  ctx.slots.inject('conversation.session.header.views.actions',()=>ctx.slots.register({name:'conversation.session.header.views.actions',id:'better-files-navigation-source',order:1000},ViewMenuNavigationSource));
}
