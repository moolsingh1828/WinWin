export const languages = ['hi-IN', 'en-IN', 'en-US'];
export const defaultVoice = { language: 'hi-IN', uri: '', pitch: 1, rate: 1 };
export function voiceKey(speaker, rows) {
  if (!speaker) return 'narrator';
  const person = rows.find((r) => r.id === speaker);
  return person?.voice ? 'voice/' + person.voice : 'character/' + speaker;
}
export function getSettings(storage, key) {
  const stored = JSON.parse(storage.getItem('winwin-voice/v1/' + key) || '{}');
  return {
    language: languages.includes(stored?.language) ? stored.language : defaultVoice.language,
    uri: typeof stored?.uri === 'string' ? stored.uri : '',
    pitch: stored?.pitch >= 0.5 && stored?.pitch <= 1.5 ? Number(stored.pitch) : 1,
    rate: stored?.rate >= 0.5 && stored?.rate <= 1.5 ? Number(stored.rate) : 1,
  };
}
export function localVoices(voices, language) {
  return voices.filter(
    (v) =>
      v.localService && v.voiceURI && v.lang.replaceAll('_', '-').toLowerCase() === language.toLowerCase(),
  );
}
export function clipFrames(duration) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 36000)
    throw Error('Choose a playable recording up to 10 hours.');
  return Math.ceil(duration * 30);
}
export function recordingName(name) {
  if (!/^[A-Za-z0-9_-]+\.(wav|mp3|m4a|ogg)$/i.test(name))
    throw Error('Use a WAV, MP3, M4A or OGG name with English letters, numbers, underscores or hyphens.');
  return 'audio/' + name;
}

// Worker defaults for the two built-in stand-ins. A character-specific file takes priority.
export function piperModel(id) {
  if (id === 'char_lomdi') return 'hi_IN-priyamvada-medium';
  if (id === 'char_bhalu_bhai') return 'hi_IN-rohan-medium';
  return id;
}
