// One public Discord application. Both platforms receive the same sanitized track.
const MusicDiscord = (() => {
  const heartbeat = 10000;
  const lease = 26000;

  function activity(track, start) {
    if (!track) return null;
    const wide = (s) => s.length < 2 ? s + ' ♪' : s;
    const result = { type: 2, details: wide(track.title), state: wide(track.artists || 'Music Island') };
    if (track.durationMs) {
      result.timestamps = { start: Math.floor(start / 1000), end: Math.ceil((start + track.durationMs) / 1000) };
    }
    if (track.cover) result.assets = { large_image: track.cover, large_text: result.details };
    if (track.url) result.buttons = [{ label: 'Открыть трек', url: track.url }];
    return result;
  }

  // Keep the original start time through jitter in media session polling.
  // Refresh only on changes, seeks and a slow heartbeat, even with no visible UI.
  function timeline() {
    let last = '', sent = 0, start = 0;
    return (track, now, force = false) => {
      const signature = track ? JSON.stringify([track.source,track.id,track.title,track.artists,
        track.durationMs,track.cover,track.url]) : '-';
      const origin = track ? now - track.currentMs : 0;
      const changed = signature !== last || (track?.durationMs && Math.abs(start-origin) > 2500);
      if (!force && !changed && (!track || (now >= sent && now-sent < heartbeat))) return null;
      if (changed) start = origin;
      last = signature;
      sent = now;
      return {track,start};
    };
  }
  return {lease,heartbeat,activity,timeline};
})();
if (typeof module !== 'undefined') module.exports = MusicDiscord;
