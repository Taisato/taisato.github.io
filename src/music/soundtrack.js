import { FINALE_START_GOALS, BASE_GAME_GOALS } from '../config.js';

// Measured against the original stereo masters. Leave headroom for the wind
// and match effects even with the music slider at its maximum.
const TRACKS = {
  ertheris:     {name:'Ertheris',     db:-8.5},
  hallaway:     {name:'Hallaway',     db:4},
  chaft:        {name:'Chaft',        db:1.5},
  mellowdy:     {name:'Mellowdy',     db:5},
  'golden-goal':{name:'Golden Goal',  db:1},
  vincortious:  {name:'Vincortious',  db:-8.5},
  deepending:   {name:'Deepending',   db:1.5}
};
const MIX_HEADROOM=.48, FIRST_INTERLUDE=120, FADE_SECONDS=.65;
const ENDING_DURATION=43.16;
const storageKey=epoch=>'first-touch.soundtrack.v1'+(epoch?'.'+epoch:'');
const freshProgress=()=>({entered:false,opening:false,hallaway:false,completed:false,wait:FIRST_INTERLUDE});

function chooseRegular(score,lowLives,history,last,random) {
  const recent=history.slice(-5),misses=recent.filter(goal=>!goal).length;
  const struggling=lowLives||misses>=2;
  const winning=score>=25&&!struggling&&recent.filter(Boolean).length>=3;
  const options=[
    ['hallaway',struggling?9:score<18?3:1],
    ['chaft',3],
    ['mellowdy',3],
    ['golden-goal',winning?(score>=45?10:6):0]
  ];
  const pool=options.filter(([id,weight])=>weight>0&&id!==last);
  let draw=random()*pool.reduce((total,[,weight])=>total+weight,0);
  for(const [id,weight] of pool){draw-=weight;if(draw<0)return id;}
  return pool[pool.length-1][0];
}

