import { FT } from "../vendor/three.js";
import { FB, footballClamp, openPitchWestLimit, BASE_GAME_GOALS, SKY_OPTIONS, CHALLENGE_SKIES, SURROUNDINGS_OPTIONS } from "./config.js";
import { FootballField } from "./world/field.js";
import { warmSeatImpacts } from "./world/seat-warmup.js";
import { FootballSky } from "./world/sky.js";
import { FootballPhysics, challengeWindStrength } from "./physics/ball.js";
import { FootballGoalNets } from "./physics/nets.js";
import { FootballGoalNetVisual } from "./render/net.js";
import { TrainingPropVisuals } from "./render/training-props.js";
import { TrainingObstacles } from "./physics/training-props.js";
import { FootballTrainingGround, PRACTICE_OBSTACLE_LIMIT, practiceObstaclePlacement } from "./game/training-ground.js";
import { TRAINING_SHAPES } from "./world/training-shapes.js";
import { FootballOptics, setOpticalEffects, OPTICS } from "./render/optics.js";
import { FootballMotionSources } from "./render/motion.js";
import { FootballShotTrail } from "./render/shot-trail.js";
import { xrRenderPlan } from "./render/xr-resolution.js";
import { FootballGoalkeeper } from "./keeper/keeper.js";
import { KeeperBlood } from "./render/keeper-blood.js";
import { FootballControls } from "./player/controls.js";
import { FootballInterface } from "./ui/menu.js";
import { FootballCalibrationPanel } from "./ui/calibration.js";
import { FootballHUD } from "./ui/hud.js";
import { FootballRewardPicker } from "./ui/rewards.js";
import { FootballChallenge } from "./game/challenge.js";
import { LoreNotes } from "./game/lore-notes.js";
import { FootballProgression, PROGRESSION_KEY } from "./game/progression.js";
import { normalizeAbilityLevels, THREE_TOUCH_TREES } from "./game/abilities.js";
import { FootballAbilitySwitcher } from "./ui/ability-switcher.js";
import { FootballAudio } from "./audio.js";
import { prepareStartupAudio } from "./audio/startup.js";
import { FootballSoundtrack, soundtrackStorageKey } from "./music/soundtrack.js";
import { FootballCreditsRoll } from "./ui/credits-roll.js";
import { TURN_MODES, TURN_SPEED, HUD_HEIGHT, WIND_STRENGTH, MUSIC_VOLUME, formatHUDHeight, VR_RESOLUTION_OPTIONS, normalizeSettings, readSettings, saveSettings } from "./settings.js";
import { warmImpactRendering } from "./render/impact-warmup.js";

const PRACTICE_STORAGE = 'first-touch.practice-abilities.v1';
const HEAVY_WIND_SCORE = 50;
const FULL_HEAVY_VOLUME_SCORE = 60;
const CHANCE_KICK_DELAY = .5;
const practiceKey=epoch=>epoch?PRACTICE_STORAGE+'.'+epoch:PRACTICE_STORAGE;
function equippedEnhancements(levels,ids) {
  const requested=new Set(ids);
  return new Set(THREE_TOUCH_TREES.filter(tree=>levels[tree.id]&&requested.has(tree.id)).map(tree=>tree.id));
}
function practiceSave(levels,enhanced) {
  return JSON.stringify(enhanced.size?{...levels,_enhanced:[...enhanced]}:levels);
}
function readPracticeBuild(highScore,epoch,extraTreeIds) {
  try {
    const key=practiceKey(epoch),stored=localStorage.getItem(key);
    const saved=JSON.parse(stored||'{}'),levels=normalizeAbilityLevels(saved,highScore,extraTreeIds);
    const enhanced=equippedEnhancements(levels,Array.isArray(saved?._enhanced)?saved._enhanced:[]);
    const normalized=practiceSave(levels,enhanced);
    if(stored&&stored!==normalized){
      try {localStorage.setItem(key,normalized);} catch {}
    }
    return {levels,enhanced};
  } catch {return {levels:{},enhanced:new Set()};}
}

