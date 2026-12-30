import {joinPath} from './core.mjs';
import {filePathKey} from './navigation.mjs';
import {matchesFileFilter} from './directory-browser.mjs';
export const TYPE_BITS=Object.freeze({markdown:1,json:2,image:4,video:8});
const bits=Object.values(TYPE_BITS),ALL=bits.reduce((mask,bit)=>mask|bit,0);
// View-local memory only. No filesystem, browser storage or Host persistence.
export function createDirectoryTypeIndex({allows=()=>true}={}){
  const nodes=new Map(),stats={updates:0,classifiedEntries:0,propagations:0};
  function node(key){
    if(!nodes.has(key))nodes.set(key,{mask:ALL,own:ALL,files:0,children:new Set(),parents:new Set(),counts:bits.map(()=>0),entries:undefined});
    return nodes.get(key);
  }
  function count(parent,mask,delta){for(let i=0;i<bits.length;i++)if(mask&bits[i])parent.counts[i]+=delta;}
  function aggregate(value){let mask=value.own;for(let i=0;i<bits.length;i++)if(value.counts[i]>0)mask|=bits[i];return mask;}
  function propagate(key){
    const queue=[key];
    for(let cursor=0;cursor<queue.length;cursor++){
      const current=node(queue[cursor]),next=aggregate(current),previous=current.mask;
      if(next===previous)continue;current.mask=next;stats.propagations++;
      for(const parentKey of current.parents){const parent=node(parentKey);count(parent,previous,-1);count(parent,next,1);queue.push(parentKey);}
    }
  }
  function update(path,level){
    const key=filePathKey(path);if(!allows(key))return;
    stats.updates++;const current=node(key);
    if(current.entries!==level.entries){
      const children=new Set();let files=0;
      for(const entry of level.entries||[]){
        stats.classifiedEntries++;
        if(entry.type==='directory'){
          const child=filePathKey(joinPath(key,entry.name));if(allows(child))children.add(child);
        }else if(entry.type==='file')for(const [filter,bit]of Object.entries(TYPE_BITS))if(matchesFileFilter(entry.name,filter))files|=bit;
      }
      for(const child of current.children)if(!children.has(child)){const value=node(child);value.parents.delete(key);count(current,value.mask,-1);}
      for(const child of children)if(!current.children.has(child)){const value=node(child);value.parents.add(key);count(current,value.mask,1);}
      current.children=children;current.files=files;current.entries=level.entries;
    }
    current.own=level.status!=='ready'||level.truncated?ALL:current.files;
    propagate(key);
  }
  const views=new Map();
  function matches(filter){
    if(!views.has(filter))views.set(filter,Object.freeze({get(path){if(filter==='all')return true;const key=filePathKey(path);return allows(key)&&!!((nodes.get(key)?.mask??ALL)&(TYPE_BITS[filter]??ALL));}}));
    return views.get(filter);
  }
  return {update,matches,stats:()=>({...stats,nodes:nodes.size}),clear(){nodes.clear();views.clear();}};
}
