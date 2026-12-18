import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {sidebarDefinitions,ROUTE_KIND,CONTENT_KIND} from '../src/sidebar.mjs';
const review='dsh-resource://changes-review/session/session-a/976/16';
test('image/document file resources remain handled, while changed-file review is never claimed',()=>{
 const definitions=sidebarDefinitions(()=> 'Files',()=> 'Browse',()=>null);
 assert.deepEqual(definitions.map(def=>def.kind),['files',ROUTE_KIND,CONTENT_KIND]);
 for(const def of definitions){
  assert.notEqual(def.kind,'changes-review');assert.notEqual(def.kind,'better-files-changes-route');
  if(def.canOpen)assert.equal(def.canOpen(review),false);
  assert.ok(!def.patterns?.some(pattern=>pattern.includes('changes-review')));
 }
 const route=definitions.find(def=>def.kind===ROUTE_KIND);
 for(const path of ['image.png','report.pdf','doc.docx','sheet.xlsx','notes.md'])assert.equal(route.canOpen('dsh-resource://file/session/session-a/'+path),true);
});
test('application keeps ordinary file routing without a changes-summary fetch or review browser adapter',async()=>{
 const client=await readFile(new URL('../src/client.jsx',import.meta.url),'utf8'),registration=await readFile(new URL('../src/sidebar.mjs',import.meta.url),'utf8');
 assert.match(client,/coordinator.handoff\(props.sessionId,tab,request\)/);
 assert.doesNotMatch(client,/SidebarChangesRoute|reviewFileRequest|changes-handoff|changes-route\.mjs|reviewContext|onOpenReview|labels.review|extraRoutes/);
 assert.doesNotMatch(registration,/changes-review|extraRoutes/);
 assert.match(client,/selected&&onOpenContent&&<button[^>]+title=\{labels.openTab\} aria-label=\{labels.openTab\}><Icon name="open-tab"\/><\/button>/);
});
test('shipped bundle contains no accidental changes-review takeover or summary reader',async()=>{
 const bundle=await readFile(new URL('../client.js',import.meta.url),'utf8');
 assert.doesNotMatch(bundle,/better-files-changes-route|api\/changes\.summary|SidebarChangesRoute|changes-handoff/);
 assert.match(bundle,/better-files-route/);assert.match(bundle,/better-files-content/);
});
