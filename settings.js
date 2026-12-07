import { SKY_OPTIONS, SURROUNDINGS_OPTIONS } from './config.js';

const SETTINGS_KEY='first-touch.settings.v1';
const DEFAULT_SETTINGS=Object.freeze({turnMode:'smooth',turnSpeed:1,hudHeight:0,vrResolution:1,chromatic:true,noise:true,graphicViolence:true,shotTrace:false,wind:'normal',windStrength:0,musicVolume:70,stadium:SKY_OPTIONS[0].id,surroundings:SURROUNDINGS_OPTIONS[0].id});
export const SNAP_ANGLE=45;
export const TURN_MODES=Object.freeze([
 {id:'smooth',label:'Smooth'},{id:'snap',label:`Snap ${SNAP_ANGLE}°`},{id:'off',label:'Off'}
].map(Object.freeze));
const TURN_SPEED=Object.freeze({min:.25,max:4,step:.25});
const HUD_HEIGHT=Object.freeze({min:-2,max:4,step:.5});
const WIND_STRENGTH=Object.freeze({min:0,max:100,step:10});
const MUSIC_VOLUME=Object.freeze({min:0,max:100,step:10});
const VR_RESOLUTION_OPTIONS=Object.freeze([
 {scale:1,label:'100% (Full)'},{scale:.85,label:'85%'},{scale:.7,label:'70%'},{scale:.5,label:'50%'}
].map(Object.freeze));

function normalizeHUDHeight(value){
 if(!Number.isFinite(value))return DEFAULT_SETTINGS.hudHeight;
 const steps=Math.round(value/HUD_HEIGHT.step);
 return Math.max(HUD_HEIGHT.min,Math.min(HUD_HEIGHT.max,steps*HUD_HEIGHT.step))||0;
}
function formatHUDHeight(height){
 return height===0?'Default':(height>0?'+':'')+height;
}
function normalizeWindStrength(value){
 if(!Number.isFinite(value))return DEFAULT_SETTINGS.windStrength;
 return Math.min(WIND_STRENGTH.max,Math.max(WIND_STRENGTH.min,Math.round(value/WIND_STRENGTH.step)*WIND_STRENGTH.step));
}
function normalizeMusicVolume(value){
 if(!Number.isFinite(value))return DEFAULT_SETTINGS.musicVolume;
 return Math.min(MUSIC_VOLUME.max,Math.max(MUSIC_VOLUME.min,Math.round(value/MUSIC_VOLUME.step)*MUSIC_VOLUME.step));
}
function normalizeSettings(value){
 const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 const speed=typeof source.turnSpeed==='number'&&Number.isFinite(source.turnSpeed)?source.turnSpeed:DEFAULT_SETTINGS.turnSpeed;
 const stadium=source.stadium==='mint'?'lime':source.stadium;
 return {
  turnMode:TURN_MODES.some(option=>option.id===source.turnMode)?source.turnMode:DEFAULT_SETTINGS.turnMode,
  turnSpeed:Math.max(TURN_SPEED.min,Math.min(TURN_SPEED.max,Math.round(speed/TURN_SPEED.step)*TURN_SPEED.step)),
  hudHeight:normalizeHUDHeight(source.hudHeight),
  vrResolution:VR_RESOLUTION_OPTIONS.some(option=>option.scale===source.vrResolution)?source.vrResolution:DEFAULT_SETTINGS.vrResolution,
  chromatic:typeof source.chromatic==='boolean'?source.chromatic:DEFAULT_SETTINGS.chromatic,
  noise:typeof source.noise==='boolean'?source.noise:DEFAULT_SETTINGS.noise,
  graphicViolence:typeof source.graphicViolence==='boolean'?source.graphicViolence:DEFAULT_SETTINGS.graphicViolence,
  shotTrace:typeof source.shotTrace==='boolean'?source.shotTrace:DEFAULT_SETTINGS.shotTrace,
  wind:source.wind==='heavy'?'heavy':DEFAULT_SETTINGS.wind,
  windStrength:normalizeWindStrength(source.windStrength),
  musicVolume:normalizeMusicVolume(source.musicVolume),
  stadium:SKY_OPTIONS.some(sky=>sky.id===stadium)?stadium:DEFAULT_SETTINGS.stadium,
  surroundings:SURROUNDINGS_OPTIONS.some(option=>option.id===source.surroundings)?source.surroundings:DEFAULT_SETTINGS.surroundings
 };
}
function readSettings(storage){
 try{
  const target=storage===undefined?globalThis.localStorage:storage;
  const saved=JSON.parse(target?.getItem(SETTINGS_KEY)||'null');
  // Keep old custom positions. A saved zero follows the new default.
  if(saved&&saved.hudHeightVersion===undefined&&Number.isFinite(saved.hudHeight)&&saved.hudHeight!==0){
   saved.hudHeight=Math.max(-2,Math.min(2,saved.hudHeight))+2;
  }
  return normalizeSettings(saved);
 }catch{return normalizeSettings();}
}
function saveSettings(settings,storage){
 try{
  const target=storage===undefined?globalThis.localStorage:storage;
  if(!target?.setItem)return false;
  target.setItem(SETTINGS_KEY,JSON.stringify({...normalizeSettings(settings),hudHeightVersion:2}));return true;
 }catch{return false;}
}
export {DEFAULT_SETTINGS,TURN_SPEED,HUD_HEIGHT,normalizeHUDHeight,formatHUDHeight,WIND_STRENGTH,normalizeWindStrength,MUSIC_VOLUME,normalizeMusicVolume,VR_RESOLUTION_OPTIONS,SETTINGS_KEY,normalizeSettings,readSettings,saveSettings};
