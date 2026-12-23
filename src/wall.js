const get=s=>document.querySelector(s),ctx=get('canvas').getContext('2d');
let cover;
window.watch(f=>{
 if(cover!==f.cover){cover=f.cover;for(const img of document.images){if(cover)img.src=cover;else img.removeAttribute('src')}}
 get('b').textContent=f.title||'Music Island';get('span').textContent=f.artist||'';get('p').textContent=f.words||'';
 get('progress').value=f.position/Math.max(1,f.duration);
 ctx.clearRect(0,0,1024,172);SoundArt.paint(ctx,f.mode,f.bands,1024,172,performance.now(),f.color);
});