class FootballSoundtrack {
  constructor({epoch=0,onTrack=()=>{},random=Math.random,createAudio=()=>new Audio(),storage}={}) {
    try {this.storage=storage===undefined?globalThis.localStorage:storage;} catch {this.storage=null;}
    this.onTrack=onTrack;this.random=random;this.createAudio=createAudio;
    this.epoch=epoch;this.progress=freshProgress();this.refresh();
    this.volume=70;this.media=null;this.track='';this.next='';this.nowPlaying='';
    this.audible=false;this.begun=false;this.pending=false;this.blocked=false;this.playSerial=0;
    this.fade=0;this.failed=new Set();this.failures=0;this.retry=0;
    this.suspended=false;this.active=false;this.credits=false;this.disposed=false;
    this.endingLength=ENDING_DURATION;this.endingEnded=false;this.endingStall=0;this.endingPosition=0;
    this.lastRegular='';this.gap=45;this.saveClock=0;
    this.resetRunState();
  }
  get firstVisit(){return !this.progress.entered;}
  get needsOpening(){return !this.progress.opening;}
  get hasCompleted(){return this.progress.completed;}
  get creditsDuration(){return this.track==='deepending'&&Number.isFinite(this.media?.duration)&&this.media.duration>0?this.media.duration:this.endingLength;}
  get creditsTime(){return this.track==='deepending'?this.media?.currentTime||0:0;}
  get creditsPlayhead(){
    if(!this.credits||!this.volume||this.blocked||this.failed.has('deepending')||this.endingStall>=5)return null;
    return this.endingEnded?this.endingLength:this.creditsTime;
  }
  refresh(){
    let record;
    try {record=JSON.parse(this.storage?.getItem(storageKey(this.epoch))||'null');} catch {return;}
    if(!record)return;
    for(const key of ['entered','opening','hallaway','completed'])this.progress[key]||=record[key]===true;
    if(Number.isFinite(record.wait))this.progress.wait=Math.max(0,Math.min(this.progress.wait,record.wait));
  }
  save(){
    this.refresh();
    try {this.storage?.setItem(storageKey(this.epoch),JSON.stringify(this.progress));} catch {}
  }
  setEpoch(epoch){
    if(epoch===this.epoch)return;
    this.leaveRun();this.epoch=epoch;this.progress=freshProgress();this.refresh();
    this.gap=45;this.saveClock=0;this.lastRegular='';this.failed.clear();
  }
  resetRunState(){
    this.boss=false;this.lastResultRound=-1;this.history=[];
  }
  startRun(preserve=false){
    if(this.disposed||preserve&&this.active)return;
    if(this.credits||this.track==='vincortious'||this.next==='vincortious')this.stop();
    this.active=true;this.credits=false;this.resetRunState();this.refresh();
    if(!this.progress.entered){this.progress.entered=true;this.save();}
    if(this.needsOpening&&!this.failed.has('ertheris'))this.request('ertheris');
  }
  leaveRun(){
    if(this.active)this.save();
    this.active=false;this.credits=false;this.stop();
  }
  finishRun(){
    if(!this.active||this.credits)return false;
    this.boss=true;this.refresh();
    if(this.progress.completed){
      if(this.track==='vincortious'||this.next==='vincortious')this.stop();
      this.gap=this.nextGap();return false;
    }
    this.progress.completed=true;this.save();this.credits=true;
    this.endingEnded=false;this.endingLength=ENDING_DURATION;this.endingStall=0;this.endingPosition=0;
    this.request('deepending');return true;
  }
  endCredits(){
    if(!this.credits)return;
    this.credits=false;this.stop();this.gap=this.nextGap();
  }
  nextGap(){return 90+70*this.random();}
  setVolume(percent){
    if(!Number.isFinite(percent))return;
    const old=this.volume;this.volume=Math.max(0,Math.min(100,percent));
    if(this.volume===0)this.pause();
    else {this.mix();if(old===0)this.gesture();}
  }
  setSuspended(value){
    value=!!value;if(this.suspended===value)return;
    this.suspended=value;
    if(value){this.pause();if(this.active)this.save();}
    else this.tryPlay();
  }
  gesture(){this.blocked=false;this.tryPlay();}
  announce(name){
    if(name!==this.nowPlaying){this.nowPlaying=name;this.onTrack(name);}
  }
  mix(){
    if(this.media&&this.track)this.media.volume=this.volume/100*MIX_HEADROOM*10**(TRACKS[this.track].db/20)*this.fade;
  }
  pause(){
    this.playSerial++;this.pending=false;this.audible=false;
    this.media?.pause();this.announce('');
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
    const src=new URL('../../assets/music/'+id+'.ogg',import.meta.url);
    src.search=new URL(import.meta.url).search;
    this.media.onended=()=>{if(this.track===id)this.ended();};
    this.media.onerror=()=>{if(this.track===id)this.mediaFailed();};
    this.media.src=src.href;this.mix();this.tryPlay();
  }
  tryPlay(){
    if(!this.track||this.suspended||this.disposed||this.volume===0||this.pending||this.audible||this.blocked||this.retry>0)return;
    const id=this.track,serial=++this.playSerial;
    this.pending=true;
    const started=()=>{
      if(this.playSerial!==serial)return;
      this.pending=false;this.audible=true;
      if(!this.begun){
        this.refresh();
        if(id==='ertheris'&&this.progress.opening){this.stop();return;}
        if(id==='ertheris'){this.progress.opening=true;this.save();}
        if(id==='hallaway'&&!this.progress.hallaway){this.progress.hallaway=true;this.save();}
        if(['hallaway','chaft','mellowdy','golden-goal'].includes(id))this.lastRegular=id;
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
    const next=this.next;
    if(this.credits&&this.track==='deepending'&&!this.failed.has('deepending')){
      this.endingLength=this.creditsDuration;this.endingEnded=true;this.endingStall=0;
    }
    this.stop();
    if(next)this.loadTrack(next);
    else this.gap=this.nextGap();
  }
  update(dt,rules,allowNext=true){
    if(this.disposed||this.suspended||!this.active||!Number.isFinite(dt)||dt<0)return;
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
    if(!rules)return;
    if((rules.phase==='result'||rules.phase==='gameover')&&rules.round!==this.lastResultRound){
      this.lastResultRound=rules.round;
      this.history.push(rules.outcome==='goal');
      if(this.history.length>5)this.history.shift();
    }
    if(rules.score>=FINALE_START_GOALS&&rules.score<BASE_GAME_GOALS){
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
    this.leaveRun();this.disposed=true;this.media=null;
  }
}

export {FootballSoundtrack};
