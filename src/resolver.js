export const maxNewPerEpisode = 2;
export const fps = 30;
const groups = ['characters', 'backgrounds', 'essentials'];
const idPattern = /^(char|bg|prop|sfx|bgm)_[a-z0-9]+(?:_[a-z0-9]+)*$/;
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const validID = x => typeof x === 'string' && x.length <= 80 && idPattern.test(x);

export function estimateFrames(text = '') {
  const words = String(text).trim().split(/\s+/u).filter(Boolean).length;
  return Math.max(60, Math.ceil((words / 2.5 + 0.5) * fps));
}

export function catalogPrompt(registry) {
  const ids = Object.fromEntries(groups.map(k => [k, registry[k]]));
  return [
    'Return ONE strict JSON object. No markdown, extra keys or comments.',
    'Catalog IDs: ' + JSON.stringify(ids),
    'Shape: {"title":"...","asset_requests":[],"scenes":[{"background":"bg_ID","characters":["char_ID"],"props":[],"explain_line":"...","vo_file":"audio/vo_01.wav","sfx_cues":[{"id":"sfx_ID","atFrame":0}],"bgm":null,"bgm_duck_db":-12,"durationFrames":90}]}',
    'Replace placeholders. Use only listed IDs. Use [] for silence, bgm_ID or null for music. 30 fps, integer cue frames within scene, sequential VO paths.',
    'Optional speaker must be a character ID in that scene or null for narration. Use one spoken line per scene.',
    'Only if essential, request up to 2 new IDs in asset_requests as {"id":"prop_new_name","description":"short brief"}. Use char_, bg_, prop_, sfx_ or bgm_ prefixes. Never approve requests yourself.',
    'Episode brief: '
  ].join('\n');
}

