import React,{useState,useRef,useEffect} from 'react';
import {searchPaths} from './path-search.mjs';
import {errorMessage} from './core.mjs';
import {FileTypeIcon} from './file-type-icon.jsx';

export function PathSearch({cwd,sessionId,files,preferences,labels,onOpen}){
  const [query,setQuery]=useState(''),[state,setState]=useState(null),job=useRef(null),input=useRef(null);
  useEffect(()=>{job.current?.abort();job.current=null;setState(null);return()=>job.current?.abort();},[cwd,sessionId,files,preferences]);
  function cancel(){job.current?.abort();job.current=null;setState(null);}
  function open(target){cancel();onOpen(target);}
  async function submit(event){
    event.preventDefault();cancel();if(!query.trim())return;
    const controller=new AbortController();job.current=controller;setState({loading:true});
    try{
      const result=await searchPaths({query,cwd,sessionId,files,preferences,signal:controller.signal});
      if(controller.signal.aborted)return;
      if(result.exact){open(result.exact);return;}
      setState(result);
    }catch(error){if(!controller.signal.aborted)setState({error:errorMessage(error)});}
  }
  return <form className="bfv-path-search" role="search" aria-label={labels.pathSearch} onSubmit={submit} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();cancel();input.current?.focus();}}}>
    <input ref={input} type="search" aria-label={labels.pathSearch} placeholder={labels.pathPlaceholder} title={labels.pathHint} value={query} onChange={event=>{cancel();setQuery(event.target.value);}} autoComplete="off" spellCheck={false}/>
    <button type="submit" disabled={!query.trim()} title={labels.pathHint}>{labels.pathGo}</button>
    {state&&<div className="bfv-path-results" aria-label={labels.pathResults}>
      <div className="bfv-path-summary"><span role="status">{state.loading?labels.loading:state.error?labels.pathError:labels.pathResults}</span><button type="button" onClick={cancel} aria-label={labels.close}>{labels.close}</button></div>
      {state.error&&<div role="alert" className="bfv-error">{state.error}</div>}
      {state.results?.length===0&&<p role="status">{labels.pathNoMatches}</p>}
      {state.incomplete&&<p role="status">{labels.pathIncomplete}</p>}
      <ul>{state.results?.map(target=><li key={target.path}><button type="button" title={target.path} onClick={()=>open(target)}><FileTypeIcon path={target.path} type={target.type}/><span>{target.path}</span></button></li>)}</ul>
    </div>}
  </form>;
}
