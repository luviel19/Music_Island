// Canonical accelerators use physical codes, so А/Ф in different layouts keep the same key.
const IslandKeys = (() => {
  const special={
    ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',
    Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',
    Semicolon:';',Quote:"'",Backquote:'`',Comma:',',Period:'.',Slash:'/',
    AudioVolumeMute:'VolumeMute',AudioVolumeUp:'VolumeUp',AudioVolumeDown:'VolumeDown',
    MediaTrackNext:'MediaNextTrack',MediaTrackPrevious:'MediaPreviousTrack',
    NumpadAdd:'numadd',NumpadSubtract:'numsub',NumpadMultiply:'nummult',
    NumpadDivide:'numdiv',NumpadDecimal:'numdec',NumpadEnter:'Enter',
  };
  const names=new Set([...Object.values(special),'Space','Tab','Backspace','Enter','Escape',
    'PageUp','PageDown','Home','End','Insert','Delete','PrintScreen','Scrolllock',
    'Capslock','Numlock','Pause','VolumeUp','VolumeDown','VolumeMute','MediaStop','MediaPlayPause']);
  const pad=/^Joy(\d|1[0-5]):([1-9]|[12]\d|3[0-2]|POV[0-7])$/;
  function valid(value){
    if(typeof value!=='string'||value.length>60)return false;
    if(pad.test(value))return true;
    const match=/^(?:Control\+)?(?:Alt\+)?(?:Shift\+)?(?:Super\+)?([^+]+)$/.exec(value);
    return !!match && (names.has(match[1]) || /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|num\d)$/.test(match[1]));
  }
  function keyboard(e){
    const code=e.code&&e.code!=='Unidentified'?e.code:e.key||'';
    const k=special[code]||code.replace(/^Key|^Digit/,'').replace(/^Numpad(\d)$/,'num$1').replace(/Lock$/,'lock');
    if(!k||e.isComposing||e.repeat)return '';
    const value=[e.ctrlKey&&'Control',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'Super',k].filter(Boolean).join('+');
    return valid(value)?value:'';
  }
  function label(value){
    const m=pad.exec(value);
    if(!m)return value.replace('Control+','Ctrl+').replace('Super+','Win+');
    return '№'+(+m[1]+1)+' · '+(m[2].startsWith('POV')?'POV '+'↑↗→↘↓↙←↖'[+m[2].slice(3)]:'Кнопка '+m[2]);
  }
  return {valid,keyboard,label,pad};
})();
if(typeof module!=='undefined')module.exports=IslandKeys;
