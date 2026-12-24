'use strict';
const Keys=require('../src/shortcuts');
const commands=new Set(['next','prev','toggle','like','mini','queue','full','stats','volumeUp','volumeDown','sleep','history','look']);
const media={MediaPlayPause:'toggle',MediaNextTrack:'next',MediaPreviousTrack:'prev'};

function shortcuts({globalShortcut,send,watchPad}){
  let keys={},learning=false,timeout;
  const registered=new Set();
  function watch(){watchPad(learning||Object.values(keys).some(v=>Keys.pad.test(v)))}
  function dispatch(key){
    const command=Object.keys(keys).find(cmd=>keys[cmd]===key)||media[key];
    if(!learning&&command)send('cmd',command);
  }
  function register(key){
    if(Keys.pad.test(key)||registered.has(key))return true;
    try{
      if(!globalShortcut.register(key,()=>dispatch(key)))return false;
      registered.add(key);return true;
    }catch{return false}
  }
  function release(keep=new Set()){
    for(const key of registered){
      if(keep.has(key))continue;
      globalShortcut.unregister(key);
      registered.delete(key);
    }
  }
  function configure(requested={}){
    clearTimeout(timeout);learning=false;
    const next={};
    for(const [cmd,key] of Object.entries(requested||{})){
      if(!commands.has(cmd)||!Keys.valid(key))continue;
      const duplicate=Object.entries(keys).some(([other,k])=>other!==cmd&&k===key)||Object.values(next).includes(key);
      if(!duplicate&&register(key))next[cmd]=key;
      else if(keys[cmd]&&register(keys[cmd]))next[cmd]=keys[cmd];
    }
    for(const key of Object.keys(media))register(key);
    release(new Set([...Object.values(next),...Object.keys(media)]));
    keys=next;watch();return {...keys};
  }
  function learn(value){
    clearTimeout(timeout);
    if(value)timeout=setTimeout(()=>learn(false),30000);
    if(learning===value)return;
    learning=value;
    // Release even the default media keys until recording ends.
    if(value){release();watch()}
    else configure(keys);
  }
  function button(key){
    if(!Keys.pad.test(key))return;
    if(learning)return send('studio:button',key);
    dispatch(key);
  }
  return {configure,button,learn,close:()=>{clearTimeout(timeout);release();watchPad(false)}};
}
module.exports={shortcuts};
