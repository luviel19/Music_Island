// Один и тот же визуализатор в острове, настройках и на втором экране.
const SoundArt = (() => {
  const themes = {cover:'Обложка',glass:'Liquid Glass',neon:'Neon',amoled:'AMOLED',aurora:'Aurora',vinyl:'Vinyl',particles:'Particles'};
  const modes = {bars:'Столбики',wave:'Волна',dots:'Точки',mirror:'Зеркало',liquid:'Жидкость',ring:'Кольцо'};
  const tau=Math.PI*2;
  function paint(g,mode,bands,w,h,now,color) {
    const n=bands.length, step=w/n;
    const c=(v)=>'rgba('+color+','+v+')';
    const y=i=>Math.max(0,Math.min(1,bands[Math.max(0,Math.min(i,n-1))]||0));
    g.save();
    const grad=g.createLinearGradient(0,h,0,0);
    grad.addColorStop(0,c(.88));grad.addColorStop(.8,c(.48));grad.addColorStop(1,'#ffffff8c');
    g.fillStyle=g.strokeStyle=grad;
    g.lineWidth=Math.max(1.3,h*.012);g.lineCap='round';
    if(mode==='ring'){
      const size=Math.min(w,h),r=size*.285;
      g.translate(w/2,h/2);
      for(let i=0;i<96;i++){
        const a=tau*i/96,level=y(Math.floor(Math.abs(1-i/48)*(n-1)));
        g.strokeStyle=c(.95);g.lineWidth=size*.013;g.beginPath();
        g.moveTo(Math.cos(a)*r,Math.sin(a)*r);const l=r+size*(.018+level*.178);
        g.lineTo(Math.cos(a)*l,Math.sin(a)*l);g.stroke();
      }
    } else if(mode==='wave'||mode==='liquid'){
      const fluid=mode==='liquid';
      for(let k=0;k<3;k++){
        const v=i=>h*(.88-y(i)*(.65-.11*k)+.055*Math.cos(i*.85+now/410+k*1.7));
        g.beginPath();g.moveTo(-2,v(0));
        for(let i=0;i<n;i++)g.quadraticCurveTo((i+.5)*step,v(i),(i+1)*step,(v(i)+v(i+1))/2);
        g.strokeStyle=c(.85-k*.18);g.stroke();g.lineTo(w,h);g.lineTo(0,h);g.closePath();
        g.fillStyle=c(fluid?.24:.055);g.fill();
      }
    } else for(let i=0;i<n;i++){
      const x=step*(i+.5), amount=y(i);
      if(mode==='dots'){
        const r=Math.min(step*.32,h*.024);
        for(let j=0;j<=amount*h/(r*3.1);j++){
          g.beginPath();g.arc(x,h-r-j*r*3.1,r,0,tau);g.fill();
        }
      } else {
        const height=Math.max(h*.035,h*amount*.95);
        const mid=mode==='mirror'?h*.54:h-height/2;
        g.beginPath();g.roundRect(x-step*.36,mid-height/2,step*.72,height,step*.24);g.fill();
      }
    }
    g.restore();
  }
  function card(rows,period,color,report=MusicLibrary.stats(rows)) {
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
    const g=canvas.getContext('2d'); g.fillStyle='#0c0c14'; g.fillRect(0,0,1080,1350);
    const bg=g.createRadialGradient(940,60,0,940,60,1020);
    bg.addColorStop(0,'rgba('+color+',.62)');bg.addColorStop(1,'rgba('+color+',0)');
    g.fillStyle=bg;g.fillRect(0,0,1080,1350);
    const label=(txt,y,size,bold=600,x=80,ink='white',max=915)=>{
      g.fillStyle=ink;g.font=bold+' '+size+'px "Segoe UI", sans-serif';g.fillText(txt,x,y,max);
    };
    const muted='#cecdd9',accent='rgb('+color+')';
    label('Music Island',113,43,750);label(period,113,36,500,700,muted,300);
    label(Math.floor(report.time/3600000)+' ч '+Math.floor(report.time/60000%60)+' мин',340,125,750);
    label('Моя музыка',414,45,450,86,muted);
    g.save();g.translate(80,492);
    const peak=Math.max(1,...report.hours);
    paint(g,'bars',report.hours.map(v=>v/peak),920,234,0,color);g.restore();
    for(let i=0;i<4;i++)label(i*6+' ч',775,30,450,85+i*229,muted);
    label(report.devices?.length?'ИСПОЛНИТЕЛЬ НА ЭТОМ УСТРОЙСТВЕ':'ЛЮБИМЫЙ ИСПОЛНИТЕЛЬ',895,28,600,80,accent);
    label(report.artists[0]?.[0]||'—',971,62,700);
    label(report.devices?.length?'ТРЕК НА ЭТОМ УСТРОЙСТВЕ':'ТРЕК НА ПОВТОРЕ',1080,28,600,80,accent);
    label(report.songs[0]?.[0]||'—',1151,57,700);
    label('Прослушиваний  '+(report.count??rows.length)+'      Пропусков  '+report.skips,1271,34,500,80,muted);
    return canvas.toDataURL('image/png');
  }
  return {themes,modes,paint,card};
})();
