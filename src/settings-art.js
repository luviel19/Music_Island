// Static line art is drawn once per panel. Only the small active meter animates.
const SettingsArt = (() => {
  function ribbon() {
    const canvas = document.createElement('canvas');
    canvas.width = 880;
    canvas.height = 232;
    canvas.setAttribute('aria-hidden', 'true');
    const g = canvas.getContext('2d');
    const spectrum = g.createLinearGradient(0, 0, canvas.width, 0);
    for (const [stop, ink] of [[0,'#96edff'],[.21,'#aa8bff'],[.48,'#ede6ff'],[.77,'#ffadd8'],[1,'#ffbd91']]) {
      spectrum.addColorStop(stop, ink);
    }
    g.strokeStyle = spectrum;
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < 36; i++) {
        const t = i / 35;
        g.lineWidth = i === 0 ? 2 : 1;
        g.globalAlpha = (.12 + .59 * (1-t)**3) * (layer ? .5 : 1);
        g.beginPath();
        for (let x = 0; x <= 880; x += 2) {
          const u = x / 880;
          const y = layer
            ? 139 + 38 * Math.sin(u*19 - t*3) + 32 * Math.cos(u*10 + t)
            : 118 + 56*Math.sin(13*u - .75 + 2.5*t) + 27*Math.cos(21*u + t*4) - 25*t;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    return canvas;
  }

  function meter(canvas, mode, levels, now, color) {
    const {width:w, height:h} = canvas;
    const g = canvas.getContext('2d');
    g.clearRect(0,0,w,h);
    SoundArt.paint(g, mode, levels, w, h, now, color);
  }

  function sample(mode) {
    const canvas = document.createElement('canvas');
    canvas.width = mode === 'ring' ? 84 : 126;
    canvas.height = 72;
    const levels = Array.from({length:18}, (_, i) =>
      .17 + .53*Math.sin(i*.72)**2 + .2*Math.cos(i*.32)**2);
    meter(canvas,mode,levels,0,'213,204,255');
    return canvas;
  }

  function preview(root, pref, el) {
    const tray = el('div','style-scene'), capsule = el('div','sample-island');
    const cover = el('img'), background = el('img','sample-bg'), art = el('div','sample-art');
    const info = el('div','sample-text'), title = el('b'), artist = el('small');
    const visual = el('canvas');
    cover.alt = background.alt = '';
    visual.width = 150;
    visual.height = 78;
    art.append(cover);
    info.append(title,artist);
    capsule.append(background,art,info,visual);
    tray.append(ribbon(),capsule);
    root.append(tray);
    let last, lastArt, lastMode, wasPlaying;
    const themeCover = el('img');
    themeCover.alt = '';
    function sync(now, bands, force=false) {
      const t = T.track, src = t?.cover;
      if (force || t !== last || src !== lastArt) {
        last = t;
        lastArt = src;
        for (const im of [cover, background, themeCover]) setCover(im,src);
        title.textContent = t?.title || 'Music Island';
        artist.textContent = t?.artists || P?.name || 'Моя музыка';
      }
      capsule.classList.toggle('short',pref.minimal);
      if (!force && lastMode === pref.viz && wasPlaying === T.playing && (!motion || !T.playing)) return;
      lastMode = pref.viz;
      wasPlaying = T.playing;
      const levels = T.playing && motion ? bands : [.2,.45,.26,.34,.72,.44,.55,.92,.72,.4,.32,.49,.79,.51,.28,.45,.3,.2];
      meter(visual,pref.viz,levels,now,ACC);
    }
    return {sync,themeCover};
  }

  function devices(el, icon, state) {
    const scene=el('div','connection-art '+state);
    scene.setAttribute('aria-hidden','true');
    const wave=el('div','signal');
    for (const height of [5,10,16,8,21,30,14,24,11,16,8,4]) {
      const line=el('i');
      line.style.height=height+'px';
      wave.append(line);
    }
    scene.innerHTML=icon('monitor')+icon('phone');
    scene.lastChild.before(wave);
    return scene;
  }
  return {sample,preview,devices};
})();

