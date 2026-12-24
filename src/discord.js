// One public Discord application. Both platforms receive the same sanitized track.
const MusicDiscord = (() => {
  const heartbeat = 10000;
  const lease = 26000;

  const download = 'https://github.com/luviel19/Music_Island/releases/latest';
  const services = new Map([
    ['ym', 'Яндекс Музыка'], ['sc', 'SoundCloud'], ['yt', 'YouTube'],
    ['sp', 'Spotify'], ['media', 'Системный плеер'],
  ]);
  // Only a known service code leaves the device, never a package or executable name.
  const mediaApps = new Map([
    ['spotify', 'sp'], ['com.spotify.music', 'sp'], ['com.spotify.lite', 'sp'],
    ['яндекс музыка', 'ym'], ['яндекс.музыка', 'ym'], ['yandex music', 'ym'], ['ru.yandex.music', 'ym'],
    ['youtube', 'yt'], ['youtube music', 'yt'], ['com.google.android.youtube', 'yt'],
    ['com.google.android.apps.youtube.music', 'yt'],
    ['soundcloud', 'sc'], ['com.soundcloud.android', 'sc'],
  ]);
  function mediaSource(app) {
    return mediaApps.get(String(app || '').trim().toLowerCase().replace(/\.exe$/, '')) || 'media';
  }
  function assets(track) {
    const source = services.has(track.source) ? track.source : 'media';
    const icon = 'https://luviel19.github.io/Music_Island/discord/' + source + '.png';
    // Discord can render large_text as a third line below state on listening cards.
    if (!track.cover) return {large_image: icon};
    return {large_image: track.cover, small_image: icon, small_text: services.get(source)};
  }
  function state(track) {
    const artist=track.artists || 'Music Island';
    const seconds=Math.floor(track.currentMs/1000);
    const at=track.paused && track.durationMs ? ' '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0') : '';
    const prefix=track.paused?'На паузе':'Играет';
    return [...(prefix+at+' · '+artist)].slice(0,128).join('');
  }
  // An idle selection or a preloaded track is not a pause.
  function playback() {
    let last;
    return (track,playing)=>{
      const key=track&&JSON.stringify([track.source,track.id,track.title,track.artists]);
      if (!key || (!playing && key!==last)) {last=null;return null}
      last=key;
      return {...track,paused:!playing};
    };
  }
  function activity(track, start) {
    if (!track) return null;
    const wide = (s) => s.length < 2 ? s + ' ♪' : s;
    const result = { type: 2, details: wide(track.title), state: state(track) };
    if (!track.paused && track.durationMs) {
      result.timestamps = { start: Math.floor(start / 1000), end: Math.ceil((start + track.durationMs) / 1000) };
    }
    result.assets = assets(track);
    result.buttons = [];
    if (track.url) result.buttons.push({ label: 'Открыть трек', url: track.url });
    result.buttons.push({ label:'Скачать Music Island', url:download });
    return result;
  }

  // Keep the original start time through jitter in media session polling.
  // Refresh only on changes, seeks and a slow heartbeat, even with no visible UI.
  function timeline() {
    let last = '', sent = 0, start = 0;
    return (track, now, force = false) => {
      const signature = track ? JSON.stringify([track.source,track.id,track.title,track.artists,
        track.durationMs,track.cover,track.url,!!track.paused,track.paused?Math.floor(track.currentMs/1000):0]) : '-';
      const origin = track && !track.paused ? now - track.currentMs : 0;
      const changed = signature !== last || (track?.durationMs && Math.abs(start-origin) > 2500);
      if (!force && !changed && (!track || (now >= sent && now-sent < heartbeat))) return null;
      if (changed) start = origin;
      last = signature;
      sent = now;
      return {track,start};
    };
  }
  return {lease,heartbeat,activity,timeline,state,playback,download,assets,mediaSource};
})();
if (typeof module !== 'undefined') module.exports = MusicDiscord;
