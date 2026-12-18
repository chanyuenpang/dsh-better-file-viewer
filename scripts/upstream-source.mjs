import {parse} from '@babel/parser';
import generateModule from '@babel/generator';
const generate=generateModule.default||generateModule;
export function walk(node,visit,parent){
  if(!node||typeof node!=='object')return;
  if(Array.isArray(node)){for(const item of node)walk(item,visit,parent);return;}
  visit(node,parent);
  for(const [key,value]of Object.entries(node))if(!['loc','start','end','extra','tokens','comments'].includes(key))walk(value,visit,node);
}
// rc3 publishes compressed JS, unlike rc1. Canonicalize at build time without
// mutating the integrity-pinned originals. No eval, identifier renaming or host IO.
export function canonicalUpstream(source){
  const ast=parse(source,{sourceType:'unambiguous'});
  const tagged=new Set();walk(ast,node=>{if(node.type==='TaggedTemplateExpression')tagged.add(node.quasi);});
  walk(ast,node=>{
    if(node.type==='TemplateLiteral'&&node.expressions.length===0&&!tagged.has(node)){const value=node.quasis[0].value.cooked;if(value===null)throw new Error('Unsupported upstream template escape');node.type='StringLiteral';node.value=value;delete node.quasis;delete node.expressions;}
    if(node.extra?.raw!==undefined)delete node.extra.raw;
    // Expand object layouts deterministically, independent of source line breaks.
  });
  const code=generate(ast,{comments:true,compact:false,minified:false,jsescOption:{minimal:true}}).code;
  const templates=[];walk(parse(code,{sourceType:'unambiguous'}),node=>{if(node.type==='TemplateLiteral')templates.push(node);});templates.sort((a,b)=>a.start-b.start);
  let current=0;
  return code.replace(/^ +/gm,(spaces,offset)=>{while(current<templates.length&&templates[current].end<=offset)current++;return templates[current]?.start<offset?spaces:'\t'.repeat(spaces.length/2);})+'\n';
}
export function functionRange(source,name){
  const matches=[];walk(parse(source,{sourceType:'unambiguous'}),node=>{if(node.type==='FunctionDeclaration'&&node.id?.name===name)matches.push(node);});
  if(matches.length!==1)throw new Error('Upstream function anchor changed: '+name);
  return {start:matches[0].start,end:matches[0].end};
}
// Rename identifier nodes only; strings, template data and embedded payloads
// keep their original bytes. Used instead of a source-wide word replacement
// for lazy preview chunks that also carry third-party library code.
export function renameIdentifier(source,from,to){
  const ast=parse(source,{sourceType:'unambiguous'});
  let count=0;
  walk(ast,node=>{if(node.type==='Identifier'&&node.name===from){node.name=to;count++;}});
  if(!count)throw new Error(`Identifier anchor changed: ${from}`);
  return generate(ast,{comments:true,compact:false,minified:false,jsescOption:{minimal:true}}).code+'\n';
}
export function moduleFactoryRange(source){
  const ast=parse(source,{sourceType:'script'}),matches=[];
  walk(ast,node=>{
    if(node.type!=='CallExpression'||node.callee.type!=='MemberExpression'||node.callee.property.name!=='load'||node.callee.object.type!=='MemberExpression'||node.callee.object.object.name!=='window'||node.callee.object.property.name!=='__ModuleLoader__')return;
    const definition=node.arguments[0];if(definition?.type!=='ObjectExpression')return;
    for(const property of definition.properties)if(property.key?.name==='factory'&&(property.value?.type==='ArrowFunctionExpression'||property.value?.type==='FunctionExpression')&&property.value.body.type==='BlockStatement')matches.push(property.value.body);
  });
  if(matches.length!==1)throw new Error('Unsupported upstream module wrapper');
  return {start:matches[0].start+1,end:matches[0].end-1};
}
export function moduleFactoryBody(source){const {start,end}=moduleFactoryRange(source);return source.slice(start,end).trim();}
