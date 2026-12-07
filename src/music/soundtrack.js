import { FINALE_START_GOALS, BASE_GAME_GOALS } from '../config.js';

// Measured against the original stereo masters. Leave headroom for the wind
// and match effects even with the music slider at its maximum.
const TRACKS = {
  ertheris:     {name:'Ertheris',     db:-8.5},
  hallaway:     {name:'Hallaway',     db:4},
  chaft:        {name:'Chaft',        db:1.5},
  mellowdy:     {name:'Mellowdy',     db:5},
  singularity:  {name:'Singularity',  db:6, file:'singularity.mp3'},
  'golden-goal':{name:'Golden Goal',  db:1},
  vincortious:  {name:'Vincortious',  db:-8.5},
  deepending:   {name:'Deepending',   db:1.5}
};
const NEUTRAL_RUN_TRACKS=['chaft','mellowdy','singularity'];
const MIX_HEADROOM=.48, FIRST_INTERLUDE=120, RETURNING_GAP=40, FADE_SECONDS=.65;
const ENDING_DURATION=43.16;
const SOUNDTRACK_TRACKS=Object.freeze(Object.entries(TRACKS).map(([id,{name}])=>Object.freeze({id,name})));
const ALL_TRACK_IDS=new Set(Object.keys(TRACKS));
const soundtrackStorageKey=epoch=>'first-touch.soundtrack.v1'+(epoch?'.'+epoch:'');
const freshProgress=()=>({entered:false,opening:false,hallaway:false,completed:false,wait:FIRST_INTERLUDE});
function trackURL(id){
  const moduleURL=new URL(import.meta.url);
  const file=TRACKS[id].file??id+'.ogg';
  const url=new URL('../../assets/music/'+file,moduleURL);
  url.search=moduleURL.search;return url.href;
}
function trackVolume(id,percent){return percent/100*MIX_HEADROOM*10**(TRACKS[id].db/20);}

function chooseRegular(score,lowLives,history,last,random) {
  const recent=history.slice(-5),misses=recent.filter(goal=>!goal).length;
  const struggling=lowLives||misses>=2;
  const winning=score>=25&&!struggling&&recent.filter(Boolean).length>=3;
  const options=[
    ['hallaway',struggling?9:score<18?3:1],
    ...NEUTRAL_RUN_TRACKS.map(id=>[id,3]),
    ['golden-goal',winning?(score>=45?10:6):0]
  ];
  const pool=options.filter(([id,weight])=>weight>0&&id!==last);
  let draw=random()*pool.reduce((total,[,weight])=>total+weight,0);
  for(const [id,weight] of pool){draw-=weight;if(draw<0)return id;}
  return pool[pool.length-1][0];
}

