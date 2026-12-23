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
  function command({action,data}){
    if(['toggle','prev','next','like'].includes(action))return {action};
    if(['seek','volume'].includes(action)&&Number.isFinite(data))return {action,data:num(data,action==='seek'?86400000:1)};
    if(action==='pause'||action==='insert')return {action,data:shareable(data)};
    if(action==='style'&&data)return {action,data:style(data)};
    if(action==='transfer')return {action,data:{track:shareable(data.track),currentMs:num(data.currentMs),queue:array(data.queue,19).map(shareable)}};
    throw Error('unsupported');
  }
  return {state,command};
})();
if(typeof module!=='undefined')module.exports=IslandProtocol;
