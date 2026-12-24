// Данные хранятся на устройстве. В историю не попадают URL потоков, ключи и изображения.
const MusicLibrary = (() => {
  const sources = ['ym','sc','yt'];
  const day = time => {
    const d = new Date(time);
    return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(x=>String(x).padStart(2,'0')).join('-');
  };
  function track(source,t) {
    if (!t || !t.title) return null;
    const short = (v,n=180) => String(v ?? '').slice(0,n);
    return {source, id:short(t.id,128), title:short(t.title), artists:short(t.artists), durationMs:+t.durationMs||0};
  }
  function queue(state,changed) {
    const refresh = () => {
      if (state.tailOrig) state.tailOrig = state.queue.slice(state.idx+1).filter(t=>!t.smart);
      changed();
    };
    return {
      move(from,to) {
        const a=state.base+from,b=state.base+to;
        if (![a,b].every(i=>Number.isInteger(i)&&i>state.idx&&i<state.queue.length)||a===b) return false;
        state.queue.splice(b,0,state.queue.splice(a,1)[0]); refresh(); return true;
      },
      insert(item) {
        if (!item?.id||state.idx<0) return false;
        const found=state.queue.findIndex((t,i)=>i>state.idx&&t.id===item.id);
        if(found>state.idx) state.queue.splice(found,1);
        state.queue.splice(state.idx+1,0,item);refresh();return true;
      },
      items:()=>state.queue.slice(Math.max(0,state.idx),state.idx+20),
    };
  }
  function create(storage) {
    let rows=[], current, last=0, previous=null, saved=0, skipping=0;
    const key='island:plays:1';
    try {const v=JSON.parse(storage.getItem(key));if(Array.isArray(v))rows=v.slice(-4000)} catch {}
    function save() {try {storage.setItem(key,JSON.stringify(rows));}catch {}}
    function update(source,t,playing,position,now=Date.now()) {
      if (current && previous?.playing && now>last && now-last<15000) {
        const ms=now-last;
        current.ms+=ms;
        const h=new Date(last).getHours();
        current.hours[h]=(current.hours[h]||0)+ms;
      }
      const id=t && [source,t.id,t.title,t.artists].join('|');
      const changed=previous?.id!==id || (previous?.position>15000 && position<1500 &&
          previous.position >= (previous.duration||Infinity)-2500 && playing);
      if (changed || (current && day(current.start)!==day(now))) {
        if (changed && current && skipping && now-skipping<6000) current.skipped=true;
        skipping=0;current=null;save();
      }
      if (!current && playing && t?.title) {
        current={...track(source,t),start:now,ms:0,hours:{},skipped:false};
        rows.push(current); if(rows.length>4000) rows.shift();
      }
      if((playing&&now-saved>=12000)||(!playing&&previous?.playing)) {saved=now;save()}
      previous={playing,id,position,duration:t?.durationMs};last=now;
    }
    return {update,save,skip(time=Date.now()){if(current)skipping=time},all:()=>rows.slice().reverse(),
      clear(){rows=[]; current=null; skipping=0; save()}};
  }
  function stats(list) {
    const artists=new Map(), songs=new Map(),hours=Array(24).fill(0);
    let time=0,skips=0;
    for(const row of list) {
      time+=row.ms;
      if(row.skipped)skips++;
      for(const [h,ms] of Object.entries(row.hours))hours[h]+=ms;
      if(row.ms<1000)continue;
      const name=row.artists||'Без исполнителя', song=row.title+' · '+name;
      artists.set(name,(artists.get(name)||0)+row.ms);
      songs.set(song,(songs.get(song)||0)+1);
    }
    const rank=m=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,5);
    return {time,skips,hours,artists:rank(artists),songs:rank(songs)};
  }
  // The relay only receives numeric buckets. Never include remote reports
  // when building a device's snapshot, even after reconnecting.
  function totals(rows,now=Date.now()){
    const boundary=new Date(now);
    boundary.setDate(boundary.getDate()-30);
    const oldest=day(boundary),today=day(now),days=new Map();
    for(const row of rows){
      if(row.ms<1000)continue;
      const date=day(row.start);
      const key=date<oldest?'*':date>today?today:date;
      if(!days.has(key))days.set(key,[key,0,0,0,...Array(24).fill(0)]);
      const bucket=days.get(key);
      bucket[1]+=row.ms;bucket[2]++;if(row.skipped)bucket[3]++;
      for(const [h,ms] of Object.entries(row.hours))bucket[4+Number(h)]+=ms;
    }
    return [...days.values()];
  }
  function combined(rows,others,since){
    const summary=stats(rows);
    summary.count=rows.length;
    summary.devices=[];
    const cutoff=since?day(since):'';
    for(const {id,days} of others){
      let time=0;
      for(const [key,ms,plays,skips,...hours] of days){
        if(cutoff&&(key==='*'||key<cutoff))continue;
        time+=ms;summary.count+=plays;summary.skips+=skips;
        for(let i=0;i<24;i++)summary.hours[i]+=hours[i];
      }
      summary.devices.push({id,time});
      summary.time+=time;
    }
    return summary;
  }
  return {day,track,queue,create,stats,sources,totals,combined};
})();
if(typeof module!=='undefined')module.exports=MusicLibrary;
