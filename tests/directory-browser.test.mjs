import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import postcss from 'postcss';
import {directoryChain,toggleExpanded,galleryState} from '../src/directory-browser.mjs';
import {filePathKey,sameFilePath} from '../src/navigation.mjs';
const cwd='G:\\Project';
test('Miller columns derive one horizontal list per directory level',()=>{
 assert.deepEqual(directoryChain(cwd,'G:/Project/docs/sub'),[cwd,cwd+'/docs',cwd+'/docs/sub']);
 assert.deepEqual(directoryChain(cwd,cwd),[cwd]);
 assert.deepEqual(directoryChain('/','/a/b'),['/','/a','/a/b']);
 assert.deepEqual(directoryChain('G:/','G:/a/b'),['G:/','G:/a','G:/a/b']);
 assert.deepEqual(directoryChain('\\\\server\\share','//server/share/a'),['\\\\server\\share','\\\\server\\share/a']);
});
test('column roots respect Windows casing and workspace boundaries',()=>{
 assert.deepEqual(directoryChain(cwd,'g:/project/DOCS'),[cwd,cwd+'/DOCS']);
 assert.deepEqual(directoryChain(cwd,'G:/Project-other/a'),[cwd]);
 assert.deepEqual(directoryChain('/work','/Work/a'),['/work']);
 assert.deepEqual(directoryChain('/work','/work/../outside'),['/work']);
});
test('column folder rows always select the target rather than toggle the branch closed',async()=>{
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 const columns=source.slice(source.indexOf('function renderColumns()'),source.indexOf('function beginResize'));
 assert.match(columns,/if\(isDir\)selectFolder\(full,false\)/);
 assert.doesNotMatch(source,/selectColumnFolder|columnFolderTarget/);
 assert.match(columns,/className="bfv-column-disclosure" aria-hidden="true">›<\/span>/);
});
test('column headings preview their own folder without invoking branch collapse',async()=>{
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 const heading=source.match(/<button className="bfv-column-heading"[^>]*onClick=\{\(\)=>selectFolder\(path,false\)\}/)?.[0];
 assert.ok(heading,'root and descendant headings must directly open their own folder');
 assert.match(heading,/title=\{`\$\{labels.viewFolder\}: \$\{path\}`\}/);
 assert.match(heading,/aria-label=\{`\$\{labels.viewFolder\}: \$\{path\}`\}/);
 // Exercise the real state handler: selecting an image must not make a title
 // toggle its folder closed, and an ancestor title must preview that ancestor.
 const handler=source.match(/function selectFolder\(path,shouldToggle=true\)\{([^\n]+)\}/)?.[1];
 assert.ok(handler);
 let folder=cwd+'/docs/sub',selected=folder+'/photo.png',expanded=new Set(directoryChain(cwd,folder).map(filePathKey));
 const loaded=[];
 const selectFolder=new Function('cancelExpansion','setNavigationError','setNavigationParams','setFolder','setSelected','setExpanded','toggleExpanded','loadDirectory',`return (path,shouldToggle=true)=>{${handler}}`)(()=>{},()=>{},()=>{},value=>folder=value,value=>selected=value,update=>expanded=update(expanded),toggleExpanded,path=>loaded.push(path));
 // Repeated directory clicks, a selected image, ancestors and siblings all
 // use the same idempotent action: no click may redirect to the parent.
 for(const path of [folder,cwd+'/docs',cwd+'/images',cwd]){
  for(const image of [null,path+'/photo.png',null]){
   selected=image;selectFolder(path,false);
   assert.equal(folder,path);assert.equal(selected,null);
   assert.ok(expanded.has(filePathKey(path)));assert.equal(loaded.at(-1),path);
   const chain=directoryChain(cwd,folder);
   assert.ok(sameFilePath(chain.at(-1),path));
  }
 }
});
test('parent column selection stays marked while an image is previewed',async()=>{
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 const columns=source.slice(source.indexOf('function renderColumns()'),source.indexOf('function beginResize'));
 assert.match(columns,/const open=isDir&&columnPaths\.some\(part=>sameFilePath\(part,full\)\)/);
 assert.match(columns,/const current=sameFilePath\(selected,full\)\|\|open/);
 assert.match(columns,/aria-current=\{current\?'true':undefined\}/);
 const paths=directoryChain(cwd,cwd+'/docs/sub'),selected=cwd+'/docs/sub/photo.png';
 for(const full of [cwd+'/docs',cwd+'/docs/sub'])assert.ok(sameFilePath(selected,full)||paths.some(part=>sameFilePath(part,full)));
 assert.equal(paths.some(part=>sameFilePath(part,cwd+'/other')),false);
});
test('selected column rows use a persistent theme-blue fill and selection marker',async()=>{
 const css=postcss.parse(await readFile(new URL('../src/styles.css',import.meta.url),'utf8'));
 let selection;
 css.walkRules(rule=>{if(rule.selectors.includes('.bfv-browser button.bfv-column-entry.is-current'))selection=rule;});
 assert.ok(selection);assert.ok(selection.selectors.includes('.bfv-browser button.bfv-column-entry.is-current:hover'));
 const values={};selection.walkDecls(d=>values[d.prop]=d.value);
 // Verified in the installed rc3 design-platform.css: business-primary is
 // DeepSeek blue (65,118,230 light / 122,170,255 dark); brand-primary is neutral.
 assert.doesNotMatch(selection.toString(),/--dsw-alias-brand-primary/);
 assert.equal(values.background,'color-mix(in srgb,var(--dsw-alias-state-business-primary) 22%,var(--dsw-alias-bg-base))');
 // Normal small text keeps the high-contrast label color over the blue tint.
 assert.equal(values.color,'var(--dsw-alias-label-primary)');
 assert.equal(values['box-shadow'],'inset 3px 0 0 var(--dsw-alias-state-business-primary)');
});
test('tree folder names and arrows share a reversible, non-mutating toggle',()=>{
 const start=new Set([filePathKey(cwd)]),opened=toggleExpanded(start,cwd+'/docs');
 assert.equal(start.has(filePathKey(cwd+'/docs')),false);assert.equal(opened.has(filePathKey(cwd+'/docs')),true);
 assert.deepEqual(toggleExpanded(opened,'g:/project/docs'),start);
 assert.deepEqual(toggleExpanded(opened,cwd+'/docs','open'),opened);
 assert.deepEqual(toggleExpanded(opened,cwd+'/docs','close'),start);
});
test('empty/no-image content stays blank without hiding loading or failures',()=>{
 assert.equal(galleryState({status:'ready',entries:[]},0),'blank');
 assert.equal(galleryState({status:'ready',entries:[{type:'file',name:'x.md'}]},0),'blank');
 assert.equal(galleryState({status:'ready'},3),'gallery');
 assert.equal(galleryState(undefined,0),'loading');
 assert.equal(galleryState({status:'loading'},0),'loading');
 assert.equal(galleryState({status:'failed',error:'denied'},0),'error');
});
test('vertical columns have horizontal overflow and each list owns vertical scrolling',async()=>{
 const css=postcss.parse(await readFile(new URL('../src/styles.css',import.meta.url),'utf8'));
 const values=selector=>{const result={};css.walkRules(r=>{if(r.selector===selector)r.walkDecls(d=>result[d.prop]=d.value);});return result;};
 assert.equal(values('.bfv-columns')['overflow-x'],'auto');assert.equal(values('.bfv-columns')['overflow-y'],'hidden');
 assert.equal(values('.bfv-column-list')['overflow-y'],'auto');assert.equal(values('.bfv-column-list')['min-height'],'0');
 assert.equal(values('.bfv-tree[hidden]').display,'none');assert.equal(values('.bfv-tree.bfv-browser:not([hidden])').display,'flex');
});
test('rendering switches navigation only, not the preview instance, and omits empty labels',async()=>{
 const source=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8');
 assert.match(source,/vertical\?renderColumns\(\)/);assert.match(source,/role="list">\{renderLevel\(cwd\)\}/);
 assert.match(source,/shouldToggle\?'toggle':'open'/);
 assert.match(source,/key=\{`\$\{selected\}:\$\{reload\}`\}/);
 assert.doesNotMatch(source,/\{labels\.(empty|noImages|select)\}/);
 assert.match(source,/folderState==='gallery'\?<><div className="bfv-gallery-title"/);
 assert.match(source,/row\?\.closest\('\.bfv-column-list'\)/);
 assert.match(source,/port\.scrollLeft\s*\+=/);assert.doesNotMatch(source,/scrollIntoView\(/);
});
