import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import {canonicalUpstream,functionRange} from './upstream-source.mjs';
import {sidebarDefinitions,ROUTE_KIND,CONTENT_KIND,SIDEBAR_ID} from '../src/sidebar.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),version='0.4.0-rc.1';
const pins={
 'dsh-client-ui-conversation': 'sha512-MyRXGkxEyN9LIOLu3rcmiiepO4EzmOASLf5gtWGPKg7mbJOuMddSLQ9LT1K1gGc5+zy95I8pv3b5/mF9gSiASg==',
 'dsh-client-ui-chat': 'sha512-ENOE1jIPnhkYvQq6HoP+LjagWNgo0v++TqR7r5tLVxUgTtsUAYCbrrnU2gt5Rvz6jTtDql0iFHuPYevc1liP9Q==',
 'dsh-api-workspace-files': 'sha512-1l4NrAZVI0s19f5Hsw8CS9l0OhAFhbqBQfhsZBdtqJkauS6703laoKYLu/u0u4SH8PgqUYFeZ08suE+bAP3KTA==',
 'dsh-client-ui-sidebar-right': 'sha512-mhS1P3G8Cjpewo0JgMyGnmbk7xsM1V+mWAIdn9peN8PD7qNDvKUIz8EnYNPhVxSO1NGF7UTGB+o2KBhG0IKskQ==',
 'dsh-client-ui-sidebar-documentpreview': 'sha512-SftRG3WzfXCGAsSRAf0gHz31M7voTf0rq8CcTzEOAVnm15JGzFMt8RbqWa/7IJnvpDIi4/+v1XlUfUQ35alrfA==',
 'dsh-client-store': 'sha512-l7RRI86Q/TSTo3kNZ7QzR6CZqO6ZXU5cYls2HddKCz8/+/52k7aRxiAVHyowyPOeeA4UgLcxWYFgLoflD2YFig=='
};
await mkdir(path.join(root,'.build'),{recursive:true});const stage=await mkdtemp(path.join(root,'.build','host-contracts-')),sources={};
for(const [name,integrity]of Object.entries(pins)){
 const directory=path.join(stage,name);await mkdir(directory);
 const response=await fetch('https://registry.npmjs.org/@deepseek-ai/'+name+'/-/'+name+'-'+version+'.tgz',{signal:AbortSignal.timeout(30000)});if(!response.ok)throw new Error(name+': '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());assert.equal('sha512-'+createHash('sha512').update(bytes).digest('base64'),integrity,name+' archive integrity');
 const archive=path.join(directory,'upstream.tgz');await writeFile(archive,bytes);const result=spawnSync('tar',['-xzf',archive,'-C',directory],{stdio:'inherit'});if(result.error)throw result.error;assert.equal(result.status,0);
 const manifest=JSON.parse(await readFile(path.join(directory,'package/package.json'),'utf8'));assert.equal(manifest.name,'@deepseek-ai/'+name);assert.equal(manifest.version,version);
 const file=name==='dsh-api-workspace-files'?'typert.remote-client.d.ts':name==='dsh-client-store'?'index.js':'client.js';
 sources[name]=await readFile(path.join(directory,'package/lib',file),'utf8');
}
const conversation=canonicalUpstream(sources['dsh-client-ui-conversation']),chat=canonicalUpstream(sources['dsh-client-ui-chat']);
const fn=name=>{const {start,end}=functionRange(conversation,name);return conversation.slice(start,end);};
assert.match(fn('ConversationRoot'),/ConversationMainPanel/);
const rootCode=fn('ConversationMainPanel'),content=fn('ConversationContent'),header=fn('ConversationHeader'),views=fn('DefaultConversationViews');
assert.match(rootCode,/renderSlot\("conversation.header"/);assert.match(rootCode,/renderFactorySlot\("conversation.content"/);
assert.doesNotMatch(header,/data-conversation-session/);assert.match(content,/"data-conversation-session": sessionId/);assert.match(content,/"data-conversation-region": "chat"/);
assert.match(content,/"data-conversation-scroll"/);assert.match(content,/children:\s*\[sessionId === void 0 \? null : [\s\S]*?Views,[\s\S]*?composerSeat\]/);
assert.match(views,/renderSlot\("conversation.view"/);assert.match(views,/completeViewRequest: actions.completeViewRequest/);
assert.match(conversation,/selectView: view => \{\s*activateView\(sessionId, view\);\s*actions.setView\(view\)/);
// selectView belongs to the HEADER REGISTRANT, not its utilities children.
// Check the actual forwarding boundary and UI/portal anchors used by the bridge.
const sessionHeader=fn('ConversationSessionHeader'),moreMenu=fn('ViewsMoreMenu');
assert.match(sessionHeader,/renderSlot\("conversation.session.header.utilities", \{\}\)/);
assert.match(sessionHeader,/"data-conversation-tabs"/);assert.match(sessionHeader,/role: "tab"/);
assert.match(moreMenu,/aria-haspopup.*?menu/s);assert.match(moreMenu,/renderSlot\("conversation.session.header.views.actions",/);
assert.match(moreMenu,/entries,\s*onOpen,\s*onPinnedChange,\s*onDismiss/);
for(const attribute of ['data-chat-node-key','data-chat-group-part','data-chat-flow-kind'])assert.ok(chat.includes('"'+attribute+'"'),attribute);
assert.match(chat,/ctx.sidebarRight.openResource\(url/);
const remote=sources['dsh-api-workspace-files'];assert.match(remote,/list: \(workspaceFileScopeId: SessionId, location: WorkspaceLocation, signal\?: AbortSignal\)/);assert.match(remote,/readBytes: \(workspaceFileScopeId: SessionId, location: WorkspaceLocation, options: WorkspaceByteReadOptions, signal\?: AbortSignal\)/);
// Execute the verified production registry and its bundled glob matcher,
// without starting the rest of the client or touching a DSH Profile.
const sidebar=canonicalUpstream(sources['dsh-client-ui-sidebar-right']);
const helperStart=sidebar.indexOf('var __create = Object.create;');
const helperEnd=sidebar.indexOf('let _deepseek_ai_dsh_client_ui_primitives_client = require(',helperStart);
const registryStart=sidebar.indexOf('var require_constants = __commonJSMin(');
const registryEnd=sidebar.indexOf('const zh =',registryStart);
assert.ok(helperStart>=0&&helperEnd>helperStart&&registryStart>helperEnd&&registryEnd>registryStart,'0.4.0-rc.1 sidebar registry source anchors');
const Registry=vm.runInNewContext(sidebar.slice(helperStart,helperEnd)+'\n'+sidebar.slice(registryStart,registryEnd)+'\nSidebarRightTabRegistry;',{
 URL,_deepseek_ai_dsh_client_store:{notifySubscribers(listeners){for(const listener of listeners)listener();}},
},{timeout:1000});
const registry=new Registry({effect:setup=>setup()});
const builtinFiles={id:'builtin-files',kind:'files',priority:'builtin',title:()=> 'Files'};
const fallback={id:'fallback-text',kind:'text',priority:'fallback',patterns:['dsh-resource://file/**'],title:()=> 'Text'};
const review={id:'builtin-review',kind:'changes-review',priority:'builtin',patterns:['dsh-resource://changes-review/**'],title:()=> 'Changes'};
for(const definition of [builtinFiles,fallback,review])registry.register(definition);
const dispose=sidebarDefinitions(()=> 'Better Files',()=> 'Browse workspace',()=> null).map(definition=>registry.register(definition));
assert.equal(registry.get('files').id,SIDEBAR_ID);
for(const file of ['README.md','docs/.hidden/a%20b.pdf','C:/work/image.png','/tmp/a.json','nested/file%5B1%5D.txt']){
 const address='dsh-resource://file/session/s/'+file;
 assert.equal(registry.claim(address).kind,ROUTE_KIND,address);
 assert.equal(registry.claim(address,CONTENT_KIND).kind,CONTENT_KIND,address);
 assert.equal(registry.claim(address,'text').kind,'text',address);
}
assert.equal(registry.claim('dsh-resource://file/absolute/tmp/a.json').kind,'text');
assert.equal(registry.claim('dsh-resource://file/session/s/%GG').kind,'text');
assert.equal(registry.claim('dsh-resource://changes-review/session/s/976/16').kind,'changes-review');
for(const unregister of dispose.reverse())unregister();
assert.equal(registry.get('files'),builtinFiles);
assert.equal(registry.claim('dsh-resource://file/session/s/README.md').kind,'text');
const preview=sources['dsh-client-ui-sidebar-documentpreview'];
// The optional settings row was removed in 0.4. Other synced fields remain.
assert.match(preview,/function apply\(ctx,\s?config\)/);
assert.match(preview,/config\.office\.get\(\)/);
assert.match(preview,/config\.excel\.get\(\)/);
assert.doesNotMatch(preview,/config\.newFilePreview|settings\.general\.group\.display\.item|new-file-preview/);
const store=sources['dsh-client-store'];
assert.match(store,/getSnapshot: \(\) => api\.getState\(\)/);
assert.doesNotMatch(store,/\bget: \(\) => api\.getState\(\)/);
console.log('Verified '+version+' host contracts: sidebar registry routing and restoration, conversation layout/selection, Chat identity, workspace list/readBytes, synced preview config and General Settings ownership.');
