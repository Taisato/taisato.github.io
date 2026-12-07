// Cue points are in seconds on the supplied stereo recordings.
const QUICK = {file:'startup-quick.mp3', duration:3.15, revealAt:0, fade:.65, gain:.24};
const FIRST = {file:'startup-long.mp3', duration:11.95, revealAt:6.10, fade:.95, gain:.29};

class StartupAudio {
  constructor() {
    this.duration=0;
    this.revealAt=0;
    this.offset=0;
    this.playing=false;
    this.closed=false;
    this.voice=null;
    this.context=null;
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    try {
      const context=this.context=new Audio({latencyHint:'interactive'});
      context.onstatechange=()=>{
        if(this.closed||!this.playing)return;
        if(context.state==='running')this.joinRecording();
        else if(this.voice){
          this.offset=this.elapsed();
          this.wallStart=performance.now();
          this.stopVoice();
        }
      };
      // The title calls this constructor inside the Open VR gesture.
      this.resumeAudio();
    }catch{}
  }

  resumeAudio() {
    if(!this.closed&&this.context&&this.context.state!=='running'){
      this.context.resume().catch(()=>{});
    }
  }

  prepare(firstRun) {
    const cue=firstRun?FIRST:QUICK;
    if(this.closed||this.cue===cue||this.playing||this.offset>0)return;
    this.request?.abort();
    this.buffer=null;
    this.cue=cue;
    this.duration=cue.duration;
    this.revealAt=cue.revealAt;
    if(!this.context)return;
    this.request=new AbortController();
    this.loading=this.loadRecording(cue.file,this.request.signal);
  }

  async waitForRecording() {
    if(!this.loading||this.buffer||this.closed)return;
    // Let a normal download catch the opening note; keep VR accessible on a stalled connection.
    let timer;
    try {
      await Promise.race([this.loading,new Promise(resolve=>{timer=setTimeout(resolve,1500);})]);
    } finally {clearTimeout(timer);}
  }

  async loadRecording(file,signal) {
    try {
      const moduleURL=new URL(import.meta.url);
      const url=new URL('../../assets/audio/'+file,moduleURL);
      url.search=moduleURL.search;
      const response=await fetch(url,{signal});
      if(!response.ok)throw new Error('HTTP '+response.status);
      const bytes=await response.arrayBuffer();
      if(signal.aborted)return;
      const buffer=await this.context.decodeAudioData(bytes);
      if(signal.aborted)return;
      this.buffer=buffer;
      this.joinRecording();
    }catch(error){
      if(!signal.aborted)console.warn('Startup sound unavailable',error);
    }
  }

  elapsed() {
    if(!this.playing)return this.offset;
    const seconds=this.voice
      ? this.context.currentTime-this.voiceStart
      : (performance.now()-this.wallStart)/1000;
    return Math.min(this.duration,this.offset+Math.max(0,seconds));
  }

  start() {
    if(this.closed||this.playing||!this.cue||this.offset>=this.duration)return;
    this.wallStart=performance.now();
    this.playing=true;
    this.joinRecording();
  }

  joinRecording() {
    const context=this.context;
    if(!this.playing||!this.buffer||this.voice||context?.state!=='running')return;
    const offset=this.elapsed(),end=Math.min(this.duration,this.buffer.duration);
    if(offset>=end)return;
    const now=context.currentTime,remaining=end-offset;
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=this.buffer;
    source.connect(gain);gain.connect(context.destination);
    const levelAt=t=>this.cue.gain*Math.min(1,Math.max(0,(end-t)/this.cue.fade));
    const attack=Math.min(.012,remaining/2);
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(levelAt(offset+attack),now+attack);
    if(remaining>this.cue.fade+attack)gain.gain.setValueAtTime(this.cue.gain,now+remaining-this.cue.fade);
    gain.gain.linearRampToValueAtTime(0,now+remaining);
    source.onended=()=>{source.disconnect();gain.disconnect();};
    source.start(now,offset,remaining);
    this.offset=offset;this.voiceStart=now;this.voice=source;
  }

  stopVoice() {
    if(!this.voice)return;
    this.voice.stop();
    this.voice=null;
  }

  pause() {
    if(!this.playing)return;
    this.offset=this.elapsed();
    this.playing=false;
    this.stopVoice();
  }

  stop() {
    if(this.closed)return;
    this.pause();this.closed=true;
    this.request?.abort();
    if(this.context){
      this.context.onstatechange=null;
      this.context.close().catch(()=>{});
    }
    this.buffer=null;
  }
}

export function prepareStartupAudio() { return new StartupAudio(); }
