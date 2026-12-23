import React,{useEffect,useRef,useState} from 'react';
import {estimateFrames,fps} from '../resolver.js';

export default function AudioPlanner({registry,report,text,download,revise}){
  const [i,select]=useState(0);
  const [language,languageTo]=useState('hi-IN');
  const [status,say]=useState('');
  const active=useRef(null);
  const source=JSON.parse(text);
  const doc=report.manifest||source;
  const scenes=doc.scenes;
  const scene=scenes[i];
  const sfx=[...registry.essentials,...doc.asset_requests.map(a=>a.id)].filter(id=>id.startsWith('sfx_'));
  const total=scenes.reduce((n,s)=>n+(Number(s.durationFrames)||0),0);
  function stop(){
    active.current=null;
    window.speechSynthesis?.cancel();
    say('');
  }
  useEffect(()=>()=>{active.current=null;window.speechSynthesis?.cancel();},[]);
  function preview(){
    stop();
    if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return say('Speech preview unavailable in this browser.');
    const voice=window.speechSynthesis.getVoices().find(v=>v.localService&&v.lang.replace('_','-').toLowerCase()===language.toLowerCase());
    const clip=new window.SpeechSynthesisUtterance(scene.explain_line);
    clip.lang=language;
    if(voice)clip.voice=voice;
    active.current=clip;
    clip.onend=()=>{if(active.current===clip)say('Preview finished');};
    clip.onerror=()=>{if(active.current===clip)say('Voice unavailable. Try another language.');};
    say('Playing scene '+(i+1));
    window.speechSynthesis.speak(clip);
  }
  function patch(changes){
    stop();
    revise({...doc,scenes:scenes.map((s,n)=>n===i?{...s,...changes}:s)});
  }
  function cue(n,changes){
    patch({sfx_cues:scene.sfx_cues.map((c,j)=>j===n?{...c,...changes}:c)});
  }
  function narration(){
    const rows=scenes.map((s,n)=>['Scene '+(n+1)+' · '+s.vo_file+' · '+s.durationFrames+' frames',s.explain_line].join('\r\n'));
    download('narration_script.txt',doc.title+'\r\n\r\n'+rows.join('\r\n\r\n'));
  }
  return <div className="grid items-start gap-5 lg:grid-cols-[280px_1fr]">
    <aside className="panel">
      <div className="eyebrow">Episode</div><h2 className="mt-2">{doc.title}</h2>
      <p className="hint">{scenes.length} scenes · {(total/fps).toFixed(2)} s</p>
      <div className="mt-5 grid max-h-[440px] gap-2 overflow-auto">
        {scenes.map((s,n)=><button className={'text-left '+(i===n?'selected':'')} aria-pressed={i===n} key={n}
          onClick={()=>{stop();select(n);}}>Scene {String(n+1).padStart(2,'0')}<span className="block truncate text-xs font-normal opacity-80">{s.background}</span></button>)}
      </div>
    </aside>
    <article className="panel">
      <div className="flex justify-between gap-2"><h2>Scene {i+1} · Narration</h2><span className="badge">{scene.durationFrames||0} frames</span></div>
      <label className="field">Explanation line<textarea rows={3} value={scene.explain_line}
        onChange={e=>patch({explain_line:e.target.value})}/></label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select aria-label="Language" className="w-auto" value={language} onChange={e=>{stop();languageTo(e.target.value);}}>
          <option value="hi-IN">Hindi</option><option value="en-IN">English (India)</option><option value="en-US">English (US)</option>
        </select>
        <button disabled={!scene.explain_line.trim()} onClick={preview}>▶ Preview</button>
        <button onClick={stop}>Stop</button><button onClick={()=>{stop();languageTo('hi-IN');}}>Reset preview</button>
      </div>
      <p className="hint" role="status">{status||'Preview only. The browser chooses an available voice and may use its own network service.'}</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <label className="field">Voice-over file<input value={scene.vo_file} onChange={e=>patch({vo_file:e.target.value})}/></label>
        <label className="field">Music ducking (dB)<input type="number" min="-60" max="0" value={scene.bgm_duck_db}
          onChange={e=>patch({bgm_duck_db:e.target.value===''?'':Number(e.target.value)})}/></label>
        <label className="field">Duration at 30 fps<input type="number" min="1" step="1" value={scene.durationFrames}
          onChange={e=>patch({durationFrames:e.target.value===''?'':Number(e.target.value)})}/></label>
        <div className="mt-5 self-end"><button onClick={()=>patch({durationFrames:estimateFrames(scene.explain_line)})}>Estimate from text</button></div>
      </div>
      <div className="mt-6 flex items-center justify-between border-t border-[#343b3d] pt-4"><h2>Sound cues</h2>
        <button onClick={()=>patch({sfx_cues:[...scene.sfx_cues,{id:sfx[0],atFrame:0}]})}>+ Add cue</button></div>
      {scene.sfx_cues.map((c,n)=><div key={n} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex-1">Effect<select value={c.id} onChange={e=>cue(n,{id:e.target.value})}>{sfx.map(id=><option key={id}>{id}</option>)}</select></label>
        <label className="w-28">Start frame<input type="number" min="0" step="1" value={c.atFrame} onChange={e=>cue(n,{atFrame:e.target.value===''?'':Number(e.target.value)})}/></label>
        <button onClick={()=>patch({sfx_cues:scene.sfx_cues.filter((_,j)=>j!==n)})}>Remove</button>
      </div>)}
      {report.errors.map((e,j)=><p role="alert" key={j} className="mt-3 text-sm text-rose-300">{e.path} · {e.message}</p>)}
      <div className="mt-6 flex flex-wrap gap-2">
        <button disabled={!report.valid} onClick={narration}>Export narration_script.txt</button>
        <button className="primary" disabled={!report.valid} onClick={()=>download('manifest.json',report.manifest)}>Export manifest.json</button>
      </div>
    </article>
  </div>;
}
