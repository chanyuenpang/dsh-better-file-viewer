import { parseFileAddress } from '@deepseek-ai/dsh-util-workspace-path';
import { basename, VIEW_ID } from './core.mjs';
import { filePathKey } from './navigation.mjs';
export const SIDEBAR_ID = 'dsh-better-file-viewer/sidebar';
export const SIDEBAR_KIND = 'files';
export const ROUTE_KIND = 'better-files-route';
export const CONTENT_KIND = 'better-files-content';
export const ROUTE_ID = SIDEBAR_ID + '/route';
export const CONTENT_ID = SIDEBAR_ID + '/content';
export const SIDEBAR_BODY = 'sidebar.right.pane.tab';
export const SIDEBAR_TITLE = 'sidebar.right.pane.tab.title';
export function sidebarFile(address) {
  if (typeof address !== 'string') return null;
  const file = parseFileAddress(address);
  // Never reinterpret a remote host's path on the local filesystem. Leave it to DSH.
  return file?.scope === 'session' && file.hostId === undefined && file.path && !/[\u0000-\u001f]/.test(file.path) ? file : null;
}
export function sidebarDefinitions(title, description, icon) {
  const fileTitle = address => { const file = sidebarFile(address); return file ? basename(file.path) : title(); };
  return [
    { id: SIDEBAR_ID, kind: SIDEBAR_KIND, priority: 'extension', keepMounted: true, title,
      guide: [{ id: 'workspace', commandId: 'workspace.files', order: 10, title, description, icon }] },
    // RC5 routes use URI globs; canOpen still restricts them to Session files.
    // File requests are short-lived carriers, never one permanent browser per file.
    { id: ROUTE_ID, kind: ROUTE_KIND, priority: 'extension',
      patterns: ['dsh-resource://file/**'], canOpen: address => sidebarFile(address) !== null, title: fileTitle },
    // No patterns: only our explicit icon action opts into a content-only tab.
    { id: CONTENT_ID, kind: CONTENT_KIND, priority: 'extension', keepMounted: true,
      canOpen: address => sidebarFile(address) !== null, title: fileTitle },
  ];
}
export function sidebarViewRequest(address, navigation) {
  const file = sidebarFile(address);
  if (!file) return undefined;
  const line = navigation?.params?.line;
  return { view: VIEW_ID, sourceSession: file.sessionId, focus: JSON.stringify({ sessionId: file.sessionId, address,
    ...(Number.isSafeInteger(line) && line > 0 ? { line } : {}) }) };
}
// Ephemeral delivery only. Sidebar membership, layout and selection remain Host-owned.
export function createSidebarCoordinator(sidebar) {
  const sources = new Map(), locations = new Map();
  const keyOf = (sessionId, tabId) => JSON.stringify([sessionId, tabId]);
  const records = sessionId => sidebar.openTabs.getSnapshot().filter(tab => tab.sessionId === sessionId);
  function source(sessionId, tabId) {
    const key = keyOf(sessionId, tabId);
    if (!sources.has(key)) {
      let value;
      const listeners = new Set();
      sources.set(key, { getSnapshot: () => value, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
        set(next) { if (next === value) return; value = next; for (const fn of [...listeners]) fn(); } });
    }
    return sources.get(key);
  }
  function send(sessionId, tabId, request) { source(sessionId, tabId).set(request); }
  function focus(sessionId, tabId) {
    if (sidebar.mounted.getSnapshot() !== sessionId) throw new Error('File browser Session is not on screen');
    sidebar.focus(tabId);
    if (!sidebar.isExpanded() && locations.get(keyOf(sessionId, tabId))?.isFloating !== true) sidebar.toggleExpanded();
  }
  function primary(sessionId) { return records(sessionId).find(tab => tab.kind === SIDEBAR_KIND); }
  return {
    source, send,
    acknowledge(sessionId, tabId, request) { const target = source(sessionId, tabId); if (target.getSnapshot() === request) target.set(undefined); },
    bind(sessionId, tabId, panel) {
      const key = keyOf(sessionId, tabId), location = { isFloating: panel.isFloating };
      locations.set(key, location);
      return () => { if (locations.get(key) === location) locations.delete(key); };
    },
    // Only visible foreground carriers may move focus or close themselves.
    handoff(sessionId, tab, request) {
      if (!request || !tab.visible || tab.signal.aborted || sidebar.mounted.getSnapshot() !== sessionId) return false;
      let target = primary(sessionId);
      if (!target) {
        tab.actions.openTab(SIDEBAR_KIND, { replaceTab: true });
        target = primary(sessionId);
        if (!target) throw new Error('File browser did not open');
        send(sessionId, target.tabId, request);
      } else {
        const destination=source(sessionId,target.tabId),previous=destination.getSnapshot();
        send(sessionId, target.tabId, request);
        try { focus(sessionId, target.tabId); }
        catch(error) { if(destination.getSnapshot()===request)destination.set(previous); throw error; }
      }
      // A reveal keeps the replaced carrier open; explicit close removes it too.
      // A failed open/focus throws above and leaves the carrier available for Retry.
      if (!tab.signal.aborted) tab.actions.close();
      return true;
    },
    collapseDuplicate(sessionId, tab) {
      const target = primary(sessionId);
      if (!target || target.tabId === tab.id || !tab.visible || tab.signal.aborted || sidebar.mounted.getSnapshot() !== sessionId) return false;
      const request = source(sessionId, tab.id).getSnapshot();
      if (request) send(sessionId, target.tabId, request);
      focus(sessionId, target.tabId);
      tab.actions.close();
      return true;
    },
    openContent(address, params) {
      const file=sidebarFile(address);
      if (!file) throw new Error('Invalid Session file address');
      const key=filePathKey(file.path),existing=records(sidebar.mounted.getSnapshot()).find(tab=>{
        if(tab.kind!==CONTENT_KIND)return false;
        const other=sidebarFile(tab.contentId);
        return other?.sessionId===file.sessionId&&filePathKey(other.path)===key;
      });
      // Keep the first spelling so the official (kind,contentId) reveal stays exact.
      sidebar.openResource(existing?.contentId||address, { kind: CONTENT_KIND, params, revealIfOpened: true });
    },
    prune() {
      const live = new Set(sidebar.openTabs.getSnapshot().map(tab => keyOf(tab.sessionId, tab.tabId)));
      for (const key of sources.keys()) if (!live.has(key)) sources.delete(key);
      for (const key of locations.keys()) if (!live.has(key)) locations.delete(key);
    },
    dispose() { sources.clear(); locations.clear(); },
  };
}
export function registerSidebar(ctx, { Browser, Route, Content, Title, icon, title, description }) {
  // Transactional effects: publish types after cells, withdraw types before cells.
  ctx.effect(() => ctx.slots.inject(SIDEBAR_BODY, function* () {
    for (const [id, Body] of [[SIDEBAR_ID, Browser], [ROUTE_ID, Route], [CONTENT_ID, Content]]) {
      yield ctx.slots.register({ name: SIDEBAR_BODY, key: id }, Body);
    }
    yield ctx.slots.inject(SIDEBAR_TITLE, function* () {
      for (const id of [SIDEBAR_ID, ROUTE_ID, CONTENT_ID]) yield ctx.slots.register({ name: SIDEBAR_TITLE, key: id }, Title);
    });
    for (const definition of sidebarDefinitions(title, description, icon)) yield ctx.sidebarRightTabs.register(definition);
  }), 'better-files: official integrated sidebar browser and opt-in content tabs');
}
