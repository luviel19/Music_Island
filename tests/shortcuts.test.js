'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Keys=require('../src/shortcuts');
const {shortcuts}=require('../desktop/shortcuts');

test('Keyboard capture is layout independent and accepts unmodified keys, Shift and the numeric keypad',()=>{
  for(const [code,expected] of [['KeyA','A'],['Digit1','1'],['ArrowLeft','Left'],['F24','F24'],
    ['Numpad2','num2'],['BracketRight',']'],['NumpadAdd','numadd'],['AudioVolumeUp','VolumeUp'],
    ['MediaTrackNext','MediaNextTrack'],['Space','Space'],['Escape','Escape']]){
    assert.equal(Keys.keyboard({code}),expected);
  }
  assert.equal(Keys.keyboard({code:'KeyA',key:'Ф',shiftKey:true}),'Shift+A');
  assert.equal(Keys.keyboard({code:'KeyZ',ctrlKey:true,altKey:true,metaKey:true}),'Control+Alt+Super+Z');
  for(const event of [{code:'ShiftLeft'},{code:'KeyA',repeat:true},{code:'KeyA',isComposing:true},{code:'F25'}]){
    assert.equal(Keys.keyboard(event),'');
  }
  for(const name of ['Joy15:32','Joy0:POV0','Joy2:POV7'])assert.ok(Keys.valid(name));
  for(const name of ['Joy0:0','Joy1:33','Joy1:POV8','Joy16:1','Alt+','A+B','F1+F2',{},null])assert.ok(!Keys.valid(name));
});

test('Capture suspends global keys, routes wheel buttons by device and restores media defaults',()=>{
  const keys=new Map(),events=[];
  let watching=false;
  const api=shortcuts({globalShortcut:{
    register(key,handler){if(keys.has(key)||key==='Alt+Tab')return false;keys.set(key,handler);return true},
    unregister(key){keys.delete(key)}
  },send:(...args)=>events.push(args),watchPad:value=>{watching=value}});
  const prefs={next:'A',prev:'Shift+A',toggle:'Joy1:3',like:'MediaPlayPause'};
  assert.deepEqual(api.configure({...prefs,eval:'Q'}),prefs);
  keys.get('A')();keys.get('Shift+A')();keys.get('MediaPlayPause')();
  api.button('Joy0:3');api.button('Joy1:3');
  assert.deepEqual(events,[['cmd','next'],['cmd','prev'],['cmd','like'],['cmd','toggle']]);
  assert.ok(watching);
  api.learn(true);assert.equal(keys.size,0);
  api.button('Joy1:3');assert.deepEqual(events.at(-1),['studio:button','Joy1:3']);
  api.learn(false);
  assert.deepEqual(api.configure({...prefs,next:'Alt+Tab',history:'Joy1:3'}),prefs);
  assert.ok(keys.has('A'));
  api.configure({});
  keys.get('MediaPlayPause')();assert.deepEqual(events.at(-1),['cmd','toggle']);
  assert.ok(!watching);assert.ok(!keys.has('A'));
  api.close();assert.equal(keys.size,0);
});
