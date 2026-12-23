import React,{useState} from 'react';
import {catalogPrompt,maxNewPerEpisode} from '../resolver.js';

function IDs({name,ids,color}){
  return <section className="mt-4">
    <h3 className={'mb-2 text-sm font-medium '+color}>{name} · {ids.length}</h3>
    <div className="flex flex-wrap gap-1.5">{ids.length?ids.map(id=><code className="chip" key={id}>{id}</code>):<span className="text-xs text-zinc-500">None</span>}</div>
  </section>;
}
export default function ManifestImporter({registry,text,report,replace,sample,decide,download,next}){
  const [copy,setCopy]=useState('');
  const prompt=catalogPrompt(registry);
  async function copyPrompt(){
    try{await navigator.clipboard.writeText(prompt);setCopy('Copied');setTimeout(()=>setCopy(''),2200);}
    catch{setCopy('manual');}
  }
  const errors=report.errors.filter(e=>e.code!=='pending');
  return <div className="grid items-start gap-5 lg:grid-cols-[1.12fr_1fr]">
    <article className="panel">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2>Script manifest</h2>
        <button className="primary" onClick={copyPrompt}>{copy==='Copied'?'✓ Copied':'Copy catalog prompt'}</button></div>
      <p className="hint">Add your story to the copied prompt, then paste the JSON response below. Editing the source resets approvals.</p>
      {copy==='manual'&&<label>Clipboard unavailable. Select and copy this prompt.
        <textarea readOnly value={prompt} onFocus={e=>e.target.select()} rows={6}/></label>}
      <div className="my-3 flex items-center justify-between">
        <label className="eyebrow" htmlFor="source">Manifest.json</label>
        <button className="plain" onClick={()=>{if(!text||confirm('Replace this draft with the sample?'))replace(sample);}}>Load example</button>
      </div>
      <textarea id="source" className="h-[420px] min-h-60 resize-y font-mono text-[13px] leading-6 text-emerald-100" spellCheck={false}
        value={text} placeholder="Paste strict JSON here" onChange={e=>replace(e.target.value)}/>
      <details className="mt-3"><summary>Browse catalog IDs</summary>
        {['characters','backgrounds','essentials'].map(k=><IDs key={k} name={k} color="capitalize text-zinc-200" ids={registry[k]}/>)}
      </details>
    </article>
    <div className="space-y-4">
      <article className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2>Asset difference</h2>
          <span className={'badge '+(report.valid?'text-lime-200':'text-amber-200')}>{report.valid?'Ready to export':'Review needed'}</span></div>
        <IDs name="Cached in registry" ids={report.cached_assets} color="text-lime-200"/>
        <IDs name="Missing · requested" ids={report.missing_assets} color="text-amber-200"/>
        <IDs name="Unknown IDs" ids={report.unknown_ids} color="text-rose-300"/>
        <p className="hint">The browser checks IDs. The local worker checks files on disk.</p>
      </article>
      <article className="panel">
        <div className="flex justify-between gap-3"><h2>Asset requests</h2><span className="badge">{report.approved} / {maxNewPerEpisode} approved</span></div>
        {!report.requests.length&&<p className="hint">No new assets requested.</p>}
        {report.requests.map(r=><div className="mt-4 border-t border-[#353d40] pt-4" key={r.id}>
          <div className="flex flex-wrap justify-between gap-2"><code className="text-sm text-zinc-100">{r.id}</code><span className="eyebrow">{r.status}</span></div>
          <p className="hint">{r.description}</p>
          <div className="mt-3 flex gap-2">{['approved','rejected'].map(status=>
            <button key={status} aria-pressed={r.status===status} className={r.status===status?'selected':''}
              disabled={status==='approved'&&report.approved>=maxNewPerEpisode&&r.status!=='approved'}
              onClick={()=>decide(r.id,status)}>{status==='approved'?'Approve':'Reject'}</button>)}</div>
        </div>)}
        {errors.length>0&&<ul role="alert" className="mt-4 max-h-52 space-y-2 overflow-auto rounded-lg bg-rose-950/40 p-3 text-sm text-rose-200">
          {errors.map((e,i)=><li key={i}><b>{e.path}</b> · {e.message}</li>)}</ul>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button disabled={!report.valid} onClick={()=>download('manifest.json',report.manifest)}>Save manifest.json</button>
          <button disabled={!report.valid} className="primary" onClick={next}>Plan audio →</button>
        </div>
      </article>
    </div>
  </div>;
}
