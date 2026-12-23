import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {resolveManifest,fps} from '../src/resolver.js';

const html = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Registry-First Delta Video Compiler</title>
<link rel="stylesheet" href="./studio.css">
<style>
body{background:#0c1113;color:#f3f5f5;font:15px/1.45 system-ui,sans-serif;color-scheme:dark}
h2{font-size:18px;font-weight:650;letter-spacing:-.025em}
.panel{min-width:0;padding:clamp(16px,2.2vw,25px);border:1px solid #303a3d;border-radius:17px;background:#151c1f;overflow-wrap:anywhere}
.hint{color:#a6b1b6;font-size:13px;margin-top:9px}
.eyebrow{color:#a2b0b4;font:600 10px/1.5 system-ui;letter-spacing:.14em;text-transform:uppercase}
button,select,input,textarea{border:1px solid #394648;padding:10px 13px;border-radius:9px;background:#0f1619;color:#e3e9eb;font-size:14px;max-width:100%}
button{background:#222c30;font-weight:600;cursor:pointer;transition:background .15s}
button:hover:not(:disabled){border-color:#b9ea6c}
button.primary{background:#c5f775;border-color:#c5f775;color:#14210b}
button.primary:hover:not(:disabled){background:#d4ff91}
button.selected{color:#c5f775;background:#253523;border-color:#77a23d}
button:disabled{cursor:not-allowed;opacity:.44}
button.plain{border:0;padding:3px;background:none;color:#c5f775;font-size:13px}
input,select,textarea{width:100%;display:block;margin-top:5px}
select[aria-label=Language]{width:auto;margin:0}
label{color:#c3cbce;font-size:13px;min-width:0}
.field{display:block;margin-top:18px}
summary{cursor:pointer;font-size:13px;color:#bac8cd}
.chip,.badge{display:inline-block;border-radius:6px;padding:5px 9px;background:#222c2f;font-size:12px;overflow-wrap:anywhere}
:focus-visible{outline:2px solid #c5f775;outline-offset:2px}
</style></head><body><div id="root"></div><script type="module" src="./studio.js"></script></body></html>`;

// Emit the static entry during build so no extra HTML, CSS or config source files are required.
async function buildUI(){
  const {build}=await import('vite');
  const {default:tailwind}=await import('tailwindcss');
  await build({
    configFile:false,base:'./',
    css:{postcss:{plugins:[tailwind({content:['./src/**/*.{js,jsx}']})]}},
    build:{cssCodeSplit:false,rollupOptions:{
      input:'src/App.jsx',
      output:{entryFileNames:'studio.js',assetFileNames:'studio[extname]'}
    }},
    plugins:[{name:'static-entry',generateBundle(){
      this.emitFile({type:'asset',fileName:'index.html',source:html});
    }}]
  });
}

const readJSON=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const exists=file=>fs.statSync(file,{throwIfNoEntry:false})?.isFile()??false;
const loud='loudnorm=I=-14:TP=-1.0:LRA=11';
const statNames={measured_I:'input_i',measured_TP:'input_tp',measured_LRA:'input_lra',measured_thresh:'input_thresh',offset:'target_offset'};
const number=/^-?\d+(?:\.\d+)?$/;

function audioCommands(file,output,measure){
  const first=['-hide_banner','-nostats','-i',file,'-vn','-af',loud+':print_format=json','-f','null','-'];
  const command='ffmpeg '+first.join(' ');
  console.log('\n# Two-pass audio · '+file);
  let stats;
  if(measure&&exists(file)){
    const probe=spawnSync('ffmpeg',first,{encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024});
    const block=probe.stderr?.match(/\{\s*"input_i"[^}]+\}/)?.[0];
    if(probe.status===0&&block)stats=JSON.parse(block);
    if(stats&&!Object.values(statNames).every(k=>number.test(String(stats[k])))){
      console.warn('WARNING: Cannot normalize silence or non-finite measurements: '+file);
      console.log(command);
      return;
    }
    if(!stats)console.warn('WARNING: FFmpeg measurement unavailable. Printing PowerShell fallback.');
  }
  if(stats)console.log(command);
  else{
    console.log('$log = ('+command+' 2>&1 | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine');
    console.log(`if ($LASTEXITCODE -ne 0) { throw "Measurement failed for ${file}" }`);
    console.log(String.raw`$m = [regex]::Match($log, '(?s)\{\s*"input_i"[^}]+\}').Value | ConvertFrom-Json`);
    console.log(`if (!$m -or $m.input_i -match 'inf|nan') { throw "Invalid loudness measurement" }`);
  }
  const params=Object.entries(statNames).map(([filter,k])=>filter+'='+(stats?stats[k]:'$($m.'+k+')')).join(':');
  console.log('ffmpeg -hide_banner -n -i '+file+' -vn -af "'+loud+':'+params+':linear=true:print_format=summary" -ar 48000 -c:a pcm_s24le '+output);
}

function videoCommand(file,output){
  const filter='fps=30,scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1';
  console.log('\n# Vertical video · '+file);
  console.log('ffmpeg -hide_banner -n -i '+file+' -map 0:v:0 -an -vf "'+filter+'" -r 30 -fps_mode cfr -c:v libx264 -threads 4 -preset medium -crf 18 -pix_fmt yuv420p -movflags +faststart '+output);
}

function episode(){
  const args=process.argv.slice(2);
  const manifestPath=args.find(a=>!a.startsWith('--'))||'manifest.json';
  const custom=args.find(arg=>arg.startsWith('--registry='));
  const registry=readJSON(custom?custom.slice('--registry='.length):new URL('../public/registry.json',import.meta.url));
  const result=resolveManifest(readJSON(manifestPath),registry,{}, {fromExport:true});
  if(!result.valid){
    console.error(JSON.stringify({errors:result.errors},null,2));
    process.exitCode=1;
    return;
  }
  const {manifest,cached_assets,missing_assets}=result;
  fs.mkdirSync('out',{recursive:true});
  const sources={},missing=new Set(),videos=new Set(),voices=new Set();
  function inspect(file){
    if(!exists(file))missing.add(file);
    return file;
  }
  for(const id of [...cached_assets,...missing_assets]){
    const audio=/^(sfx|bgm)_/.test(id);
    const base=(audio?'audio/':'assets/')+id;
    const extensions=audio?['wav','mp3','ogg','m4a']:['png','webp','jpg','jpeg','mp4','mov','webm'];
    const file=inspect(extensions.map(e=>base+'.'+e).find(exists)||base+'.'+extensions[0]);
    sources[id]=file;
    if(/\.(mp4|mov|webm)$/i.test(file))videos.add(file);
  }
  let cursor=0;
  const scenes=manifest.scenes.map((scene,index)=>{
    if(scene.video_file)videos.add(inspect(scene.video_file));
    if(scene.explain_line.trim()||exists(scene.vo_file))voices.add(inspect(scene.vo_file));
    const startFrame=cursor;
    cursor+=scene.durationFrames;
    return {...scene,index,startFrame,endFrameExclusive:cursor,
      sfx_cues:scene.sfx_cues.map(c=>({...c,absoluteFrame:startFrame+c.atFrame}))};
  });
  for(const file of missing) console.warn('WARNING: Missing local file: '+file);
  console.log('# Run these commands in PowerShell from the project root. Existing outputs are protected by -n.');
  const normalized={};
  const output=(file,ext)=>'out/'+path.basename(file).replaceAll('.','_')+'_normalized.'+ext;
  for(const file of videos){
    normalized[file]=output(file,'mp4');
    videoCommand(file,normalized[file]);
  }
  if(!videos.size){
    console.log('# Example only. No scene video was specified or found.');
    videoCommand('assets/scene_01.mp4','out/scene_01_mp4_normalized.mp4');
  }
  const measure=args.includes('--measure');
  for(const file of voices){
    normalized[file]=output(file,'wav');
    audioCommands(file,normalized[file],measure);
  }
  if(!exists('audio/mix.wav'))console.log('\n# After mixing all tracks, supply audio/mix.wav for final program loudness.');
  audioCommands('audio/mix.wav','out/master.wav',measure);
  const props={...manifest,width:1080,height:1920,fps,durationInFrames:cursor,scenes,
    cached_assets,missing_assets,missing_files:[...missing],sources,normalized};
  fs.writeFileSync('out/remotion_props.json',JSON.stringify(props,null,2)+'\n');
  console.log('\n# Wrote out/remotion_props.json · '+scenes.length+' scenes · '+cursor+' frames · '+missing.size+' missing files');
}

try {
  if(process.argv[2]==='--build-ui')await buildUI();
  else episode();
} catch(e){
  console.error('Compiler: '+e.message);
  process.exitCode=1;
}
