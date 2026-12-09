import { FT } from "../../vendor/three.js";
import {SKY_OPTIONS,SURROUNDINGS_OPTIONS} from '../config.js';
import {DEFAULT_SETTINGS,TURN_MODES,HUD_HEIGHT,WIND_STRENGTH,MUSIC_VOLUME,VR_RESOLUTION_OPTIONS,formatHUDHeight,normalizeHUDHeight,normalizeWindStrength,normalizeMusicVolume} from '../settings.js';
import {UI,panel,label,creditLine,tracked,brand,button,shape} from './theme.js';
import {createInterfaceMaterial, createOpticalMaterial} from '../render/optics.js';
import {abilityPages,BASE_TREES,drawAbilitySwitcher,drawUnlockMark,UNLOCK_GOLD} from './ability-switcher.js';
import {PROGRESS_ACTIONS,PRACTICE_OBSTACLES,obstacleCountLabel,obstacleStatus,trackCredit,trackHelp} from './menu-pages.js';
import {SOUNDTRACK_TRACKS} from '../music/soundtrack.js';
import {CareerMenu} from './career-menu.js';
import {RunRecap} from './run-recap.js';
import {panelUpdates} from './panel-updates.js';
import {homePanel,homeButton,pitchWordmark,setMenuGraphics} from './menu-art.js';

function eyeDimensions(width,height,rightWidth,rightHeight){
 const left=width+' × '+height;
 if(!(rightWidth>0&&rightHeight>0))return left;
 if(width===rightWidth&&height===rightHeight)return left+' per eye';
 return 'L '+left+'   R '+rightWidth+' × '+rightHeight;
}