export function resolveManifest(input, registry, decisions = {}, options = {}) {
  const errors = [], requests = [], known = new Set(), refs = new Set();
  const requested = new Map(), unknown = new Set(), cached = new Set();
  const error = (code, path, message) => errors.push({code, path, message});
  let manifest = null;
  const result = () => ({
    valid: errors.length === 0, errors, requests, manifest,
    cached_assets: [...cached], unknown_ids: [...unknown],
    missing_assets: requests.filter(r => r.status !== 'rejected').map(r => r.id),
    approved: requests.filter(r => r.status === 'approved').length
  });
  try {
    for (const group of groups) {
      const prefixes = {characters:['char'], backgrounds:['bg'], essentials:['prop','sfx','bgm']}[group];
      if (!Array.isArray(registry?.[group])) {
        error('registry', group, 'Missing catalog array.');
        return result();
      }
      for (const id of registry[group]) {
        if (!validID(id) || !prefixes.includes(id.split('_')[0]) || known.has(id)) {
          error('registry', group, 'Invalid or duplicate catalog ID.');
          return result();
        }
        known.add(id);
      }
    }
    let data;
    try { data = typeof input === 'string' ? JSON.parse(input) : input; }
    catch (e) { error('json', '$', e.message); return result(); }
    if (!object(data) || !Array.isArray(data.scenes) || !data.scenes.length) {
      error('schema', 'scenes', 'Provide a JSON object with at least one scene.');
      return result();
    }
    function list(value, path) {
      if (value === undefined) return [];
      if (Array.isArray(value)) return value;
      error('schema', path, 'Expected an array.');
      return [];
    }
    function keys(o, allowed, path) {
      for (const k of Object.keys(o)) {
        if (!allowed.includes(k)) error('field', path + '.' + k, 'Unsupported field.');
      }
    }
    keys(data, ['title','asset_requests','scenes','fps'], '$');
    if (data.fps !== undefined && data.fps !== fps) error('fps','fps','Use 30 fps.');
    if (typeof data.title !== 'string' || !data.title.trim()) error('title','title','Enter an episode title.');
    list(data.asset_requests, 'asset_requests').forEach((r,i) => {
      const path = 'asset_requests[' + i + ']';
      if (!object(r) || !validID(r.id) || typeof r.description !== 'string' || !r.description.trim()) {
        error('request', path, 'Supply a valid prefixed ID and description.');
        return;
      }
      keys(r,['id','description','status'],path);
      if (known.has(r.id) || requested.has(r.id)) {
        error('duplicate', path, 'Already cataloged or requested: ' + r.id);
        return;
      }
      // Never trust approvals pasted from an LLM. Only the local CLI reads exported decisions.
      const choice = options.fromExport ? r.status : decisions?.[r.id];
      const status = ['approved','rejected'].includes(choice) ? choice : 'pending';
      const entry = {id:r.id, description:r.description.trim(), status};
      requested.set(r.id,entry);
      requests.push(entry);
      if (status === 'pending') error('pending',path,'Review ' + r.id + ' before export.');
    });
    const active = requests.filter(r => r.status !== 'rejected');
    if (active.length > maxNewPerEpisode) error('cap','asset_requests','At most two new assets. Reject or remove extras.');
    function reference(id, type, path) {
      if (!validID(id) || !id.startsWith(type + '_')) {
        error('type',path,'Expected a ' + type + '_ ID.');
        return;
      }
      refs.add(id);
      if (known.has(id)) cached.add(id);
      else if (!requested.has(id)) {
        unknown.add(id);
        error('unknown',path,'Unknown ID ' + id + '. Replace it or declare an asset request.');
      } else if (requested.get(id).status === 'rejected') {
        error('rejected',path,'Replace or remove rejected ID ' + id + '.');
      }
    }
    const scenes = data.scenes.map((s,i) => {
      const path = 'scenes['+i+']';
      if (!object(s)) {error('schema',path,'Expected a scene object.'); return null;}
      keys(s,['characters','background','props','explain_line','vo_file','sfx_cues','bgm','bgm_duck_db','durationFrames','video_file','speaker'],path);
      reference(s.background,'bg',path+'.background');
      const characters = list(s.characters,path+'.characters');
      if(s.speaker!=null && (typeof s.speaker!=='string'||!characters.includes(s.speaker)))
        error('speaker',path+'.speaker','Choose a speaker from this scene’s characters or use null for narration.');
      const props = list(s.props,path+'.props');
      characters.forEach((id,n)=>reference(id,'char',path+'.characters['+n+']'));
      props.forEach((id,n)=>reference(id,'prop',path+'.props['+n+']'));
      if (s.bgm != null) reference(s.bgm,'bgm',path+'.bgm');
      const line = s.explain_line ?? '';
      if (typeof line !== 'string') error('line',path+'.explain_line','Expected text.');
      const duration = s.durationFrames ?? estimateFrames(typeof line==='string'?line:'');
      if (!Number.isSafeInteger(duration) || duration<1 || duration>1080000) error('duration',path+'.durationFrames','Use 1–1,080,000 whole frames.');
      const cues = list(s.sfx_cues,path+'.sfx_cues');
      cues.forEach((cue,n)=>{
        const loc=path+'.sfx_cues['+n+']';
        if (!object(cue)) {error('cue',loc,'Use {id, atFrame}.'); return;}
        keys(cue,['id','atFrame'],loc);
        reference(cue.id,'sfx',loc+'.id');
        if (!Number.isInteger(cue.atFrame)||cue.atFrame<0||cue.atFrame>=duration)
          error('timing',loc+'.atFrame','Cue must fall within this scene.');
      });
      const duck = s.bgm_duck_db ?? -12;
      if (!Number.isFinite(duck)||duck>0||duck< -60) error('duck',path+'.bgm_duck_db','Use −60 to 0 dB.');
      const vo = s.vo_file ?? ('audio/vo_'+String(i+1).padStart(2,'0')+'.wav');
      if (typeof vo !== 'string'||!/^audio\/[A-Za-z0-9_-]+\.(wav|mp3|m4a|ogg)$/i.test(vo))
        error('path',path+'.vo_file','Use audio/name.wav, .mp3, .m4a or .ogg.');
      if (s.video_file !== undefined && (typeof s.video_file !== 'string'||!/^assets\/[A-Za-z0-9_-]+\.(mp4|mov|webm)$/i.test(s.video_file)))
        error('path',path+'.video_file','Use assets/name.mp4, .mov or .webm.');
      return {...s,characters,props,explain_line:line,vo_file:vo,sfx_cues:cues,bgm:s.bgm??null,bgm_duck_db:duck,durationFrames:duration};
    });
    for (const r of active) if (!refs.has(r.id)) error('unused',r.id,'Unused request. Reject it or reference it in a scene.');
    if (!errors.length) manifest={title:data.title.trim(),fps,asset_requests:active,scenes};
  } catch {
    error('invalid','$','Invalid manifest or registry data.');
  }
  return result();
}
