import {createDirectoryLoader} from './directory-loader.mjs';
import {createDirectoryTypeIndex} from './directory-index.mjs';
import {createDirectoryScan} from './directory-scan.mjs';
import {createDirectoryPolicy,normalizeFilterPreferences} from './directory-policy.mjs';
// One memory-only model per mounted file workspace. The directory loader remains
// stable across type/layout/preference changes; only its small UI snapshots batch.
export function createDirectoryModel({root,files,sessionId,preferences,onChange=()=>{},onEvent=()=>{},batchMs=100}){
  let active=false,enabled=false,timer=null,dirty=true,publications=0,levels={},priority=[];
  let settings=normalizeFilterPreferences(preferences),policy=createDirectoryPolicy(root,settings),index=createDirectoryTypeIndex(policy),scanner,progress=null;
  function emit(){
    if(timer!==null){clearTimeout(timer);timer=null;}if(!active)return;
    if(dirty){levels=loader.snapshot();dirty=false;}
    publications++;onChange({levels,progress});
  }
  function schedule(){if(active&&timer===null)timer=setTimeout(()=>{timer=null;emit();},batchMs);}
  const loader=createDirectoryLoader({files,sessionId,onEvent,onUpdate(key,value,path){
    index.update(key,value);dirty=true;schedule();
    if(scanner?.running)scanner.update(path,value);
    else if(value.status==='ready')scanner?.invalidate();
  }});
  function makeScanner(){
    const created=createDirectoryScan({root,load:loader.load,...policy,onProgress(value){
      if(scanner!==created)return;progress=value;
      if(value.running)schedule();else emit();
    }});created.prioritize(priority);return created;
  }
  scanner=makeScanner();
  function start(){if(active)return;active=true;loader.start();emit();if(enabled)scanner.run();}
  function stop(){active=false;if(timer!==null){clearTimeout(timer);timer=null;}scanner.cancel();loader.stop();}
  function load(path,force=false){
    const request=loader.load(path,force);emit();
    return request.then(value=>{emit();if(active&&enabled&&!scanner.running)scanner.run();return value;});
  }
  function setFiltering(value){enabled=value;if(!active)return Promise.resolve();if(value)return scanner.run();scanner.cancel();return Promise.resolve();}
  function configure(value){
    const next=normalizeFilterPreferences(value);if(JSON.stringify(next)===JSON.stringify(settings))return;
    scanner.cancel();settings=next;policy=createDirectoryPolicy(root,settings);index.clear();index=createDirectoryTypeIndex(policy);
    for(const [path,level]of Object.entries(loader.snapshot()))index.update(path,level);
    scanner=makeScanner();progress=null;emit();if(active&&enabled)scanner.run();
  }
  return {
    start,stop,load,configure,setFiltering,loadBackground:loader.load,flush:emit,
    prioritize(paths){priority=paths;scanner.prioritize(paths);},
    refresh(){if(active&&enabled)return scanner.run({force:true});return Promise.resolve();},
    matches:filter=>index.matches(filter),allows:path=>policy.allows(path),get progress(){return progress;},
    snapshot:()=>({levels:loader.snapshot(),progress}),
    stats:()=>({...index.stats(),publications,pending:loader.pendingCount()}),
    get settings(){return settings;}
  };
}
