import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDirectoryExplorer, explorerMenu, EXPLORER_MENU_TARGET, isWindowsDirectoryPath } from '../src/directory-explorer.mjs';

const folder = { sessionId: 'src-session', path: 'G:\\Projects/带 空格 & #1' };
function fixture({ apps = ['explorer'], listing = { ok: true }, launch = { ok: true } } = {}) {
  const calls = [];
  const explorer = createDirectoryExplorer({
    async listDirectory(...args) { calls.push(['list', ...args]); return listing; },
    async fetcher(route, init) {
      calls.push([route, init]);
      if (route === 'open-in-app/apps') return { ok: true, json: async () => ({ apps }) };
      if (launch instanceof Error) throw launch;
      return launch;
    },
  });
  return { explorer, calls };
}

test('host catalog is cached and only Explorer enables the control', async () => {
  const { explorer, calls } = fixture();
  assert.deepEqual(await Promise.all([explorer.load(), explorer.load()]), [true, true]);
  assert.deepEqual(calls, [['open-in-app/apps', { headers: { accept: 'application/json' } }]]);
  const missing = fixture({ apps: ['finder', 'filemanager'] });
  assert.equal(await missing.explorer.load(), false);
  await assert.rejects(missing.explorer.open(folder), /unavailable/);
  assert.equal(missing.calls.length, 1);
  for (const fetcher of [async () => ({ ok: false }), async () => { throw Error('offline'); },
    async () => ({ ok: true, json: async () => { throw Error('not JSON'); } })]) {
    assert.equal(await createDirectoryExplorer({ fetcher }).load(), false);
  }
});

test('validates the captured directory through its own session before launching', async () => {
  const { explorer, calls } = fixture();
  await explorer.open(folder);
  await explorer.open({ ...folder, path: 'G:/' });
  assert.deepEqual(calls.map(([route]) => route), ['open-in-app/apps', 'list', 'open-in-app/open', 'list', 'open-in-app/open']);
  assert.deepEqual(calls[1], ['list', folder.sessionId, folder.path]);
  assert.equal(calls[2][1].method, 'POST');
  assert.equal(calls[2][1].headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[2][1].body), { app: 'explorer', path: 'G:\\Projects\\带 空格 & #1' });
  assert.deepEqual(JSON.parse(calls[4][1].body), { app: 'explorer', path: 'G:\\' });
});

test('non-Windows paths and workspace refusals never launch Explorer', async () => {
  for (const path of ['G:/', 'G:\\工作 区', '\\\\server\\share\\folder', '//server/share']) assert.ok(isWindowsDirectoryPath(path), path);
  for (const path of ['/home/test', 'G:folder', 'folder', 'file:///G:/a', 'G:\\with\u0000nul', '\\\\?\\G:\\temp']) {
    assert.equal(isWindowsDirectoryPath(path), false, path);
    const { explorer, calls } = fixture();
    await assert.rejects(explorer.open({ ...folder, path }), /unavailable/);
    assert.deepEqual(calls, []);
  }
  const denied = fixture({ listing: { ok: false, error: { code: 'forbidden' } } });
  await assert.rejects(denied.explorer.open(folder), /Directory unavailable/);
  assert.deepEqual(denied.calls.map(([route]) => route), ['open-in-app/apps', 'list']);
});

test('the context menu uses the clicked target and reports native launch errors', async () => {
  for (const launch of [{ ok: false }, new Error('disconnected')]) {
    const { explorer, calls } = fixture({ launch });
    const menu = explorerMenu(explorer, () => ({ openExplorer: 'Open in File Explorer', explorerFailed: 'Try again' }));
    assert.equal(menu.target, EXPLORER_MENU_TARGET);
    const [item] = menu.resolve(folder);
    assert.equal(item.label, 'Open in File Explorer');
    assert.equal(item.failureLabel, 'Try again');
    assert.deepEqual(item.icon, { key: 'open-in-app.reveal' });
    assert.deepEqual(calls, []);
    await assert.rejects(item.run, /Explorer launch failed|disconnected/);
    assert.deepEqual(calls[1], ['list', folder.sessionId, folder.path]);
  }
});

test('only folder rows get the scoped menu, and toolbar action uses current folder', async () => {
  const source = await readFile(new URL('../src/client.jsx', import.meta.url), 'utf8');
  assert.match(source, /hasExplorer&&isWindowsDirectoryPath\(path\)\s*\?getTriggerProps\(\{kind:EXPLORER_MENU_TARGET,value:\{sessionId,path\}\}\)/);
  for (const name of ['bfv-tree-name', 'bfv-column-entry']) {
    const line = source.split('\n').find(line => line.includes('className=') && line.includes(name));
    assert.ok(line.includes('{...(isDir?explorerTrigger(full):undefined)}'), name);
  }
  assert.match(source, /className="bfv-column-heading" \{\.\.\.explorerTrigger\(path\)\}/);
  assert.match(source, /hasExplorer&&isWindowsDirectoryPath\(folder\)[^\n]*explorer\.open\(\{sessionId,path:folder\}\)\.catch\(\(\)=>contextMenus\.notify\(labels.explorerFailed\)\)[^\n]*aria-label=\{labels.openExplorer\}><IconFolderOpenOutlineRegular size=\{18\}/);
});
