import { build as esbuild } from 'esbuild';
import postcss from 'postcss';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { adaptPreview, namespaceFork, factoryBody, PACKAGE } from './fork-preview.mjs';
import { scopeSjeStyles } from './scope-sje-styles.mjs';
import {moduleFactoryRange,renameIdentifier} from './upstream-source.mjs';
import {scopeEditorRoot} from './scope-editor-root.mjs';
import { buildPrimitivesFork } from './primitives-fork.mjs';
import { previewCss } from './preview-styles.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const bundledInputs=new Set();
async function build(options){const result=await esbuild({...options,metafile:true});for(const input of Object.keys(result.metafile.inputs))bundledInputs.add(input);return result;}
const upstream=path.join(root,'vendor/dsh/dsh-client-ui-sidebar-documentpreview/package/lib');
const store=path.join(root,'vendor/dsh/dsh-client-store/package/lib/index.js');
await mkdir(path.join(root,'.build'),{recursive:true});
const options={absWorkingDir:root,bundle:true,format:'cjs',platform:'browser',target:['chrome120'],write:false,minify:false,legalComments:'inline',external:['react','react-dom','react/jsx-runtime','react/jsx-dev-runtime'],loader:{'.module.css':'local-css','.css':'css','.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl'},alias:{'@deepseek-ai/dsh-client-store':store},logLevel:'warning'};
function outputOf(result,extension){return result.outputFiles.find(f=>f.path.endsWith(extension))?.text||'';}
function styleCode(css,key){return css?`{const s=document.createElement('style');s.dataset.plugin=${JSON.stringify(PACKAGE)};s.dataset.bfvStyle=${JSON.stringify(key)};s.textContent=${JSON.stringify(css)};document.head.appendChild(s);}`:'';}
function cjs(code){return `(function(){var module={exports:{}};var exports=module.exports;${code}\nreturn module.exports;})()`;}
async function primitiveBundle(source,key){
  const names=[...new Set([...source.matchAll(/_deepseek_ai_dsh_client_ui_primitives_client\.(\w+)/g)].map(m=>m[1]))];
  if(key==='main')names.push('collectNativeFileLinks','FileTypeIcon','classifyFileType','IconFolderOpenOutlineRegular','MarkdownText');
  if(!names.length)return {code:'{}',css:''};
  // The 0.3.0 npm artifact is a ModuleLoader chunk without its runtime chunks;
  // rebuild the isolated subset from the TypeScript source the package ships.
  const result=await buildPrimitivesFork({names,withCollector:key==='main',outfile:path.join(root,'.build',`${key}-primitives.js`)});
  for(const input of result.inputs)bundledInputs.add(input);
  // CSS modules get unique generated names; global KaTeX rules remain limited to this viewer.
  const parsed=postcss.parse(result.css);
  parsed.walkRules(rule=>{if(rule.parent.type==='atrule'&&/keyframes/i.test(rule.parent.name))return;if(rule.selector.includes('.katex'))rule.selectors=rule.selectors.map(s=>`.bfv-official ${s}`);});
  return {code:cjs(result.code),css:parsed.toString()};
}
function localRequirements(source){return source.replace('require("@deepseek-ai/dsh-client-ui-primitives/client")','forkPrimitives').replace('require("@deepseek-ai/dsh-client-ui-primitives")','forkPrimitives').replace('require("@deepseek-ai/dsh-client-store")','forkStore').replace(/\n\/\/# sourceMappingURL=.*$/gm,'');}
const storeResult=await build({...options,entryPoints:[store],outfile:path.join(root,'.build/store.js')});
const storeCode=cjs(outputOf(storeResult,'.js'));
const raw=await readFile(path.join(upstream,'client.js'),'utf8');
const adapted=adaptPreview(raw);
const previewStyle=previewCss(adapted);
await writeFile(path.join(root,'.build/preview-adapted.js'),adapted);
const primitive=await primitiveBundle(adapted,'main');
const editorPlugin={name:'scoped-editor-portals',setup(build){build.onLoad({filter:/vendor[\\/]super-json-editor[\\/]src[\\/].*\.tsx?$/},async args=>({contents:scopeEditorRoot(await readFile(args.path,'utf8'),path.join(root,'src/editor-root.jsx').replaceAll('\\','/')),loader:args.path.endsWith('.tsx')?'tsx':'ts',resolveDir:path.dirname(args.path)}));}};
const application=await build({...options,jsx:'automatic',entryPoints:[path.join(root,'src/client.jsx')],outfile:path.join(root,'.build/application.js'),plugins:[editorPlugin]});
const upstreamCss=scopeSjeStyles(await readFile(path.join(root,'vendor/super-json-editor/upstream-styles.css'),'utf8'));
// The forked main preview is inlined into this plugin rather than registered
// with the Client ModuleLoader, so its meta stylesheets must be installed
// explicitly; otherwise Markdown and the other previews lose their layout CSS.
const customCss=await readFile(path.join(root,'src/styles.css'),'utf8')+'\n'+upstreamCss+'\n'+await readFile(path.join(root,'src/json-base.css'),'utf8')+'\n'+previewStyle;
await writeFile(path.join(root,'.build/viewer.css'),customCss);
const previewBody=localRequirements(factoryBody(adapted));
const rootScript=`/* dsh-better-file-viewer: independently namespaced fork; see THIRD_PARTY_NOTICES.md */\nwindow.__ModuleLoader__.load({id:${JSON.stringify(PACKAGE)},factory(require){\nfunction initializationFailure(error){ window.__betterFilesInitializationError={message:String(error?.message??error),stack:String(error?.stack??'').slice(0,4000)}; console.error('[better-files] initialization failed',error); }\ntry {\nwindow.__betterFilesInitializationError=null;\n${styleCode(primitive.css,'primitives')}\nconst forkPrimitives=${primitive.code};\nconst forkStore=${storeCode};\nconst preview=(function(require){${previewBody}\n})(require);\nconst application=${cjs(outputOf(application,'.js'))};\nconst plugin=application.createApplication(preview.apply,${JSON.stringify(customCss)},forkPrimitives.collectNativeFileLinks,{FileTypeIcon:forkPrimitives.FileTypeIcon,classifyFileType:forkPrimitives.classifyFileType,IconFolderOpenOutlineRegular:forkPrimitives.IconFolderOpenOutlineRegular});\nconst apply=plugin.apply;plugin.apply=(ctx)=>{try{apply(ctx);}catch(error){initializationFailure(error);}};return plugin;\n} catch(error){return {inject:[],apply(){initializationFailure(error);}};}\n}});\n`;
const chunks=['client.frontmatter-fields.js','client.pdf.js','client.excel.js','client.source-preview.js'];
await writeFile(path.join(root,'client.js'),rootScript);
for(const name of chunks){
  let source=namespaceFork(await readFile(path.join(upstream,name),'utf8'));
  // Only the PDF body consumes the forked occurrence record. The Excel and
  // frontmatter chunks contain no sidebar tab references, and a word replace
  // would corrupt their locale keys and embedded library payloads.
  if(name==='client.pdf.js')source=renameIdentifier(source,'tab','occurrence');
  const primitive=await primitiveBundle(source,name.replaceAll('.','-'));
  source=localRequirements(source);
  const body=factoryBody(source);
  const {start,end}=moduleFactoryRange(source);
  source=source.slice(0,start)+`\n${styleCode(primitive.css,name)}\nconst forkPrimitives=${primitive.code};${body}\n`+source.slice(end);
  await writeFile(path.join(root,name),source);
}
// Fail the build if a browser bundle would import a private Harness UI module.
for(const name of ['client.js',...chunks]){
  const source=await readFile(path.join(root,name),'utf8');
  if(/require\(["']@deepseek-ai\/dsh-client-/.test(source))throw new Error(`Private browser dependency in ${name}`);
  // Only our official type registration is allowed here; never replace a service.
  const withoutRegistration=source.replaceAll('ctx.sidebarRightTabs.register(', 'officialTypeRegistration(');
  if(/ctx\.sidebarRight(?:Tabs)?\./.test(withoutRegistration)||/ctx\.sidebarRight(?:Tabs)?\s*=/.test(source))throw new Error(`Non-registration sidebar access in ${name}`);
  new vm.Script(source,{filename:name});
}
const packages=new Map();
for(const input of bundledInputs){
  if(!input.includes('node_modules'))continue;
  let dir=path.dirname(path.resolve(root,input));
  while(dir!==root&&dir!==path.dirname(dir)){
    try{const manifest=JSON.parse(await readFile(path.join(dir,'package.json'),'utf8'));packages.set(`${manifest.name}@${manifest.version}`,{dir,manifest});break;}catch{}
    dir=path.dirname(dir);
  }
}
const notices=[];
for(const [name,{dir,manifest}]of [...packages].sort(([a],[b])=>a.localeCompare(b))){
  notices.push(`=== ${name} (${manifest.license||'see upstream'}) ===`);
  for(const file of await readdir(dir))if(/^(licen[sc]e|copying|notice)([.-]|$)/i.test(file)){
    try{notices.push(await readFile(path.join(dir,file),'utf8'));}catch{}
  }
}
await writeFile(path.join(root,'THIRD_PARTY_LICENSES.txt'),notices.join('\n\n')+'\n');
console.log(`Built isolated viewer + ${chunks.length} chunks; ${packages.size} dependency license records; no private Harness UI imports or service overrides; official sidebar extension enabled`);
