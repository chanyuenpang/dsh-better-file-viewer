import React, { useState, useEffect, useMemo, useCallback, useRef, useLayoutEffect, useId, useSyncExternalStore, useContext } from 'react';
import { VIEW_ID, PREVIEW_FACTORY, IMAGE_RE, basename, joinPath, fileAddress, layoutStyle, errorMessage, unwrap, decodeJson, createLimiter, createPreviewInstance } from './core.mjs';
import { EditorShell } from '../vendor/super-json-editor/src/editor/EditorShell.tsx';
import { EditorRootContext } from './editor-root.jsx';
import { consumeFileRequest, revealFile, sameFilePath, filePathKey } from './navigation.mjs';
import { createDiagnostics, registerDiagnostics, sidebarPresentation, DIAGNOSTIC_BUILD } from './diagnostics.mjs';
import { registerSidebar, createSidebarCoordinator, sidebarViewRequest, sidebarFile } from './sidebar.mjs';
import { directoryChain, toggleExpanded, galleryState, FILE_FILTERS, matchesFileFilter, filterDirectoryEntries, filteredDirectoryChain, expandDirectoryTree } from './directory-browser.mjs';
import { Icon } from './icons.jsx';
import { FileTypeIcon, FileIconContext } from './file-type-icon.jsx';
import { PathSearch } from './path-search.jsx';
import { createWorkspaceFiles } from './directory-loader.mjs';
import { VIDEO_LIMIT_MIB, VideoReadError, readVideo, videoMimeType } from './video.mjs';
import { isAbsoluteWorkspacePath, listedWorkingDirectory } from '@deepseek-ai/dsh-util-workspace-path';
import { createDirectoryExplorer, explorerMenu, EXPLORER_MENU_TARGET, isWindowsDirectoryPath } from './directory-explorer.mjs';
import { createDirectoryModel } from './directory-model.mjs';
import { FILTER_PREFERENCES_KEY, DEFAULT_FILTER_PREFERENCES, normalizeFilterPreferences } from './directory-policy.mjs';
import { IMAGE_ZOOM, THUMBNAIL_SIZE, resizeThumbnails, thumbnailStyle, imageZoomKey, thumbnailWheelPixels, resizeThumbnailsByWheel } from './image-tools.mjs';
const limitThumbnail = createLimiter(4);
const copy = {
  zh: { pathSearch:'搜索或打开路径', pathPlaceholder:'输入路径或名称（支持 *、?）', pathHint:'回车打开完整/相对路径，或搜索部分名称与通配符；相对路径基于会话工作目录，递归搜索遵循排除设置', pathGo:'查找 / 打开', pathResults:'路径匹配结果', pathError:'路径读取失败', pathNoMatches:'未找到匹配路径', pathIncomplete:'结果不完整：已达到搜索上限，或部分目录读取失败/截断。请缩小路径范围重试。', title:'文件', root:'工作目录', layout:'布局', refresh:'刷新', left:'树在左', right:'树在右', top:'目录在上', bottom:'目录在下', tree:'文件树', columns:'层级分栏', folder:'文件夹', viewFolder:'查看文件夹', images:'图片', loading:'正在读取…', empty:'空文件夹', select:'从文件树选择文件，或选择文件夹浏览图片', noImages:'此文件夹没有可预览的图片', noCwd:'当前会话没有工作目录', unavailable:'文件服务不可用', retry:'重试', truncated:'目录条目达到上限，部分内容未列出', back:'返回文件夹', previous:'上一张', next:'下一张', focus:'隐藏目录', split:'显示目录', json:'JSON · 只读', invalid:'JSON 无法解析，以下为原文', tooLarge:'图片过大，请点击单独浏览', resize:'调整文件树与预览大小', preparing:'预览组件不可用，请重新启用插件', close:'关闭预览', count:'张图片', filter:'文件类型', all:'全部', markdown:'MD', image:'图片', jsonFilter:'JSON', noMatches:'此文件夹没有匹配的文件', filtering:'正在筛选目录…', exclusions:'筛选排除设置', skipDotFolders:'跳过点号隐藏目录（如 .git）', excludedNames:'排除目录名称（逗号或换行分隔）', exclusionHint:'影响类型筛选和路径递归搜索，全部浏览及指定完整路径打开不变。目录索引仅保存在视图内存，不写入项目或浏览器持久存储；只有排除设置保存为浏览器偏好。', apply:'应用', defaults:'恢复默认', filterIncomplete:'部分目录读取失败或已截断，暂时保留；可刷新或展开目录查看提示并重试', expandAll:'全部展开', collapseAll:'全部折叠', expanding:'正在展开目录…', expandIncomplete:'部分目录读取失败或已截断，请展开对应目录查看提示或重试', openTab:'在新标签页打开', openingBrowser:'正在打开文件浏览器…', sidebarDescription:'文件导航与预览同页，默认复用；图标按钮可打开独立内容标签。' },
  en: { pathSearch:'Search or open path', pathPlaceholder:'Path or name (supports *, ?)', pathHint:'Enter to open a full/relative path or search partial names and wildcards; relative paths use the session working directory and recursive search respects exclusions', pathGo:'Find / Open', pathResults:'Matching paths', pathError:'Cannot read path', pathNoMatches:'No matching paths', pathIncomplete:'Results are incomplete: search limits reached or some folders failed/truncated. Narrow the path and retry.', title:'Files', root:'Working directory', layout:'Layout', refresh:'Refresh', left:'Tree left', right:'Tree right', top:'Columns above', bottom:'Columns below', tree:'File tree', columns:'Folder columns', folder:'Folder', viewFolder:'View folder', images:'Images', loading:'Reading…', empty:'Empty folder', select:'Select a file, or select a folder to browse images', noImages:'No supported images in this folder', noCwd:'This session has no working directory', unavailable:'File service unavailable', retry:'Retry', truncated:'Directory entry limit reached; some entries are not listed', back:'Back to folder', previous:'Previous image', next:'Next image', focus:'Hide folders', split:'Show folders', json:'JSON · Read only', invalid:'Invalid JSON; showing original text', tooLarge:'Image too large for thumbnail; open individually', resize:'Resize file tree and preview', preparing:'Preview component unavailable; re-enable this plugin', close:'Close preview', count:'images', filter:'File type', all:'All', markdown:'MD', image:'Images', jsonFilter:'JSON', noMatches:'No matching files in this folder', filtering:'Filtering folders…', exclusions:'Filter exclusions', skipDotFolders:'Skip dot folders (such as .git)', excludedNames:'Excluded folder names (comma or newline separated)', exclusionHint:'Applies to type filters and recursive path search, not All or explicit full paths. Directory indexes live in view memory only, never in the project or persistent browser storage. Only exclusion settings are saved as browser preferences.', apply:'Apply', defaults:'Restore defaults', filterIncomplete:'Some folders failed to load or were truncated and remain visible; refresh or open them for details and retry', expandAll:'Expand all', collapseAll:'Collapse all', expanding:'Expanding folders…', expandIncomplete:'Some folders failed to load or were truncated; open them for details or retry' }
};
Object.assign(copy.en, {openTab:'Open in new tab',openingBrowser:'Opening file browser…',sidebarDescription:'Browse and preview together in one reusable tab; use the icon to open content-only tabs.'});
Object.assign(copy.zh, {openExplorer:'在资源管理器中打开',explorerFailed:'无法在资源管理器中打开此文件夹。请确认文件夹仍存在且可访问。'});
Object.assign(copy.en, {openExplorer:'Open in File Explorer',explorerFailed:'Could not open this folder in File Explorer. Check that the folder still exists and is accessible.'});
Object.assign(copy.zh, {
  video:'视频', videoChanged:'读取期间文件已变化或数据不完整，请重试。', videoEmpty:'视频文件为空。',
  videoTooLarge:`视频超过 ${VIDEO_LIMIT_MIB} MiB 的预览上限，请用本地播放器打开。`,
  videoUnsupported:'无法播放视频。当前环境可能不支持此格式或编码，或文件已损坏。请尝试用本地播放器打开。',
});
Object.assign(copy.en, {
  video:'Videos', videoChanged:'The file changed during loading or is incomplete. Try again.', videoEmpty:'The video file is empty.',
  videoTooLarge:`Video exceeds the ${VIDEO_LIMIT_MIB} MiB preview limit. Open it in a local media player.`,
  videoUnsupported:'Cannot play this video. The format or codec may be unsupported, or the file may be damaged. Try a local media player.',
});
const labelsFor = language => copy[String(language).startsWith('zh') ? 'zh' : 'en'];
function useLabels(locale) {
  const [language, setLanguage] = useState(() => locale.getLocale().active);
  useEffect(() => locale.subscribe(() => setLanguage(locale.getLocale().active)), [locale]);
  return labelsFor(language);
}
function useLayoutPreference() {
  const [layout, set] = useState(() => { try { const value=localStorage.getItem('better-files.layout.v1'); return ['left','right','top','bottom'].includes(value) ? value : 'left'; } catch { return 'left'; } });
  const setLayout = value => { set(value); try { localStorage.setItem('better-files.layout.v1',value); } catch {} };
  return [layout,setLayout];
}
function useFilterPreferences(){
  const [preferences,set]=useState(()=>{try{return normalizeFilterPreferences(JSON.parse(localStorage.getItem(FILTER_PREFERENCES_KEY)));}catch{return normalizeFilterPreferences(null);}});
  function save(value){const next=normalizeFilterPreferences(value);set(next);try{localStorage.setItem(FILTER_PREFERENCES_KEY,JSON.stringify(next));}catch{}}
  return [preferences,save];
}
function FilterSettings({id,preferences,onApply,onClose,labels}){
  const [skipDotFolders,setSkip]=useState(preferences.skipDotFolders),[names,setNames]=useState(preferences.excludedNames.join(', '));
  return <form id={id} className="bfv-filter-settings" aria-label={labels.exclusions} onSubmit={event=>{event.preventDefault();onApply({skipDotFolders,excludedNames:names.split(/[,，\n\r]+/)});onClose();}}>
    <label className="bfv-exclusion-check"><input type="checkbox" checked={skipDotFolders} onChange={event=>setSkip(event.target.checked)}/>{labels.skipDotFolders}</label>
    <label className="bfv-exclusion-names">{labels.excludedNames}<textarea rows={2} value={names} onChange={event=>setNames(event.target.value)}/></label>
    <p>{labels.exclusionHint}</p><div className="bfv-settings-actions"><button type="submit">{labels.apply}</button><button type="button" onClick={()=>{setSkip(DEFAULT_FILTER_PREFERENCES.skipDotFolders);setNames(DEFAULT_FILTER_PREFERENCES.excludedNames.join(', '));}}>{labels.defaults}</button><button type="button" onClick={onClose}>{labels.close}</button></div>
  </form>;
}
function Message({ children, error = false, onRetry, labels }) {
  return <div className={`bfv-message ${error ? 'bfv-error' : ''}`} role={error ? 'alert' : 'status'}><span>{children}</span>{onRetry && <button onClick={onRetry}>{labels.retry}</button>}</div>;
}
function Thumbnail({ path, name, size, sessionId, files, labels, onOpen }) {
  const anchor = useRef(null);
  const [visible,setVisible]=useState(false);
  const [image,setImage]=useState(null);
  const [error,setError]=useState('');
  useEffect(() => {
    if (!globalThis.IntersectionObserver) { setVisible(true); return; }
    const observer=new IntersectionObserver(entries => setVisible(entries[0].isIntersecting), {rootMargin:'120px'});
    if(anchor.current) observer.observe(anchor.current);
    return () => observer.disconnect();
  },[]);
  useEffect(() => {
    if(!visible || size > 8*1024*1024) return;
    const controller=new AbortController(); let url;
    setError('');
    limitThumbnail(async () => {
      const value=unwrap(await files.readBytes(sessionId,path,{},controller.signal));
      if(controller.signal.aborted) return;
      if(value.data.byteLength > 8*1024*1024) throw new Error(labels.tooLarge);
      const ext=path.split('.').pop().toLowerCase();
      const type={svg:'image/svg+xml',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',bmp:'image/bmp',ico:'image/x-icon'}[ext];
      url=URL.createObjectURL(new Blob([value.data],{type})); setImage(url);
    },controller.signal).catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e));});
    return () => { controller.abort(); if(url)URL.revokeObjectURL(url); setImage(null); };
  },[visible,path,sessionId,files,size,labels]);
  return <button ref={anchor} className="bfv-thumbnail" onClick={onOpen} title={error || name}>
    <span className="bfv-thumbnail-image">{image ? <img src={image} alt={name} onError={()=>setError(name)} /> : <span>{size>8*1024*1024 ? labels.tooLarge : error || '▧'}</span>}</span><span className="bfv-thumbnail-name"><FileTypeIcon path={path}/><span className="bfv-entry-name">{name}</span></span>
  </button>;
}
function JsonPreview({ files, sessionId, path, reload, labels }) {
  const [state,setState]=useState({loading:true}),root=useRef(null);
  useEffect(()=>{
    const controller=new AbortController(); setState({loading:true});
    files.readBytes(sessionId,path,{},controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      const value=unwrap(result);
      if(value.data.byteLength>16*1024*1024)throw new Error('JSON exceeds the 16 MiB structured preview limit');
      setState(decodeJson(value.data));
    }).catch(e=>{if(!controller.signal.aborted)setState({failure:errorMessage(e)});});
    return()=>controller.abort();
  },[files,sessionId,path,reload]);
  if(state.loading)return <Message labels={labels}>{labels.loading}</Message>;
  if(state.failure)return <Message error labels={labels}>{state.failure}</Message>;
  if(state.error)return <div className="bfv-json-invalid"><p role="alert">{labels.invalid}: {state.error}</p><pre>{state.text}</pre></div>;
  return <div className="bfv-json" ref={root}><EditorRootContext.Provider value={root}><EditorShell key={`${sessionId}:${path}:${reload}`} value={state.value} rootPageTitle={basename(path)} readOnly enableRawEditor={false} /></EditorRootContext.Provider></div>;
}
function VideoPlayer({ blob, name, visible, onFailure }) {
  const player=useRef(null);
  useLayoutEffect(()=>{
    const node=player.current, url=URL.createObjectURL(blob);
    node.src=url;
    return ()=>{
      node.pause(); node.removeAttribute('src'); node.load();
      URL.revokeObjectURL(url);
    };
  },[blob]);
  // Sidebar tabs stay mounted even when another tab is selected.
  useEffect(()=>{if(!visible)player.current.pause();},[visible]);
  return <video className="bfv-video" ref={player} controls playsInline preload="metadata" aria-label={name}
    onError={onFailure} onLoadedMetadata={event=>{if(!event.currentTarget.videoWidth)onFailure();}}/>;
}
function VideoPreview({ files, sessionId, path, labels, visible }) {
  const [state,setState]=useState({}),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController(), {signal}=controller;
    readVideo(files,sessionId,path,signal,progress=>setState({progress})).then(blob=>{
      if(!signal.aborted)setState({blob});
    }).catch(error=>{
      if(signal.aborted)return;
      setState(error instanceof VideoReadError?{failure:error.message}:{error:errorMessage(error)});
    });
    return ()=>controller.abort();
  },[files,sessionId,path,attempt]);
  if(state.failure||state.error){
    const retry=state.failure==='videoTooLarge'?undefined:()=>{setState({});setAttempt(n=>n+1);};
    return <Message error labels={labels} onRetry={retry}>{state.error||labels[state.failure]}</Message>;
  }
  if(!state.blob)return <Message labels={labels}>{labels.loading}{state.progress!=null&&` ${state.progress}%`}</Message>;
  return <VideoPlayer blob={state.blob} name={basename(path)} visible={visible} onFailure={()=>setState({failure:'videoUnsupported'})}/>;
}
function previewKind(path) {
  if(/\.json$/i.test(path))return 'sje';
  return videoMimeType(path)?'video':'official-fork';
}
function FilePreview({ files, sessionId, path, labels, reload, visible, ...official }) {
  switch(previewKind(path)){
    case 'video': return <VideoPreview files={files} sessionId={sessionId} path={path} labels={labels} visible={visible}/>;
    case 'sje': return <JsonPreview files={files} sessionId={sessionId} path={path} reload={reload} labels={labels}/>;
    default: return <OfficialPreview {...official} labels={labels} reload={reload}/>;
  }
}
function OfficialPreview({ address, renderFactorySlot, labels, reload, navigationParams, onInstance }) {
  const instance=useMemo(()=>createPreviewInstance(address,reload,navigationParams),[address,reload,navigationParams]);
  useEffect(()=>{const detach=onInstance?.(instance);return()=>{detach?.();instance.dispose();};},[instance,onInstance]);
  return <div className="bfv-official" data-better-files-preview="official">{renderFactorySlot(PREVIEW_FACTORY,{usePreviewInfo:instance.usePreviewInfo},{fallback:<Message labels={labels}>{labels.preparing}</Message>})}</div>;
}
function FileWorkspace({ sessionId, visible, cwd, files, renderFactorySlot, locale, viewRequest, completeViewRequest, diagnostics, onOpenContent, bindCommands, explorer, contextMenus, useContextMenu }) {
  const labels=useLabels(locale);
  const { getTriggerProps }=useContextMenu();
  const { IconFolderOpenOutlineRegular }=useContext(FileIconContext);
  const [hasExplorer,setHasExplorer]=useState(false);
  useEffect(()=>{
    if(!isWindowsDirectoryPath(cwd))return;
    let active=true;
    explorer.load().then(available=>{if(active)setHasExplorer(available);});
    return()=>{active=false;};
  },[cwd,explorer]);
  const explorerTrigger=path=>hasExplorer&&isWindowsDirectoryPath(path)
    ?getTriggerProps({kind:EXPLORER_MENU_TARGET,value:{sessionId,path}}):undefined;
  const [layout,setLayout]=useLayoutPreference();
  const [ratio,setRatio]=useState(27);
  const [focus,setFocus]=useState(false);
  const [thumbnailSize,setThumbnailSize]=useState(THUMBNAIL_SIZE.initial);
  const rootPort=useRef(null),galleryPort=useRef(null),previewInstance=useRef(null);
  const attachPreview=useCallback(instance=>{previewInstance.current=instance;return()=>{if(previewInstance.current===instance)previewInstance.current=null;};},[]);
  const [expanded,setExpanded]=useState(()=>new Set([filePathKey(cwd)]));
  const [fileFilter,setFileFilter]=useState('all');
  const [filterPreferences,saveFilterPreferences]=useFilterPreferences();
  const [showFilterSettings,setShowFilterSettings]=useState(false);
  const filterSettingsId=useId();
  const [expansion,setExpansion]=useState(null);
  const expansionJob=useRef(null);
  const cancelExpansion=useCallback(()=>{expansionJob.current?.abort();expansionJob.current=null;setExpansion(null);},[]);
  const [directoryState,setDirectoryState]=useState({levels:{},progress:null});
  const {levels}=directoryState;
  const [folder,setFolder]=useState(cwd);
  const [selected,setSelected]=useState(null);
  const [navigationParams,setNavigationParams]=useState(undefined);
  const [navigationError,setNavigationError]=useState('');
  const handledRequest=useRef(null);
  const [reload,setReload]=useState(0);
  // Preferences configure the existing model below; changing them must not
  // replace its loader or strand already-expanded ancestor directories.
  const directoryLoader=useMemo(()=>createDirectoryModel({root:cwd,files,sessionId,preferences:filterPreferences,onChange:setDirectoryState,onEvent:(event,data)=>diagnostics.record(sessionId,event,data)}),[cwd,files,sessionId,diagnostics]);
  const container=useRef(null);
  const treePort=useRef(null),selectedRow=useRef(null),columnsPort=useRef(null);
  const directoryMatches=directoryLoader.matches(fileFilter);
  const columnPaths=filteredDirectoryChain(directoryChain(cwd,folder),fileFilter,directoryMatches);
  const filtering=fileFilter!=='all';
  const activeFilterScan=filtering?directoryState.progress:null;
  const vertical=layout==='top'||layout==='bottom';
  const reversed=layout==='right'||layout==='bottom';
  const loadDirectory=directoryLoader.load;
  useEffect(()=>{directoryLoader.start();loadDirectory(cwd);return()=>directoryLoader.stop();},[cwd,directoryLoader,loadDirectory]);
  useEffect(()=>()=>{expansionJob.current?.abort();},[directoryLoader]);
  useEffect(()=>{if(vertical||focus)cancelExpansion();},[vertical,focus,cancelExpansion]);
  useEffect(()=>{cancelExpansion();directoryLoader.configure(filterPreferences);},[directoryLoader,filterPreferences,cancelExpansion]);
  useEffect(()=>{directoryLoader.prioritize([folder,...directoryChain(cwd,folder).reverse(),...expanded]);},[directoryLoader,cwd,folder,expanded]);
  // All file types share one scan and index. Only leaving
  // filtered mode cancels it; a completed scan is not walked again on return.
  useEffect(()=>{directoryLoader.setFiltering(filtering);return()=>{directoryLoader.setFiltering(false);};},[directoryLoader,filtering]);
  useEffect(()=>{
    if(!viewRequest||viewRequest===handledRequest.current)return;
    diagnostics.record(sessionId,'workspace-request',{request:viewRequest,focusType:typeof viewRequest.focus});
    if(viewRequest.view!==VIEW_ID){diagnostics.record(sessionId,'request-view-mismatch',{expected:VIEW_ID,actual:viewRequest.view});return;}
    try{
      const target=consumeFileRequest(viewRequest,handledRequest.current,sessionId,cwd);
      if(!target)return;
      handledRequest.current=viewRequest;
      diagnostics.record(sessionId,'request-consumed',{target});
      cancelExpansion();
      // Explicit file-link navigation must not reveal a file behind a stale filter.
      setFileFilter(current=>matchesFileFilter(target.path,current)&&directoryLoader.allows(target.folder)?current:'all');
      setNavigationError('');setNavigationParams(target.params);
      setExpanded(prev=>new Set([...prev,...target.ancestors.map(filePathKey)]));
      for(const ancestor of target.ancestors)loadDirectory(ancestor);
      setFolder(target.folder);setSelected(target.path);setReload(value=>value+1);
    }catch(error){handledRequest.current=viewRequest;diagnostics.record(sessionId,'request-error',{error:errorMessage(error)});setNavigationError(errorMessage(error));}
    completeViewRequest();
  },[viewRequest,completeViewRequest,sessionId,cwd,loadDirectory,directoryLoader,diagnostics,cancelExpansion]);
  useEffect(()=>{diagnostics.record(sessionId,'preview-state',{selected,folder,address:selected?fileAddress(sessionId,selected):null,previewKind:selected?previewKind(selected):null,reload,navigationError,thumbnailSize});},[diagnostics,sessionId,selected,folder,reload,navigationError,thumbnailSize]);
  useEffect(()=>{if(document.activeElement===document.body)rootPort.current?.focus({preventScroll:true});},[selected,folder]);
  useEffect(()=>{
    const row=selectedRow.current;
    const port=vertical?row?.closest('.bfv-column-list'):treePort.current;
    if(!port||!row||focus)return;
    const box=port.getBoundingClientRect(),item=row.getBoundingClientRect();
    if(item.top<box.top)port.scrollTop+=item.top-box.top;
    else if(item.bottom>box.bottom)port.scrollTop+=item.bottom-box.bottom;
  },[selected,levels,layout,focus]);
  useEffect(()=>{
    if(!vertical||focus)return;
    const port=columnsPort.current,last=port?.lastElementChild;if(!last)return;
    const box=port.getBoundingClientRect(),column=last.getBoundingClientRect();
    if(column.right>box.right)port.scrollLeft+=column.right-box.right;
    else if(column.left<box.left)port.scrollLeft+=column.left-box.left;
  },[folder,layout,focus]);
  function openSearchTarget(target){
    cancelExpansion();setFileFilter('all');setFocus(false);
    const location=revealFile(target.path,cwd);
    setExpanded(previous=>new Set([...previous,...location.ancestors.map(filePathKey)]));
    for(const ancestor of location.ancestors)loadDirectory(ancestor);
    if(target.type==='directory')selectFolder(target.path,false);
    else{setFolder(location.folder);selectFile(target.path);setReload(value=>value+1);}
  }
  function selectFile(path){setNavigationError('');setNavigationParams(undefined);setSelected(path);}
  function selectFolder(path,shouldToggle=true){cancelExpansion();setNavigationError('');setNavigationParams(undefined);setFolder(path);setSelected(null);setExpanded(prev=>toggleExpanded(prev,path,shouldToggle?'toggle':'open'));loadDirectory(path);}
  function toggle(path){cancelExpansion();const key=filePathKey(path);if(!expanded.has(key))loadDirectory(path);setExpanded(prev=>toggleExpanded(prev,path));}
  function collapseAll(){cancelExpansion();setExpanded(new Set([filePathKey(cwd)]));}
  async function expandAll(){
    cancelExpansion();const controller=new AbortController();expansionJob.current=controller;
    setExpansion({running:true,visited:0});
    const summary=await expandDirectoryTree({root:cwd,load:directoryLoader.loadBackground,allows:path=>fileFilter==='all'||directoryLoader.allows(path),signal:controller.signal,onBatch:(paths,progress)=>{
      if(controller.signal.aborted)return;
      setExpanded(previous=>new Set([...previous,...paths.map(filePathKey)]));setExpansion({...progress,running:true});
    }});
    if(expansionJob.current!==controller||controller.signal.aborted)return;
    expansionJob.current=null;directoryLoader.flush();setExpansion({...summary,running:false});
  }
  function refresh(){
    cancelExpansion();
    if(fileFilter==='all')for(const p of new Map([cwd,folder,...expanded].map(path=>[filePathKey(path),path])).values())loadDirectory(p,true);
    else{directoryLoader.refresh();if(!directoryChain(cwd,folder).some(path=>sameFilePath(path,folder)))loadDirectory(folder,true);}
    setReload(n=>n+1);
  }
  useEffect(()=>bindCommands?.({refresh}),[bindCommands,refresh]);
  function openContentTab(){
    try{onOpenContent?.(fileAddress(sessionId,selected),navigationParams);setNavigationError('');}
    catch(error){setNavigationError(errorMessage(error));}
  }
  const folderLevel=levels[filePathKey(folder)];
  const images=(fileFilter==='all'||directoryMatches.get(filePathKey(folder))!==false?filterDirectoryEntries(folderLevel?.entries,fileFilter):[]).filter(e=>e.type==='file'&&IMAGE_RE.test(e.name));
  const folderState=galleryState(folderLevel,images.length);
  const imageIndex=images.findIndex(e=>sameFilePath(joinPath(folder,e.name),selected));
  const imageContext=selected?IMAGE_RE.test(selected):folderState==='gallery';
  useEffect(()=>{
    const node=galleryPort.current;
    if(!node||selected||folderState!=='gallery')return;
    const wheel=event=>{
      const target=event.target;
      const editing=!!target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
      const pixels=thumbnailWheelPixels({ctrlKey:event.ctrlKey,altKey:event.altKey,metaKey:event.metaKey,deltaY:event.deltaY,deltaMode:event.deltaMode,cancelable:event.cancelable,defaultPrevented:event.defaultPrevented,editing,inside:node.contains(target)},node.clientHeight);
      if(!pixels)return;
      event.preventDefault();event.stopPropagation();
      setThumbnailSize(size=>resizeThumbnailsByWheel(size,pixels));
      diagnostics.record(sessionId,'image-zoom-wheel',{mode:'thumbnails',pixels});
    };
    node.addEventListener('wheel',wheel,{passive:false});
    return()=>node.removeEventListener('wheel',wheel);
  },[selected,folderState,folder,diagnostics,sessionId]);
  function handleImageZoom(event){
    const target=event.target;
    const editing=!!target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
    const direction=imageZoomKey({key:event.key,code:event.code,ctrlKey:event.ctrlKey,altKey:event.altKey,metaKey:event.metaKey,defaultPrevented:event.defaultPrevented,editing,inside:event.currentTarget.contains(target)},imageContext);
    if(!direction)return;
    event.preventDefault();event.stopPropagation();
    if(selected){
      const command=previewInstance.current?.commands.get(direction>0?IMAGE_ZOOM.in:IMAGE_ZOOM.out);
      command?.();
      diagnostics.record(sessionId,'image-zoom-shortcut',{mode:'image',direction,ready:!!command,scale:previewInstance.current?.commands.get(IMAGE_ZOOM.value)?.()});
    }else{
      setThumbnailSize(size=>resizeThumbnails(size,direction));
      diagnostics.record(sessionId,'image-zoom-shortcut',{mode:'thumbnails',direction});
    }
  }
  function focusImageArea(event){
    if(imageContext&&event.button===0&&!event.target?.closest?.('button,a,input,textarea,select,[contenteditable],[role="textbox"]'))rootPort.current?.focus({preventScroll:true});
  }
  function stepImage(delta){if(!images.length)return;const index=(Math.max(0,imageIndex)+delta+images.length)%images.length;selectFile(joinPath(folder,images[index].name));}
  function renderLevel(path,depth=0){
    const level=levels[filePathKey(path)];
    if(!level||level.status==='loading'&&!level.entries)return <div className="bfv-tree-note">{labels.loading}</div>;
    if(level.status==='failed')return <div className="bfv-tree-note bfv-error"><span>{level.error}</span><button onClick={()=>loadDirectory(path,true)}>{labels.retry}</button></div>;
    const entries=filterDirectoryEntries(level.entries,fileFilter,path,directoryMatches);
    return <>{fileFilter!=='all'&&level.status==='ready'&&!level.truncated&&!entries.length&&<div className="bfv-tree-note" role="status">{labels.noMatches}</div>}{entries.map(entry=>{
      const full=joinPath(path,entry.name),isDir=entry.type==='directory',open=expanded.has(filePathKey(full));
      const current=sameFilePath(selected,full)||!selected&&sameFilePath(folder,full);
      return <div role="listitem" key={full}><div ref={sameFilePath(selected,full)?selectedRow:undefined} className={`bfv-tree-row ${current?'is-current':''}`} style={{paddingLeft:8+depth*14}}>
        {isDir?<button className="bfv-twisty" aria-expanded={open} aria-label={`${open?'▾':'▸'} ${entry.name}`} onClick={()=>toggle(full)}>{open?'▾':'▸'}</button>:<span className="bfv-twisty" aria-hidden="true"/>}
        <button className="bfv-tree-name" {...(isDir?explorerTrigger(full):undefined)} disabled={entry.type==='other'} aria-expanded={isDir?open:undefined} aria-current={current?'true':undefined} title={full} onClick={()=>{if(isDir)selectFolder(full);else{setFolder(path);selectFile(full);}}}><FileTypeIcon path={full} type={entry.type} expanded={open}/><span className="bfv-entry-name">{entry.name}</span></button>
      </div>{isDir&&open&&<div role="list">{renderLevel(full,depth+1)}</div>}</div>;
    })}{level.truncated&&<div className="bfv-tree-note">{labels.truncated}</div>}</>;
  }
  function renderColumns(){
    return <div className="bfv-columns" ref={columnsPort}>
      {columnPaths.map(path=>{
        const level=levels[filePathKey(path)],entries=filterDirectoryEntries(level?.entries,fileFilter,path,directoryMatches);
        return <section className="bfv-column" key={filePathKey(path)} aria-label={path}>
          <button className="bfv-column-heading" {...explorerTrigger(path)} title={`${labels.viewFolder}: ${path}`} aria-label={`${labels.viewFolder}: ${path}`} onClick={()=>selectFolder(path,false)}><FileTypeIcon path={path} type="directory" expanded/><span className="bfv-entry-name">{basename(path)}</span></button>
          <div className="bfv-column-list" role="list">
            {!level||level.status==='loading'&&!level.entries?<div className="bfv-tree-note">{labels.loading}</div>:level.status==='failed'?<div className="bfv-tree-note bfv-error"><span>{level.error}</span><button onClick={()=>loadDirectory(path,true)}>{labels.retry}</button></div>:<>
              {fileFilter!=='all'&&level.status==='ready'&&!level.truncated&&!entries.length&&<div className="bfv-tree-note" role="status">{labels.noMatches}</div>}
              {entries.map(entry=>{
                const full=joinPath(path,entry.name),isDir=entry.type==='directory';
                const open=isDir&&columnPaths.some(part=>sameFilePath(part,full));
                const current=sameFilePath(selected,full)||open;
                return <div className="bfv-column-row" role="listitem" key={entry.name}><button ref={sameFilePath(selected,full)?selectedRow:undefined} className={`bfv-column-entry ${current?'is-current':''}`} {...(isDir?explorerTrigger(full):undefined)} title={full} disabled={entry.type==='other'} aria-expanded={isDir?open:undefined} aria-current={current?'true':undefined} onClick={()=>{if(isDir)selectFolder(full,false);else{setFolder(path);selectFile(full);}}}><FileTypeIcon path={full} type={entry.type} expanded={open}/><span className="bfv-entry-name">{entry.name}</span>{isDir&&<span className="bfv-column-disclosure" aria-hidden="true">›</span>}</button></div>;
              })}
              {level.truncated&&<div className="bfv-tree-note">{labels.truncated}</div>}
            </>}
          </div>
        </section>;
      })}
    </div>;
  }
  function beginResize(e){
    if(e.button!==0)return;e.preventDefault();const handle=e.currentTarget;handle.setPointerCapture(e.pointerId);
    const rect=container.current.getBoundingClientRect();
    const move=event=>{const position=vertical?(event.clientY-rect.top)/rect.height:(event.clientX-rect.left)/rect.width;setRatio(Math.max(15,Math.min(65,(reversed?1-position:position)*100)));};
    const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  }
  const grid=layoutStyle(layout,ratio);
  const treeOrder=reversed?3:1,previewOrder=reversed?1:3;
  return <section ref={rootPort} className="bfv-root" tabIndex={0} onKeyDownCapture={handleImageZoom} onPointerDownCapture={focusImageArea} aria-label={labels.title} data-better-files-view="true">
    <header className="bfv-toolbar" title={selected||folder}>
      {selected&&<button className="bfv-icon-button" onClick={()=>setSelected(null)} title={labels.back} aria-label={labels.back}><Icon name="back"/></button>}
      <button className="bfv-icon-button" onClick={()=>selectFolder(cwd,false)} title={`${labels.root}: ${cwd}`} aria-label={labels.root}><Icon name="home"/></button>
      <button className="bfv-icon-button" onClick={refresh} title={labels.refresh} aria-label={labels.refresh}><Icon name="refresh"/></button>
      {hasExplorer&&isWindowsDirectoryPath(folder)&&<button type="button" className="bfv-icon-button" onClick={()=>explorer.open({sessionId,path:folder}).catch(()=>contextMenus.notify(labels.explorerFailed))} title={`${labels.openExplorer}: ${folder}`} aria-label={labels.openExplorer}><IconFolderOpenOutlineRegular size={18}/></button>}
      {selected&&onOpenContent&&<button className="bfv-icon-button" onClick={openContentTab} title={labels.openTab} aria-label={labels.openTab}><Icon name="open-tab"/></button>}
      {!vertical&&!focus&&<><button className="bfv-icon-button" onClick={expandAll} disabled={expansion?.running} title={labels.expandAll} aria-label={labels.expandAll}><Icon name="expand-all"/></button><button className="bfv-icon-button" onClick={collapseAll} title={labels.collapseAll} aria-label={labels.collapseAll}><Icon name="collapse-all"/></button></>}
      <label className="bfv-filter-picker"><Icon name="filter" size={16}/><select className="bfv-filter-select" aria-label={labels.filter} title={labels.filter} value={fileFilter} onChange={e=>{cancelExpansion();setFileFilter(e.target.value);}}>{FILE_FILTERS.map(value=><option key={value} value={value}>{value==='json'?labels.jsonFilter:labels[value]}</option>)}</select></label>
      <button className="bfv-icon-button" aria-label={labels.exclusions} title={labels.exclusions} aria-expanded={showFilterSettings} aria-controls={filterSettingsId} onClick={()=>setShowFilterSettings(value=>!value)}><Icon name="filter-settings"/></button>
      <PathSearch cwd={cwd} sessionId={sessionId} files={files} preferences={filterPreferences} labels={labels} onOpen={openSearchTarget}/>
      {selected&&IMAGE_RE.test(selected)&&imageIndex>=0&&<><button className="bfv-icon-button" onClick={()=>stepImage(-1)} title={labels.previous} aria-label={labels.previous}><Icon name="previous"/></button><span className="bfv-image-count">{imageIndex+1}/{images.length}</span><button className="bfv-icon-button" onClick={()=>stepImage(1)} title={labels.next} aria-label={labels.next}><Icon name="next"/></button></>}
      <label className="bfv-layout-picker" title={`${labels.layout}: ${labels[layout]}`}><Icon name="layout" layout={layout}/><select className="bfv-layout-select" aria-label={labels.layout} title={`${labels.layout}: ${labels[layout]}`} value={layout} onChange={e=>setLayout(e.target.value)}>{['left','right','top','bottom'].map(x=><option key={x} value={x}>{labels[x]}</option>)}</select></label>
      <button className="bfv-icon-button bfv-folder-toggle" aria-pressed={!focus} title={focus?labels.split:labels.focus} aria-label={labels.folder} onClick={()=>setFocus(v=>!v)}><Icon name="folder"/></button>
    </header>
    {showFilterSettings&&<FilterSettings id={filterSettingsId} preferences={filterPreferences} onApply={saveFilterPreferences} onClose={()=>setShowFilterSettings(false)} labels={labels}/>}
    {expansion&&(expansion.running||expansion.failed>0||expansion.truncated>0)&&<div className="bfv-expansion-status" role="status">{expansion.running?`${labels.expanding} ${expansion.visited}`:labels.expandIncomplete}</div>}
    {activeFilterScan&&(activeFilterScan.running||activeFilterScan.failed>0||activeFilterScan.truncated>0)&&<div className="bfv-expansion-status" role="status">{activeFilterScan.running?`${labels.filtering} ${activeFilterScan.visited}`:labels.filterIncomplete}</div>}
    {navigationError&&<div className="bfv-navigation-error" role="alert">{navigationError}</div>}
    <div className={`bfv-panes ${vertical?'is-vertical':''} ${focus?'is-focused':''}`} ref={container} style={focus?{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gridTemplateRows:'minmax(0,1fr)'}:grid}>
      <aside ref={treePort} className={`bfv-tree ${vertical?'bfv-browser':''}`} hidden={focus} style={{order:treeOrder}} aria-label={vertical?labels.columns:labels.tree}>
        {vertical?renderColumns():<div role="list">{renderLevel(cwd)}</div>}
      </aside>
      {!focus&&<div className="bfv-separator" style={{order:2}} role="separator" tabIndex={0} aria-label={labels.resize} aria-orientation={vertical?'horizontal':'vertical'} aria-valuemin={15} aria-valuemax={65} aria-valuenow={Math.round(ratio)} onPointerDown={beginResize} onKeyDown={e=>{if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();setRatio(r=>e.key==='Home'?15:e.key==='End'?65:Math.max(15,Math.min(65,r+(['ArrowLeft','ArrowUp'].includes(e.key)?-3:3)*(reversed?-1:1))));}}} />}
      <main className="bfv-preview" style={{order:focus?1:previewOrder}}>
        {!selected?<div className="bfv-folder" ref={galleryPort}>
          {folderState==='error'?<Message error labels={labels} onRetry={()=>loadDirectory(folder,true)}>{folderLevel.error}</Message>:folderState==='loading'?<Message labels={labels}>{labels.loading}</Message>:folderState==='gallery'?<><div className="bfv-gallery-title">{labels.images} · {images.length} {labels.count}</div><div className="bfv-gallery" style={thumbnailStyle(thumbnailSize)}>{images.map(e=><Thumbnail key={joinPath(folder,e.name)} path={joinPath(folder,e.name)} name={e.name} size={e.size} sessionId={sessionId} files={files} labels={labels} onOpen={()=>selectFile(joinPath(folder,e.name))}/>)}</div></>:null}
        </div>
        :<FilePreview key={`${selected}:${reload}`} files={files} sessionId={sessionId} path={selected} visible={visible}
          address={fileAddress(sessionId,selected)} renderFactorySlot={renderFactorySlot} labels={labels} reload={reload} navigationParams={navigationParams} onInstance={attachPreview}/>}
      </main>
    </div>
  </section>;
}
export function createApplication(forkApply, styleText, collectNativeFileLinks, officialIcons) {
  return { inject:['slots','locale','remote','remote:workspaceFiles','resources','config','configForms','fileDrag','contextMenus','sidebarRight','sidebarRightTabs'], apply(ctx){
    const diagnostics=createDiagnostics({workspaceFilesHandleStable:ctx.remote.workspaceFiles===ctx.remote.workspaceFiles,navigation:'official-sidebar',singletonBrowser:true,fileEntryProbe:1,get presentation(){return sidebarPresentation(ctx.sidebarRight);},get currentSidebarTabs(){const surface=ctx.sidebarRight,registry=ctx.sidebarRightTabs,id=surface.mounted.getSnapshot(),active=surface.active()?.id;return surface.openTabs.getSnapshot().filter(tab=>tab.sessionId===id).slice(-10).map(tab=>({id:tab.tabId,kind:tab.kind,address:tab.contentId,active:tab.tabId===active,defaultKind:sidebarFile(tab.contentId)||tab.contentId.startsWith('dsh-resource://changes-review/')?registry.claim(tab.contentId).kind:null}));},get registrations(){const registry=ctx.sidebarRightTabs,surface=ctx.sidebarRight,id=surface.mounted.getSnapshot();return {browser:registry.get('files')?.id,defaultFileKind:id?registry.claim(fileAddress(id,'README.md')).kind:null,content:registry.get('better-files-content')?.id,changes:registry.claim(`dsh-resource://changes-review/session/${encodeURIComponent(id||'unmounted')}/1/1`).kind};},get focused(){return document.hasFocus();},get visibility(){return document.visibilityState;}});
    registerDiagnostics(ctx,diagnostics);
    const contextMenus=ctx.contextMenus;
    const location=path=>{
      if(typeof path!=='string'||!isAbsoluteWorkspacePath(path))throw new Error('An absolute workspace path is required');
      return {path};
    };
    const localFiles=createWorkspaceFiles(()=>ctx.remote.workspaceFiles);
    const files=Object.freeze({
      list:(sessionId,path,signal)=>localFiles.list(sessionId,location(path),signal),
      readBytes:async(sessionId,path,options,signal)=>localFiles.readBytes(sessionId,location(path),options,signal),
    });
    const explorer=createDirectoryExplorer({listDirectory:files.list});
    ctx.effect(()=>contextMenus.register(explorerMenu(explorer,()=>labelsFor(ctx.locale.getLocale().active))));
    const sidebar=ctx.sidebarRight,coordinator=createSidebarCoordinator(sidebar);
    ctx.effect(()=>{const unsubscribe=sidebar.openTabs.subscribe(()=>coordinator.prune());return()=>{unsubscribe();coordinator.dispose();};});
    forkApply(ctx);
    ctx.effect(()=>{const style=document.createElement('style');style.dataset.plugin='dsh-better-file-viewer';style.textContent=styleText;document.head.append(style);return()=>style.remove();});
    ctx.effect(()=>ctx.locale.register('betterFiles', {zh:{title:'文件',description:copy.zh.sidebarDescription},en:{title:'Files',description:copy.en.sidebarDescription}}));
    const t=ctx.locale.bind('betterFiles');
    const openContent=(address,params)=>coordinator.openContent(address,params);
    // The integrated browser is available only through the sidebar.
    function FilesSurface(props){
      const cwd=props.useSessions(s=>listedWorkingDirectory(s,props.sessionId));
      const labels=useLabels(ctx.locale),request=props.viewRequest;
      useEffect(()=>{diagnostics.record(props.sessionId,'view-mounted',{mounted:true,cwd,surface:'sidebar'});return()=>diagnostics.record(props.sessionId,'view-unmounted',{mounted:false,surface:'sidebar'});},[props.sessionId,cwd]);
      return <FileIconContext.Provider value={officialIcons}><div className="bfv-sidebar" data-better-files-build={DIAGNOSTIC_BUILD} data-better-files-session={props.sessionId} data-better-files-surface="sidebar">
        {cwd ? <FileWorkspace key={`${props.sessionId}:${cwd}`} sessionId={props.sessionId} cwd={cwd} visible={props.visible} files={files} renderFactorySlot={props.renderFactorySlot} locale={ctx.locale} viewRequest={request} completeViewRequest={props.completeViewRequest} diagnostics={diagnostics} onOpenContent={openContent} bindCommands={props.bindCommands} explorer={explorer} contextMenus={contextMenus} useContextMenu={props.useContextMenu}/> : <Message labels={labels}>{labels.noCwd}</Message>}
      </div></FileIconContext.Provider>;
    }
    function SidebarBrowser(props){
      const {tab,panel}=props.useTabInfo();
      const source=useMemo(()=>coordinator.source(props.sessionId,tab.id),[props.sessionId,tab.id]);
      const request=useSyncExternalStore(source.subscribe,source.getSnapshot,source.getSnapshot);
      const inventory=useSyncExternalStore(sidebar.openTabs.subscribe,sidebar.openTabs.getSnapshot,sidebar.openTabs.getSnapshot);
      const [workspaceSession,setWorkspaceSession]=useState(props.sessionId),[failure,setFailure]=useState('');
      const sessionId=request?.sourceSession||workspaceSession;
      useLayoutEffect(()=>{if(request?.sourceSession)setWorkspaceSession(request.sourceSession);},[request]);
      useLayoutEffect(()=>coordinator.bind(props.sessionId,tab.id,panel),[props.sessionId,tab.id,panel.id,panel.isFloating]);
      useLayoutEffect(()=>{try{coordinator.collapseDuplicate(props.sessionId,tab);}catch(error){setFailure(errorMessage(error));}},[props.sessionId,tab.id,tab.visible,inventory]);
      const complete=useCallback(()=>coordinator.acknowledge(props.sessionId,tab.id,request),[props.sessionId,tab.id,request]);
      useEffect(()=>{diagnostics.record(props.sessionId,'sidebar-browser',{sidebarTabId:tab.id,sidebarBrowser:true,sidebarRequest:request?.focus||null});},[props.sessionId,tab.id,request]);
      return <>{failure&&<div className="bfv-navigation-error" role="alert">{failure}</div>}<FilesSurface {...props} sessionId={sessionId} visible={tab.visible} surface="sidebar" viewRequest={request} completeViewRequest={complete} bindCommands={tab.actions.bindCommands}/></>;
    }
    function SidebarRoute(props){
      const {tab}=props.useTabInfo(),labels=useLabels(ctx.locale),[failure,setFailure]=useState(''),[attempt,setAttempt]=useState(0);
      const request=useMemo(()=>sidebarViewRequest(tab.contentId,tab.navigation),[tab.contentId,tab.navigation.revision,tab.navigation.params]);
      useLayoutEffect(()=>{
        try{if(!request)throw new Error('Invalid Session file address');if(coordinator.handoff(props.sessionId,tab,request))diagnostics.record(props.sessionId,'sidebar-handoff',{sidebarAddress:tab.contentId,sidebarLine:tab.navigation.params?.line||null});}
        catch(error){setFailure(errorMessage(error));diagnostics.record(props.sessionId,'sidebar-handoff-error',{sidebarError:errorMessage(error)});}
      },[props.sessionId,tab.id,tab.visible,tab.contentId,tab.navigation.revision,request,attempt]);
      return <Message labels={labels} error={!!failure} onRetry={failure?()=>{setFailure('');setAttempt(value=>value+1);}:undefined}>{failure||labels.openingBrowser}</Message>;
    }
    function SidebarContent(props){
      const {tab}=props.useTabInfo(),labels=useLabels(ctx.locale),file=sidebarFile(tab.contentId);
      const [reload,setReload]=useState(0);
      const refresh=useCallback(()=>setReload(value=>value+1),[]);
      useEffect(()=>tab.actions.bindCommands({refresh}),[tab.actions,refresh]);
      useEffect(()=>{diagnostics.record(props.sessionId,'sidebar-content',{contentTabId:tab.id,contentAddress:tab.contentId,contentOnly:true});},[props.sessionId,tab.id,tab.contentId]);
      if(!file)return <Message labels={labels} error>{labels.unavailable}</Message>;
      return <FileIconContext.Provider value={officialIcons}><section className="bfv-root bfv-content" aria-label={basename(file.path)} data-better-files-build={DIAGNOSTIC_BUILD} data-better-files-content={tab.contentId}>
        <header className="bfv-content-toolbar"><span className="bfv-entry-name" title={file.path}><FileTypeIcon path={file.path}/> {basename(file.path)}</span><button className="bfv-icon-button" onClick={refresh} title={labels.refresh} aria-label={labels.refresh}><Icon name="refresh"/></button></header>
        <FilePreview key={`${tab.contentId}:${tab.navigation.revision}:${reload}`} files={files} sessionId={file.sessionId} path={file.path} visible={tab.visible}
          address={tab.contentId} renderFactorySlot={props.renderFactorySlot} labels={labels} reload={`${tab.navigation.revision}:${reload}`} navigationParams={tab.navigation.params}/>
      </section></FileIconContext.Provider>;
    }
    function SidebarTitle(props){
      const {tab}=props.useTabInfo(),file=sidebarFile(tab.contentId),title=file?basename(file.path):t('title');
      return <FileIconContext.Provider value={officialIcons}><span className="bfv-tab-title" title={file?.path||'Better file viewer'}><FileTypeIcon path={file?.path||''} type={file?'file':'directory'}/><span>{title}</span></span></FileIconContext.Provider>;
    }
    function GuideIcon(){return <Icon name="folder" size={28}/>;}
    registerSidebar(ctx,{Browser:SidebarBrowser,Route:SidebarRoute,Content:SidebarContent,Title:SidebarTitle,icon:GuideIcon,title:()=>t('title'),description:()=>t('description')});
  }};
}
