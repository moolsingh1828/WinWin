import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import 'tailwindcss/tailwind.css';
import ManifestImporter from './components/ManifestImporter.jsx';
import AudioPlanner from './components/AudioPlanner.jsx';
import {resolveManifest} from './resolver.js';

const sample = JSON.stringify({
  title:'The missing crown',
  asset_requests:[{id:'prop_lantern',description:'A brass lantern with warm amber glass.'}],
  scenes:[
    {background:'bg_jungle_clearing',characters:['char_sheru_bhai','char_lomdi'],props:['prop_crown'],
      explain_line:'Sheru Bhai ne apna taaj ek pal ke liye utaara.',vo_file:'audio/vo_01.wav',
      sfx_cues:[{id:'sfx_whoosh',atFrame:12}],bgm:'bgm_tension_loop',bgm_duck_db:-12,durationFrames:135},
    {background:'bg_night_camp',characters:['char_sheru_bhai'],props:['prop_lantern'],
      explain_line:'Raat hui toh taaj ki jagah sirf ek suraag mila.',vo_file:'audio/vo_02.wav',
      sfx_cues:[],bgm:'bgm_tension_loop',bgm_duck_db:-16,durationFrames:150}
  ]
},null,2);

const storageKey='delta-compiler/v1';
function initial(){
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(typeof saved?.text==='string' && saved.decisions && typeof saved.decisions==='object') return saved;
  }catch{}
  return {text:sample,decisions:{}};
}
function download(name,body){
  const json=name.endsWith('.json');
  const blob=new Blob([json?JSON.stringify(body,null,2):body],{type:json?'application/json':'text/plain;charset=utf-8'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
function App(){
  const [registry,setRegistry]=useState(null);
  const [failure,setFailure]=useState(false);
  const [draft,update]=useState(initial);
  const [saved,setSaved]=useState(true);
  const [tab,setTab]=useState(0);
  useEffect(()=>{
    fetch('./registry.json',{cache:'no-store'}).then(r=>{
      if(!r.ok)throw Error();
      return r.json();
    }).then(r=>{
      if(resolveManifest(sample,r).errors.some(e=>e.code==='registry'))throw Error();
      setRegistry(r);
    }).catch(()=>setFailure(true));
  },[]);
  useEffect(()=>{
    try{localStorage.setItem(storageKey,JSON.stringify(draft));setSaved(true);}
    catch{setSaved(false);}
  },[draft]);
  if(!registry)return <main className="p-12">{failure?'Cannot read registry.json. Check the static build and reload.':'Opening catalog…'}</main>;
  const report=resolveManifest(draft.text,registry,draft.decisions);
  const replace=text=>update({text,decisions:{}});
  const revise=manifest=>update({...draft,text:JSON.stringify(manifest,null,2)});
  const decide=(id,status)=>update({...draft,decisions:{...draft.decisions,[id]:status}});
  const count=registry.characters.length+registry.backgrounds.length+registry.essentials.length;
  return <div className="min-h-screen">
    <header className="border-b border-[#343b3d] bg-[#111719]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4 sm:px-9">
        <div className="flex items-center gap-3">
          <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#c5f775"/><path d="M6 27 18 6l12 21H6zm8-5h8l-4-7z" fillRule="evenodd" fill="#17221a"/></svg>
          <div><div className="font-bold tracking-tight">Delta <span className="font-normal text-zinc-400">/ ReelDesk</span></div><p className="eyebrow">Production studio</p></div>
        </div>
        <div className="flex items-center gap-4 text-xs text-zinc-400"><span className="hidden sm:block">{count} catalog IDs</span><span className={saved?'text-lime-200':'text-amber-300'}>● {saved?'Saved on device':'Session only'}</span></div>
      </div>
    </header>
    <main className="mx-auto max-w-7xl px-5 py-7 sm:px-9">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Registry-First Delta Video Compiler</h1>
      <p className="mt-2 text-sm text-zinc-400">Reuse your catalog, review new assets and plan narration before rendering locally.</p>
      <nav className="my-6 flex flex-wrap items-center gap-2 border-b border-[#30383b] pb-4">
        {['Manifest','Audio plan'].map((label,i)=><button key={label} aria-pressed={tab===i} className={tab===i?'primary':''}
          disabled={i===1&&!report.valid&&tab===0} onClick={()=>{if(i===1&&report.valid)revise(report.manifest);setTab(i);}}>0{i+1} &nbsp;{label}</button>)}
        <span className="ml-auto font-mono text-xs text-zinc-400">9:16 · 1080 × 1920 · 30 FPS</span>
      </nav>
      {tab===0?<ManifestImporter {...{registry,report,decide,download}} text={draft.text} replace={replace}
        sample={sample} next={()=>{revise(report.manifest);setTab(1);}}/>:
        <AudioPlanner {...{registry,report,download,revise}} decisions={draft.decisions} text={draft.text}/>}
      <footer className="mt-7 flex flex-wrap justify-between gap-3 border-t border-[#30383b] py-4 text-xs text-zinc-400">
        <span>Local worker · place manifest.json beside package.json</span><code>npm run episode</code>
      </footer>
    </main>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
