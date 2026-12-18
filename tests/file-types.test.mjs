import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {fileIconProps} from '../src/file-types.mjs';
import {native} from './native-primitives.mjs';
const root=new URL('../',import.meta.url);
const bundled=await build({entryPoints:[fileURLToPath(new URL('src/file-type-icon.jsx',root))],bundle:true,format:'cjs',platform:'node',write:false,jsx:'automatic',external:['react','react/jsx-runtime']});
const module={exports:{}};new Function('require','module','exports',bundled.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const {FileTypeIcon,FileIconContext}=module.exports;
function render(path,type='file',expanded=false){return renderToStaticMarkup(React.createElement(FileIconContext.Provider,{value:native},React.createElement(FileTypeIcon,{path,type,expanded})));}
test('directory metadata and unknown entries override filename classification',()=>{
 assert.deepEqual(fileIconProps('photo.png','directory'),{kind:'folder'});assert.deepEqual(fileIconProps('photo.png','other'),{kind:'other'});
 assert.deepEqual(fileIconProps('package.json'),{path:'package.json'});
});
test('every file glyph and classification is identical to the official rc3 primitive',()=>{
 for(const path of ['photo.PNG','README.md','package.json','src/client.TSX','data.xlsx','file.docx','plan.PDF','Dockerfile','.env.local','unknown.xyz']){
  const expected=renderToStaticMarkup(React.createElement(native.FileTypeIcon,{path,size:16})),actual=render(path);
  assert.ok(actual.includes(expected),path);assert.ok(actual.includes('data-kind="'+native.classifyFileType(path)+'"'),path);
 }
});
test('folder icon is official and expansion state remains available without custom artwork',()=>{
 const official=renderToStaticMarkup(React.createElement(native.FileTypeIcon,{kind:'folder',size:16}));
 assert.ok(render('image.png','directory').includes(official));assert.ok(render('folder','directory',true).includes('data-expanded="true"'));
 assert.ok(render('folder','directory',false).includes('data-expanded="false"'));
});
test('both navigation modes, image captions and search results share the official wrapper',async()=>{
 const source=await readFile(new URL('src/client.jsx',root),'utf8'),search=await readFile(new URL('src/path-search.jsx',root),'utf8');
 assert.equal((source.match(/<FileTypeIcon path=\{full\} type=\{entry.type\} expanded=\{open\}\/>/g)||[]).length,2);
 assert.match(source,/<FileTypeIcon path=\{path\} type="directory" expanded\/>/);assert.match(source,/className="bfv-thumbnail-name"><FileTypeIcon path=\{path\}/);
 assert.match(search,/<FileTypeIcon path=\{target.path\} type=\{target.type\}/);
});
test('icon adapter contains no duplicated extension table, inline SVG or private Host import',async()=>{
 const icon=await readFile(new URL('src/file-type-icon.jsx',root),'utf8'),types=await readFile(new URL('src/file-types.mjs',root),'utf8');
 assert.match(icon,/official.classifyFileType/);assert.match(icon,/official.FileTypeIcon/);assert.doesNotMatch(icon,/<svg|<path|@deepseek-ai|https?:/);assert.doesNotMatch(types,/extensions=new Map|const groups/);
});
