import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {scopeEditorRoot} from '../scripts/scope-editor-root.mjs';
test('every vendored body/portal reference uses its own unconditional component context',async()=>{
 for(const name of ['SchemaColumnHeader.tsx','ValueInspector.tsx']){
  const original=await readFile(new URL('../vendor/super-json-editor/src/editor/'+name,import.meta.url),'utf8');
  const result=scopeEditorRoot(original,'/owned/editor-root.jsx');
  assert.doesNotMatch(result,/document\.body|querySelector\(['"]\.bfv-json/);
  assert.equal((result.match(/betterFilesEditorRoot\.current/g)||[]).length,(original.match(/document\.body/g)||[]).length);
  assert.match(result,/useEditorRoot as useBetterFilesEditorRoot/);
  const ast=parse(result,{sourceType:'module',plugins:['typescript','jsx']});
  const functions=ast.program.body.flatMap(n=>n.type==='ExportNamedDeclaration'?[n.declaration]:[n]).filter(n=>n?.type==='FunctionDeclaration');
  for(const fn of functions){
   if(result.slice(fn.start,fn.end).includes('betterFilesEditorRoot.current')&&fn.id.name!=='updateResizeGuide')assert.match(result.slice(fn.body.start,fn.body.start+100),/^\{\n  const betterFilesEditorRoot = useBetterFilesEditorRoot\(\);/);
  }
  if(name==='SchemaColumnHeader.tsx'){
   assert.match(result,/function updateResizeGuide\(betterFilesEditorRoot: \{ current: HTMLElement \}, guideRight/);
   assert.match(result,/updateResizeGuide\(betterFilesEditorRoot, startRight\)/);
  }
 }
});
test('unknown unowned body references fail the adapter closed and unrelated source is untouched',()=>{
 const source='export const label = "read only";';assert.equal(scopeEditorRoot(source,'x'),source);
 assert.throws(()=>scopeEditorRoot('function helper(){ return document.body; }','x'),/Unscoped editor body/);
});
test('JSON editors supply a distinct instance ref and production build no longer selects the first editor globally',async()=>{
 const client=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8'),build=await readFile(new URL('../scripts/build.mjs',import.meta.url),'utf8');
 assert.match(client,/<div className="bfv-json" ref=\{root\}><EditorRootContext.Provider value=\{root\}>/);
 assert.match(build,/scopeEditorRoot\(await readFile/);assert.doesNotMatch(build,/querySelector\(['"]\.bfv-json/);
});
