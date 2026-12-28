import test from 'node:test';
import {canonicalUpstream} from '../scripts/upstream-source.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { adaptPreview, factoryBody, UPSTREAM } from '../scripts/fork-preview.mjs';
import { previewStylesheets } from '../scripts/preview-styles.mjs';
const root=new URL('../',import.meta.url);
const raw=canonicalUpstream(await readFile(new URL('vendor/dsh/dsh-client-ui-sidebar-documentpreview/package/lib/client.js',root),'utf8'));
test('fork is an isolated Factory and never registers or controls sidebar types',()=>{
  const fork=adaptPreview(raw);
  assert.match(fork,/name: "betterFiles\.preview"/);
  assert.match(fork,/scope: "session"/);
  assert.match(fork,/hooks:\s*\{\s*previewInfo: previewInfoFactory\s*\}/);
  assert.match(fork,/betterFilesPreviews: \{\s*getSnapshot: previews\.getSnapshot,\s*subscribe: previews\.subscribe\s*\}/);
  // Synced configuration arrives as refs with get/subscribe; the fork reads
  // the official activation's refs and otherwise falls back to safe defaults.
  assert.match(fork,/resolveConfigByPackage\?\.\(/);
  assert.match(fork,/office: linked\?\.office \?\? fallback\(void 0\)/);
  assert.match(fork,/excel: linked\?\.excel \?\? fallback\(void 0\)/);
  assert.doesNotMatch(fork,/config\.newFilePreview/);
  assert.doesNotMatch(fork,/newFilePreview: _deepseek_ai_dsh_client_store\.createSnapshotStore/);
  // 0.3.0 upstream asks the official sidebar registry for the files page; the fork reports its own registration.
  assert.match(fork,/directoryPreviews: \{\s*getSnapshot: \(\) => true,\s*subscribe: \(\) => \(\) => \{\}\s*\}/);
  assert.doesNotMatch(fork,/ctx\.sidebarRightTabs\.get\(/);
  assert.match(fork,/useBetterFilesPreviews/);
  assert.match(fork,/betterFiles\.document\.office\.pdf/);
  assert.doesNotMatch(fork,/ctx\.sidebarRight|name: "sidebar\.|ctx\.documentPreviews/);
  assert.doesNotMatch(fork,/provide\("documentPreviews"/);
  assert.doesNotMatch(fork,/useTabInfo/);
  // 0.4 upstream removed the optional source-preview chunk and its shared General
  // Settings row together; neither upstream nor the fork may still register it.
  assert.doesNotMatch(raw,/settings\.general\.group\.display\.item/);
  assert.doesNotMatch(raw,/"ui-sidebar-documentpreview: new file preview setting"/);
  assert.doesNotMatch(raw,/newFilePreview/);
  assert.doesNotMatch(fork,/settings\.general\.group\.display\.item/);
  assert.doesNotMatch(fork,/new-file-preview/);
  const namespaces=[...raw.matchAll(/(?:locale\.(?:register|bind)\(|const NS(?:\$\d+)? = )"([^"]+)"/g)].map(m=>m[1]);
  for(const namespace of new Set(namespaces))assert.ok(fork.includes(`"betterFiles.${namespace}"`),`locale namespace ${namespace} must be isolated`);
  assert.doesNotThrow(()=>new vm.Script(`(function(require){${factoryBody(fork)}})`));
});
test('upstream adapter fails closed when its pinned registration anchor changes',()=>{
  assert.throws(()=>adaptPreview(raw.replace('ctx.sidebarRightTabs.register(textDefinition())','ctx.changed.register(textDefinition())')),/Upstream anchor changed/);
  assert.throws(()=>adaptPreview(raw.replace('const inject = ["slots", "locale", "sidebarRightTabs", ','const inject = ["slots", "locale", "changed", ')),/Upstream anchor changed/);
  assert.throws(()=>adaptPreview(raw.replace('const base = pinchZoomRef.current ?? zoomRef.current;','changedWheel();')),/Upstream anchor changed/);
});
test('browser entry only registers one independent module and keeps React external',async()=>{
  const source=await readFile(new URL('client.js',root),'utf8');const modules=[];
  vm.runInNewContext(source,{window:{__ModuleLoader__:{load:r=>modules.push(r)}}});
  assert.deepEqual(modules.map(m=>m.id),['dsh-better-file-viewer']);
  assert.equal(typeof modules[0].factory,'function');
  assert.doesNotMatch(source,/require\(["']@deepseek-ai\/dsh-client-/);
  assert.match(source,/ctx\.sidebarRightTabs\.register\(/);
  assert.doesNotMatch(source.replaceAll('ctx.sidebarRightTabs.register(', 'officialTypeRegistration('),/ctx\.sidebarRight(?:Tabs)?\./);
  assert.doesNotMatch(source,/ctx\.sidebarRight(?:Tabs)?\s*=/);
  assert.match(source,/require\("react"\)/);
});
test('application and shipped bundle provide sidebar entries without registering a Conversation View',async()=>{
  const source=await readFile(new URL('src/client.jsx',root),'utf8');
  const shipped=await readFile(new URL('client.js',root),'utf8');
  for(const text of [source,shipped])assert.doesNotMatch(text,/conversation\.view|better-files-error:/);
  assert.match(source,/registerSidebar\(ctx,\{Browser:SidebarBrowser,Route:SidebarRoute,Content:SidebarContent/);
  assert.match(shipped,/ctx\.sidebarRightTabs\.register\(/);
});
test('initialization failure reports its error without adding a fallback Conversation entry',async()=>{
  const source=await readFile(new URL('client.js',root),'utf8'),modules=[],errors=[],slots=[];
  vm.runInNewContext(source,{window:{__ModuleLoader__:{load:r=>modules.push(r)}},console:{error:(...args)=>errors.push(args)}});
  // Missing browser DOM or dependency exercises the generated factory's catch.
  const plugin=modules[0].factory(()=>{throw new Error('missing dependency');});
  assert.equal(plugin.inject.length,0);
  assert.doesNotThrow(()=>plugin.apply({slots:{inject:name=>slots.push(name),register:options=>slots.push(options.name)}}));
  assert.deepEqual(slots,[]);assert.equal(errors.length,1);
  assert.equal(errors[0][0],'[better-files] initialization failed');
});
test('lazy format chunks are self contained and namespaced',async()=>{
  const entry=await readFile(new URL('client.js',root),'utf8');
  const chunks=new Set([...entry.matchAll(/require\.async\("\.\/(client\.[\w.-]+\.js)"\)/g)].map(match=>match[1]));
  assert.deepEqual(chunks,new Set(['client.frontmatter-fields.js','client.pdf.js','client.excel.js']));
  for(const name of chunks){
    const source=await readFile(new URL(name,root),'utf8');const modules=[];
    vm.runInNewContext(source,{window:{__ModuleLoader__:{load:r=>modules.push(r)}}});
    assert.equal(modules[0].id,'dsh-better-file-viewer');assert.equal(modules[0].chunk,name);
    assert.doesNotMatch(source,/require\(["']@deepseek-ai\/dsh-client-/);
    assert.doesNotMatch(source,new RegExp(UPSTREAM.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  }
  const pdf=await readFile(new URL('client.pdf.js',root),'utf8');
  assert.doesNotMatch(pdf,/const\s*\{\s*tab\s*\}\s*=\s*props\.usePreviewInfo\(\)/);
  assert.match(pdf,/const\s*\{\s*occurrence\s*\}\s*=\s*props\.usePreviewInfo\(\)/);
  assert.ok(pdf.includes('tabmgprvfvf'),'embedded PDF payload must keep its bytes');
  assert.ok(!pdf.includes('occurrencemgprvfvf'));
});
test('the flattened main preview installs its ModuleLoader stylesheets',async()=>{
  const sheets=previewStylesheets(adaptPreview(raw));
  assert.ok(sheets.some(({file})=>file.endsWith('MarkdownBody.module.css')));
  assert.ok(sheets.some(({file})=>file.endsWith('TextPreview.module.css')));
  const markdown=sheets.find(({file})=>file.endsWith('MarkdownBody.module.css')).text;
  const rule=markdown.match(/\.bfv-[A-Za-z0-9_]+_document\{/)?.[0];
  assert.ok(rule,'Markdown document rule is present');
  const shipped=await readFile(new URL('client.js',root),'utf8');
  assert.ok(shipped.includes(rule),'built bundle carries the Markdown preview CSS');
});
test('bundle patch inserts only its own row without overrides',async()=>{
  const patch=await readFile(new URL('cordis.patch.yml',root),'utf8');
  assert.doesNotMatch(patch,/override|disabled|sidebar/);assert.match(patch,/name: dsh-better-file-viewer/);
});
