import {joinPath} from './core.mjs';
import {filePathKey} from './navigation.mjs';
// A refill-on-completion pool, not Promise.all batches. A finished generation is
// reusable across all three filters; cancellation never aborts shared UI reads.
export function createDirectoryScan({root,load,allows=()=>true,onProgress=()=>{},onDirectory=()=>{},concurrency=4,yieldEvery=32}){
  let current=null,complete=false,priority=new Set(),last={running:false,complete:false,visited:0,failed:0,truncated:0,excluded:0};
  function valid(job){return current===job&&!job.canceled;}
  function notify(job){if(valid(job)){last={...job.summary,running:true,complete:false};onProgress(last);}}
  function cancel(){
    const job=current;if(!job)return;
    job.canceled=true;current=null;complete=false;if(job.timer!==null)clearTimeout(job.timer);
    last={...job.summary,running:false,complete:false,canceled:true};onProgress(last);job.resolve(last);
  }
  function prioritize(paths){
    priority=new Set(paths.map(filePathKey));
    if(current){current.urgent=[...priority].filter(key=>current.pending.has(key));current.urgentCursor=0;}
  }
  function run({force=false}={}){
    if(current&&!force)return current.promise;
    if(force)cancel();
    if(complete&&!force)return Promise.resolve(last);
    const job={pending:new Map(),fifo:[],cursor:0,urgent:[],urgentCursor:0,seen:new Set(),inFlight:new Map(),results:new Map(),active:0,canceled:false,timer:null,quantum:0,summary:{visited:0,failed:0,truncated:0,excluded:0}};
    job.promise=new Promise(resolve=>job.resolve=resolve);current=job;complete=false;
    function enqueue(path){
      const key=filePathKey(path);if(job.seen.has(key))return;job.seen.add(key);
      if(!allows(path)){job.summary.excluded++;return;}
      job.pending.set(key,path);job.fifo.push(key);if(priority.has(key))job.urgent.push(key);
    }
    function take(){
      while(job.urgentCursor<job.urgent.length){const key=job.urgent[job.urgentCursor++];if(job.pending.has(key)){const path=job.pending.get(key);job.pending.delete(key);return path;}}
      while(job.cursor<job.fifo.length){const key=job.fifo[job.cursor++];if(job.pending.has(key)){const path=job.pending.get(key);job.pending.delete(key);return path;}}
    }
    function finish(){
      if(!valid(job))return;if(job.timer!==null)clearTimeout(job.timer);
      current=null;complete=true;last={...job.summary,running:false,complete:true};onProgress(last);job.resolve(last);
    }
    function record(path,level){
      const key=filePathKey(path),previous=job.results.get(key),result={failed:level?.status!=='ready',truncated:level?.status==='ready'&&!!level.truncated};
      if(previous){job.summary.failed-=Number(previous.failed);job.summary.truncated-=Number(previous.truncated);}else job.summary.visited++;
      job.results.set(key,result);job.summary.failed+=Number(result.failed);job.summary.truncated+=Number(result.truncated);
      job.seen.add(key);job.pending.delete(key);
      if(level?.status==='ready')for(const entry of level.entries||[])if(entry.type==='directory')enqueue(joinPath(path,entry.name));
      onDirectory(path,level);notify(job);
    }
    function advance(){
      if(!valid(job))return;if(!job.pending.size&&!job.active){finish();return;}
      // Cached promises also yield periodically; no per-directory timer tax.
      if(++job.quantum>=yieldEvery&&job.timer===null){job.quantum=0;job.timer=setTimeout(()=>{job.timer=null;pump();},0);}
      else pump();
    }
    function settle(path,token,level){
      const key=filePathKey(path);if(!valid(job)||job.inFlight.get(key)!==token)return;
      job.inFlight.delete(key);job.active--;record(path,level);advance();
    }
    // Manual retries can succeed while peers are still pending. Merge their new
    // descendants into this queue and replace (rather than accumulate) failures.
    job.update=(path,level)=>{
      if(!valid(job)||!allows(path)||!['ready','failed'].includes(level?.status))return;
      const token=job.inFlight.get(filePathKey(path));
      if(token)settle(token.path,token,level);else{record(path,level);advance();}
    };
    function pump(){
      if(!valid(job)||job.timer!==null)return;
      while(job.active<concurrency&&job.pending.size){
        const path=take();if(path===undefined)break;const token={path};job.active++;job.inFlight.set(filePathKey(path),token);
        let request;try{request=load(path,force);}catch(error){request=Promise.reject(error);}
        Promise.resolve(request).catch(()=>({status:'failed'})).then(level=>settle(path,token,level));
      }
      if(!job.pending.size&&!job.active)finish();
    }
    enqueue(root);notify(job);pump();return job.promise;
  }
  return {run,cancel,prioritize,update(path,level){current?.update(path,level);},invalidate(){complete=false;},get running(){return !!current;},get progress(){return last;}};
}
