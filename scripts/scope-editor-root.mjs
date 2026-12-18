import {parse} from '@babel/parser';
// Build-time-only adaptation. Keep the vendored snapshot byte-for-byte unchanged.
export function scopeEditorRoot(source,rootImport){
  if(!source.includes('document.body'))return source;
  const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
  const edits=[],components=new Set(),helpers=new Set();let replacements=0;
  function visit(node,owner){
    if(!node||typeof node!=='object')return;
    if(Array.isArray(node)){for(const item of node)visit(item,owner);return;}
    if(node.type==='FunctionDeclaration'&&node.id){
      if(/^[A-Z]/.test(node.id.name)||node.id.name==='updateResizeGuide')owner=node;
    }
    if(node.type==='MemberExpression'&&!node.computed&&node.object?.type==='Identifier'&&node.object.name==='document'&&node.property?.name==='body'){
      if(!owner)throw new Error('Unscoped editor body reference; upstream changed');
      if(owner.id.name==='updateResizeGuide')helpers.add(owner);else components.add(owner);
      edits.push({start:node.start,end:node.end,text:'betterFilesEditorRoot.current'});replacements++;
    }
    if(node.type==='CallExpression'&&node.callee?.type==='Identifier'&&node.callee.name==='updateResizeGuide'){
      if(!owner||owner.id.name==='updateResizeGuide')throw new Error('Unexpected editor resize helper caller');
      components.add(owner);
      if(!node.arguments.length)throw new Error('Editor resize helper signature changed');
      edits.push({start:node.arguments[0].start,end:node.arguments[0].start,text:'betterFilesEditorRoot, '});
    }
    for(const [key,value]of Object.entries(node))if(!['loc','start','end','extra','comments','tokens'].includes(key))visit(value,owner);
  }
  visit(ast,null);
  if(replacements!==(source.match(/document\.body/g)||[]).length)throw new Error('Unrecognized editor body reference');
  for(const component of components)edits.push({start:component.body.start+1,end:component.body.start+1,text:'\n  const betterFilesEditorRoot = useBetterFilesEditorRoot();\n'});
  for(const helper of helpers){
    if(helper.params.length!==1)throw new Error('Editor resize helper signature changed');
    edits.push({start:helper.params[0].start,end:helper.params[0].start,text:'betterFilesEditorRoot: { current: HTMLElement }, '});
  }
  edits.sort((a,b)=>b.start-a.start);
  let result=source;for(const edit of edits)result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
  return `import {useEditorRoot as useBetterFilesEditorRoot} from ${JSON.stringify(rootImport)};\n`+result;
}
