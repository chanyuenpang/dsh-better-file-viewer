import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {canonicalUpstream,functionRange,moduleFactoryBody,renameIdentifier} from '../scripts/upstream-source.mjs';
import {once} from '../scripts/fork-preview.mjs';
test('canonicalization preserves interpolated multiline, tagged raw templates and escaped strings',()=>{
 const expression='$'+'{n}';
 const source='const n=2; const result=[\x60literal\x60,\x60start\n  '+expression+'\n    end\x60,String.raw\x60\\n\n    raw\x60,"$& $1 $$"];JSON.stringify(result)';
 assert.equal(vm.runInNewContext(canonicalUpstream(source)),vm.runInNewContext(source));
 assert.equal(canonicalUpstream(canonicalUpstream(source)),canonicalUpstream(source));
});
test('unique string replacement inserts dollar substitutions literally',()=>{
 assert.equal(once('before MARK after','MARK','a $& $1 $$ b'),'before a $& $1 $$ b after');
 assert.throws(()=>once('MARK MARK','MARK','x'),/anchor changed/);
});
test('module factory and function spans are parsed, unique and insensitive to compression',()=>{
 const source='window.__ModuleLoader__.load({id:"x",factory:r=>{function example(){return "}"}return example()}});';
 assert.ok(moduleFactoryBody(source).startsWith('function example'));const range=functionRange(source,'example');assert.equal(source.slice(range.start,range.end),'function example(){return "}"}');
 assert.throws(()=>moduleFactoryBody('other.load({factory:r=>{}})'),/wrapper/);assert.throws(()=>functionRange('function x(){};function outer(){function x(){}}','x'),/anchor changed/);
});
test('identifier rename leaves strings, template data and embedded payload bytes alone',()=>{
 const source='function body(){const{tab}=props.useTabInfo();const data="a tab payload \\u0000tab";return [tab.id,data]}';
 const result=renameIdentifier(source,'tab','occurrence');
 assert.match(result,/const\s*\{\s*occurrence\s*\}\s*=\s*props\.useTabInfo\(\)/);
 assert.match(result,/occurrence\.id/);
 assert.ok(result.includes('"a tab payload \\u0000tab"'));
 assert.throws(()=>renameIdentifier('const x=1','tab','occurrence'),/anchor changed/);
});
test('all vendor archives and manifests match exact 0.3.0-rc.4 source pins',async()=>{
  const script=await readFile(new URL('../scripts/fetch-vendor.mjs',import.meta.url),'utf8');assert.match(script,/version = '0.3.0-rc.4'/);
 const pins=[...script.matchAll(/'(dsh-client-[^']+)': '(sha512-[^']+)'/g)];assert.equal(pins.length,3);
  for(const [,name,integrity]of pins){const base=new URL('../vendor/dsh/'+name+'/',import.meta.url),bytes=await readFile(new URL('upstream.tgz',base));assert.equal('sha512-'+createHash('sha512').update(bytes).digest('base64'),integrity);assert.equal(JSON.parse(await readFile(new URL('package/package.json',base),'utf8')).version,'0.3.0-rc.4');}
  const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));assert.equal(manifest.devDependencies['@deepseek-ai/dsh-util-workspace-path'],'0.3.0-rc.4');assert.equal(manifest.devDependencies['@deepseek-ai/dsh-util-code-language'],'0.3.0-rc.4');
});
