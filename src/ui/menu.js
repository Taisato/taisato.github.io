import { FT } from "../../vendor/three.js";
import {SKY_OPTIONS} from '../config.js';
import {DEFAULT_SETTINGS,HUD_HEIGHT,WIND_STRENGTH,MUSIC_VOLUME,VR_RESOLUTION_OPTIONS,formatHUDHeight,normalizeHUDHeight,normalizeWindStrength,normalizeMusicVolume} from '../settings.js';
import {UI,panel,label,creditLine,tracked,brand,heart,touch,pitch,button,shape} from './theme.js';
import {createOpticalMaterial} from '../render/optics.js';
import {abilityPages,BASE_TREES,drawAbilitySwitcher,drawUnlockMark,UNLOCK_GOLD} from './ability-switcher.js';
import {PROGRESS_ACTIONS,PRACTICE_OBSTACLES,obstacleCountLabel,obstacleStatus,trackCredit,trackHelp} from './menu-pages.js';
import {SOUNDTRACK_TRACKS} from '../music/soundtrack.js';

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
  this.availableTracks=new Set();this.previewTrack='';this.autoplay=false;
  this.obstacleCount=0;this.obstacleMessage='';this.obstaclesFull=false;
  this.renderSize={};this.renderSizeLabel='';this.outputSizeLabel='';
  this.abilityLevels={};this.abilityPage=0;this.abilityPages=abilityPages(BASE_TREES);
  this.highScore=0;this.unseen=new Set();this.highlights=new Set();
  this.pendingProgress=null;this.progressStatus='';
  this.canvas=document.createElement('canvas');this.canvas.width=960;this.canvas.height=660;this.ctx=this.canvas.getContext('2d');this.texture=new FT.CanvasTexture(this.canvas);
  this.texture.colorSpace=FT.SRGBColorSpace;this.texture.generateMipmaps=false;this.texture.minFilter=FT.LinearFilter;this.width=1.32;this.height=.9075;
  this.root=new FT.Mesh(new FT.PlaneGeometry(this.width,this.height),createOpticalMaterial(this.texture,{strength:.5}));this.root.visible=false;this.root.frustumCulled=false;this.root.renderOrder=90;scene.add(this.root);
  // Keep pointer layers in the same transparent queue as the panels. An
  // opaque marker is drawn before every transparent panel, regardless of order.
  this.reticle=new FT.Mesh(new FT.SphereGeometry(.011,16,10),new FT.MeshBasicMaterial({color:UI.ink,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));this.reticle.renderOrder=210;this.reticle.frustumCulled=false;this.reticle.visible=false;this.reticle.name='Menu pointer rim';scene.add(this.reticle);
  this.reticleCore=new FT.Mesh(new FT.SphereGeometry(.006,16,10),new FT.MeshBasicMaterial({color:UI.white,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));this.reticleCore.renderOrder=211;this.reticleCore.frustumCulled=false;this.reticleCore.visible=false;this.reticleCore.name='Menu pointer centre';this.reticle.add(this.reticleCore);
  this.buttons=[];this.localRay=new FT.Vector3();this.localDirection=new FT.Vector3();this.hitPoint=new FT.Vector3();this.inverseQ=new FT.Quaternion();this.drawMenu();
 }
 setState(snapshot){
  this.snapshot={...snapshot};const key=[snapshot.mode,snapshot.phase,snapshot.score].join('|');
  if(key===this.stateKey)return;this.stateKey=key;
  if(this.page==='obstacles'&&snapshot.mode!=='freeroam'){this.setPage('settings','gameplay');return;}
  if(this.visible)this.drawMenu();
 }
 setSettings(settings={}){
  const next={turnSpeed:Number.isFinite(settings.turnSpeed)?Math.max(.25,Math.min(4,settings.turnSpeed)):this.settings.turnSpeed,
   hudHeight:Number.isFinite(settings.hudHeight)?normalizeHUDHeight(settings.hudHeight):this.settings.hudHeight,
   vrResolution:VR_RESOLUTION_OPTIONS.some(option=>option.scale===settings.vrResolution)?settings.vrResolution:this.settings.vrResolution,
   chromatic:typeof settings.chromatic==='boolean'?settings.chromatic:this.settings.chromatic,noise:typeof settings.noise==='boolean'?settings.noise:this.settings.noise,
   graphicViolence:typeof settings.graphicViolence==='boolean'?settings.graphicViolence:this.settings.graphicViolence,
   shotTrace:typeof settings.shotTrace==='boolean'?settings.shotTrace:this.settings.shotTrace,
   wind:settings.wind==='normal'||settings.wind==='heavy'?settings.wind:this.settings.wind,
   windStrength:Number.isFinite(settings.windStrength)?normalizeWindStrength(settings.windStrength):this.settings.windStrength,
   musicVolume:Number.isFinite(settings.musicVolume)?normalizeMusicVolume(settings.musicVolume):this.settings.musicVolume,
   stadium:SKY_OPTIONS.some(option=>option.id===settings.stadium)?settings.stadium:this.settings.stadium};
  const key=[next.turnSpeed,next.hudHeight,next.vrResolution,next.chromatic,next.noise,next.graphicViolence,next.shotTrace,next.wind,next.windStrength,next.musicVolume,next.stadium].join('|');if(key===this.settingsKey)return;this.settingsKey=key;this.settings=next;
  if(this.visible&&this.page==='settings')this.drawMenu();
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
  const next=['settings','credits','abilities','obstacles','soundtrack'].includes(page)?page:'main';
  if(next===this.page&&category===this.category)return;
  this.pendingProgress=null;this.progressStatus='';
  this.page=next;this.category=category;this.hover=null;this.reticle.visible=false;this.reticleCore.visible=false;
  this.highlights.clear();
  if(next==='abilities'){
   this.highlights=new Set(this.unseen);
   this.abilityPage=Math.max(0,this.abilityPages.findIndex(list=>list.some(tree=>this.unseen.has(tree.id))));
  }
  if(this.visible)this.drawMenu();
 }
 setAbilityLevels(levels){this.abilityLevels=levels;if(this.visible&&this.page==='abilities')this.drawMenu();}
 setProgression(highScore,trees,unseenIds,rares){
  this.highScore=highScore;this.abilityPages=abilityPages(trees,rares);
  this.abilityPage=Math.min(this.abilityPage,this.abilityPages.length-1);
  this.unseen=new Set(unseenIds);
  if(this.page==='abilities')for(const id of this.unseen)this.highlights.add(id);
  if(this.visible)this.drawMenu();
 }
 drawSettings(){
  const c=this.ctx,s=this.settings;panel(c,960,660);brand(c,48,58);tracked(c,'SETTINGS',724,58,18,UI.mint,2);c.fillStyle=UI.line;c.fillRect(48,106,864,1);
  const freeroam=this.snapshot.mode==='freeroam',h=58;
  this.buttons=['Graphics','Gameplay','Audio','Other'].map((name,i)=>({
   id:'settings-'+name.toLowerCase(),category:name.toLowerCase(),label:name,x:48+i*220,y:125,w:204,h:54
  }));
  if(this.category==='graphics'){
   const quality=VR_RESOLUTION_OPTIONS.findIndex(option=>option.scale===s.vrResolution);
   label(c,'VR resolution',48,219,28);
   label(c,this.renderSizeLabel||'Applies immediately in VR.',48,248,21,UI.muted);
   if(this.outputSizeLabel)label(c,this.outputSizeLabel,48,272,19,UI.muted);
   label(c,VR_RESOLUTION_OPTIONS[quality].label,691,231,25,UI.mint,'center',750);
   label(c,'Chromatic aberration',48,309,28);label(c,'Noise',48,373,28);
   label(c,'Graphic violence toggle',48,437,28);
   this.buttons.push(
    {id:'vr-resolution-lower',label:'‹',x:470,y:202,w:78,h,disabled:quality===VR_RESOLUTION_OPTIONS.length-1,scale:VR_RESOLUTION_OPTIONS[quality+1]?.scale},
    {id:'vr-resolution-higher',label:'›',x:834,y:202,w:78,h,disabled:quality===0,scale:VR_RESOLUTION_OPTIONS[quality-1]?.scale},
    {id:'toggle-chromatic',label:s.chromatic?'On':'Off',x:720,y:280,w:192,h,on:s.chromatic},
    {id:'toggle-noise',label:s.noise?'On':'Off',x:720,y:344,w:192,h,on:s.noise},
    {id:'toggle-graphic-violence',label:s.graphicViolence?'On':'Off',x:720,y:408,w:192,h,on:s.graphicViolence});
   if(freeroam){
    const stadium=SKY_OPTIONS.find(option=>option.id===s.stadium);
    label(c,'Stadium',48,501,28);label(c,stadium.name,691,501,25,UI.mint,'center',750);
    this.buttons.push({id:'stadium-prev',label:'‹',x:470,y:472,w:78,h},{id:'stadium-next',label:'›',x:834,y:472,w:78,h});
   }
  }else if(this.category==='gameplay'){
   label(c,'Turn speed',48,230,28);label(c,s.turnSpeed.toFixed(2).replace(/\.?0+$/,'')+'×',702,230,36,UI.white,'center',800);
   label(c,'HUD height',48,305,28);label(c,formatHUDHeight(s.hudHeight),702,305,30,UI.white,'center',750);
   label(c,'Shot Trace',48,365,28);label(c,'Shows each shot’s path for 2.5 seconds.',48,397,21,UI.muted);
   this.buttons.push({id:'turn-down',label:'−',x:492,y:201,w:112,h,disabled:s.turnSpeed<=.25},
    {id:'turn-up',label:'+',x:800,y:201,w:112,h,disabled:s.turnSpeed>=4},
    {id:'hud-height-down',label:'Lower',x:492,y:276,w:112,h,disabled:s.hudHeight<=HUD_HEIGHT.min},
    {id:'hud-height-up',label:'Higher',x:800,y:276,w:112,h,disabled:s.hudHeight>=HUD_HEIGHT.max},
    {id:'toggle-shot-trace',label:s.shotTrace?'On':'Off',x:720,y:351,w:192,h,on:s.shotTrace});
   if(freeroam)this.buttons.push({id:'abilities',label:'Abilities',x:48,y:431,w:424,h},
    {id:'obstacles',label:'Obstacles',x:488,y:431,w:424,h});
  }else if(this.category==='audio'){
   label(c,'Music volume',48,234,28);label(c,s.musicVolume+'%',702,234,30,UI.white,'center',700);
   this.buttons.push({id:'music-down',label:'−',x:492,y:205,w:112,h,disabled:s.musicVolume<=MUSIC_VOLUME.min},
    {id:'music-up',label:'+',x:800,y:205,w:112,h,disabled:s.musicVolume>=MUSIC_VOLUME.max});
   let row=277;
   if(freeroam){
    label(c,'Wind strength',48,row+h/2,28);label(c,s.windStrength+'%',702,row+h/2,30,UI.white,'center',700);
    this.buttons.push({id:'wind-down',label:'−',x:492,y:row,w:112,h,disabled:s.windStrength<=WIND_STRENGTH.min},
     {id:'wind-up',label:'+',x:800,y:row,w:112,h,disabled:s.windStrength>=WIND_STRENGTH.max});
    row+=72;
    label(c,'Wind sound',48,row+h/2,28);
    this.buttons.push({id:'toggle-wind',label:s.wind==='heavy'?'Heavy':'Normal',x:720,y:row,w:192,h,on:true});
    row+=72;
   }
   this.buttons.push({id:'soundtrack',label:'Soundtrack',x:48,y:row,w:864,h});
  }else if(this.pendingProgress){
   const info=PROGRESS_ACTIONS[this.pendingProgress];
   label(c,info.question,48,231,33,UI.white,'left',800);
   info.lines.forEach((line,i)=>label(c,line,48,286+i*34,23,UI.muted));
   this.buttons.push({id:'progress-cancel',label:'Cancel',x:48,y:444,w:420,h},
    {id:'progress-confirm',label:info.confirm,x:492,y:444,w:420,h});
  }else{
   const row=205;
   this.buttons.push({id:'credits',label:'Credits',x:48,y:row,w:864,h},
    {id:'unlock-all',label:'Unlock all',x:48,y:row+72,w:420,h},
    {id:'reset-progress',label:'Reset progress',x:492,y:row+72,w:420,h});
   if(this.progressStatus)label(c,this.progressStatus,48,row+153,22,UI.mint);
  }
  this.buttons.push({id:'settings-back',label:'Back',x:48,y:this.category==='graphics'?548:527,w:864,h:62});
  for(const b of this.buttons){c.save();if(b.disabled)c.globalAlpha=.32;button(c,b,{selected:b.category===this.category,primary:b.on||b.id==='settings-back',hover:!b.disabled&&this.hover===b.id});c.restore();}
  if(this.category==='gameplay'&&freeroam&&this.unseen.size){
   const b=this.buttons.find(item=>item.id==='abilities');
   shape(c,b.x,b.y,b.w,b.h,12);c.strokeStyle=UNLOCK_GOLD;c.lineWidth=2.5;c.stroke();
   drawUnlockMark(c,b.x+b.w-32,b.y+b.h/2);
  }
  label(c,'Trigger  Select',48,615,20,UI.muted);label(c,'Y  Menu',912,615,20,UI.muted,'right');this.texture.needsUpdate=true;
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
  if(this.page==='settings'){this.drawSettings();return;}
  if(this.page==='credits'){this.drawCredits();return;}
  if(this.page==='soundtrack'){this.drawSoundtrack();return;}
  if(this.page==='obstacles'){this.drawObstacles();return;}
  if(this.page==='abilities'){
   this.buttons=drawAbilitySwitcher(this.ctx,this.abilityPages,this.abilityPage,this.abilityLevels,this.hover,this.highlights);
   this.texture.needsUpdate=true;
   if(this.visible){
    const seen=this.abilityPages[this.abilityPage].filter(tree=>this.unseen.delete(tree.id)).map(tree=>tree.id);
    if(seen.length)this.callbacks['abilities-seen']?.(seen);
   }
   return;
  }
  const c=this.ctx,s=this.snapshot,over=s.mode==='challenge'&&s.phase==='gameover';panel(c,960,660);brand(c,48,58);tracked(c,s.mode==='challenge'?'3 TOUCH':'FREEROAM',724,58,18,UI.mint,2);c.fillStyle=UI.line;c.fillRect(48,106,864,1);
  if(over){tracked(c,'RUN OVER',48,139,21,UI.lilac,3);label(c,'High score '+this.highScore,48,170,22,UI.muted);}
  if(s.mode==='challenge'){
   const score=String(s.score||0);
   label(c,score,912,149,score.length>8?36:54,UI.white,'right',800);
   label(c,'GOALS',912-c.measureText(score).width-14,151,18,UI.muted,'right');
  }
  const resumeY=s.mode==='freeroam'?138:196;
  this.buttons=[{id:over?'restart':'resume',label:over?'Again':'Resume',x:48,y:resumeY,w:864,h:284-resumeY},{id:'freeroam',label:'Freeroam',x:48,y:310,w:420,h:154},{id:'challenge',label:'3 TOUCH',x:492,y:310,w:420,h:154}];
  button(c,this.buttons[0],{primary:true,hover:this.hover===this.buttons[0].id});
  for(const b of this.buttons.slice(1)){
   const selected=s.mode===b.id;shape(c,b.x,b.y,b.w,b.h,14);c.fillStyle=this.hover===b.id?'#263653':selected?'#153630':UI.panel;c.fill();c.strokeStyle=selected?UI.mint:this.hover===b.id?'#7b90b1':UI.line;c.lineWidth=selected?2.5:1.5;c.stroke();label(c,b.label,b.x+26,b.y+43,31,selected?UI.mint:UI.white,'left',800);
   if(b.id==='freeroam')pitch(c,b.x+28,b.y+83,94,42,selected?UI.mint:UI.muted);
   else{
    const y=b.y+(over?108:86);
    for(let i=0;i<3;i++)touch(c,b.x+40+i*34,y,23);
    for(let i=0;i<3;i++)heart(c,b.x+195+i*34,y+2,20);
    if(!over)label(c,'High score '+this.highScore,b.x+26,b.y+126,22,UI.muted);
   }
   c.beginPath();c.arc(b.x+b.w-30,b.y+40,7,0,Math.PI*2);c.fillStyle=selected?UI.mint:'#37465e';c.fill();
  }
  const utility=over?[{id:'calibrate',label:'Calibrate',x:48,y:490,w:276,h:76},{id:'settings',label:'Settings',x:342,y:490,w:276,h:76},{id:'exit',label:'Exit',x:636,y:490,w:276,h:76}]:[{id:'restart',label:s.mode==='challenge'?'New run':'Reset',x:48,y:490,w:204,h:76},{id:'calibrate',label:'Calibrate',x:268,y:490,w:204,h:76},{id:'settings',label:'Settings',x:488,y:490,w:204,h:76},{id:'exit',label:'Exit',x:708,y:490,w:204,h:76}];
  this.buttons.push(...utility);for(const b of utility)button(c,b,{hover:b.id===this.hover});label(c,'Trigger  Select',48,615,20,UI.muted);label(c,'Y  Menu',912,615,20,UI.muted,'right');
  if(this.nowPlaying)label(c,this.nowPlaying,480,615,21,UI.muted,'center',500);
  this.texture.needsUpdate=true;
 }
 show(show,controls){this.visible=show;this.root.visible=show;this.reticle.visible=false;this.reticleCore.visible=false;this.hover=null;if(!show){this.pendingProgress=null;this.progressStatus='';for(const hand of controls?.hands||[])if(hand.ray)hand.ray.visible=false;}if(show){controls.refreshHead();this.root.position.copy(controls.headWorld).addScaledVector(controls.forward,1.65);this.root.position.y=controls.headWorld.y-.04;this.root.rotation.set(0,Math.atan2(-controls.forward.x,-controls.forward.z),0);this.root.updateMatrixWorld(true);this.drawMenu();}}
 select(id){
  const target=this.buttons.find(button=>button.id===id);
  if(!target||target.disabled)return;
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
  if(target?.abilityId){this.callbacks['ability-level']?.(target.abilityId,target.level);return;}
  if(target.trackId){this.callbacks['preview-track']?.(target.trackId);return;}
  if(target.obstacle){this.callbacks['spawn-obstacle']?.(target.obstacle);return;}
  if(id==='ability-page-prev'||id==='ability-page-next'){
   this.abilityPage=Math.max(0,Math.min(this.abilityPages.length-1,this.abilityPage+(id==='ability-page-next'?1:-1)));
   this.drawMenu();return;
  }
  this.callbacks[id]?.();
 }
 point(controls){
  if(!this.visible)return;const page=this.page;let hover=null;this.reticle.visible=false;this.reticleCore.visible=false;this.inverseQ.copy(this.root.quaternion).invert();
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
 dispose(){for(const mesh of[this.root,this.reticle,this.reticleCore]){mesh.geometry.dispose();mesh.material.dispose();mesh.removeFromParent();}this.texture.dispose();}
}
export { FootballInterface };