class FootballInterface {
 constructor(scene,callbacks,credits={attribution:[],thanksTitle:'',thanks:[]}){
  this.callbacks=callbacks;this.credits=credits;this.hover=null;this.visible=false;this.snapshot={mode:'freeroam',phase:'ready',score:0};this.stateKey='';
  this.page='main';this.category='graphics';this.settings=DEFAULT_SETTINGS;this.settingsKey='';this.nowPlaying='';
  this.settingsOffsets={graphics:0,gameplay:0,audio:0,other:0};this.settingsMaxOffset=0;
  this.spectatorAvailable=false;this.spectatorEnabled=false;
  this.scrollDirection=0;this.nextScrollTime=0;
  this.availableTracks=new Set();this.previewTrack='';this.autoplay=false;
  this.obstacleCount=0;this.obstacleMessage='';this.obstaclesFull=false;
  this.renderSize={};this.renderSizeLabel='';this.outputSizeLabel='';
  this.abilityLevels={};this.abilityPage=0;this.abilityPages=abilityPages(BASE_TREES);
  this.highScore=0;this.unseen=new Set();this.highlights=new Set();
  this.career=new CareerMenu((outId,inId)=>this.callbacks['deck-swap']?.(outId,inId),key=>this.callbacks['stat-buy']?.(key),ids=>this.callbacks['abilities-seen']?.(ids),()=>this.callbacks['tree-buy']?.());
  this.recap=new RunRecap();
  this.pendingProgress=null;this.progressStatus='';
  this.canvas=document.createElement('canvas');this.canvas.width=960;this.canvas.height=660;this.ctx=this.canvas.getContext('2d');this.texture=new FT.CanvasTexture(this.canvas);
  this.texture.colorSpace=FT.SRGBColorSpace;this.texture.generateMipmaps=false;this.texture.minFilter=FT.LinearFilter;this.width=1.32;this.height=.9075;
  this.root=new FT.Mesh(new FT.PlaneGeometry(this.width,this.height),createOpticalMaterial(this.texture,{strength:.5}));this.root.visible=false;this.root.frustumCulled=false;this.root.renderOrder=90;scene.add(this.root);
  this.uploadArea=panelUpdates(this.root,this.texture);
  // Keep pointer layers in the same transparent queue as the panels. An
  // opaque marker is drawn before every transparent panel, regardless of order.
  this.reticle=new FT.Mesh(new FT.SphereGeometry(.011,16,10),createInterfaceMaterial({color:UI.ink,toneMapped:false}));this.reticle.renderOrder=210;this.reticle.frustumCulled=false;this.reticle.visible=false;this.reticle.name='Menu pointer rim';scene.add(this.reticle);
  this.reticleCore=new FT.Mesh(new FT.SphereGeometry(.006,16,10),createInterfaceMaterial({color:UI.white,toneMapped:false}));this.reticleCore.renderOrder=211;this.reticleCore.frustumCulled=false;this.reticleCore.visible=false;this.reticleCore.name='Menu pointer centre';this.reticle.add(this.reticleCore);
  this.buttons=[];this.localRay=new FT.Vector3();this.localDirection=new FT.Vector3();this.hitPoint=new FT.Vector3();this.inverseQ=new FT.Quaternion();this.drawMenu();
  const wave=document.getElementById?.('title-sculpture');
  if(wave?.complete===false){
   this.pendingWave=wave;this.onWaveLoad=()=>{if(this.visible&&this.page==='main')this.drawMenu();};
   wave.addEventListener('load',this.onWaveLoad,{once:true});
  }
 }
 setState(snapshot){
  this.snapshot={...snapshot};const key=[snapshot.mode,snapshot.phase,snapshot.score,snapshot.bankedGoals].join('|');
  if(key===this.stateKey)return;this.stateKey=key;
  if(this.page==='obstacles'&&snapshot.mode!=='freeroam'){this.setPage('settings','gameplay');return;}
  if(this.visible)this.drawMenu();
 }
 setSettings(settings={}){
  const next={turnSpeed:Number.isFinite(settings.turnSpeed)?Math.max(.25,Math.min(4,settings.turnSpeed)):this.settings.turnSpeed,
   turnMode:TURN_MODES.some(option=>option.id===settings.turnMode)?settings.turnMode:this.settings.turnMode,
   hudHeight:Number.isFinite(settings.hudHeight)?normalizeHUDHeight(settings.hudHeight):this.settings.hudHeight,
   vrResolution:VR_RESOLUTION_OPTIONS.some(option=>option.scale===settings.vrResolution)?settings.vrResolution:this.settings.vrResolution,
   chromatic:typeof settings.chromatic==='boolean'?settings.chromatic:this.settings.chromatic,noise:typeof settings.noise==='boolean'?settings.noise:this.settings.noise,
   graphicViolence:typeof settings.graphicViolence==='boolean'?settings.graphicViolence:this.settings.graphicViolence,
   shotTrace:typeof settings.shotTrace==='boolean'?settings.shotTrace:this.settings.shotTrace,
   wind:settings.wind==='normal'||settings.wind==='heavy'?settings.wind:this.settings.wind,
   windStrength:Number.isFinite(settings.windStrength)?normalizeWindStrength(settings.windStrength):this.settings.windStrength,
   musicVolume:Number.isFinite(settings.musicVolume)?normalizeMusicVolume(settings.musicVolume):this.settings.musicVolume,
   stadium:SKY_OPTIONS.some(option=>option.id===settings.stadium)?settings.stadium:this.settings.stadium,
   surroundings:SURROUNDINGS_OPTIONS.some(option=>option.id===settings.surroundings)?settings.surroundings:this.settings.surroundings};
  const key=[next.turnMode,next.turnSpeed,next.hudHeight,next.vrResolution,next.chromatic,next.noise,next.graphicViolence,next.shotTrace,next.wind,next.windStrength,next.musicVolume,next.stadium,next.surroundings].join('|');if(key===this.settingsKey)return;this.settingsKey=key;this.settings=next;
  const artworkChanged=setMenuGraphics(next);
  if(this.visible&&(this.page==='settings'||this.page==='main'&&artworkChanged))this.drawMenu();
 }
 setNowPlaying(title){
  const text=trackCredit(title);
  if(this.nowPlaying===text)return;
  this.nowPlaying=text;
  if(this.visible&&this.page==='main')this.drawMenu();
 }
 setTrackLibrary(availableTracks,previewTrack,autoplay=false){
  this.availableTracks=availableTracks;this.previewTrack=previewTrack;this.autoplay=autoplay;
  if(this.visible&&this.page==='soundtrack')this.drawMenu();
 }
 setObstacleState(count,message='',full=false){
  if(this.obstacleCount===count&&this.obstacleMessage===message&&this.obstaclesFull===full)return;
  this.obstacleCount=count;this.obstacleMessage=message;this.obstaclesFull=full;
  if(this.visible&&this.page==='obstacles')this.drawMenu();
 }
 setSpectatorState(available,enabled){
  if(this.spectatorAvailable===available&&this.spectatorEnabled===enabled)return;
  this.spectatorAvailable=available;this.spectatorEnabled=enabled;
  if(this.visible&&this.page==='settings'&&this.category==='gameplay')this.drawMenu();
 }
 setRenderSize(width,height,rightWidth=width,rightHeight=height,leftViewport,rightViewport){
  const outW=leftViewport?.z??width,outH=leftViewport?.w??height;
  const outRW=rightViewport?.z??rightWidth,outRH=rightViewport?.w??rightHeight;
  const size=this.renderSize;
  if(size.width===width&&size.height===height&&size.rightWidth===rightWidth&&size.rightHeight===rightHeight&&
     size.outW===outW&&size.outH===outH&&size.outRW===outRW&&size.outRH===outRH)return;
  this.renderSize={width,height,rightWidth,rightHeight,outW,outH,outRW,outRH};
  this.renderSizeLabel='';this.outputSizeLabel='';
  if(width>0&&height>0){
   const scene=eyeDimensions(width,height,rightWidth,rightHeight);
   this.renderSizeLabel=scene.startsWith('L ')?scene:'Rendering '+scene;
   if(width!==outW||height!==outH||rightWidth!==outRW||rightHeight!==outRH)
    this.outputSizeLabel='XR output '+eyeDimensions(outW,outH,outRW,outRH);
  }
  if(this.visible&&this.page==='settings'&&this.category==='graphics')this.drawMenu();
 }
 setPage(page,category=this.category){
  if(page==='obstacles'&&this.snapshot.mode!=='freeroam')return;
  const next=['settings','credits','abilities','obstacles','soundtrack','progression','recap'].includes(page)?page:'main';
  if(next===this.page&&category===this.category)return;
  this.pendingProgress=null;this.progressStatus='';
  this.page=next;this.category=category;this.hover=null;this.reticle.visible=false;this.reticleCore.visible=false;
  this.scrollDirection=0;
  if(next==='progression')this.career.open();
  if(next==='main')for(const name of Object.keys(this.settingsOffsets))this.settingsOffsets[name]=0;
  this.highlights.clear();
  if(next==='abilities'){
   this.highlights=new Set(this.unseen);
   this.abilityPage=Math.max(0,this.abilityPages.findIndex(list=>list.some(tree=>this.unseen.has(tree.id))));
  }
  if(this.visible)this.drawMenu();
 }
 setAbilityLevels(levels,enhancedIds=[]){this.abilityLevels=levels;this.enhancedIds=new Set(enhancedIds);if(this.visible&&this.page==='abilities')this.drawMenu();}
 setCareer(snapshot){this.career.setData(snapshot);if(this.visible&&this.page==='progression')this.drawMenu();}
 setRunRecap(report){
  this.recap.load(report,this.highScore);
  if(this.visible&&this.page==='recap')this.drawMenu();
 }
 updateRunRecap(dt,onTick){
  if(this.page!=='recap'||!this.recap.advance(dt,onTick))return;
  if(this.visible){this.recap.drawWheel(this.ctx);this.uploadArea(...this.recap.wheelBounds);}
  this.recap.paintDOMWheel();
 }
 setProgression(highScore,trees,unseenIds,rares){
  this.highScore=highScore;this.abilityPages=abilityPages(trees,rares);
  this.abilityPage=Math.min(this.abilityPage,this.abilityPages.length-1);
  this.unseen=new Set(unseenIds);
  if(this.page==='abilities')for(const id of this.unseen)this.highlights.add(id);
  if(this.visible)this.drawMenu();
 }
 settingsRows(){
  const s=this.settings,freeroam=this.snapshot.mode==='freeroam';
  const action=(id,title)=>({id,title});
  const toggle=(id,title,on,description='')=>({title,description,switch:{id,on,label:on?'On':'Off'}});
  const step=(title,value,down,up,description='')=>({title,value,down,up,description});
  if(this.category==='graphics'){
   const i=VR_RESOLUTION_OPTIONS.findIndex(option=>option.scale===s.vrResolution);
   const rows=[step('VR resolution',VR_RESOLUTION_OPTIONS[i].label,
    {id:'vr-resolution-lower',label:'‹',scale:VR_RESOLUTION_OPTIONS[i+1]?.scale,disabled:i===VR_RESOLUTION_OPTIONS.length-1},
    {id:'vr-resolution-higher',label:'›',scale:VR_RESOLUTION_OPTIONS[i-1]?.scale,disabled:i===0},
    this.renderSizeLabel||'Applies immediately in VR.'),
    toggle('toggle-chromatic','Chromatic aberration',s.chromatic),toggle('toggle-noise','Noise',s.noise),
    toggle('toggle-graphic-violence','Graphic violence toggle',s.graphicViolence)];
   rows[0].secondLine=this.outputSizeLabel;
   if(freeroam)rows.splice(1,0,
    step('Sky',SKY_OPTIONS.find(option=>option.id===s.stadium).name,
     {id:'stadium-prev',label:'‹'},{id:'stadium-next',label:'›'}),
    step('Surroundings',SURROUNDINGS_OPTIONS.find(option=>option.id===s.surroundings).name,
     {id:'surroundings-prev',label:'‹'},{id:'surroundings-next',label:'›'}));
   return rows;
  }
  if(this.category==='gameplay'){
   const i=TURN_MODES.findIndex(option=>option.id===s.turnMode),n=TURN_MODES.length;
   const rows=[action('calibrate','Calibrate')];
   if(freeroam&&this.spectatorAvailable)rows.push(toggle('toggle-spectator','Spectator mode',this.spectatorEnabled,
    'Left stick to fly. Right trigger up, left trigger down. X to toggle.'));
   rows.push(step('Stick turning',TURN_MODES[i].label,
    {id:'turn-mode-prev',label:'‹',turnMode:TURN_MODES[(i+n-1)%n].id},
    {id:'turn-mode-next',label:'›',turnMode:TURN_MODES[(i+1)%n].id}));
   if(s.turnMode==='smooth')rows.push(step('Turn speed',s.turnSpeed+'×',
    {id:'turn-down',label:'−',disabled:s.turnSpeed<=.25},{id:'turn-up',label:'+',disabled:s.turnSpeed>=4}));
   rows.push(step('HUD height',formatHUDHeight(s.hudHeight),
     {id:'hud-height-down',label:'−',disabled:s.hudHeight<=HUD_HEIGHT.min},
     {id:'hud-height-up',label:'+',disabled:s.hudHeight>=HUD_HEIGHT.max}),
    toggle('toggle-shot-trace','Shot Trace',s.shotTrace,'Shows your shot’s path for 2.5 seconds.'));
   if(freeroam)rows.push(action('abilities','Abilities'),action('obstacles','Obstacles'));
   return rows;
  }
  if(this.category==='audio'){
   const rows=[step('Music volume',s.musicVolume+'%',
    {id:'music-down',label:'−',disabled:s.musicVolume<=MUSIC_VOLUME.min},{id:'music-up',label:'+',disabled:s.musicVolume>=MUSIC_VOLUME.max}),
    action('soundtrack','Soundtrack')];
   if(freeroam)rows.push(step('Wind strength',s.windStrength+'%',
    {id:'wind-down',label:'−',disabled:s.windStrength<=WIND_STRENGTH.min},{id:'wind-up',label:'+',disabled:s.windStrength>=WIND_STRENGTH.max}),
    {title:'Wind sound',switch:{id:'toggle-wind',label:s.wind==='heavy'?'Heavy':'Normal'}});
   return rows;
  }
  return [action('credits','Credits'),action('unlock-all','Unlock trees and music'),action('reset-progress','Reset progress')];
 }
 scrollSettings(delta){
  const first=this.settingsOffsets[this.category],next=Math.max(0,Math.min(this.settingsMaxOffset,first+delta));
  if(next===first)return;
  this.settingsOffsets[this.category]=next;this.hover=null;this.drawMenu();
 }
 drawSettings(){
  const c=this.ctx;
  panel(c,960,660);label(c,'Settings',48,55,42,UI.white,'left',700);
  this.buttons=[];
  const add=(target,options={})=>{
   this.buttons.push(target);
   c.save();if(target.disabled)c.globalAlpha=.35;
   button(c,target,{...options,hover:!target.disabled&&this.hover===target.id});c.restore();
  };
  for(const [i,name] of ['Graphics','Gameplay','Audio','Other'].entries()){
   const category=name.toLowerCase();
   add({id:'settings-'+category,category,label:name,x:48+i*220,y:101,w:204,h:54},{selected:category===this.category});
  }
  this.settingsMaxOffset=0;
  if(this.pendingProgress){
   const info=PROGRESS_ACTIONS[this.pendingProgress];
   label(c,info.question,48,225,33,UI.white,'left',700);
   info.lines.forEach((line,i)=>label(c,line,48,280+i*34,23,UI.muted));
   add({id:'progress-cancel',label:'Cancel',x:48,y:423,w:420,h:68});
   add({id:'progress-confirm',label:info.confirm,x:492,y:423,w:420,h:68});
  }else{
   const rows=this.settingsRows(),top=172,height=85,visible=4;
   this.settingsMaxOffset=Math.max(0,rows.length-visible);
   const first=Math.min(this.settingsOffsets[this.category],this.settingsMaxOffset);
   this.settingsOffsets[this.category]=first;
   const right=this.settingsMaxOffset?818:912;
   const stepWidth=this.category==='graphics'&&this.snapshot.mode==='freeroam'?360:314;
   for(let index=first;index<Math.min(rows.length,first+visible);index++){
    const row=rows[index],y=top+(index-first)*height,cy=y+height/2;
    if(index>first){c.fillStyle=UI.line;c.fillRect(48,y,right-48,1);}
    if(row.id){
     const target={id:row.id,label:row.title,x:48,y:y+8,w:right-48,h:height-16};
     this.buttons.push(target);
     const highlighted=row.id==='abilities'&&this.unseen.size>0;
     shape(c,target.x,target.y,target.w,target.h,10);c.fillStyle=this.hover===row.id?'#263653':UI.panel;c.fill();
     c.strokeStyle=highlighted?UNLOCK_GOLD:this.hover===row.id?UI.muted:UI.line;c.lineWidth=highlighted?2.5:1.5;c.stroke();
     label(c,row.title,69,cy,28,UI.white,'left',600);
     if(highlighted)drawUnlockMark(c,right-78,cy);
     label(c,'›',right-28,cy,32,UI.mint,'center');continue;
    }
    const lines=row.secondLine?2:row.description?1:0;
    label(c,row.title,54,cy-(lines===2?23:lines===1?13:0),28);
    if(row.description)label(c,row.description,54,cy+(lines===2?3:18),20,UI.muted,'left',500);
    if(row.secondLine)label(c,row.secondLine,54,cy+26,19,UI.muted,'left',500);
    if(row.switch){
     add({...row.switch,x:right-143,y:cy-28,w:143,h:56},{selected:row.switch.on});
    }else{
     add({...row.down,x:right-stepWidth,y:cy-28,w:68,h:56});
     label(c,row.value,right-stepWidth/2,cy,25,UI.mint,'center',700);
     add({...row.up,x:right-68,y:cy-28,w:68,h:56});
    }
   }
   if(this.settingsMaxOffset){
    add({id:'settings-scroll-up',label:'↑',x:842,y:top+8,w:70,h:60,disabled:first===0});
    add({id:'settings-scroll-down',label:'↓',x:842,y:top+height*visible-68,w:70,h:60,disabled:first===this.settingsMaxOffset});
    const trackY=top+84,trackH=height*visible-168,thumbH=trackH*visible/rows.length;
    c.fillStyle=UI.line;c.fillRect(874,trackY,5,trackH);
    c.fillStyle=UI.mint;c.fillRect(874,trackY+(trackH-thumbH)*first/this.settingsMaxOffset,5,thumbH);
   }
   if(this.category==='other'&&this.progressStatus)label(c,this.progressStatus,54,474,23,UI.mint);
  }
  c.fillStyle=UI.line;c.fillRect(48,530,864,1);
  add({id:'settings-back',label:'Back',x:48,y:551,w:216,h:62});
  if(this.settingsMaxOffset)label(c,'Left stick  Scroll',912,582,22,UI.muted,'right',500);
  this.texture.needsUpdate=true;
 }
 drawObstacles(){
  const c=this.ctx;
  panel(c,960,660);brand(c,48,58);tracked(c,'OBSTACLES',724,58,18,UI.mint,2);
  c.fillStyle=UI.line;c.fillRect(48,106,864,1);
  label(c,'Choose an obstacle to place in front of you.',48,148,23,UI.muted);
  label(c,obstacleCountLabel(this.obstacleCount),912,148,23,UI.mint,'right');
  this.buttons=PRACTICE_OBSTACLES.map(({kind,name},i)=>({
   id:'spawn-'+kind,obstacle:kind,label:name,x:48,y:186+i*82,w:864,h:68,disabled:this.obstaclesFull
  }));
  this.buttons.push({id:'clear-obstacles',label:'Clear obstacles',x:48,y:527,w:424,h:62,disabled:this.obstacleCount===0},
   {id:'obstacles-back',label:'Back',x:488,y:527,w:424,h:62});
  for(const b of this.buttons){c.save();if(b.disabled)c.globalAlpha=.35;
   button(c,b,{primary:b.id==='obstacles-back',hover:!b.disabled&&this.hover===b.id});c.restore();}
  const status=obstacleStatus(this.obstacleMessage,this.obstaclesFull);
  if(status)label(c,status,48,470,24,UI.mint);
  label(c,'Trigger  Select',48,615,20,UI.muted);label(c,'Y  Menu',912,615,20,UI.muted,'right');this.texture.needsUpdate=true;
 }
 drawSoundtrack(){
  const c=this.ctx;
  panel(c,960,660);brand(c,48,58);tracked(c,'SOUNDTRACK',724,58,18,UI.mint,2);
  c.fillStyle=UI.line;c.fillRect(48,106,864,1);
  label(c,trackHelp(this.settings.musicVolume,this.availableTracks.size,this.autoplay),48,148,23,UI.muted);
  label(c,this.availableTracks.size+' / '+SOUNDTRACK_TRACKS.length+' unlocked',912,148,23,UI.muted,'right');
  this.buttons=SOUNDTRACK_TRACKS.map((track,i)=>{
   const unlocked=this.availableTracks.has(track.id),playing=unlocked&&track.id===this.previewTrack;
   const x=48+(i%2)*440,y=189+Math.floor(i/2)*77,w=424,h=64;
   const id='track-'+i,hover=unlocked&&this.hover===id;
   shape(c,x,y,w,h,10);
   c.fillStyle=hover?'#263653':playing?'#153630':unlocked?UI.panel:UI.ink;c.fill();
   c.strokeStyle=playing?UI.mint:hover?UI.muted:UI.line;c.lineWidth=playing?2.5:1.5;c.stroke();
   label(c,unlocked?track.name:'Locked',x+20,y+h/2,27,unlocked?UI.white:UI.muted,'left',unlocked?700:500);
   if(unlocked)label(c,playing?'Stop':'Play',x+w-20,y+h/2,22,UI.mint,'right');
   return {id,x,y,w,h,trackId:track.id,disabled:!unlocked};
  });
  const autoplay={id:'toggle-autoplay',label:this.autoplay?'Autoplay On':'Autoplay Off',x:48,y:527,w:424,h:62,disabled:!this.availableTracks.size};
  const back={id:'soundtrack-back',label:'Back',x:488,y:527,w:424,h:62};
  this.buttons.push(autoplay,back);
  c.save();if(autoplay.disabled)c.globalAlpha=.4;
  button(c,autoplay,{selected:this.autoplay,hover:!autoplay.disabled&&this.hover===autoplay.id});c.restore();
  button(c,back,{primary:true,hover:this.hover===back.id});
  label(c,'Trigger  Select',48,615,20,UI.muted);label(c,'Y  Menu',912,615,20,UI.muted,'right');
  this.texture.needsUpdate=true;
 }
 drawCredits(){
  const c=this.ctx,{attribution,thanksTitle,thanks}=this.credits;
  panel(c,960,660);brand(c,48,58);tracked(c,'CREDITS',724,58,18,UI.mint,2);
  c.fillStyle=UI.line;c.fillRect(48,106,864,1);
  let y=139;
  for(const line of attribution){creditLine(c,line,48,y,25);y+=35;}
  y+=21;
  label(c,thanksTitle,48,y,27,UI.creditBlue,'left',700);y+=43;
  for(const credit of thanks){
   label(c,'•',48,y,26,UI.lilac);
   let line='';
   for(const word of credit.split(/\s+/)){
    const joined=line?line+' '+word:word;
    if(line&&c.measureText(joined).width>837){
     label(c,line,75,y,26);y+=33;line=word;
    }else line=joined;
   }
   label(c,line,75,y,26);y+=45;
  }
  this.buttons=[{id:'credits-back',label:'Back',x:48,y:520,w:864,h:66}];
  button(c,this.buttons[0],{primary:true,hover:this.hover==='credits-back'});
  label(c,'Trigger  Select',48,615,20,UI.muted);label(c,'Y  Menu',912,615,20,UI.muted,'right');this.texture.needsUpdate=true;
 }
 drawMenu(){
  if(this.page==='recap'){this.buttons=this.recap.draw(this.ctx,this.hover);this.texture.needsUpdate=true;return;}
  if(this.page==='progression'){this.buttons=this.career.draw(this.ctx,this.hover);this.texture.needsUpdate=true;return;}
  if(this.page==='settings'){this.drawSettings();return;}
  if(this.page==='credits'){this.drawCredits();return;}
  if(this.page==='soundtrack'){this.drawSoundtrack();return;}
  if(this.page==='obstacles'){this.drawObstacles();return;}
  if(this.page==='abilities'){
   this.buttons=drawAbilitySwitcher(this.ctx,this.abilityPages,this.abilityPage,this.abilityLevels,this.hover,this.highlights,this.enhancedIds);
   this.texture.needsUpdate=true;
   if(this.visible){
    const seen=this.abilityPages[this.abilityPage].filter(tree=>this.unseen.delete(tree.id)).map(tree=>tree.id);
    if(seen.length)this.callbacks['abilities-seen']?.(seen);
   }
   return;
  }
  const c=this.ctx,s=this.snapshot,practice=s.mode==='freeroam',over=!practice&&s.phase==='gameover';
  homePanel(c,960,660);
  tracked(c,'THE',50,44,20,UI.white,4);
  pitchWordmark(c,44,66,356);
  const liveRun=!practice&&!over;
  if(liveRun)label(c,(s.score||0)+(s.score===1?' goal':' goals'),912,51,28,UI.white,'right',650);
  label(c,'High score '+this.highScore,912,liveRun?86:51,23,UI.muted,'right',600);
  const play={id:practice?'challenge':over?'restart':'resume',label:practice?'Start 3 Touch':over?'New run':'Resume run',x:48,y:252,w:274,h:68};
  const career={id:'progression',label:'Progression',x:48,y:367,w:864,h:95};
  this.buttons=[play,career];
  homeButton(c,play,true,this.hover===play.id);
  shape(c,career.x,career.y,career.w,career.h,6);c.fillStyle=this.hover==='progression'?UI.raised:UI.panel;c.fill();
  const newUnlock=this.unseen.size>0;
  c.strokeStyle=newUnlock?UNLOCK_GOLD:this.hover==='progression'?UI.white:UI.line;c.lineWidth=newUnlock?2.5:1.5;c.stroke();
  label(c,career.label,72,414,34,UI.white,'left',750);
  if(newUnlock)drawUnlockMark(c,876,414);else label(c,'›',876,414,38,UI.mint,'center');
  const balance=this.career.data.balance;
  label(c,balance+(balance===1?' goal banked':' goals banked'),831,414,24,UI.muted,'right',550,400);
  const links=practice?[['resume','Resume'],['restart','Reset practice'],['settings','Settings'],['exit','Exit']]:
    [...(over?[]:[['end-run','End run']]),['settings','Settings'],['freeroam','Freeroam'],['exit','Exit']];
  const gap=16,w=(864-gap*(links.length-1))/links.length;
  const utility=links.map(([id,label],i)=>({id,label,x:48+i*(w+gap),y:480,w,h:68}));
  this.buttons.push(...utility);for(const b of utility)homeButton(c,b,false,b.id===this.hover);
  c.fillStyle=UI.line;c.fillRect(48,576,864,1);
  label(c,'Trigger  Select',48,607,20,UI.muted);label(c,'Y  Menu',912,607,20,UI.muted,'right');
  if(this.nowPlaying)label(c,this.nowPlaying,480,607,21,UI.muted,'center',500,515);
  this.texture.needsUpdate=true;
 }
 show(show,controls){this.visible=show;this.root.visible=show;this.reticle.visible=false;this.reticleCore.visible=false;this.hover=null;if(!show){this.pendingProgress=null;this.progressStatus='';for(const hand of controls?.hands||[])if(hand.ray)hand.ray.visible=false;}if(show){controls.refreshHead();this.root.position.copy(controls.headWorld).addScaledVector(controls.forward,1.65);this.root.position.y=controls.headWorld.y-.04;this.root.rotation.set(0,Math.atan2(-controls.forward.x,-controls.forward.z),0);this.root.updateMatrixWorld(true);this.drawMenu();}}
 select(id){
  if(this.page==='recap'){
   if(id.startsWith('recap-page:')){
    if(this.recap.turn(id)&&this.visible){this.hover=null;this.drawMenu();}
   }else if(id==='recap-next'||id==='recap-main')this.callbacks[id]?.();
   return;
  }
  const target=this.buttons.find(button=>button.id===id);
  if(!target||target.disabled)return;
  if(id.startsWith('career-')){
   this.hover=null;
   const pending=this.career.select(id);this.drawMenu();
   pending?.then(()=>{if(this.visible&&this.page==='progression')this.drawMenu();});
   return;
  }
  if(id==='settings-scroll-up'||id==='settings-scroll-down'){
   this.scrollSettings(id==='settings-scroll-down'?1:-1);return;
  }
  if(Object.hasOwn(PROGRESS_ACTIONS,id)){
   this.pendingProgress=id;this.progressStatus='';this.drawMenu();return;
  }
  if(id==='progress-cancel'||id==='progress-confirm'){
   const action=this.pendingProgress;
   this.pendingProgress=null;
   if(action&&id==='progress-confirm'){
    this.callbacks['progress-action']?.(action);
    if(this.page==='settings'&&this.category==='other')this.progressStatus=PROGRESS_ACTIONS[action].done;
   }
   if(this.visible)this.drawMenu();return;
  }
  if(target?.category){this.callbacks['settings-category']?.(target.category);return;}
  if(target?.scale){this.callbacks['vr-resolution']?.(target.scale);return;}
  if(target.turnMode){this.callbacks['turn-mode']?.(target.turnMode);return;}
  if(target?.abilityId){this.callbacks['ability-level']?.(target.abilityId,target.level,!!target.enhanced);return;}
  if(target.trackId){this.callbacks['preview-track']?.(target.trackId);return;}
  if(target.obstacle){this.callbacks['spawn-obstacle']?.(target.obstacle);return;}
  if(id==='ability-page-prev'||id==='ability-page-next'){
   this.abilityPage=Math.max(0,Math.min(this.abilityPages.length-1,this.abilityPage+(id==='ability-page-next'?1:-1)));
   this.drawMenu();return;
  }
  this.callbacks[id]?.();
 }
 point(controls){
  if(!this.visible)return;
  if(this.page==='settings'&&this.settingsMaxOffset&&!controls.desktop){
   const axis=controls.left?.y||0,direction=Math.abs(axis)>.55?Math.sign(axis):0,now=performance.now();
   if(direction&&(direction!==this.scrollDirection||now>=this.nextScrollTime)){
    this.scrollSettings(direction);this.nextScrollTime=now+(direction===this.scrollDirection?200:410);
   }
   this.scrollDirection=direction;
  }
  const page=this.page;let hover=null;this.reticle.visible=false;this.reticleCore.visible=false;this.inverseQ.copy(this.root.quaternion).invert();
  for(const hand of controls.hands){
   if(!(hand.rayTracked??hand.tracked)||controls.desktop)continue;this.localRay.copy(hand.rayPosition).sub(this.root.position).applyQuaternion(this.inverseQ);this.localDirection.copy(hand.rayDirection).applyQuaternion(this.inverseQ);if(this.localDirection.z>=-.0001)continue;
   const distance=-this.localRay.z/this.localDirection.z;if(distance<0||distance>8)continue;const x=this.localRay.x+this.localDirection.x*distance,y=this.localRay.y+this.localDirection.y*distance;if(Math.abs(x)>this.width*.5||Math.abs(y)>this.height*.5)continue;
   const cx=(x/this.width+.5)*960,cy=(.5-y/this.height)*660;this.hitPoint.copy(hand.rayDirection).multiplyScalar(distance).add(hand.rayPosition);controls.showRay(hand,this.hitPoint);
   const b=this.buttons.find(b=>!b.disabled&&cx>=b.x&&cx<=b.x+b.w&&cy>=b.y&&cy<=b.y+b.h);
   // A blank hit from the other hand must not move the marker away from the
   // highlighted button. Two button hits retain the existing hand priority.
   if(b||hover===null){this.reticle.position.copy(this.hitPoint);this.reticle.visible=true;this.reticleCore.visible=true;}
   if(b){hover=b.id;if(hand.select){this.select(b.id);if(!this.visible||this.page!==page)return;if(this.buttons.some(next=>next.id===b.id&&next.disabled))hover=null;break;}}
  }
  if(hover!==this.hover){this.hover=hover;this.drawMenu();}
 }
 dispose(){this.pendingWave?.removeEventListener('load',this.onWaveLoad);for(const mesh of[this.root,this.reticle,this.reticleCore]){mesh.geometry.dispose();mesh.material.dispose();mesh.removeFromParent();}this.texture.dispose();}
}
export { FootballInterface };