class FootballSoundtrack {
  constructor({epoch=0,onTrack=()=>{},onLibrary=()=>{},random=Math.random,createAudio=()=>new Audio(),storage}={}) {
    try {this.storage=storage===undefined?globalThis.localStorage:storage;} catch {this.storage=null;}
    this.onTrack=onTrack;this.onLibrary=onLibrary;this.random=random;this.createAudio=createAudio;
    this.heardTracks=new Set();this.libraryUnlocked=false;this.previewTrack='';this.previewMedia=null;
    this.previewSerial=0;this.previewPending=false;this.previewAudible=false;
    this.autoplay=false;this.shufflePlayed=new Set();this.shuffleFailed=new Set();
    this.epoch=epoch;this.progress=freshProgress();this.refresh(false);
    this.volume=70;this.media=null;this.track='';this.next='';this.nowPlaying='';
    this.audible=false;this.begun=false;this.pending=false;this.blocked=false;this.playSerial=0;
    this.fade=0;this.failed=new Set();this.failures=0;this.retry=0;
    this.suspended=false;this.active=false;this.credits=false;this.disposed=false;
    this.endingLength=ENDING_DURATION;this.endingEnded=false;this.endingStall=0;this.endingPosition=0;
    this.lastRegular='';this.gap=RETURNING_GAP;this.saveClock=0;
    this.resetRunState();
  }
  get firstVisit(){return !this.progress.entered;}
  get needsOpening(){return !this.progress.opening;}
  get hasCompleted(){return this.progress.completed;}
  // Library access can be granted in Settings. Story cues follow actual run playback.
  get availableTracks(){return this.libraryUnlocked?ALL_TRACK_IDS:this.heardTracks;}
  setLibraryUnlocked(value){
    if(this.libraryUnlocked===value)return;
    this.libraryUnlocked=value;
    if(this.previewTrack&&!this.availableTracks.has(this.previewTrack)){
      if(this.autoplay)this.playNextPreview(this.previewTrack);
      else this.stopPreview();
    }
    this.onLibrary();
  }
  get creditsDuration(){return this.track==='deepending'&&Number.isFinite(this.media?.duration)&&this.media.duration>0?this.media.duration:this.endingLength;}
  get creditsTime(){return this.track==='deepending'?this.media?.currentTime||0:0;}
  get creditsPlayhead(){
    if(!this.credits||!this.volume||this.blocked||this.failed.has('deepending')||this.endingStall>=5)return null;
    return this.endingEnded?this.endingLength:this.creditsTime;
  }
  refresh(notify=true){
    let record;
    try {record=JSON.parse(this.storage?.getItem(soundtrackStorageKey(this.epoch))||'null');} catch {return;}
    if(!record)return;
    for(const key of ['entered','opening','hallaway','completed'])this.progress[key]||=record[key]===true;
    if(Number.isFinite(record.wait))this.progress.wait=Math.max(0,Math.min(this.progress.wait,record.wait));
    const before=this.heardTracks.size;
    // Older builds saved these two flags only when media.play() succeeded.
    // The completed flag was written when the credits opened, even on mute.
    if(record.opening===true)this.heardTracks.add('ertheris');
    if(record.hallaway===true)this.heardTracks.add('hallaway');
    if(Array.isArray(record.heard))for(const id of record.heard){
      if(typeof id==='string'&&Object.hasOwn(TRACKS,id))this.heardTracks.add(id);
    }
    this.progress.opening||=this.heardTracks.has('ertheris');
    this.progress.hallaway||=this.heardTracks.has('hallaway');
    if(notify&&before!==this.heardTracks.size)this.onLibrary();
  }
  save(){
    this.refresh();
    try {this.storage?.setItem(soundtrackStorageKey(this.epoch),JSON.stringify({...this.progress,heard:[...this.heardTracks]}));} catch {}
  }
  setEpoch(epoch){
    if(epoch===this.epoch)return;
    this.leaveRun();this.epoch=epoch;this.progress=freshProgress();this.heardTracks.clear();this.libraryUnlocked=false;this.refresh(false);
    this.gap=RETURNING_GAP;this.saveClock=0;this.lastRegular='';this.failed.clear();
    this.onLibrary();
  }
  resetRunState(){
    this.boss=false;this.runWon=false;this.lastResultRound=-1;this.history=[];
  }
  startRun(preserve=false){
    if(this.disposed||preserve&&this.active)return;
    const previous=this.track;
    if(this.credits||this.track==='deepending'||this.track==='vincortious'||this.next==='vincortious')this.stop();
    this.active=true;this.credits=false;this.resetRunState();this.refresh();
    if(!this.progress.entered){this.progress.entered=true;this.save();}
    if(this.needsOpening&&!this.failed.has('ertheris'))this.request('ertheris');
    this.continueLibrary(previous);
  }
  leaveRun(keepPlaying=false){
    if(this.active)this.save();
    this.active=false;this.credits=false;
    if(keepPlaying){
      // Freeroam inherits the audible media element and its playhead. Future
      // story cues belong to the run that requested them.
      this.next='';
      if(this.track&&!this.begun&&!this.pending)this.stop();
      this.continueLibrary();
    }else{
      this.stopPreview(false);this.stop();
    }
  }
  finishRun(){
    if(!this.active||this.runWon)return false;
    this.boss=true;this.runWon=true;this.refresh();
    if(this.progress.completed&&(this.heardTracks.has('deepending')||this.volume===0||this.failed.has('deepending'))){
      if(this.track==='vincortious'||this.next==='vincortious')this.stop();
      this.continueLibrary('vincortious');
      this.gap=this.nextGap();return false;
    }
    this.releasePreview();
    this.progress.completed=true;this.save();this.credits=true;
    this.endingEnded=false;this.endingLength=ENDING_DURATION;this.endingStall=0;this.endingPosition=0;
    this.request('deepending');return true;
  }
  endCredits(){
    if(!this.credits)return;
    this.credits=false;this.stop();this.gap=this.nextGap();
    this.continueLibrary('deepending');
  }
  nextGap(){return 75+60*this.random();}
  setVolume(percent){
    if(!Number.isFinite(percent))return;
    const old=this.volume;this.volume=Math.max(0,Math.min(100,percent));
    if(this.previewTrack&&this.previewMedia)this.previewMedia.volume=trackVolume(this.previewTrack,this.volume);
    if(this.volume===0){this.pausePreview();this.pause();}
    else {this.mix();if(old===0)this.gesture();}
  }
  setSuspended(value){
    value=!!value;if(this.suspended===value)return;
    this.suspended=value;
    if(value){this.pausePreview();this.pause();if(this.active)this.save();}
    else this.gesture();
  }
  gesture(){this.blocked=false;if(this.previewTrack)this.tryPreview();else this.tryPlay();}
  setAutoplay(enabled){
    enabled=!!enabled;
    if(enabled===this.autoplay||enabled&&(this.disposed||this.credits||!this.availableTracks.size))return;
    this.autoplay=enabled;this.shufflePlayed.clear();this.shuffleFailed.clear();
    if(enabled&&!this.previewTrack){this.playNextPreview(this.track);return;}
    if(enabled)this.shufflePlayed.add(this.previewTrack);
    this.onLibrary();
  }
  continueLibrary(previous){
    if(this.autoplay&&!this.previewTrack&&!this.track&&!this.credits)this.playNextPreview(previous);
  }
  playNextPreview(previous){
    const available=[...this.availableTracks].filter(id=>!this.shuffleFailed.has(id));
    if(!available.length){this.stopPreview();return;}
    let pool=available.filter(id=>!this.shufflePlayed.has(id));
    if(!pool.length){this.shufflePlayed.clear();pool=available;}
    if(pool.length>1)pool=pool.filter(id=>id!==previous);
    const next=pool[Math.floor(this.random()*pool.length)];
    if(!this.playPreview(next,true))this.stopPreview();
  }
  playPreview(id,restart=false){
    if(this.disposed||this.credits||!this.availableTracks.has(id))return false;
    if(!restart&&this.previewTrack===id){this.tryPreview();return true;}
    if(!this.previewMedia){
      try {this.previewMedia=this.createAudio();} catch {return false;}
      this.previewMedia.preload='none';
    }
    // Leave the gameplay element parked at its current decoded position.
    // Switching library selections only replaces the library element's source.
    this.pause();this.pausePreview();
    const media=this.previewMedia;
    this.previewTrack=id;
    if(this.autoplay)this.shufflePlayed.add(id);
    const ended=()=>advance(false);
    const advance=failed=>{
      if(media.onended!==ended)return;
      if(!this.autoplay){this.stopPreview();return;}
      if(failed)this.shuffleFailed.add(id);
      this.playNextPreview(id);
    };
    media.onended=ended;media.onerror=()=>advance(true);
    media.volume=trackVolume(id,this.volume);media.src=trackURL(id);
    this.onLibrary();this.tryPreview();return true;
  }
  tryPreview(){
    const id=this.previewTrack,media=this.previewMedia;
    if(!id||!media||this.suspended||this.disposed||!this.volume||this.previewPending||this.previewAudible)return;
    const serial=++this.previewSerial;
    this.previewPending=true;
    const started=()=>{
      if(this.previewSerial!==serial)return;
      this.previewPending=false;this.previewAudible=true;this.announce(TRACKS[id].name);
    };
    const rejected=error=>{
      if(this.previewSerial!==serial)return;
      this.previewPending=false;
      // Another input gesture can release an autoplay block without losing the selection.
      if(error?.name!=='NotAllowedError'&&error?.name!=='AbortError')media.onerror?.();
    };
    try {Promise.resolve(media.play()).then(started,rejected);} catch(error){rejected(error);}
  }
  pausePreview(){
    if(!this.previewTrack)return;
    this.previewSerial++;this.previewPending=false;this.previewAudible=false;
    this.previewMedia.pause();this.announce('');
  }
  releasePreview(){
    if(!this.previewTrack)return;
    this.pausePreview();this.previewTrack='';
    const media=this.previewMedia;
    media.onended=media.onerror=null;
    media.removeAttribute('src');media.load();
    this.onLibrary();
  }
  stopPreview(resume=true){
    const wasAutoplay=this.autoplay;this.autoplay=false;
    if(this.previewTrack){
      this.releasePreview();if(resume)this.gesture();
    }else if(wasAutoplay)this.onLibrary();
  }
  announce(name){
    if(name!==this.nowPlaying){this.nowPlaying=name;this.onTrack(name);}
  }
  mix(){
    if(this.media&&this.track)this.media.volume=trackVolume(this.track,this.volume)*this.fade;
  }
  pause(){
    this.playSerial++;this.pending=false;this.audible=false;
    this.media?.pause();if(!this.previewAudible)this.announce('');
  }
  stop(){
    this.pause();this.track='';this.next='';this.fade=0;this.blocked=false;this.begun=false;
    this.retry=0;this.failures=0;
    if(this.media){
      this.media.onended=null;this.media.onerror=null;
      this.media.removeAttribute('src');this.media.load();
    }
  }
  request(id){
    if(this.failed.has(id)||id===this.track&&!this.next||this.next===id)return;
    if(this.track&&this.audible&&this.fade>0){this.next=id;return;}
    this.loadTrack(id);
  }
  loadTrack(id){
    // Keep an audible starting gain so browsers enforce their real playback
    // permission before the one-time opening is recorded as heard.
    this.pause();this.track=id;this.next='';this.begun=false;this.blocked=false;this.fade=.025;
    this.retry=0;this.failures=0;
    if(!this.media){
      try {this.media=this.createAudio();} catch {this.failed.add(id);this.track='';return;}
      this.media.preload='none';
    }
    const finished=()=>{if(this.media?.onended===finished)this.ended();};
    this.media.onended=finished;
    this.media.onerror=()=>{if(this.media?.onended===finished)this.mediaFailed();};
    this.media.src=trackURL(id);this.mix();this.tryPlay();
  }
  tryPlay(){
    if(!this.track||this.previewTrack||this.suspended||this.disposed||this.volume===0||this.pending||this.audible||this.blocked||this.retry>0)return;
    const id=this.track,serial=++this.playSerial;
    this.pending=true;
    const started=()=>{
      if(this.playSerial!==serial)return;
      this.pending=false;this.audible=true;
      if(!this.begun){
        this.refresh();
        if(id==='ertheris'&&this.progress.opening){this.stop();return;}
        if(id==='ertheris')this.progress.opening=true;
        if(id==='hallaway')this.progress.hallaway=true;
        if(!this.heardTracks.has(id)){
          this.heardTracks.add(id);this.save();this.onLibrary();
        }
        if(NEUTRAL_RUN_TRACKS.includes(id)||id==='hallaway'||id==='golden-goal')this.lastRegular=id;
        this.begun=true;
      }
      this.announce(TRACKS[id].name);
    };
    const rejected=err=>{
      if(this.playSerial!==serial)return;
      this.pending=false;
      if(err?.name==='NotAllowedError'||err?.name==='AbortError')this.blocked=true;
      else this.mediaFailed();
    };
    try {Promise.resolve(this.media.play()).then(started,rejected);} catch(err){rejected(err);}
  }
  mediaFailed(){
    if(!this.track||this.retry>0)return;
    this.pause();
    if(++this.failures<2){this.retry=12;return;}
    this.failed.add(this.track);this.ended();
  }
  ended(){
    const next=this.next,previous=this.track;
    if(this.credits&&this.track==='deepending'&&!this.failed.has('deepending')){
      this.endingLength=this.creditsDuration;this.endingEnded=true;this.endingStall=0;
    }
    this.stop();
    if(next)this.loadTrack(next);
    else{
      this.gap=this.nextGap();
      this.continueLibrary(previous);
    }
  }
  update(dt,rules,allowNext=true){
    if(this.disposed||this.suspended||!Number.isFinite(dt)||dt<0)return;
    if(this.active&&rules&&(rules.phase==='result'||rules.phase==='gameover')&&rules.round!==this.lastResultRound){
      this.lastResultRound=rules.round;
      this.history.push(rules.outcome==='goal');
      if(this.history.length>5)this.history.shift();
    }
    const finale=this.active&&rules&&rules.score>=FINALE_START_GOALS&&rules.score<BASE_GAME_GOALS;
    if(this.previewTrack){
      if(!finale||this.boss||this.failed.has('vincortious'))return;
      this.releasePreview();
    }
    if(this.track){
      if(this.retry>0&&this.volume>0){
        this.retry=Math.max(0,this.retry-dt);
        if(this.retry===0){this.media.load();this.tryPlay();}
      }
      if(this.next&&!this.audible)this.loadTrack(this.next);
      else if(this.audible){
        const change=dt/FADE_SECONDS;
        const fade=this.next?Math.max(0,this.fade-change):Math.min(1,this.fade+change);
        if(fade!==this.fade){this.fade=fade;this.mix();}
        if(this.next&&fade===0)this.loadTrack(this.next);
      }
    }
    if(this.credits){
      if(!this.endingEnded){
        const time=this.creditsTime;
        this.endingStall=time>this.endingPosition?0:this.endingStall+dt;
        this.endingPosition=time;
      }
      return;
    }
    if(!this.active||!rules)return;
    if(finale){
      if(!this.boss){this.boss=true;this.request('vincortious');}
      return;
    }
    if(this.track||!allowNext||!this.volume||rules.phase==='gameover'||!dt)return;
    if(!this.progress.hallaway&&!this.failed.has('hallaway')){
      this.progress.wait=Math.max(0,this.progress.wait-dt);
      this.saveClock+=dt;
      if(this.saveClock>=15){this.saveClock=0;this.save();}
      if(!this.progress.wait)this.request('hallaway');
    }else{
      this.gap=Math.max(0,this.gap-dt);
      if(this.gap>0)return;
      const id=chooseRegular(rules.score,rules.lives===1,this.history,this.lastRegular,this.random);
      if(this.failed.has(id))this.gap=15;
      else this.request(id);
    }
  }
  dispose(){
    this.leaveRun();this.disposed=true;this.media=null;this.previewMedia=null;
  }
}

export {FootballSoundtrack,SOUNDTRACK_TRACKS,soundtrackStorageKey};
