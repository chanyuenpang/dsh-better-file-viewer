import {canonicalUpstream,functionRange} from './upstream-source.mjs';
// Expose the pinned local GFM parser and file-link classifier as a data-only
// collector. Do not render components/TeX or touch live DOM to recover a path.
export function exposeNativeLinkCollector(source){
  source=canonicalUpstream(source);
  for(const name of ['parseGfmWithMath','renderSettled','MarkdownFileLink','parseFileLink','createReferenceTargets','collectReferenceTargets']){
    try{functionRange(source,name);}catch{throw new Error('Native link collector anchor changed: '+name);}
  }
  return source+`\nexport function collectNativeFileLinks(text,kind='file'){
    const root=parseGfmWithMath(text),targets=createReferenceTargets(),links=[],footnotes=[],seen=new Set();
    collectReferenceTargets(root.children,targets);
    const containers=new Set(['root','paragraph','heading','blockquote','strong','emphasis','delete','list','listItem','table','tableRow','tableCell']);
    function children(node,inLink=false){for(const child of node.children||[])walk(child,inLink);}
    function link(url){const file=parseFileLink(url);if(kind==='image')links.push(file===undefined?null:{...file});else if(file!==undefined)links.push({...file});}
    function walk(node,inLink=false){
      if(node.type==='link'){if(kind!=='image')link(node.url);children(node,true);}
      else if(node.type==='linkReference'){const definition=targets.definitions.get(node.identifier.toUpperCase());if(definition&&kind!=='image')link(definition.url);children(node,true);}
      else if(kind==='image'&&!inLink&&node.type==='image')link(node.url);
      else if(kind==='image'&&!inLink&&node.type==='imageReference'){const definition=targets.definitions.get(node.identifier.toUpperCase());if(definition)link(definition.url);}
      else if(node.type==='footnoteReference'){const id=node.identifier.toUpperCase();if(!seen.has(id)){seen.add(id);footnotes.push(id);}}
      else if(containers.has(node.type))children(node,inLink);
    }
    walk(root);
    for(const id of footnotes){const definition=targets.footnotes.get(id);if(definition)children(definition);}
    return links;
  }\n`;
}
