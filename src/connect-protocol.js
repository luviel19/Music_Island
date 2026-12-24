// A deliberately small data model shared by the relay, LAN host and both players.
const IslandProtocol=(()=>{
  const text=(s,n=180)=>typeof s==='string'?s.slice(0,n):'';
  const num=(v,max=86400000)=>Number.isFinite(v)?Math.min(max,Math.max(0,v)):0;
  const array=(v,n)=>Array.isArray(v)?v.slice(0,n):[];
  function track(t){
    if(!t||!['ym','sc','yt','sp','media'].includes(t.source)||typeof t.id!=='string')throw Error('track');
    return {source:t.source,id:text(t.id,128),title:text(t.title),artists:text(t.artists),durationMs:num(t.durationMs)};
  }
  function shareable(t){
    const it=track(t);
    if(!['ym','sc','yt'].includes(it.source)||!/^[a-zA-Z0-9_-]{1,128}$/.test(it.id))throw Error('source');
    return it;
  }
  // A listener resolves the catalogue ID with their own account. Stream URLs,
  // lyrics, the queue, local files and device settings never cross this boundary.
  function listeningState(data){
    if(data?.track==null)return {track:null,playing:false,currentMs:0};
    const item=shareable(data.track);
    if(!(item.source==='yt'?/^[\w-]{11}$/:/^\d{1,20}$/).test(data.track.id)||!item.title.trim())throw Error('track');
    return {track:item,playing:data.playing===true,currentMs:Math.round(num(data.currentMs,item.durationMs||86400000))};
  }
  const eqLevel=v=>Number.isFinite(v)?Math.max(-12,Math.min(12,v)):0;
  function style(s){
    const eq=s?.eq;
    return {theme:text(s?.theme,20),viz:text(s?.viz,20),minimal:!!s?.minimal,
      eq:{on:!!eq?.on,preset:text(eq?.preset,48),bands:array(eq?.bands,10).map(eqLevel),preamp:eqLevel(eq?.preamp),
        custom:array(eq?.custom,10).map(p=>({name:text(p?.name,36),bands:array(p?.bands,10).map(eqLevel),preamp:eqLevel(p?.preamp)}))}};
  }
  function state(s){
    return {track:s.track?track(s.track):null,playing:!!s.playing,liked:!!s.liked,canLike:!!s.canLike,canSeek:!!s.canSeek,
      volume:Number.isFinite(s.volume)?num(s.volume,1):null,currentMs:num(s.currentMs),words:text(s.words,300),
      lines:array(s.lines,23).map(l=>({s:text(l?.s,260),t:num(l?.t)})),synced:!!s.synced,
      sing:{words:array(s.sing?.words,50).map(w=>({text:text(w?.text,48),t:num(w?.t)}))},
      queue:array(s.queue,19).filter(Boolean).map(track),style:style(s.style),
      art:typeof s.art==='string'&&s.art.length<=15500&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(s.art)?s.art:''};
  }
  // Only public catalogue links and artwork. Do not copy stream URLs, cookies,
  // local media IDs (which may contain package names), data URIs or file paths.
  function presence(data){
    if(data===null)return null;
    const source=data?.source;
    if(!['ym','yt','sc','sp','media'].includes(source))throw Error('source');
    const label=v=>Array.from(text(v,256).replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim()).slice(0,100).join('');
    const title=label(data.title), artists=label(data.artists);
    if(!title)throw Error('title');
    const durationMs=Math.round(num(data.durationMs));
    const currentMs=durationMs?Math.round(num(data.currentMs,durationMs)):0;
    let url='',cover='';
    const id=text(data.id,128);
    if(source==='ym'&&/^\d{1,20}$/.test(id))url='https://music.yandex.ru/track/'+id;
    if(source==='yt'&&/^[\w-]{11}$/.test(id))url='https://www.youtube.com/watch?v='+id;
    if(source==='sp'&&/^[A-Za-z0-9]{22}$/.test(id))url='https://open.spotify.com/track/'+id;
    const link=text(data.url,512);
    if(source==='sc'&&/^https:\/\/soundcloud\.com\/[\w-]+\/[\w-]+\/?$/.test(link))url=link;
    const image=text(data.cover,512);
    if(typeof data.cover==='string'&&data.cover.length<=512&&
       /^https:\/\/(?:avatars\.yandex\.(?:net|ru)|i(?:[1-4])?\.sndcdn\.com|i\.scdn\.co|i\.ytimg\.com|img\.youtube\.com|lh3\.googleusercontent\.com)\/[a-zA-Z0-9_.\/-]+$/.test(image)&&!image.includes('..'))cover=image;
    return {source,id:url&&source!=='sc'?id:'',title,artists,durationMs,currentMs,cover,url,paused:data.paused===true};
  }
  function command({action,data}){
    if(action==='presence')return {action,data:presence(data)};
    if(['toggle','prev','next','like'].includes(action))return {action};
    if(['seek','volume'].includes(action)&&Number.isFinite(data))return {action,data:num(data,action==='seek'?86400000:1)};
    if(action==='pause'||action==='insert')return {action,data:shareable(data)};
    if(action==='style'&&data)return {action,data:style(data)};
    if(action==='transfer')return {action,data:{track:shareable(data.track),currentMs:num(data.currentMs),queue:array(data.queue,19).map(shareable)}};
    throw Error('unsupported');
  }
  // Local calendar day, duration, play count, skip count and 24 hours.
  // '*' is the combined bucket for days outside the 30-day view.
  function totals(days){
    if(!Array.isArray(days)||days.length>32)throw Error('days');
    const seen=new Set();
    return days.map(row=>{
      if(!Array.isArray(row)||row.length!==28)throw Error('day');
      const [date,ms,count,skips,...hours]=row;
      if(typeof date!=='string'||! /^(?:\*|\d{4}-\d{2}-\d{2})$/.test(date)||seen.has(date))throw Error('date');
      seen.add(date);
      if(row.slice(1).some(n=>!Number.isSafeInteger(n)||n<0||n>4e11)||
         count>4000||skips>count||hours.reduce((a,b)=>a+b,0)!==ms)throw Error('counts');
      return row;
    });
  }
  return {state,command,presence,totals,listeningState};
})();
if(typeof module!=='undefined')module.exports=IslandProtocol;