class FootballApp {
  fragmentTap={speed:0,position:new FT.Vector3(),material:'plastic'};
  nextFragmentTap=-Infinity;
  hearFragmentContact=(a,b,point,normal,impulse)=>{
    const speed=impulse*(a.invMass+(b?.invMass??0));
    if(speed<=1.35||speed<=this.fragmentTap.speed)return;
    this.fragmentTap.speed=speed;
    this.fragmentTap.position.copy(point);
    this.fragmentTap.material=(a.kind==='metal'||b?.kind==='metal')?'metal':a.kind;
  };
  constructor(menuPages,progression=new FootballProgression()) {
    this.settings=readSettings();this.menuPages=menuPages;
    this.scene=new FT.Scene();this.camera=new FT.PerspectiveCamera(90,1,.035,230);this.rig=new FT.Group();
    this.rig.add(this.camera);this.scene.add(this.rig);
    // The scene target owns MSAA. The XR output only receives a full-screen triangle.
    this.renderer=new FT.WebGLRenderer({antialias:false,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=FT.SRGBColorSpace;this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.4));
    this.renderer.xr.enabled=true;this.renderer.xr.setReferenceSpaceType('local-floor');
    this.renderer.xr.addEventListener('sessionend',this.stopRenderLoop);
    if(this.renderer.xr.setFoveation)this.renderer.xr.setFoveation(0);
    this.renderer.domElement.id='pitch-view';this.renderer.domElement.hidden=true;document.body.prepend(this.renderer.domElement);
    this.field=new FootballField(this.scene);this.physics=new FootballPhysics();
    this.field.turfMesh.material.color.set(0xc9dacb);
    this.sky=new FootballSky(this.scene,this.renderer);
    this.shotTrail=new FootballShotTrail(this.scene);
    this.nets=new FootballGoalNets();this.netVisual=new FootballGoalNetVisual(this.field,this.nets);
    this.trainingGround=new FootballTrainingGround();
    this.pendingPracticeObstacles=[];this.lastPracticeSearch=null;
    this.trainingProps=new TrainingObstacles(event=>this.handleEvent(event));
    this.trainingVisuals=new TrainingPropVisuals(this.field);
    this.goalkeeper=new FootballGoalkeeper(this.field,-1);
    this.keeperBlood=new KeeperBlood(this.field,this.goalkeeper);
    this.controls=new FootballControls(this.scene,this.rig,this.camera,this.field);
    this.progression=progression;
    this.progression.refresh();
    this.progressEpoch=this.progression.epoch;
    this.runTicket=null;
    this.runPayout=0;
    this.soundtrack=new FootballSoundtrack({epoch:this.progressEpoch,onLibrary:()=>this.syncTrackLibrary(),onTrack:title=>{
      this.menuPages.setNowPlaying(title);this.interface.setNowPlaying(title);
    }});
    this.mode=this.entryMode;
    const {highScore,extraTreeIds}=this.progression;
    this.challenge=new FootballChallenge({highScore,extraTreeIds});this.pendingChance=null;
    this.chanceBootsToClear=new Set();this.chanceBallFeet=[];
    this.victoryPending=false;
    this.practice=new FootballChallenge({drafts:false,highScore,extraTreeIds});
    ({levels:this.practiceLevels,enhanced:this.practiceEnhanced}=readPracticeBuild(highScore,this.progressEpoch,extraTreeIds));
    this.hasPracticeAbilities=Object.keys(this.practiceLevels).length>0;
    this.practiceSpawn=new FT.Vector3();this.practicePlayer=new FT.Vector3();this.practiceYaw=0;
    this.practiceForward=new FT.Vector3();
    this.idleSnapshot={mode:'freeroam',practice:false,phase:'ready',score:0,round:0,outcome:null};
    this.modeInput={ball:this.physics.ball,previous:null,events:this.physics.events};
    this.observeChallengeMotion=(previous,current,radius,events,offWoodwork)=>this.activeRules?.observeMotion(previous,current,radius,events,offWoodwork);
    this.freeroamBallInVoid=false;
    this.observeFreeroamMotion=(previous,current)=>{
      if(previous.z>=FB.voidEdgeZ||current.z>=FB.voidEdgeZ)this.freeroamBallInVoid=true;
    };
    const creditsPage=document.querySelector('#credits-page');
    const credits={
      attribution:Array.from(creditsPage.querySelectorAll('.credits-attribution span'),line=>line.textContent),
      thanksTitle:creditsPage.querySelector('h3').textContent,
      thanks:Array.from(creditsPage.querySelectorAll('li'),line=>line.textContent)
    };
    this.audio=new FootballAudio();this.interface=new FootballInterface(this.scene,{
      resume:()=>this.setMenu(false),calibrate:()=>this.beginCalibration(),exit:()=>this.exit(),
      'toggle-spectator':()=>this.toggleSpectator(),
      freeroam:()=>this.selectMode('freeroam'),challenge:()=>this.selectMode('challenge'),restart:()=>this.restart(),
      'end-run':()=>this.endRun(),'recap-next':()=>this.restart(),'recap-main':()=>this.setMenuPage('main'),
      settings:()=>this.setMenuPage('settings'),'settings-back':()=>this.setMenuPage('main'),
      'settings-category':category=>this.setMenuPage('settings',false,category),
      credits:()=>this.setMenuPage('credits'),'credits-back':()=>this.setMenuPage('settings'),
      soundtrack:()=>this.setMenuPage('soundtrack'),'soundtrack-back':()=>this.setMenuPage('settings',false,'audio'),
      'preview-track':id=>this.toggleTrackPreview(id),
      'toggle-autoplay':()=>this.toggleTrackAutoplay(),
      abilities:()=>this.setMenuPage('abilities'),'abilities-back':()=>this.setMenuPage('settings'),
      obstacles:()=>this.setMenuPage('obstacles'),'obstacles-back':()=>this.setMenuPage('settings',false,'gameplay'),
      'spawn-obstacle':kind=>this.selectPracticeObstacle(kind),'clear-obstacles':()=>this.clearObstacleSelection(),
      'ability-level':(id,level,enhanced)=>this.setPracticeAbility(id,level,enhanced),
      'abilities-clear':()=>this.setPracticeLevels({}),
      'abilities-seen':ids=>this.markAbilitiesSeen(ids),
      'progress-action':action=>this.applyProgressAction(action),
      progression:()=>this.setMenuPage('progression'),'progression-back':()=>this.setMenuPage('main'),
      'deck-swap':(outId,inId)=>this.swapDeck(outId,inId),'stat-buy':key=>this.buyStat(key),
      'tree-buy':()=>this.buyRandomTree(),
      'turn-mode':mode=>this.changeSettings({turnMode:mode}),
      'turn-down':()=>this.changeSettings({turnSpeed:this.settings.turnSpeed-TURN_SPEED.step}),
      'turn-up':()=>this.changeSettings({turnSpeed:this.settings.turnSpeed+TURN_SPEED.step}),
      'hud-height-down':()=>this.changeSettings({hudHeight:this.settings.hudHeight-HUD_HEIGHT.step}),
      'hud-height-up':()=>this.changeSettings({hudHeight:this.settings.hudHeight+HUD_HEIGHT.step}),
      'toggle-chromatic':()=>this.changeSettings({chromatic:!this.settings.chromatic}),
      'toggle-noise':()=>this.changeSettings({noise:!this.settings.noise}),
      'toggle-graphic-violence':()=>this.changeSettings({graphicViolence:!this.settings.graphicViolence}),
      'toggle-shot-trace':()=>this.changeSettings({shotTrace:!this.settings.shotTrace}),
      'music-down':()=>this.changeSettings({musicVolume:this.settings.musicVolume-MUSIC_VOLUME.step}),
      'music-up':()=>this.changeSettings({musicVolume:this.settings.musicVolume+MUSIC_VOLUME.step}),
      'vr-resolution':value=>this.changeSettings({vrResolution:value}),
      'toggle-wind':()=>this.togglePracticeWind(),
      'wind-down':()=>this.setPracticeWindStrength(this.settings.windStrength-WIND_STRENGTH.step),
      'wind-up':()=>this.setPracticeWindStrength(this.settings.windStrength+WIND_STRENGTH.step),
      'stadium-prev':()=>this.cycleStadium(-1),'stadium-next':()=>this.cycleStadium(1),
      'surroundings-prev':()=>this.cyclePracticeOption('surroundings',SURROUNDINGS_OPTIONS,-1),
      'surroundings-next':()=>this.cyclePracticeOption('surroundings',SURROUNDINGS_OPTIONS,1)
    },credits);
    this.calibrationPanel=new FootballCalibrationPanel(this.camera);
    this.hud=new FootballHUD(this.camera);
    this.loreNotes=new LoreNotes(this.scene,this.camera);
    this.creditsRoll=new FootballCreditsRoll(this.scene,()=>this.finishCredits());
    this.onScoreTick=(step,total)=>this.audio.scoreTick(step,total);
    this.onRecapTick=(step,total)=>this.audio.recapTick(step,total);
    this.menuPages.bindRunRecap(this.interface.recap,id=>this.interface.select(id));
    this.onTreeUnlock=()=>this.audio.treeUnlock();
    this.rewardPicker=new FootballRewardPicker(this.scene,(id,hand)=>this.chooseReward(id,hand),
      ()=>this.rerollReward(),()=>this.audio.reelTick(),()=>this.audio.rewardReveal());
    this.optics=new FootballOptics(this.renderer,this.scene,this.camera);
    this.motion=new FootballMotionSources(this.field,this.controls,this.goalkeeper);
    this.optics.setMotionSources(this.motion.sources);this.optics.setHUD(this.hud.mesh);
    this.opticsState={menu:false,active:false};this.timeScale=1;
    this.active=false;this.menu=false;this.pending=false;this.pendingInitialPlacement=false;
    this.session=null;this.reference=null;this.entryAudio=null;this.firstEntryEpoch=null;this.paused=false;this.contextLost=false;this.disposed=false;
    this.lastTime=0;this.accumulator=0;this.inputRemainder=0;this.calibrationRevision=0;this.calibrationCompletePending=false;
    this.calibrationFromGameover=false;this.calibrationFromMenu=false;
    this.rewardAwaitRelease=false;
    this.pendingStartWhistle=false;
    this.abort=new AbortController();this.spawnPoint=new FT.Vector3();this.origin=new FT.Vector3(0,0,-18);
    this.ballBefore=new FT.Vector3();this.ballDraw=new FT.Vector3();this.orientationBefore=new FT.Quaternion();
    this.renderBall={position:this.ballDraw,orientation:new FT.Quaternion(),radius:FB.ballRadius};
    this.ui={launcher:document.querySelector('#launcher'),status:document.querySelector('#status'),
      resume:document.querySelector('#resume'),exit:document.querySelector('#exit'),restart:document.querySelector('#restart'),
      modes:document.querySelector('#mode-select'),freeroam:document.querySelector('#mode-freeroam'),challenge:document.querySelector('#mode-challenge'),
      pauseLabel:document.querySelector('#pause-label'),pauseScore:document.querySelector('#pause-score'),
      settings:menuPages.settingsButton,
      turnMode:document.querySelector('#turn-mode'),turnSpeed:document.querySelector('#turn-speed'),turnSpeedValue:document.querySelector('#turn-speed-value'),
      hudHeight:document.querySelector('#hud-height'),hudHeightValue:document.querySelector('#hud-height-value'),
      chromatic:document.querySelector('#toggle-chromatic'),noise:document.querySelector('#toggle-noise'),wind:document.querySelector('#toggle-wind'),
      windControls:document.querySelector('#freeroam-wind-controls'),windStrength:document.querySelector('#wind-strength'),windValue:document.querySelector('#wind-strength-value'),
      musicVolume:document.querySelector('#music-volume'),musicValue:document.querySelector('#music-volume-value'),
      shotTrace:document.querySelector('#toggle-shot-trace'),
      graphicViolence:document.querySelector('#toggle-graphic-violence'),
      vrResolution:document.querySelector('#vr-resolution'),
      stadium:document.querySelector('#stadium'),stadiumRow:document.querySelector('#freeroam-stadium-row'),
      surroundings:document.querySelector('#surroundings'),surroundingsRow:document.querySelector('#freeroam-surroundings-row')};
    this.ui.stadium.append(...SKY_OPTIONS.map(sky=>new Option(sky.name,sky.id)));
    this.ui.turnMode.append(...TURN_MODES.map(({id,label})=>new Option(label,id)));
    this.ui.surroundings.append(...SURROUNDINGS_OPTIONS.map(option=>new Option(option.name,option.id)));
    this.ui.vrResolution.append(...VR_RESOLUTION_OPTIONS.map(({scale,label})=>new Option(label,String(scale))));
    this.abilitySwitcher=new FootballAbilitySwitcher(document.querySelector('#abilities-page'),{
      change:(id,level,enhanced)=>this.setPracticeAbility(id,level,enhanced),
      clear:()=>this.setPracticeLevels({}),seen:ids=>this.markAbilitiesSeen(ids)
    });
    this.abilitySwitcher.setLevels(this.practiceLevels,this.practiceEnhanced);
    this.interface.setAbilityLevels(this.practiceLevels,this.practiceEnhanced);
    this.menuPages.onProgressAction=action=>this.applyProgressAction(action);
    this.menuPages.onDeckSwap=(outId,inId)=>this.swapDeck(outId,inId);
    this.menuPages.onStatBuy=key=>this.buyStat(key);
    this.menuPages.onTreeBuy=()=>this.buyRandomTree();
    this.menuPages.onCareerSeen=ids=>this.markAbilitiesSeen(ids);
    this.menuPages.onPreviewTrack=id=>this.toggleTrackPreview(id);
    this.menuPages.onToggleAutoplay=()=>this.toggleTrackAutoplay();
    this.menuPages.onCalibrate=()=>this.beginCalibration();
    this.menuPages.onToggleSpectator=()=>this.toggleSpectator();
    this.menuPages.onSpawnObstacle=kind=>this.selectPracticeObstacle(kind);
    this.menuPages.onClearObstacles=()=>this.clearObstacleSelection();
    this.syncTrackLibrary();
    this.syncProgression();
    this.progression.onRecovered=()=>{if(!this.disposed)this.syncProgression();};
    this.progression.recovery.then(()=>this.progression.onRecovered?.());
    const on=(el,event,fn)=>el?.addEventListener(event,fn,{signal:this.abort.signal});
    on(window,'pointerdown',this.resumeSound);on(window,'keydown',this.resumeSound);
    on(window,'storage',event=>{
      if(event.key===PROGRESSION_KEY||event.key?.startsWith(PROGRESSION_KEY+'.')){
        const changed=this.progression.refresh();
        if(event.key!==PROGRESSION_KEY)this.progression.watchWallet(event.key);
        if(changed||this.progressEpoch!==this.progression.epoch||event.key!==PROGRESSION_KEY)this.syncProgression();
      }
      if(event.key===soundtrackStorageKey(this.progressEpoch))this.soundtrack.refresh();
    });
    on(this.ui.resume,'click',()=>this.setMenu(false));on(this.ui.exit,'click',()=>this.exit());
    on(this.ui.restart,'click',()=>{
      if(this.mode==='challenge'&&this.challenge.phase!=='gameover')this.endRun();
      else this.restart();
    });
    on(this.ui.freeroam,'click',()=>this.selectMode('freeroam'));on(this.ui.challenge,'click',()=>this.selectMode('challenge'));
    on(this.ui.turnSpeed,'input',()=>this.changeSettings({turnSpeed:Number(this.ui.turnSpeed.value)}));
    on(this.ui.turnMode,'change',()=>this.changeSettings({turnMode:this.ui.turnMode.value}));
    on(this.ui.hudHeight,'input',()=>this.changeSettings({hudHeight:this.ui.hudHeight.valueAsNumber}));
    on(this.ui.chromatic,'click',()=>this.changeSettings({chromatic:!this.settings.chromatic}));
    on(this.ui.noise,'click',()=>this.changeSettings({noise:!this.settings.noise}));
    on(this.ui.shotTrace,'click',()=>this.changeSettings({shotTrace:!this.settings.shotTrace}));
    on(this.ui.graphicViolence,'click',()=>this.changeSettings({graphicViolence:!this.settings.graphicViolence}));
    on(this.ui.vrResolution,'change',()=>this.changeSettings({vrResolution:Number(this.ui.vrResolution.value)}));
    on(this.ui.wind,'click',()=>this.togglePracticeWind());
    on(this.ui.windStrength,'input',()=>this.setPracticeWindStrength(this.ui.windStrength.valueAsNumber));
    on(this.ui.musicVolume,'input',()=>this.changeSettings({musicVolume:this.ui.musicVolume.valueAsNumber}));
    on(this.ui.stadium,'change',()=>{
      if(this.mode==='freeroam')this.changeSettings({stadium:this.ui.stadium.value});
    });
    on(this.ui.surroundings,'change',()=>{
      if(this.mode==='freeroam')this.changeSettings({surroundings:this.ui.surroundings.value});
    });
    on(window,'keydown',event=>{
      if(event.code==='Escape'&&this.menuPage!=='main'){
        this.controls.edges.menu=false;this.controls.keys.delete('Escape');
        this.setMenuPage(this.menuPages.backPage);event.preventDefault?.();
      }
    });
    on(window,'resize',()=>this.resize());
    on(window,'pagehide',event=>{if(!event.persisted)this.dispose();});
    on(this.renderer.domElement,'webglcontextlost',event=>{
      event.preventDefault();this.contextLost=true;this.soundtrack.setSuspended(true);this.rewardPicker.suspend();this.controls.invalidate();this.motion.reset();this.audio.pause(true);
      this.entryAudio?.pause();
      this.ui.status.textContent='Graphics interrupted. Reload.';
    });
    on(this.renderer.domElement,'webglcontextrestored',()=>{
      this.contextLost=false;this.lastTime=0;this.accumulator=0;this.physics.clearContacts();this.nets.clearContacts();this.motion.reset();
      this.field.uploads?.reset();this.field.surroundings?.seatDamage?.prepareFirstPage();
      warmImpactRendering(this.renderer,this.scene,this.goalkeeper,this.keeperBlood,this.netVisual);
      this.ui.status.textContent='';
      this.audio.pause(this.paused||!this.active);
      this.soundtrack.setSuspended(this.paused||this.optics.xrEntryActive);
    });
    this.controls.place(this.origin,0);
    this.physics.reset(new FT.Vector3(this.origin.x,FB.ballRadius,this.origin.z-1.3));this.field.updateBall(this.physics.ball);this.syncBallHistory();
    this.applySettings();this.setMenuPage(menuPages.page,false);
    this.resize();warmImpactRendering(this.renderer,this.scene,this.goalkeeper,this.keeperBlood,this.netVisual);
    warmSeatImpacts(this.field);
    this.syncPage();
  }
  resumeSound=()=>{
    if(this.disposed||this.paused||this.contextLost)return;
    this.entryAudio?.resumeAudio();
    if(this.active&&this.audio.context?.state!=='running')this.audio.start();
    if(!this.active&&!this.soundtrack.track&&!this.soundtrack.previewTrack)return;
    this.soundtrack.gesture();
  };
  resize(){const w=window.innerWidth||1280,h=window.innerHeight||720;this.renderer.setSize(w,h);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  // A fresh install opens with a run. After a reset, wait for the player to
  // start their first run in the new save, including if they leave VR first.
  get entryMode(){return this.progressEpoch>0&&this.soundtrack.firstVisit?'freeroam':'challenge';}
  get activeRules(){return this.mode==='challenge'?this.challenge:this.hasPracticeAbilities&&this.practice.active?this.practice:null;}
  get snapshot(){
    const rules=this.activeRules;
    if(rules?.active){
      const snapshot=rules.snapshot;
      if(rules===this.challenge)snapshot.bankedGoals=this.runPayout;
      return snapshot;
    }
    this.idleSnapshot.mode=this.mode;
    return this.idleSnapshot;
  }
  get hudSnapshot(){
    const rules=this.activeRules;
    if(!rules?.active||(this.mode==='challenge'&&rules.phase==='gameover'))return null;
    return rules.snapshot;
  }
  get menuPage(){return this.menuPages.page;}
  get spectatorAvailable(){
    return this.active&&this.mode==='freeroam'&&this.controls.isCalibrated&&!this.pendingInitialPlacement;
  }
  toggleSpectator(){
    if(!this.spectatorAvailable||this.paused||this.contextLost||this.optics.xrEntryObscured)return;
    this.controls.setSpectator(!this.controls.spectator);
    this.physics.clearContacts();this.nets.clearContacts();this.goalkeeper.clearContacts();
    this.trainingProps.resetPlayerContact();this.motion.reset();
    if(this.menu)this.setMenu(false);
    else this.syncPage();
  }
  get rewardActive(){return this.mode==='challenge'&&this.challenge.phase==='reward';}
  applySettings() {
    const settings=this.settings;
    if(this.goalkeeper.graphicViolence!==settings.graphicViolence){
      this.goalkeeper.setGraphicViolence(settings.graphicViolence);
      if(!settings.graphicViolence)this.keeperBlood.clear();
    }
    if(this.mode==='freeroam')this.applyModeSky();
    this.controls.turnMode=settings.turnMode;
    this.controls.turnSpeedMultiplier=settings.turnSpeed;this.optics.setEffects(settings);this.syncWindSound();
    this.soundtrack.setVolume(settings.musicVolume);
    this.ui.musicVolume.value=String(settings.musicVolume);
    this.ui.musicVolume.setAttribute('aria-valuetext',settings.musicVolume+' percent');
    this.ui.musicValue.value=settings.musicVolume+'%';
    for(const material of [this.interface.root.material,this.calibrationPanel.mesh.material,this.hud.mesh.material,this.rewardPicker.root.material])setOpticalEffects(material,settings);
    this.interface.setSettings(settings);
    this.ui.turnMode.value=settings.turnMode;
    this.ui.turnSpeed.parentElement.hidden=this.ui.turnSpeed.disabled=settings.turnMode!=='smooth';
    this.ui.turnSpeed.value=String(settings.turnSpeed);
    this.ui.turnSpeed.setAttribute('aria-valuetext',settings.turnSpeed+' times');
    this.ui.turnSpeedValue.value=settings.turnSpeed+'×';this.ui.turnSpeedValue.textContent=settings.turnSpeed+'×';
    this.hud.setHeight(settings.hudHeight);
    this.ui.hudHeight.value=String(settings.hudHeight);
    const heightLabel=formatHUDHeight(settings.hudHeight);
    this.ui.hudHeightValue.value=heightLabel;
    this.ui.hudHeight.setAttribute('aria-valuetext',heightLabel);
    if(!settings.shotTrace)this.shotTrail.clear();
    for(const [element,enabled]of [[this.ui.chromatic,settings.chromatic],[this.ui.noise,settings.noise],[this.ui.graphicViolence,settings.graphicViolence],[this.ui.shotTrace,settings.shotTrace]]){
      element.setAttribute('aria-checked',String(enabled));element.textContent=enabled?'On':'Off';
    }
    this.ui.launcher.dataset.chromatic=String(settings.chromatic);
    const wind=settings.wind==='heavy'?'Heavy':'Normal';
    this.ui.wind.textContent=wind;this.ui.wind.dataset.wind=settings.wind;
    this.ui.wind.setAttribute('aria-label','Wind sound: '+wind+'. Switch to '+(settings.wind==='heavy'?'Normal':'Heavy'));
    this.ui.windStrength.value=String(settings.windStrength);
    this.ui.windStrength.setAttribute('aria-valuetext',settings.windStrength+' percent');
    this.ui.windValue.value=settings.windStrength+'%';
    this.ui.stadium.value=settings.stadium;
    this.ui.surroundings.value=settings.surroundings;
    this.ui.vrResolution.value=String(settings.vrResolution);
  }
  changeSettings(patch) {
    const next=normalizeSettings({...this.settings,...patch}),old=this.settings;
    if(next.turnMode===old.turnMode&&next.turnSpeed===old.turnSpeed&&next.hudHeight===old.hudHeight&&next.chromatic===old.chromatic&&next.noise===old.noise&&next.graphicViolence===old.graphicViolence&&
      next.wind===old.wind&&next.windStrength===old.windStrength&&next.musicVolume===old.musicVolume&&next.stadium===old.stadium&&next.surroundings===old.surroundings&&next.shotTrace===old.shotTrace&&next.vrResolution===old.vrResolution)return;
    this.settings=next;this.applySettings();saveSettings(next);
  }
  togglePracticeWind(){
    if(this.mode==='freeroam')this.changeSettings({wind:this.settings.wind==='normal'?'heavy':'normal'});
  }
  setPracticeWindStrength(value){
    if(this.mode==='freeroam')this.changeSettings({windStrength:value});
  }
  syncWindSound(){
    if(this.mode==='freeroam'){this.audio.setWind(this.settings.wind);return;}
    const score=this.challenge.active?this.challenge.score:0;
    if(score<HEAVY_WIND_SCORE){this.audio.setWind('normal');return;}
    const volume=footballClamp((score-HEAVY_WIND_SCORE)/(FULL_HEAVY_VOLUME_SCORE-HEAVY_WIND_SCORE),0,1);
    this.audio.setWind('heavy',volume);
  }
  applyModeSky(reveal=false,prepared=false) {
    const id=this.mode==='freeroam'?this.settings.stadium
      :this.active?this.challenge.skyId:CHALLENGE_SKIES[0];
    const index=SKY_OPTIONS.findIndex(sky=>sky.id===id);
    const groundStage=this.mode==='freeroam'?(SURROUNDINGS_OPTIONS.find(option=>option.id===this.settings.surroundings)?.stage??0)
      :this.active&&this.challenge.active?this.challenge.completedMilestones:0;
    if(this.active&&this.mode==='freeroam'&&this.menu&&!prepared&&!this.field.hasGround(groundStage)&&!this.field.workerFailed){
      if(this.waitingGround?.stage!==groundStage){
        const request={stage:groundStage,session:this.session};
        this.waitingGround=request;
        this.field.prepareStage(groundStage).then(()=>{
          if(this.disposed||!this.active||this.mode!=='freeroam'||this.session!==request.session||this.waitingGround!==request)return;
          this.waitingGround=null;this.applyModeSky(reveal,true);
        });
      }
      return;
    }
    this.waitingGround=null;
    const groundChanged=this.field.setPracticeGroundStage(groundStage);
    if(this.mode==='challenge'&&groundStage<9)void this.field.prepareStage(groundStage+1);
    const noteStage=this.field.activeGround===this.field.openGround?0:groundStage;
    this.loreNotes.setStage(this.mode==='challenge'&&this.active&&this.challenge.active?noteStage:null);
    if(groundChanged){
      this.physics.surroundings=this.field.surroundings;
      const relocated=this.controls.setSurroundings(this.field.surroundings);
      if(relocated&&this.menu&&this.interface.visible)this.interface.show(true,this.controls);
      const p=this.physics.ball.position;
      if(this.mode==='freeroam'&&this.active&&!this.pendingInitialPlacement&&
        (relocated||Math.abs(p.x)>FB.halfWidth||p.z< -FB.halfLength))this.spawnBall(false);
    }
    if(reveal&&this.sky.currentIndex===index&&!groundChanged)return;
    this.sky.set(index);
    this.field.setSkyLighting(this.sky.lighting,this.sky.horizonLight);
    this.netVisual.setSkyLighting(this.field.pitchLighting.flood.value);
    if(reveal)this.optics.revealSky();
  }
  cycleStadium(direction) {
    this.cyclePracticeOption('stadium',SKY_OPTIONS,direction);
  }
  cyclePracticeOption(key,options,direction) {
    if(this.mode!=='freeroam')return;
    const current=options.findIndex(option=>option.id===this.settings[key]);
    const index=(current+direction+options.length)%options.length;
    this.changeSettings({[key]:options[index].id});
  }
  setMenuPage(page,focus=true,category) {
    if((page==='abilities'||page==='obstacles')&&this.mode!=='freeroam')return;
    if(page==='recap'&&(this.mode!=='challenge'||this.challenge.phase!=='gameover'))return;
    if(page!=='main'&&this.pending)return;
    if(page!=='main'&&this.active&&!this.menu&&!this.contextLost)this.setMenu(true);
    if(page==='soundtrack')this.soundtrack.refresh();
    if(page==='obstacles')this.syncObstacleMenu();
    this.menuPages.setPage(page,focus,category);
    this.abilitySwitcher.setOpen(page==='abilities'&&!this.session);
    this.interface.setPage(page,this.menuPages.category);
  }
  syncTrackLibrary(){
    const {availableTracks,previewTrack,autoplay}=this.soundtrack;
    this.menuPages.setTrackLibrary(availableTracks,previewTrack,autoplay);
    this.interface.setTrackLibrary(availableTracks,previewTrack,autoplay);
  }
  syncObstacleMenu(message=''){
    const count=this.practiceObstacleCount;
    this.menuPages.setObstacleState(count,message,count>=PRACTICE_OBSTACLE_LIMIT);
    this.interface.setObstacleState(count,message,count>=PRACTICE_OBSTACLE_LIMIT);
  }
  selectPracticeObstacle(kind){
    if(this.mode!=='freeroam'||this.menuPage!=='obstacles'||this.pending||this.paused||this.contextLost)return;
    const status=this.spawnPracticeObstacle(kind);
    if(status==='spawned'){this.setMenu(false);return;}
    if(status==='queued')this.syncObstacleMenu('Queued for the pitch.');
    if(status==='space')this.syncObstacleMenu('Face open turf to place it.');
  }
  clearObstacleSelection(){
    if(this.mode==='freeroam'&&this.menuPage==='obstacles'&&this.clearPracticeObstacles())this.syncObstacleMenu('Obstacles cleared.');
  }
  get canUseTrackLibrary(){
    return this.menuPage==='soundtrack'&&!this.creditsRoll.active&&!this.pending&&!this.paused&&!this.contextLost;
  }
  toggleTrackAutoplay(){
    if(this.canUseTrackLibrary)this.soundtrack.setAutoplay(!this.soundtrack.autoplay);
  }
  toggleTrackPreview(id){
    if(!this.canUseTrackLibrary)return;
    if(this.soundtrack.previewTrack===id)this.soundtrack.stopPreview();
    else this.soundtrack.playPreview(id);
  }
  syncProgression() {
    const {highScore,extraTreeIds,epoch,trees,rares,unseenIds}=this.progression;
    const reset=epoch!==this.progressEpoch;
    this.challenge.setHighScore(highScore,extraTreeIds);
    this.practice.setHighScore(highScore,extraTreeIds);
    if(reset){
      // Reset invalidates the old run even if a session-end event follows it.
      this.runTicket=null;this.runPayout=0;
      try {localStorage.removeItem(practiceKey(this.progressEpoch));} catch {}
      this.progressEpoch=epoch;
      this.soundtrack.setEpoch(epoch);this.creditsRoll.stop();this.victoryPending=false;
      this.hud.clearUnlocks();
      ({levels:this.practiceLevels,enhanced:this.practiceEnhanced}=readPracticeBuild(highScore,epoch,extraTreeIds));
      this.hasPracticeAbilities=Object.keys(this.practiceLevels).length>0;
      this.practice.stop();this.practice.setPracticeBuild(this.practiceLevels,this.practiceEnhanced);
      this.abilitySwitcher.setLevels(this.practiceLevels,this.practiceEnhanced);
      this.interface.setAbilityLevels(this.practiceLevels,this.practiceEnhanced);
      const leavingRun=this.mode==='challenge';
      this.mode='freeroam';
      if(this.active&&leavingRun){
        const menu=this.menu,page=this.menuPage,category=this.menuPages.category;
        this.start({whistle:false});
        if(menu){this.setMenu(true);this.setMenuPage(page==='recap'?'main':page,false,category);}
      }else if(this.active){
        this.hud.resetScore();this.keeperBlood.clear();this.goalkeeper.reset();
        if(this.hasPracticeAbilities)this.practice.practiceBall(this.practiceLevels,this.practiceEnhanced);
        this.applyChallengeEffects();
      }else this.applyModeSky();
    }
    this.soundtrack.setLibraryUnlocked(this.progression.allUnlocked);
    this.menuPages.setHighScore(highScore);
    this.abilitySwitcher.setProgression(trees,unseenIds,rares);
    this.interface.setProgression(highScore,trees,unseenIds,rares);
    this.syncCareerMenu();
    if(reset)this.syncPage();
  }
  syncCareerMenu() {
    const {trees,rares,deck,balance,stats,upgradeCosts,unseenIds,randomTreeCost,remainingTreeCount}=this.progression;
    const career={trees,rares,deck,balance,stats,upgradeCosts,unseenIds,randomTreeCost,remainingTreeCount};
    this.menuPages.setCareer(career);
    this.interface.setCareer(career);
  }
  swapDeck(outId,inId) {
    if(this.menuPage!=='progression')return;
    if(this.progression.swapDeck(outId,inId))this.syncCareerMenu();
  }
  async buyStat(key) {
    if(this.menuPage!=='progression')return;
    const bought=await this.progression.buyStat(key);
    if(this.disposed)return;
    if(bought)this.audio.statUpgrade();
    this.syncCareerMenu();
  }
  async buyRandomTree() {
    if(this.menuPage!=='progression'||this.treePurchasePending)return null;
    this.treePurchasePending=true;
    try {
      const tree=await this.progression.buyRandomTree();
      if(this.disposed)return null;
      this.syncProgression();
      if(tree)this.audio.treeUnlock();
      return tree;
    }finally{
      this.treePurchasePending=false;
    }
  }
  endRun() {
    if(!this.menu||this.mode!=='challenge'||this.creditsRoll.active||!this.challenge.endRun())return;
    this.rewardPicker.hide();this.victoryPending=false;
    this.showRunRecap();
  }
  showRunRecap() {
    this.bankRun();
    this.interface.setRunRecap(this.challenge.runSummary);
    this.setMenuPage('recap');
    this.syncPage();
  }
  bankRun() {
    if(!this.runTicket)return;
    const ticket=this.runTicket;
    this.runTicket=null;
    this.runPayout=this.progression.finishRun(ticket,this.challenge.score);
    this.syncCareerMenu();
  }
  applyProgressAction(action) {
    if(action==='unlock-all')this.progression.unlockAll();
    else if(action==='reset-progress')this.progression.reset();
    else return;
    this.syncProgression();
  }
  markAbilitiesSeen(ids) {
    if(this.progression.markSeen(ids))this.syncProgression();
  }
  syncPage() {
    const over=this.mode==='challenge'&&this.challenge.phase==='gameover';
    if(!this.active||this.menu||!this.hudSnapshot)this.hud.hide();
    this.abilitySwitcher.setEnabled(this.mode==='freeroam');
    this.menuPages.setObstacleAccess(this.mode==='freeroam');
    this.menuPages.setCalibrationAccess(this.active&&!this.creditsRoll.active);
    this.menuPages.setSpectatorState(this.spectatorAvailable,this.controls.spectator);
    this.interface.setSpectatorState(this.spectatorAvailable,this.controls.spectator);
    this.ui.stadiumRow.hidden=this.ui.stadium.disabled=this.mode!=='freeroam';
    this.ui.surroundingsRow.hidden=this.ui.surroundings.disabled=this.mode!=='freeroam';
    this.ui.windControls.hidden=this.ui.wind.disabled=this.ui.windStrength.disabled=this.mode!=='freeroam';
    this.syncWindSound();
    this.ui.resume.hidden=!this.active||over;this.ui.exit.hidden=!this.active;
    this.ui.restart.hidden=!this.active||this.mode!=='challenge';
    this.ui.restart.textContent=over?'New run':'End run';
    this.ui.pauseLabel.textContent=over?'RUN OVER':'';
    this.ui.pauseScore.textContent=this.mode==='challenge'&&this.challenge.active?String(this.snapshot.score)+' GOALS':'';
    this.ui.launcher.dataset.active=String(this.active);this.ui.launcher.dataset.mode=this.mode;
    this.ui.launcher.dataset.input=this.active&&this.controls.desktop?'desktop':'vr';
    this.ui.launcher.dataset.phase=this.snapshot.phase;
    this.ui.freeroam.setAttribute('aria-pressed',String(this.mode==='freeroam'));
    this.ui.challenge.setAttribute('aria-pressed',String(this.mode==='challenge'));
    this.interface.setState(this.snapshot);
  }
  setPracticeAbility(id,level,enhanced=this.practiceEnhanced.has(id)) {
    const selected=new Set(this.practiceEnhanced);
    if(enhanced)selected.add(id);else selected.delete(id);
    this.setPracticeLevels({...this.practiceLevels,[id]:level},selected);
  }
  setPracticeLevels(levels,enhanced=this.practiceEnhanced) {
    if(this.mode!=='freeroam')return;
    const next=normalizeAbilityLevels(levels,this.progression.highScore,this.progression.extraTreeIds),ids=Object.keys(next);
    const selected=equippedEnhancements(next,enhanced);
    if(ids.length===Object.keys(this.practiceLevels).length&&ids.every(id=>next[id]===this.practiceLevels[id])
      &&selected.size===this.practiceEnhanced.size&&[...selected].every(id=>this.practiceEnhanced.has(id)))return;
    this.practiceEnhanced=selected;
    this.practiceLevels=next;this.hasPracticeAbilities=ids.length>0;
    if(!this.hasPracticeAbilities)this.hud.resetScore();
    this.abilitySwitcher.setLevels(this.practiceLevels,this.practiceEnhanced);
    this.interface.setAbilityLevels(this.practiceLevels,this.practiceEnhanced);
    try {localStorage.setItem(practiceKey(this.progressEpoch),practiceSave(this.practiceLevels,this.practiceEnhanced));} catch {}
    if(this.active) {
      if(this.practice.active){
        this.practice.setPracticeBuild(this.practiceLevels,this.practiceEnhanced);
      }else if(this.hasPracticeAbilities){
        this.goalkeeper.resetAbilityChance();
        this.practice.practiceBall(this.practiceLevels,this.practiceEnhanced);
      }
      this.applyChallengeEffects();
    }
    this.syncPage();
  }
  selectMode(mode) {
    if(mode!=='freeroam'&&mode!=='challenge'||this.pending)return;
    if(mode===this.mode){this.syncPage();return;}
    this.mode=mode;
    this.pendingPracticeObstacles.length=0;this.lastPracticeSearch=null;
    if(this.active)this.start();else{this.applyModeSky();this.syncPage();}
  }
  restart() {
    if(!this.active||this.pending)return;
    this.start();
  }
  async enterVR(session,startup) {
    if(!session||this.disposed||this.pending||this.session)throw new Error('VR session could not be attached.');
    this.pending=true;
    if(this.progression.refresh())this.syncProgression();
    const firstRun=!this.progression.startupComplete;
    this.firstEntryEpoch=firstRun?this.progression.epoch:null;
    this.entryAudio=startup||prepareStartupAudio();
    this.entryAudio.prepare(firstRun);
    const audioReady=this.entryAudio.waitForRecording();
    this.optics.beginXREntry({firstRun,duration:this.entryAudio.duration,revealAt:this.entryAudio.revealAt});
    this.soundtrack.setSuspended(true);
    this.session=session;
    session.addEventListener('end',this.onSessionEnd);session.addEventListener('visibilitychange',this.onXRVisibility);
    session.addEventListener('selectstart',this.resumeSound);session.addEventListener('squeezestart',this.resumeSound);
    try{
      this.audio.start();this.soundtrack.gesture();
      const plan=await xrRenderPlan(session,this.renderer.getContext());
      if(this.disposed||this.session!==session)return;
      this.optics.xrEyeFloor=plan.eyeFloor;
      const xr=this.renderer.xr;
      let scale=plan.scale;
      for(;;){
        xr.setFramebufferScaleFactor(scale);
        try { await xr.setSession(session);break; }
        catch(error){
          const allocationFailure=error.name==='OperationError'||error.name==='NotSupportedError'||error.name==='RangeError';
          if(!allocationFailure||scale<=1||xr.getBaseLayer()||this.disposed||this.session!==session)throw error;
          // Some runtimes reject an oversized layer. Descend by tenths so the
          // compositor can keep as much resolution as its allocator accepts.
          scale=Math.max(1,Math.min(1.5,(Math.ceil(scale*10)-1)/10));
        }
      }
      if(this.disposed||this.session!==session)return;
      await audioReady;
      if(this.disposed||this.session!==session)return;
      this.reference=this.renderer.xr.getReferenceSpace();this.reference?.addEventListener('reset',this.onReferenceReset);
      this.controls.calibrationHeadsetFloorAvailable=!!this.reference;
      this.controls.setDesktop(false);
      this.calibrationRevision=this.controls.calibration.revision;
      this.active=true;this.paused=false;this.lastTime=0;
      this.mode=this.entryMode;this.start({whistle:false});this.onXRVisibility();
      this.renderer.xr.setAnimationLoop(this.frame);
    }catch(error){
      if(this.session===session)this.onSessionEnd();
      throw error;
    }finally{
      this.pending=false;
      if(!this.disposed)this.syncPage();
    }
  }
  onXRVisibility=()=>{
    this.paused=this.session?.visibilityState!=='visible';this.controls.resetTrackingSpace();this.physics.clearContacts();this.nets.clearContacts();
    if(this.paused&&this.optics.xrEntryActive){
      document.documentElement.classList.add('xr-handoff');
      this.entryAudio?.pause();
    }
    if(this.paused){this.rewardPicker.suspend();this.loreNotes.hideReader();}
    this.motion.reset();
    this.accumulator=0;this.lastTime=0;this.audio.pause(this.paused||!this.active);this.soundtrack.setSuspended(this.paused||this.contextLost||this.optics.xrEntryActive);
  };
  onReferenceReset=event=>{this.rewardPicker.suspend();this.controls.resetTrackingSpace(true);this.controls.resetCalibrationReference(event?.transform);this.physics.clearContacts();this.nets.clearContacts();this.motion.reset();this.accumulator=0;this.lastTime=0;};
  // Three restarts its window animation loop when its XR manager emits sessionend.
  stopRenderLoop=()=>this.renderer.setAnimationLoop(null);
  onSessionEnd=()=>{
    this.waitingGround=null;
    this.bankRun();
    this.controls.setSpectator(false);
    this.renderer.setAnimationLoop(null);
    this.clearXREntry();
    this.optics.xrEyeFloor=null;
    this.reference?.removeEventListener('reset',this.onReferenceReset);
    this.session?.removeEventListener('end',this.onSessionEnd);this.session?.removeEventListener('visibilitychange',this.onXRVisibility);
    this.session?.removeEventListener('selectstart',this.resumeSound);this.session?.removeEventListener('squeezestart',this.resumeSound);
    this.controls.calibrationHeadsetFloorAvailable=false;
    this.session=null;this.reference=null;this.active=false;this.menu=false;this.paused=true;this.pendingInitialPlacement=false;this.pendingStartWhistle=false;
    this.interface.setRenderSize(0,0);
    this.setMenuPage('main',false);
    this.calibrationFromGameover=false;
    this.pendingChance=null;this.soundtrack.leaveRun();this.soundtrack.setSuspended(true);
    this.challenge.stop();this.practice.stop();this.field.setPracticeGroundStage(-1);
    this.physics.surroundings=null;this.controls.setSurroundings(null);
    this.motion.reset();this.clearChallengePresentation();
    this.interface.show(false,this.controls);this.calibrationPanel.hide();this.controls.invalidate();
    this.physics.clearContacts();this.nets.clearContacts();this.accumulator=0;this.audio.pause(true);
    this.ui.status.textContent='';this.syncPage();this.lastTime=0;
  };
  exit(){
    this.pendingStartWhistle=false;
    this.session?.end().catch(()=>{this.ui.status.textContent='Use the headset menu to leave VR.';});
  }
  start({whistle=true}={}) {
    this.controls.setSpectator(false);
    this.calibrationFromMenu=false;
    this.bankRun();
    this.runPayout=0;this.interface.setRunRecap(null);
    this.motion.reset();this.clearChallengePresentation(this.mode==='freeroam');
    this.practice.stop();
    // Center VR players using a measured headset pose in their reference space.
    this.pendingInitialPlacement=!this.controls.desktop;this.calibrationCompletePending=false;
    this.calibrationFromGameover=false;
    this.pendingStartWhistle=whistle;
    if(this.mode==='challenge'){
      this.runTicket=this.progression.startRun();
      this.pendingChance=this.challenge.start({deck:this.progression.deck,stats:this.progression.stats});
      this.soundtrack.startRun();
    }else{
      this.pendingChance=null;this.challenge.stop();this.soundtrack.leaveRun(true);
    }
    this.applyModeSky();this.optics.revealSky(false);
    this.applyChallengeEffects();
    this.goalkeeper.setDifficulty(this.mode==='challenge'?0:null);
    this.goalkeeper.reset();
    this.nets.reset();
    if(this.mode==='freeroam')this.field.restoreSeats();
    if(this.controls.desktop){
      if(this.pendingChance)this.placeChance(this.pendingChance);
      else{this.controls.place(this.origin,0);this.spawnBall();this.flushPracticeObstacles();}
    }
    this.controls.invalidate();this.physics.clearContacts();this.nets.clearContacts();this.accumulator=0;this.lastTime=0;
    this.syncBallHistory();this.field.updateBall(this.physics.ball);this.setMenu(false);this.audio.pause(this.paused);
  }
  syncBallHistory(){this.ballBefore.copy(this.physics.ball.position);this.orientationBefore.copy(this.physics.ball.orientation);}
  ballRenderPhase(alpha){
    const ball=this.physics.ball,p=ball.position,head=this.controls.headWorld;
    // Close control is seen against boots tracked at display time. Away from
    // the player and around the keeper/net use their shared interpolation time.
    const reach=Math.hypot(head.x-p.x,head.z-p.z);
    let lead=footballClamp(3.5-reach,0,1);
    if(!lead)return alpha;
    // Only advance a freely rolling ball. A hard strike, loft or bounce uses
    // the resolved trajectory. The blends keep the timing continuous on release.
    const pace=ball.velocity.length();
    const height=this.physics.surroundings?this.physics.heightAboveGround():p.y;
    lead*=footballClamp(8-pace,0,1)*footballClamp(1-Math.abs(ball.velocity.y)*5,0,1)*
      footballClamp(1-(height+Math.max(0,this.ballBefore.y-p.y)-ball.radius)*40,0,1);
    if(!lead||pace<.001)return alpha;
    let clearance=this.goalkeeper.contactClearance(ball)-ball.radius-this.goalkeeper.maxTravel;
    if(this.trainingProps.props.length)clearance=Math.min(clearance,this.trainingProps.contactClearance(p)-ball.radius);
    for(const net of this.nets.goals)clearance=Math.min(clearance,
      this.nets.contactClearance(net,p.x,p.y,p.z)-ball.radius-net.maxSpeed*FB.fixedStep);
    // Ease back onto the solved contact timeline over several ticks. This
    // avoids displaying either a speculative hit or a staircase at the boot.
    const margin=Math.max(.16,4*pace*FB.fixedStep);
    for(const hand of this.controls.hands)if(hand.foot.enabled)
      clearance=Math.min(clearance,this.controls.ballClearance(hand,ball,margin));
    const free=footballClamp(clearance/margin,0,1);
    return alpha+lead*free*free*(3-2*free);
  }
  clearChallengePresentation(keepPracticeQueue=false) {
    this.loreNotes.setStage(null);
    if(!keepPracticeQueue)this.pendingPracticeObstacles.length=0;
    this.lastPracticeSearch=null;
    this.trainingGround.clear();this.trainingProps.clear();this.trainingVisuals.render(this.trainingProps,1);
    this.syncObstacleMenu?.();
    this.victoryPending=false;this.creditsRoll.stop();
    this.keeperBlood.clear();
    if(!this.active&&(this.goalkeeper.injuries.active||this.goalkeeper.wounds.active))this.goalkeeper.reset();
    this.hud.resetScore();this.hud.hide();this.rewardPicker.hide();this.shotTrail.clear();this.rewardAwaitRelease=false;
  }
  startCredits(){
    this.victoryPending=false;
    if(!this.soundtrack.finishRun())return;
    this.controls.keys.clear();this.controls.clearEdges();this.controls.invalidate();this.motion.reset();
    this.audio.resetBall();
    if(this.controls.desktop)document.exitPointerLock?.();
    this.hud.hide();this.creditsRoll.start(this.controls,this.soundtrack.creditsDuration);
    this.syncPage();
  }
  finishCredits(){
    this.soundtrack.endCredits();
    this.controls.clearEdges();this.controls.keys.clear();this.controls.invalidate();
    this.rewardAwaitRelease=!this.controls.desktop&&this.controls.hands.some(hand=>hand.trigger);
    this.accumulator=0;this.lastTime=0;this.syncPage();
  }
  applyChallengeEffects() {
    const effects=this.activeRules?.effects;
    this.physics.setPlayerAbilities(effects);
    this.goalkeeper.setPlayerAbilities(effects);
    this.controls.speedMultiplier=this.activeRules?.movementSpeedMultiplier??1;
  }
  openReward() {
    const choices=this.challenge.beginReward();
    if(!choices)return;
    if(this.controls.desktop)document.exitPointerLock?.();
    this.controls.keys.clear();this.controls.invalidate();this.controls.prepareFeet(0,true);
    this.goalkeeper.clearContacts();this.motion.reset();
    this.rewardPicker.show(choices,this.challenge.rewardPool,this.controls,this.challenge.score,this.challenge.canReroll?this.challenge.rerollsLeft:0);
    this.syncPage();
  }
  rerollReward() {
    if(!this.rewardActive||this.menu||this.paused)return;
    const choices=this.challenge.rerollReward();
    if(choices)this.rewardPicker.reroll(choices,this.challenge.rewardPool,this.challenge.canReroll?this.challenge.rerollsLeft:0);
  }
  chooseReward(id,hand) {
    if(!this.rewardActive||!this.challenge.chooseReward(id))return;
    if(hand)this.controls.pulse(hand,.2);
    this.rewardAwaitRelease=!this.controls.desktop&&this.controls.hands.some(input=>input.trigger);
    this.rewardPicker.hide();this.controls.keys.clear();
    if(this.controls.desktop)this.controls.kickAge=10;
    this.advanceChance();
  }
  advanceChance() {
    this.applyModeSky(true);
    this.applyChallengeEffects();
    this.placeChance(this.challenge.next());
  }
  resetChanceKeeper() {
    this.keeperBlood.clearSources();this.goalkeeper.reset();
  }
  placeChance(chance) {
    if(!chance)return;
    if(this.trainingGround.enterLevel(this.challenge.score,chance.ball)){
      this.trainingProps.setLayout(this.trainingGround.layout);
      this.trainingVisuals.render(this.trainingProps,1);
    }
    this.trainingProps.resetPlayerContact();
    this.motion.reset();
    this.shotTrail.clear();
    this.spawnPoint.set(chance.player.x,0,chance.player.z);this.controls.place(this.spawnPoint,chance.yaw);
    this.spawnPoint.set(chance.ball.x,chance.ball.y,chance.ball.z);
    this.audio.resetBall();this.physics.reset(this.spawnPoint);
    // Hidden startup time must not consume the opening kick grace period.
    this.chanceKickAfter=this.lastTime&&!this.optics.xrEntryObscured?this.lastTime+CHANCE_KICK_DELAY:null;
    for(const foot of this.controls.feet)this.chanceBootsToClear.add(foot);
    this.goalkeeper.setDifficulty(chance.difficulty);this.resetChanceKeeper();
    // Automatic chances advance after this frame's feet were prepared. Move
    // the scene-root leg meshes now, then seed zero-motion contact histories
    // before the new rig position can be rendered or used by the next step.
    this.controls.prepareFeet(0,this.rewardAwaitRelease);
    this.controls.invalidate();this.physics.clearContacts();this.nets.clearContacts(true);
    this.pendingChance=null;this.accumulator=0;this.syncBallHistory();this.field.updateBall(this.physics.ball);
    this.netVisual.render(1);
    this.syncPage();
  }
  spawnBall(allowRetry=true) {
    this.freeroamBallInVoid=false;
    this.motion.reset();
    this.audio.resetBall();
    this.shotTrail.clear();
    if(this.practice.phase==='gameover')this.hud.resetScore();
    const retry=allowRetry&&this.hasPracticeAbilities&&this.practice.active&&this.practice.outcome==='retry';
    if(retry){
      this.controls.place(this.practicePlayer,this.practiceYaw);
      this.spawnPoint.copy(this.practiceSpawn);
    }else{
      this.controls.refreshHead();
      this.practicePlayer.copy(this.practiceLocation);
      const scenery=this.field.surroundings;
      this.practicePlayer.y=scenery?this.controls.localFloor(this.practicePlayer.x,this.practicePlayer.z):0;
      const direction=this.practiceDirection;
      this.practiceYaw=Math.atan2(-direction.x,-direction.z);
      this.spawnPoint.copy(this.practicePlayer).addScaledVector(direction,.72);
      const extended=scenery&&!scenery.openPitch;
      const side=extended?this.field.ballLimits.halfWidth:(scenery&&Math.abs(this.practicePlayer.x)>FB.halfWidth?FB.halfWidth+5:FB.halfWidth-.5);
      this.spawnPoint.z=footballClamp(this.spawnPoint.z,extended?this.field.ballLimits.backZ:-FB.halfLength+.7,-FB.freeroamSpawnInset);
      const west=scenery?.openPitch&&this.practicePlayer.x < -FB.halfWidth?openPitchWestLimit(this.spawnPoint.z):-side;
      this.spawnPoint.x=footballClamp(this.spawnPoint.x,west,side);
      this.spawnPoint.y=FB.ballRadius+.025;
      if(scenery){
        // Keep the ball on the player's side of a fence or shed wall when recalled.
        this.spawnPoint.y+=this.controls.localFloor(this.spawnPoint.x,this.spawnPoint.z);
        const from=this.spawnSweepStart??=new FT.Vector3();
        from.copy(this.practicePlayer);from.y+=FB.ballRadius+.025;
        if(from.z<=-FB.freeroamSpawnInset){
          const hit=scenery.sweepSphere(from,this.spawnPoint,FB.ballRadius,true);
          if(hit)this.spawnPoint.lerpVectors(from,this.spawnPoint,Math.max(0,hit.t-.025));
        }
        this.spawnPoint.y=this.controls.localFloor(this.spawnPoint.x,this.spawnPoint.z)+FB.ballRadius+.025;
      }
      this.practiceSpawn.copy(this.spawnPoint);
    }
    if(this.hasPracticeAbilities||this.practice.active){
      this.practice.practiceBall(this.practiceLevels,this.practiceEnhanced);this.applyChallengeEffects();
    }
    if(this.goalkeeper.incapacitated)this.resetChanceKeeper();
    else{
      this.goalkeeper.clearContacts();
      this.goalkeeper.resetAbilityChance();
    }
    this.physics.reset(this.spawnPoint);this.nets.clearContacts(true);this.controls.invalidate();this.syncBallHistory();
  }
  get practiceObstacleCount(){
    return this.mode==='freeroam'?this.pendingPracticeObstacles.length+this.trainingProps.props.length:0;
  }
  get practiceLocation(){
    return this.controls.spectator?this.controls.spectatorReturn:this.controls.headWorld;
  }
  get practiceDirection(){
    if(!this.controls.spectator)return this.controls.forward;
    const yaw=this.controls.spectatorYaw;
    return this.practiceForward.set(-Math.sin(yaw),0,-Math.cos(yaw));
  }
  placePracticeObstacle(kind){
    const def=practiceObstaclePlacement(kind,this.practiceLocation,this.practiceDirection,
      this.physics.ball.position,this.goalkeeper.position,this.trainingProps.props);
    if(!def)return false;
    this.trainingProps.add(def);return true;
  }
  spawnPracticeObstacle(kind){
    if(this.mode!=='freeroam'||this.disposed||this.contextLost||!Object.hasOwn(TRAINING_SHAPES,kind))return 'inactive';
    if(this.practiceObstacleCount>=PRACTICE_OBSTACLE_LIMIT)return 'full';
    if(!this.active||this.pendingInitialPlacement||!this.controls.isCalibrated){
      this.pendingPracticeObstacles.push(kind);this.syncObstacleMenu?.();return 'queued';
    }
    this.controls.refreshHead();
    if(!this.placePracticeObstacle(kind))return 'space';
    this.trainingVisuals.render(this.trainingProps,1);this.syncObstacleMenu?.();return 'spawned';
  }
  flushPracticeObstacles(){
    if(!this.pendingPracticeObstacles.length)return;
    this.controls.refreshHead();
    const head=this.practiceLocation,view=this.practiceDirection,last=this.lastPracticeSearch;
    if(last&&Math.hypot(head.x-last.x,head.z-last.z)<.5&&view.x*last.fx+view.z*last.fz>.97)return;
    this.pendingPracticeObstacles=this.pendingPracticeObstacles.filter(kind=>!this.placePracticeObstacle(kind));
    const waiting=this.pendingPracticeObstacles.length>0;
    this.lastPracticeSearch=waiting?{x:head.x,z:head.z,fx:view.x,fz:view.z}:null;
    this.trainingVisuals.render(this.trainingProps,1);
    this.syncObstacleMenu?.(waiting?'Face open turf to place the queued obstacles.':'');
  }
  clearPracticeObstacles(){
    if(this.mode!=='freeroam'||!this.practiceObstacleCount)return false;
    this.pendingPracticeObstacles.length=0;this.lastPracticeSearch=null;
    this.trainingProps.clear();this.trainingVisuals.render(this.trainingProps,1);
    this.syncObstacleMenu?.();return true;
  }
  setMenu(show) {
    if(!show&&this.mode==='challenge'&&this.challenge.phase==='gameover'&&!this.calibrationFromGameover)show=true;
    this.menu=show;this.controls.keys.clear();this.controls.invalidate();this.motion.reset();
    if(show){this.rewardPicker.suspend();this.loreNotes.hideReader();}
    this.setMenuPage('main',false);
    this.interface.show(show&&!this.controls.desktop,this.controls);
    if(show)document.exitPointerLock?.();this.audio.pause(this.paused||!this.active||this.contextLost);this.syncPage();
  }
  beginCalibration() {
    if(!this.active||!this.menu||this.controls.desktop)return;
    this.controls.setSpectator(false);this.calibrationFromMenu=true;
    this.rewardPicker.suspend();
    this.calibrationFromGameover=this.mode==='challenge'&&this.challenge.phase==='gameover';
    this.setMenu(false);this.controls.beginCalibration();this.calibrationCompletePending=true;
    this.physics.clearContacts();this.nets.clearContacts();this.accumulator=0;this.controls.invalidate();
  }
  handleEvent(event) {
    const speed=Number.isFinite(event.speed)?Math.max(0,event.speed):null;
    const position=event.position||this.physics.ball.position;
    if(event.type==='touch'){
      this.goalkeeper.possession.returningBall=false;
      if(event.shot)this.goalkeeper.noticeStrike(position);
      this.audio.kick(speed??this.physics.ball.velocity.length(),position);this.controls.pulse(event.footId,.18+Math.min(.5,(event.speed||0)/24));
      if(this.settings.shotTrace&&event.shot&&
        (this.mode==='freeroam'||this.challenge.phase==='ready'||this.challenge.phase==='live')){
        this.shotTrail.start(position);
      }
    }else if(event.type==='obstacle'){
      if(event.playSound!==false)this.audio.obstacleImpact(event.material,event.action,speed??0,position);
      if(event.footId){
        const metal=event.material==='metal',impact=footballClamp((speed??0)/24,0,1);
        const strength=metal?.09+.48*impact:.05+.28*impact;
        this.controls.pulse(event.footId,strength,metal?30+15*impact:16+9*impact);
      }
    }else if(event.type==='seatImpact'){
      if(event.fixture)this.audio.fixtureImpact(event.fixture,event.material,event.stage,speed??0,position);
      else this.audio.seatImpact(event.material,event.stage,speed??0,position);
      if(event.footId)this.controls.pulse(event.footId,event.stage==='tap'?.11:.32,23);
      if(!event.fixture&&event.material==='wood'&&event.stage!=='tap'&&event.stage!=='crack')
        this.loreNotes.settleLockerPaper(this.field.surroundings,position);
    }else if(event.type==='scenery')this.audio.sceneryImpact(event.soundMaterial??event.material,speed??0,position);
    else if(event.type==='frame')this.audio.frame(speed??2,position);
    else if(event.type==='save'){
      this.audio.save(speed??4,position,event.surface);
      if(event.caught)this.shotTrail.finish(position);
    }
    else if(event.type==='keeper-sever'){
      if(this.activeRules?.phase!=='gameover')this.keeperBlood.hit(event.part,position,event.direction);
    }
    else if(event.type==='keeper-wound'){
      if(event.through)this.audio.save(speed,position,'body');
      if((event.kind==='chip'||event.kind==='hole')&&this.activeRules?.phase!=='gameover'){
        this.keeperBlood.hit(event.id,position,event.normal,event.kind);
      }
    }
    else if(event.type==='keeper-contact'){
      if(event.wound)this.handleEvent(event.wound);
      if(event.footId){
        this.audio.keeperKick(speed??4,position);
        this.controls.pulse(event.footId,Math.min(.65,.16+(speed??0)*.035));
      }else this.audio.save(speed??4,position,event.surface);
    }else if(event.type==='net'){
      this.audio.net(speed??1,position,event.footId);
      if(event.footId)this.controls.pulse(event.footId,Math.min(.25,.07+(event.speed||0)*.018));
    }
  }
  advanceTime(dt) {
    // The visual transition owns the clock, even with chromatic effects off.
    // Integrate its smoothstep exactly so changing refresh rate does not change
    // the amount of simulated time during opening, closing or a quick reversal.
    const before=this.optics.menuAmount;
    this.opticsState.menu=this.menu||this.rewardActive;this.opticsState.active=this.active;
    this.optics.update(dt,this.opticsState);
    const after=this.optics.menuAmount,blend=after*after*(3-2*after),change=after-before;
    this.timeScale=1-.75*blend;this.audio.setTimeScale(this.timeScale);
    if(Math.abs(change)<1e-12)return dt*this.timeScale;
    const rampTime=Math.min(dt,Math.abs(change)*OPTICS.fadeSeconds);
    const integral=after*after*after*(1-after*.5)-before*before*before*(1-before*.5);
    return Math.max(0,dt-.75*(rampTime*integral/change+(dt-rampTime)*blend));
  }
  simulationFeet(alpha,rate) {
    const feet=this.controls.physicsFeet(alpha);
    if(rate!==1)for(const foot of feet){
      // Real tracked hands keep their real speed as the world eases back in.
      // Fewer simulation steps must not turn one controller swing into a 4x hit.
      foot.velocity.multiplyScalar(rate);foot.driveVelocity.multiplyScalar(rate);
      foot.ankleVelocity.multiplyScalar(rate);foot.locomotionVelocity.multiplyScalar(rate);
      foot.runBonusVelocity.multiplyScalar(rate);
      foot.angularVelocity.multiplyScalar(rate);foot.shinAngularVelocity.multiplyScalar(rate);
      foot.controlAngularVelocity.multiplyScalar(rate);
    }
    return feet;
  }
  playableChanceFeet(feet,stepStart) {
    if(this.mode!=='challenge'||!this.chanceBootsToClear.size)return feet;
    const available=this.chanceBallFeet;
    available.length=0;
    this.chanceKickAfter??=stepStart+CHANCE_KICK_DELAY;
    if(stepStart+1e-8<this.chanceKickAfter)return available;
    for(const foot of feet){
      if(!foot.enabled)continue;
      if(this.chanceBootsToClear.has(foot)){
        // A boot still inside the ball when the timer expires must withdraw
        // before it can kick. The other foot can play immediately.
        if(this.controls.overlapsBallAtStepStart(foot,this.physics.ball,this.physics.config.contactSkin))continue;
        this.chanceBootsToClear.delete(foot);
      }
      available.push(foot);
    }
    return available;
  }
  clearXREntry() {
    this.entryAudio?.stop();
    this.entryAudio=null;
    this.firstEntryEpoch=null;
    this.optics.endXREntry();
    document.documentElement.classList.remove('xr-handoff');
  }
  renderView(trackedFrame) {
    const drewEyes=this.optics.render();
    if(trackedFrame)this.field.uploads?.step(this.renderer);
    if(!this.optics.xrEntryActive)return;
    const xr=this.renderer.xr;
    if(this.pendingInitialPlacement||!drewEyes||!trackedFrame||this.session?.visibilityState!=='visible'||
       xr.getFrame()!==trackedFrame||xr.getSession()!==this.session){
      this.entryAudio?.pause();
      return;
    }
    // Permission prompts and loading never consume the recording. The cue and
    // both eyes then share one clock, even when the headset drops a frame.
    if(!this.entryAudio.playing){
      document.documentElement.classList.remove('xr-handoff');
      this.entryAudio.start();
    }
    this.optics.setXREntryTime(this.entryAudio.elapsed());
    if(!this.optics.xrEntryActive){
      if(this.firstEntryEpoch!==null)this.progression.finishStartup(this.firstEntryEpoch);
      this.clearXREntry();
      this.soundtrack.setSuspended(this.paused||this.contextLost);
      if(this.progression.epoch!==this.progressEpoch)this.syncProgression();
    }
  }
  frame=(milliseconds,frame)=>{
    if(this.disposed)return;
    if(this.contextLost){this.audio.update(this.physics.ball,this.controls,false,0);return;}
    const now=milliseconds*.001,rawDt=this.lastTime?now-this.lastTime:0;this.lastTime=now;
    // A short headset stall can still fit the existing eight-tick budget. Keep
    // those ticks in step with the player's measured travel across the frame.
    const maxSteps=8;
    const maxFrameDt=this.renderer.xr.isPresenting&&rawDt<=.1?maxSteps*FB.fixedStep:.05;
    const dt=footballClamp(rawDt,0,maxFrameDt);
    // The world limits catch-up work on a late frame. The tracked player
    // still travelled for the measured interval. Treat longer gaps as pauses.
    const inputDt=rawDt<=.125?Math.max(0,rawDt):dt;
    let audioActive=false,timeUpdated=false,trackedXRFrame=null;
    if(rawDt>.1){this.rewardPicker.suspend();this.physics.clearContacts();this.nets.clearContacts();this.motion.reset();this.accumulator=0;}
    if(rawDt>.125)this.controls.invalidate();
    if(this.active&&!this.paused){
      const needsCalibrationMenu=!this.controls.isCalibrated&&!this.calibrationFromMenu;
      this.controls.calibrationPaused=this.menu||this.optics.xrEntryObscured||needsCalibrationMenu;
      const tracked=this.controls.sample(frame,this.reference,this.session,inputDt),cal=this.controls.calibration;
      if(tracked&&!this.controls.desktop)trackedXRFrame=frame;
      const entryObscured=this.optics.xrEntryObscured;
      if(tracked&&!this.optics.xrEntryActive&&needsCalibrationMenu&&!this.menu){
        this.setMenu(true);this.setMenuPage('settings',false,'gameplay');
      }
      if(this.creditsRoll.active){
        this.controls.clearEdges();
        this.soundtrack.update(Math.min(1,Math.max(0,rawDt)),null,false);
        this.creditsRoll.update(Math.max(0,rawDt),this.controls,this.soundtrack.creditsPlayhead,this.soundtrack.creditsDuration);
        this.optics.setHUD(this.creditsRoll.active?this.creditsRoll.mesh:this.hud.mesh);
        this.renderView(trackedXRFrame);return;
      }
      if(!this.controls.desktop&&cal.revision!==this.calibrationRevision&&this.controls.isCalibrated){
        this.calibrationRevision=cal.revision;this.calibrationCompletePending=true;
        this.controls.invalidate();this.physics.clearContacts();this.nets.clearContacts();this.accumulator=0;
      }
      const ready=this.controls.isCalibrated&&(this.controls.desktop||!cal.awaitRelease);
      const playablePose=tracked&&ready&&!this.menu;
      // The camera needs the headset alone. Boot calibration and trigger release
      // can arrive seconds later, when the pitch is already visible in both eyes.
      const placeInitial=this.pendingInitialPlacement&&
        (this.optics.xrEntryActive?tracked&&this.controls.calibrationHeadTracked:playablePose);
      if(placeInitial){
        if(this.mode==='challenge')this.placeChance(this.pendingChance);
        else this.controls.place(this.origin,0);
        this.pendingInitialPlacement=false;
      }
      const finishedCalibration=playablePose&&this.calibrationCompletePending;
      if(finishedCalibration){
        this.calibrationFromMenu=false;
        this.calibrationCompletePending=false;this.controls.invalidate();this.physics.clearContacts();this.nets.clearContacts();this.accumulator=0;
        this.controls.pulse('left',.35);this.controls.pulse('right',.35);
        if(this.calibrationFromGameover){this.calibrationFromGameover=false;this.setMenu(true);}
      }
      if((placeInitial||finishedCalibration)&&this.mode==='freeroam')this.spawnBall();
      if(playablePose&&this.pendingPracticeObstacles.length)this.flushPracticeObstacles();
      if(!entryObscured&&this.controls.edges.menu)this.setMenu(!this.menu);
      else if(!entryObscured&&ready){
        const {spectator,ball}=this.controls.edges;
        if((spectator||ball)&&this.mode==='challenge'&&this.challenge.phase==='gameover')this.restart();
        else if(spectator)this.toggleSpectator();
        else if(ball&&this.mode==='freeroam'&&!this.menu&&!this.controls.spectator)this.spawnBall();
      }
      this.controls.clearEdges();
      // Menu rays follow fresh real-time poses. A selection may resume, restart,
      // exit or recalibrate; resolve it before deciding what can simulate.
      const pointedMenu=this.menu;
      if(pointedMenu){this.controls.refreshHead();this.controls.prepareFeet(inputDt,true);this.interface.point(this.controls);}
      if(this.menu&&this.menuPage==='recap')this.interface.updateRunRecap(dt,this.onRecapTick);
      const simulationDt=this.advanceTime(dt);timeUpdated=true;
      const calibrating=!this.controls.isCalibrated||(!this.controls.desktop&&!!this.controls.calibration.awaitRelease);
      const worldReady=this.active&&!this.paused&&tracked&&!calibrating&&!this.pendingInitialPlacement;
      const worldBlocked=!worldReady||entryObscured;
      if(this.rewardAwaitRelease&&tracked&&!this.controls.hands.some(input=>input.trigger))this.rewardAwaitRelease=false;
      const movementBlocked=worldBlocked||this.menu||pointedMenu||this.rewardActive;
      const playBlocked=movementBlocked||this.rewardAwaitRelease||this.optics.skyReveal>.16;
      audioActive=!worldBlocked;
      const ambientActive=this.active&&!this.paused&&!entryObscured;
      if(this.audio.paused===ambientActive)this.audio.pause(!ambientActive);
      if(ambientActive){
        const gust=this.audio.windLoudness(dt);
        const strength=this.mode==='challenge'?challengeWindStrength(this.challenge.score):this.settings.windStrength/100;
        this.physics.setWind(strength,gust);
      }
      let roundResult=this.mode==='challenge'&&(this.challenge.phase==='result'||this.challenge.phase==='gameover');
      const rules=this.activeRules;
      let simulatedSteps=0;
      this.controls.speedMultiplier=rules?.movementSpeedMultiplier??1;
      this.controls.move(inputDt,movementBlocked);
      if(!pointedMenu)this.controls.prepareFeet(inputDt,playBlocked);
      const spectating=this.controls.spectator;
      this.goalkeeper.preparePlayerContact(this.controls.headWorld,inputDt,spectating||playBlocked||roundResult||rawDt>.1);
      if(!worldBlocked){
        const oldAccumulator=this.accumulator;this.accumulator+=simulationDt;
        const count=Math.min(maxSteps,Math.floor((this.accumulator+1e-9)/FB.fixedStep));
        // A fixed step can straddle frames with different time scales. Track
        // its actual sampled duration so that a hitch cannot power up a kick.
        let previousSampleTime=oldAccumulator>1e-9?-this.inputRemainder:0;
        for(let step=0;step<count;step++){
          simulatedSteps++;
          this.syncBallHistory();
          const sampleAlpha=simulationDt>0?footballClamp(((step+1)*FB.fixedStep-oldAccumulator)/simulationDt,0,1):1;
          const sampleTime=sampleAlpha*inputDt,elapsed=sampleTime-previousSampleTime;
          const inputRate=elapsed>0&&Math.abs(elapsed-FB.fixedStep)>1e-9?FB.fixedStep/elapsed:1;
          const stepStart=now-inputDt+previousSampleTime;
          previousSampleTime=sampleTime;
          const feet=this.simulationFeet(sampleAlpha,inputRate);
          const canPlayBall=!playBlocked&&!roundResult;
          const playerPresent=canPlayBall&&!spectating;
          const stadium=this.field.surroundings;
          if(stadium?.seatDamage){
            const fragments=stadium.seatDamage.fragments;
            if(fragments && stadium.seatDamage.moving){
              fragments.onContact=stepStart>=this.nextFragmentTap?this.hearFragmentContact:null;
              this.fragmentTap.speed=0;
            }
            stadium.seatDamage.step(FB.fixedStep);
            if(this.fragmentTap.speed){
              const {material,speed,position}=this.fragmentTap;
              this.audio.seatImpact(material,'tap',Math.min(14,speed),position,true);
              this.nextFragmentTap=stepStart+.12;
              this.fragmentTap.speed=0;
            }
          }
          if(stadium?.seatContacts && playerPresent && rawDt<=.1)for(const boot of feet){
            if(!boot.enabled)continue;
            const strike=stadium.strikeBoot(boot,FB.fixedStep,stepStart);
            if(strike)this.handleEvent(strike);
          }
          const possession=this.goalkeeper.possession;
          if(this.mode==='freeroam'&&possession.active)possession.prepareReturn(this.practiceLocation);
          this.goalkeeper.update(FB.fixedStep,this.physics.ball,roundResult||spectating?null:this.controls.headWorld,
            playerPresent?feet:null,canPlayBall);
          if(this.mode==='freeroam'&&possession.returnDue){
            possession.releaseForReturn(this.physics.ball,this.practiceLocation);
          }
          if(playerPresent){
            const impact=this.goalkeeper.collidePlayer(feet,sampleAlpha,inputRate);
            if(impact){
              this.handleEvent(impact);
              if(impact.bootKnockdown&&rules===this.challenge){
                const count=rules.recordKeeperKnockdown();
                if(count>=2)this.hud.showFoul(count);
                const sentOff=rules.phase==='gameover';
                if(count===3||sentOff)this.audio.whistle(false);
                if(sentOff){
                  this.keeperBlood.clear();
                  this.showRunRecap();
                  this.accumulator-=FB.fixedStep;
                  break;
                }
              }
            }
          }
          const props=this.trainingProps.props.length?this.trainingProps:null;
          if(props)props.step(FB.fixedStep,playerPresent?this.controls.headWorld:null,playerPresent?feet:null,
            playerPresent?this.goalkeeper.playerContact.body:null);
          const observeMotion=rules?this.observeChallengeMotion:this.observeFreeroamMotion;
          const ballFeet=this.playableChanceFeet(feet,stepStart);
          this.physics.step(FB.fixedStep,ballFeet,this.goalkeeper,this.nets,
            !roundResult&&!this.rewardActive?observeMotion:null,props);
          for(const event of this.physics.events)this.handleEvent(event);
          this.shotTrail.record(this.physics.ball.position);
          if(!rules){
            const p=this.physics.ball.position;
            const beyondScenery=this.physics.surroundings&&
              (Math.abs(p.x)>this.field.ballLimits.halfWidth+8||p.z<this.field.ballLimits.backZ-8);
            if(this.freeroamBallInVoid||p.z>=FB.voidEdgeZ||beyondScenery)this.spawnBall(false);
          }
          if(rules){
            this.modeInput.previous=this.ballBefore;
            const result=rules.update(FB.fixedStep,this.modeInput);
            if(result){
              if(rules===this.challenge)roundResult=true;
              if(rules.phase==='gameover'){
                this.keeperBlood.clear();
              }
              if(result==='goal'){
                if(rules===this.challenge){
                  this.progression.trackRun(this.runTicket,rules.score);
                  if(this.progressEpoch!==this.progression.epoch){
                    this.syncProgression();this.accumulator=0;break;
                  }
                }
                this.hud.awardGoal(rules.snapshot);
                if(rules===this.challenge&&rules.score>=BASE_GAME_GOALS&&rules.score-rules.goalValue<BASE_GAME_GOALS){
                  this.victoryPending=true;
                }
                if(rules===this.challenge&&rules.score>=HEAVY_WIND_SCORE&&rules.score-rules.goalValue<HEAVY_WIND_SCORE){
                  this.hud.showWindNotice();
                }
                if(rules===this.challenge&&rules.score>this.progression.highScore){
                  this.hud.queueUnlocks(this.progression.recordScore(rules.score));
                  this.syncProgression();
                }
              }
              this.interface.setState(this.snapshot);this.syncPage();
            }
            if(result&&rules===this.challenge&&rules.phase==='gameover'){
              this.showRunRecap();this.accumulator-=FB.fixedStep;break;
            }
          }
          this.accumulator-=FB.fixedStep;
        }
        this.inputRemainder=inputDt-previousSampleTime;
        if(count===maxSteps)this.accumulator=Math.min(this.accumulator,FB.fixedStep);
      }else this.accumulator=0;
      // The solver, events and rules always keep their original 120 Hz state.
      const alpha=footballClamp(this.accumulator/FB.fixedStep,0,1);
      if(worldBlocked){this.ballDraw.copy(this.physics.ball.position);this.renderBall.orientation.copy(this.physics.ball.orientation);}
      else{
        const ball=this.physics.ball;
        const phase=this.renderer.xr.isPresenting&&!playBlocked&&!roundResult?this.ballRenderPhase(alpha):alpha;
        this.ballDraw.lerpVectors(this.ballBefore,ball.position,Math.min(1,phase));
        if(phase>1){
          this.ballDraw.addScaledVector(ball.velocity,(phase-1)*FB.fixedStep);
          this.ballDraw.y=Math.max(ball.radius,this.ballDraw.y);
        }
        this.renderBall.orientation.slerpQuaternions(this.orientationBefore,ball.orientation,phase);
      }
      // Height, rotation and the contact shadow all use the same rendered pose.
      this.field.updateBall(this.renderBall);
      this.goalkeeper.render(worldBlocked?1:alpha);
      if(this.trainingProps.props.length)this.trainingVisuals.render(this.trainingProps,worldBlocked?1:alpha);
      if(simulatedSteps)this.keeperBlood.update(simulatedSteps*FB.fixedStep);
      this.netVisual.render(worldBlocked?1:alpha);
      this.calibrationPanel.update(this.controls,this.active&&!this.menu&&this.calibrationFromMenu);
      const rewardInteractive=!worldBlocked&&!this.menu&&!pointedMenu;
      this.soundtrack.update(Math.min(1,Math.max(0,rawDt)),this.mode==='challenge'?this.challenge:null,
        rewardInteractive&&!this.rewardActive&&!this.victoryPending);
      if(this.mode==='challenge'&&this.challenge.phase==='result'&&rewardInteractive&&!this.hud.scoreRolling&&!this.hud.hasNotice){
        if(this.victoryPending)this.startCredits();
        else if(this.challenge.rewardDue){
          if(this.challenge.resultAge>=.85)this.openReward();
        }else if(this.challenge.resultAge>=1.6){
          // Only starting a new run repairs net damage.
          this.advanceChance();
        }
      }
      if(this.rewardActive)this.rewardPicker.update(dt,this.controls,rewardInteractive);
      const viewCamera=this.renderer.xr.isPresenting?this.renderer.xr.getCamera():this.camera;
      const chanceOpen=this.challenge.phase==='ready'||this.challenge.phase==='live';
      if(rewardInteractive&&chanceOpen&&!this.creditsRoll.active&&!this.pendingInitialPlacement){
        this.loreNotes.update(this.controls.headWorld,this.controls.groundLevel,viewCamera);
      }else this.loreNotes.hideReader();
      this.hud.update(this.hudSnapshot,worldReady&&!spectating&&!this.menu&&!this.rewardActive&&!this.creditsRoll.active,this.controls.desktop,
        viewCamera,dt,this.onScoreTick,this.onTreeUnlock);
    }else{
      if(this.soundtrack.track)this.soundtrack.update(dt,null,false);
      for(const hand of this.controls.hands){hand.visual.root.visible=false;hand.ray.visible=false;}
      this.calibrationPanel.hide();
      this.hud.hide();this.rewardPicker.suspend();this.loreNotes.hideReader();
    }
    if(!timeUpdated)this.advanceTime(dt);
    const ambientActive=this.active&&!this.paused&&!this.optics.xrEntryObscured;
    if(this.audio.paused===ambientActive)this.audio.pause(!ambientActive);
    this.audio.update(this.physics.ball,this.controls,audioActive,dt,ambientActive);
    this.shotTrail.update(audioActive?dt*this.timeScale:0);
    if(audioActive&&!this.optics.xrEntryActive&&this.pendingStartWhistle&&this.audio.whistle())this.pendingStartWhistle=false;
    this.motion.update(dt,this.physics.ball,this.settings.chromatic&&this.active&&audioActive&&!this.menu&&!this.rewardActive&&!this.paused);
    this.optics.setHUD(this.creditsRoll.active?this.creditsRoll.mesh:this.rewardPicker.root.visible?this.rewardPicker.root:
      this.loreNotes.reader.mesh.visible?this.loreNotes.reader.mesh:this.hud.mesh);
    this.renderView(trackedXRFrame);
    if(this.renderer.xr.isPresenting&&this.menu&&this.menuPages.page==='settings'&&this.menuPages.category==='graphics'){
      const {eyeSize,rightEyeSize}=this.optics;
      const eyes=this.renderer.xr.getCamera().cameras;
      this.interface.setRenderSize(eyeSize.x,eyeSize.y,rightEyeSize.x,rightEyeSize.y,eyes[0]?.viewport,eyes[1]?.viewport);
    }
  };
  dispose(){
    if(this.disposed)return;
    this.bankRun();this.disposed=true;this.progression.onRecovered=null;this.progression.stopRecovery();
    this.pendingStartWhistle=false;this.renderer.setAnimationLoop(null);
    this.clearXREntry();
    this.menuPages.onToggleAutoplay=this.menuPages.onPreviewTrack=null;
    this.menuPages.onSpawnObstacle=this.menuPages.onClearObstacles=null;
    this.menuPages.onToggleSpectator=this.menuPages.onCalibrate=null;
    this.menuPages.onDeckSwap=this.menuPages.onStatBuy=this.menuPages.onCareerSeen=null;
    this.trainingVisuals.dispose();
    this.loreNotes.dispose();
    this.abort.abort();if(this.session)this.session.end().catch(()=>{});
    this.abilitySwitcher.dispose();this.rewardPicker.dispose();this.shotTrail.dispose();this.creditsRoll.dispose();this.soundtrack.dispose();
    this.keeperBlood.dispose();this.sky.dispose();
    this.controls.dispose();this.interface.dispose();this.calibrationPanel.dispose();this.hud.dispose();this.audio.dispose();this.goalkeeper.dispose();this.netVisual.dispose();this.nets.dispose();this.field.dispose();this.optics.dispose();this.renderer.dispose();
  }
}

export { FootballApp };
