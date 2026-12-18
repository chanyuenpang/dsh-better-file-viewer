import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import postcss from 'postcss';
import { layoutStyle } from '../src/core.mjs';
const root=new URL('../',import.meta.url);
function declarations(css,selector){const result={};css.walkRules(rule=>{if(rule.selector===selector)rule.walkDecls(d=>result[d.prop]=d.value);});return result;}
test('sidebar-only browser does not ship central View sizing or composer-hiding rules',async()=>{
  const build=await readFile(new URL('scripts/build.mjs',root),'utf8');
  const shipped=await readFile(new URL('client.js',root),'utf8');
  assert.doesNotMatch(build,/hostLayoutCss|host-layout\.mjs/);
  assert.doesNotMatch(shipped,/data-composer-seat|\.bfv-view\b/);
});
test('file surface is always a sidebar and never mutates the conversation composer',async()=>{
  const source=await readFile(new URL('src/client.jsx',root),'utf8');
  assert.match(source,/className="bfv-sidebar"/);
  assert.match(source,/data-better-files-surface="sidebar"/);
  assert.doesNotMatch(source,/function FilesView|bfv-view|surface\|\|'central'/);
  assert.doesNotMatch(source,/inputActions\.(clear|setDraft|setText)|sidebarRight\.[\w]+\s*=|(?:composer|editor)\.remove\(|\.innerHTML\s*=/);
});
test('sidebar/frame/Grid are shrinkable and tree/folder own separate scrollports',async()=>{
  const css=postcss.parse(await readFile(new URL('src/styles.css',root),'utf8'));
  for(const selector of ['.bfv-sidebar','.bfv-root','.bfv-panes']){
    const d=declarations(css,selector);assert.equal(d.flex,'1 1 0');assert.equal(d['min-height'],'0');assert.equal(d.overflow,'hidden');
  }
  assert.equal(declarations(css,'.bfv-tree').overflow,'auto');
  assert.equal(declarations(css,'.bfv-tree')['overscroll-behavior'],'contain');
  assert.equal(declarations(css,'.bfv-folder').overflow,'auto');
  assert.equal(declarations(css,'.bfv-preview').overflow,'hidden');
});
test('all four orientations use zero-min tracks and a fixed divider',()=>{
  for(const direction of ['left','right','top','bottom']){
    const tracks=layoutStyle(direction,27)[['left','right'].includes(direction)?'gridTemplateColumns':'gridTemplateRows'];
    assert.match(tracks,/^minmax\(0, \d+fr\) 6px minmax\(0, \d+fr\)$/);
  }
});
