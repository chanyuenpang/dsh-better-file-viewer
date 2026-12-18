// Match DSH's document-relative open-in-app routes. A prefixed Web deployment
// must not send either request to the origin root.
const APPS_ROUTE = 'open-in-app/apps';
const OPEN_ROUTE = 'open-in-app/open';
export const EXPLORER_MENU_TARGET = 'better-files-directory';

export function isWindowsDirectoryPath(path) {
  return typeof path === 'string' && !/[\u0000-\u001f"<>|?*]/.test(path)
    && /^(?:[a-z]:[\\/]|[\\/]{2}[^\\/:]+[\\/][^\\/:]+(?:[\\/]|$))/i.test(path);
}

export function createDirectoryExplorer({ listDirectory, fetcher = (...args) => fetch(...args) }) {
  let availability;
  function load() {
    return availability ??= (async () => {
      try {
        const response = await fetcher(APPS_ROUTE, { headers: { accept: 'application/json' } });
        if (!response.ok) return false;
        const { apps } = await response.json();
        return Array.isArray(apps) && apps.includes('explorer');
      } catch {
        return false;
      }
    })();
  }
  async function open({ sessionId, path }) {
    if (!isWindowsDirectoryPath(path) || !await load()) throw new Error('Explorer unavailable');
    // workspaceFiles.stat only accepts regular files. list checks that the
    // captured directory is within this Session's authorized workspace.
    const result = await listDirectory(sessionId, path);
    if (!result?.ok) throw new Error('Directory unavailable');
    const response = await fetcher(OPEN_ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app: 'explorer', path: path.replaceAll('/', '\\') }),
    });
    if (!response.ok) throw new Error('Explorer launch failed');
  }
  return { load, open };
}

export function explorerMenu(explorer, getLabels) {
  return {
    id: 'better-files.explorer', target: EXPLORER_MENU_TARGET, order: 100,
    resolve(target) {
      const { openExplorer, explorerFailed } = getLabels();
      return [{ id: 'open', icon: { key: 'open-in-app.reveal' }, label: openExplorer, failureLabel: explorerFailed, run: () => explorer.open(target) }];
    },
  };
}
