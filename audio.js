import { FT } from '../vendor/three.js';
import { footballClamp } from './config.js';
import { loadAsset } from './assets.js';
import { WIND_LOOPS,sampleWindEnvelope } from './audio/wind-envelope.js';

const WIND_TYPES=['normal','heavy'];
const WIND_FADE_SECONDS=.5;
const METAL_PIPE_CHANCE=.10;

function windGainAt(voice,time){
  const mix=footballClamp((time-voice.windFadeStart)/WIND_FADE_SECONDS,0,1);
  return voice.windFrom+(voice.windTo-voice.windFrom)*mix;
}

function retargetWind(voice,level,time){
  voice.windFrom=windGainAt(voice,time);voice.windTo=level;voice.windFadeStart=time;
}

// Decode recordings before play. Frames only adjust already prepared voices.
class FootballAudio {
  static bank=new Map();
  static loading=null;
  static failures=[];
  static load(){
    if(this.loading)return this.loading;
    this.loading=(async()=>{
      try{
        const response=await loadAsset('assets/audio/manifest.json');
        if(!response.ok)throw new Error('Audio manifest: HTTP '+response.status);
        const manifest=await response.json();
        if(manifest.format!=='first-touch-audio-v1'||!Array.isArray(manifest.assets))throw new Error('Invalid audio manifest');
        const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
        let decoder=null;
        if(Offline)try{decoder=new Offline(2,1,48000);}catch{}
        await Promise.all(manifest.assets.map(async definition=>{
          try{
            if(typeof definition.id!=='string'||typeof definition.file!=='string')throw new Error('Invalid audio entry');
            const asset=await loadAsset('assets/audio/'+definition.file);
            if(!asset.ok)throw new Error('HTTP '+asset.status);
            const encoded=await asset.arrayBuffer();
            const entry={definition,buffer:null,encoded};
            this.bank.set(definition.id,entry);
            if(decoder){
              try{const decoded=await decoder.decodeAudioData(encoded.slice(0));this.storeRecording(decoder,entry,decoded);entry.encoded=null;}
              catch(error){console.warn('Audio decode deferred: '+definition.file,error);}
            }
          }catch(error){this.failures.push(definition.file||definition.id);console.warn('Audio file unavailable: '+(definition.file||definition.id),error);}
        }));
      }catch(error){this.failures.push('manifest.json');console.warn('Recorded audio unavailable; impact fallback remains available.',error);}
      return this.bank;
    })();
    return this.loading;
  }
  static onset(buffer){
    const frames=buffer.length,windowSize=Math.max(1,Math.round(buffer.sampleRate*.002));
    const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    const rms=new Float64Array(Math.ceil(frames/windowSize));let peak=0;
    for(let b=0;b<rms.length;b++){
      const begin=b*windowSize,end=Math.min(frames,begin+windowSize);let sum=0;
      for(const data of channels)for(let i=begin;i<end;i++)sum+=data[i]*data[i];
      rms[b]=Math.sqrt(sum/Math.max(1,(end-begin)*channels.length));peak=Math.max(peak,rms[b]);
    }
    if(peak<1e-6)return 0;
    for(let b=0;b<rms.length;b++)if(rms[b]>=peak*.03)return b*windowSize/buffer.sampleRate;
    return 0;
  }
  static prepare(context,source,definition){
    const sampleRate=source.sampleRate,onset=this.onset(source);
    const mono=definition.channels!=='stereo',channels=mono?1:source.numberOfChannels;
    const input=Array.from({length:source.numberOfChannels},(_,i)=>source.getChannelData(i));
    const read=(channel,index)=>{if(!mono)return input[channel][index];let sum=0;for(let c=0;c<input.length;c++)sum+=input[c][index];return sum/input.length;};
    if(definition.loop){
      const loop=definition.loop,shift=onset-(loop.referenceOnset||0);
      const begin=footballClamp(Math.round((loop.start+shift)*sampleRate),0,source.length-2);
      const end=footballClamp(Math.round((loop.end+shift)*sampleRate),begin+2,source.length);
      const count=end-begin,fade=footballClamp(Math.round(loop.crossfade*sampleRate),1,Math.floor(count/3));
      const buffer=context.createBuffer(channels,count-fade,sampleRate),middle=count-2*fade;
      for(let channel=0;channel<channels;channel++){
        const output=buffer.getChannelData(channel);
        if(!mono)output.set(input[channel].subarray(begin+fade,end-fade));
        else for(let i=0;i<middle;i++)output[i]=read(channel,begin+fade+i);
        for(let i=0;i<fade;i++){
          const angle=i/Math.max(1,fade-1)*Math.PI*.5;
          output[middle+i]=read(channel,end-fade+i)*Math.cos(angle)+read(channel,begin+i)*Math.sin(angle);
        }
      }
      return buffer;
    }
    const begin=definition.trimOnset?Math.max(0,Math.floor((onset-.004)*sampleRate)):0;
    const buffer=context.createBuffer(channels,Math.max(1,source.length-begin),sampleRate);
    const attack=Math.max(1,Math.round(.001*sampleRate)),tail=Math.min(buffer.length,Math.round(.006*sampleRate));
    for(let channel=0;channel<channels;channel++){
      const output=buffer.getChannelData(channel);
      for(let i=0;i<output.length;i++){
        const envelope=Math.min(1,i/attack,(output.length-1-i)/Math.max(1,tail-1));
        output[i]=read(channel,begin+i)*Math.max(0,envelope);
      }
    }
    return buffer;
  }
  static storeRecording(context,entry,decoded){
    const full=this.prepare(context,decoded,entry.definition);
    entry.buffer=full;
    if(!entry.definition.tapSeconds)return;
    // An intact fixture makes one knock. Reserve the recorded after-rattle for damage.
    const length=Math.min(full.length,Math.round(full.sampleRate*entry.definition.tapSeconds));
    const tap=context.createBuffer(full.numberOfChannels,length,full.sampleRate);
    const fade=Math.min(length,Math.round(.018*full.sampleRate));
    for(let i=0;i<full.numberOfChannels;i++){
      const output=tap.getChannelData(i);
      output.set(full.getChannelData(i).subarray(0,length));
      for(let j=0;j<fade;j++)output[length-fade+j]*=(fade-1-j)/Math.max(1,fade-1);
    }
    entry.tapBuffer=tap;
  }
  constructor(){
    this.context=null;this.gain=null;this.ceiling=null;this.masterLevel=.55;
    this.paused=true;this.disposed=false;this.voices=new Set();this.maxVoices=12;
    this.timeScale=1;this.timeDetune=0;
    this.wind='normal';this.windActive=false;this.windApplied=null;this.windVoices=new Map();
    this.windVolumeFraction=1;this.silentWindTime=0;this.silentWindPosition=0;
    this.silentWind={normal:{windFrom:0,windTo:WIND_LOOPS.normal.gain,windFadeStart:0},
      heavy:{windFrom:0,windTo:0,windFadeStart:0}};
    this.rolling=null;this.strongVariant=0;this.netVariant=0;this.seed=3729;
    this.forward=new FT.Vector3();this.up=new FT.Vector3();
    this.listenerPosition=new FT.Vector3(NaN,NaN,NaN);this.listenerOrientation=new FT.Quaternion(0,0,0,0);
    this.fallbackKick=null;this.fallbackNet=null;this.scoreClick=null;this.decoding=null;
  }
  async start(){
    if(this.disposed)return false;
    const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return false;
    try{
      if(!this.context){
        this.context=new Audio({latencyHint:'interactive'});
        this.gain=this.context.createGain();this.gain.gain.value=this.paused?0:this.masterLevel;
        this.ceiling=this.context.createWaveShaper();const curve=new Float32Array(1025);
        for(let i=0;i<curve.length;i++){const x=i/(curve.length-1)*2-1,a=Math.abs(x);curve[i]=Math.sign(x)*(a<=.8?a:.8+.18*Math.tanh((a-.8)/.18));}
        this.ceiling.curve=curve;this.ceiling.oversample='2x';this.gain.connect(this.ceiling);this.ceiling.connect(this.context.destination);
        this.makeFallbacks();
        this.reelClick=this.makeReelClick();
        this.statChime=this.makeStatChime();
        this.unlockChime=this.makeUnlockChime();
      }
      // Called in the entry gesture, before any await.
      const resume=this.context.state==='running'?Promise.resolve():this.context.resume();
      await resume;
      await FootballAudio.load();
      if(this.disposed)return false;
      if(!this.decoding)this.decoding=Promise.all([...FootballAudio.bank.values()].map(async entry=>{
        if(entry.buffer||!entry.encoded)return;
        try{const decoded=await this.context.decodeAudioData(entry.encoded.slice(0));if(!this.disposed)FootballAudio.storeRecording(this.context,entry,decoded);}
        catch(error){console.warn('Audio decode unavailable: '+entry.definition.file,error);}
        entry.encoded=null;
      }));
      await this.decoding;
      if(!this.disposed&&!this.scoreClick){
        const metal=FootballAudio.bank.get('goal_frame_hard_01')?.buffer||this.fallbackKick;
        this.scoreClick=this.makeScoreClick(metal);
      }
      return !this.disposed&&this.context.state==='running';
    }catch(error){console.warn('Audio unavailable',error);return false;}
  }
  makeFallbacks(){
    const sampleRate=this.context.sampleRate,count=Math.ceil(sampleRate*.18);
    this.fallbackKick=this.context.createBuffer(1,count,sampleRate);this.fallbackNet=this.context.createBuffer(1,count,sampleRate);
    const kick=this.fallbackKick.getChannelData(0),net=this.fallbackNet.getChannelData(0);let seed=1277,last=0;
    for(let i=0;i<count;i++){
      const t=i/sampleRate;seed=(seed*1664525+1013904223)>>>0;last=last*.64+(seed/4294967296*2-1)*.36;
      const edge=Math.min(1,t/.001,(.18-t)/.006);
      kick[i]=edge*(last*.55*Math.exp(-t*80)+Math.sin(2*Math.PI*(130*t-100*t*t))*.55*Math.exp(-t*55));
      net[i]=edge*last*.65*Math.exp(-t*20);
    }
  }
  makeReelClick(){
    const rate=this.context.sampleRate,buffer=this.context.createBuffer(1,Math.ceil(.021*rate),rate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++){
      const t=i/rate,phase=2*Math.PI*t;
      const edge=Math.min(1,t/.0007,(data.length-1-i)/(.003*rate));
      // A light spring striking a tooth, with a short, damped metal resonance.
      data[i]=edge*(.56*Math.exp(-t*410)*Math.sin(phase*1680)+
        .26*Math.exp(-t*560)*Math.sin(phase*2910)+.18*Math.exp(-t*230)*Math.sin(phase*980));
    }
    return buffer;
  }
  makeStatChime(){
    const rate=this.context.sampleRate,buffer=this.context.createBuffer(1,Math.ceil(rate*.28),rate);
    const data=buffer.getChannelData(0);
    // Two small tuned metal strikes, with the brighter note resolving a fifth above the first.
    for(const [onset,hz,level,decay] of [[0,587.33,.44,.038],[.057,880,.56,.056]]){
      const start=Math.round(onset*rate);
      for(let i=start;i<data.length;i++){
        const t=(i-start)/rate,phase=2*Math.PI*hz*t;
        const edge=Math.min(1,t/.0018,(data.length-1-i)/(.016*rate));
        data[i]+=level*edge*Math.exp(-t/decay)*(Math.sin(phase)+
          Math.exp(-t/.023)*(.22*Math.sin(2.71*phase)+.10*Math.sin(4.07*phase)));
      }
    }
    return buffer;
  }
  makeScoreClick(recording){
    // Roll off the impact thud and keep the short metallic ring of the recorded frame.
    const rate=recording.sampleRate,input=recording.getChannelData(0);
    const start=Math.min(input.length-1,Math.round(rate*.003));
    const length=Math.min(input.length-start,Math.ceil(rate*.128));
    const dry=new Float32Array(length);
    const lowPass=1-Math.exp(-2*Math.PI*1400/rate);
    let body=input[start],peak=0;
    for(let i=0;i<length;i++){
      const t=i/rate,sample=input[start+i];
      body+=lowPass*(sample-body);
      const envelope=Math.min(1,t/.0025,(length-1-i)/(rate*.009))*Math.exp(-t/.059);
      dry[i]=(sample-body)*envelope;
      peak=Math.max(peak,Math.abs(dry[i]));
    }
    if(peak>0)for(let i=0;i<length;i++)dry[i]/=peak;

    // The direct click stays centred. Bake the softer room returns once so
    // they follow the drum's pitch and stop with the same voice on pause.
    const reflections=[
      [.049,.061,.19], [.090,.079,.135], [.126,.142,-.10],
      [.176,.164,.078], [.222,.241,.052], [.285,.271,-.035], [.354,.374,.023]
    ];
    const buffer=this.context.createBuffer(2,length+Math.ceil(rate*.374),rate);
    const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
    left.set(dry);right.set(dry);
    const damp=1-Math.exp(-2*Math.PI*2800/rate);
    const reflected=new Float32Array(length);
    let wall=0;
    for(let i=0;i<length;i++){
      wall+=damp*(dry[i]-wall);
      reflected[i]=wall;
    }
    for(const [leftTime,rightTime,gain] of reflections){
      const l=Math.round(leftTime*rate),r=Math.round(rightTime*rate);
      for(let i=0;i<length;i++){
        const sample=gain*reflected[i];
        left[l+i]+=sample;right[r+i]+=sample;
      }
    }
    return buffer;
  }
  makeUnlockChime(){
    const rate=this.context.sampleRate;
    const buffer=this.context.createBuffer(1,Math.ceil(rate*.69),rate);
    const data=buffer.getChannelData(0);
    // A short rising figure on tuned metal. The last two notes ring together.
    for(const [start,hz,gain,decay] of [[0,523.25,.37,.070],[.083,659.25,.33,.076],
      [.177,783.99,.32,.095],[.305,1174.66,.34,.106]]){
      const offset=Math.round(start*rate);
      for(let i=offset;i<data.length;i++){
        const t=(i-offset)/rate,phase=2*Math.PI*hz*t;
        const edge=Math.min(1,t/.004,(data.length-1-i)/(rate*.022));
        data[i]+=gain*edge*Math.exp(-t/decay)*(Math.sin(phase)+
          .22*Math.exp(-t/.048)*Math.sin(phase*2.76)+.1*Math.exp(-t/.024)*Math.sin(phase*4.12));
      }
    }
    // A small intercom speaker loses its bass, compresses the loudest
    // attacks and rolls off the bell's bright overtones.
    const bass=1-Math.exp(-2*Math.PI*480/rate);
    const treble=1-Math.exp(-2*Math.PI*1220/rate);
    const bias=.12,rest=Math.tanh(bias);
    let low=0,cone=0,output=0;
    for(let i=0;i<data.length;i++){
      low+=bass*(data[i]-low);
      const driven=.46*(Math.tanh(3.5*(data[i]-low)+bias)-rest);
      cone+=treble*(driven-cone);
      output+=treble*(cone-output);
      data[i]=output;
    }
    return buffer;
  }
  available(){return !this.disposed&&!this.paused&&this.context?.state==='running';}
  setTimeScale(scale){
    if(this.disposed||!Number.isFinite(scale))return;
    const next=footballClamp(scale,.25,1);if(next===this.timeScale)return;
    for(const voice of this.windVoices.values()){
      const now=this.context.currentTime;
      voice.windPosition+=(now-voice.windTime)*this.timeScale;voice.windTime=now;
    }
    this.timeScale=next;this.timeDetune=1200*Math.log2(next);
    // Detune compounds with playbackRate, stretching the recording without
    // overwriting its pitch variation or the rolling loop's existing smoothing.
    // The app supplies the eased menu factor; voices keep their playback phase.
    for(const voice of this.voices)if(voice.worldTime)voice.source.detune.value=this.timeDetune;
  }
  windGain(kind){
    const nominal=FootballAudio.bank.get('wind_'+kind)?.definition.gain??WIND_LOOPS[kind].gain;
    if(kind==='normal'||this.windVolumeFraction===1)return nominal;
    const normal=FootballAudio.bank.get('wind_normal')?.definition.gain??WIND_LOOPS.normal.gain;
    const matched=normal*WIND_LOOPS.normal.mean/WIND_LOOPS.heavy.mean;
    return matched+(nominal-matched)*this.windVolumeFraction;
  }
  setWind(kind,fullVolumeFraction=1){
    if(this.disposed||!WIND_TYPES.includes(kind)||!Number.isFinite(fullVolumeFraction))return;
    const fraction=kind==='heavy'?footballClamp(fullVolumeFraction,0,1):1;
    if(this.wind===kind&&this.windVolumeFraction===fraction)return;
    this.wind=kind;this.windVolumeFraction=fraction;this.windApplied=null;
    for(const track of WIND_TYPES)retargetWind(this.silentWind[track],track===kind?this.windGain(track):0,this.silentWindTime);
    if(this.windActive&&this.available())this.updateWind(true);
  }
  fadeWind(voice,level){
    const now=this.context.currentTime;
    // Hold the real point of an interrupted fade, not its previously scheduled
    // destination. Rapid switching reuses both loops without gain jumps.
    retargetWind(voice,level,now);
    voice.gain.gain.cancelScheduledValues(now);voice.gain.gain.setValueAtTime(voice.windFrom,now);
    voice.gain.gain.linearRampToValueAtTime(level,now+WIND_FADE_SECONDS);
  }
  windLoudness(dt=0){
    if(this.disposed||this.paused)return 0;
    const live=this.available()&&this.windVoices.size>0;
    if(!live){
      const elapsed=Number.isFinite(dt)?Math.max(0,dt):0;
      this.silentWindTime+=elapsed;this.silentWindPosition+=elapsed*this.timeScale;
    }
    const now=live?this.context.currentTime:this.silentWindTime;
    let power=0;
    for(const kind of WIND_TYPES){
      const voice=live?this.windVoices.get(kind):this.silentWind[kind];
      if(!voice||voice.stopping)continue;
      const gain=windGainAt(voice,now);
      if(gain<=0)continue;
      const phase=live?(voice.windPosition+(now-voice.windTime)*this.timeScale)/voice.source.buffer.duration
        :this.silentWindPosition/WIND_LOOPS[kind].duration;
      const amplitude=sampleWindEnvelope(kind,phase,gain);
      power+=amplitude*amplitude;
    }
    return Math.min(1,Math.sqrt(power));
  }
  updateWind(active){
    this.windActive=!!active;
    if(!active||!this.available()){
      this.windApplied=null;for(const voice of this.windVoices.values())this.stopVoice(voice,.015);
      return;
    }
    let created=false;
    for(const kind of WIND_TYPES){
      const entry=FootballAudio.bank.get('wind_'+kind);if(!entry?.buffer)continue;
      const previous=this.windVoices.get(kind);
      if(previous&&!previous.finished&&!previous.stopping)continue;
      const voice=this.voice(entry.buffer,0,null,1,true,kind);
      if(voice){voice.windFrom=0;voice.windTo=0;voice.windFadeStart=this.context.currentTime;created=true;}
    }
    if(!created&&this.windApplied===this.wind)return;
    const selected=this.windVoices.has(this.wind)?this.wind:WIND_TYPES.find(kind=>this.windVoices.has(kind));
    for(const [kind,voice]of this.windVoices){
      this.fadeWind(voice,kind===selected?footballClamp(this.windGain(kind),0,1):0);
    }
    this.windApplied=this.wind;
  }
  speed(value){return Number.isFinite(value)?Math.max(0,value):0;}
  variation(){this.seed=(this.seed*1664525+1013904223)>>>0;return .985+this.seed/4294967296*.03;}
  position(panner,position){
    if(!panner||!position)return;
    const x=Number.isFinite(position.x)?position.x:0,y=Number.isFinite(position.y)?position.y:0,z=Number.isFinite(position.z)?position.z:0;
    if(panner.positionX){panner.positionX.value=x;panner.positionY.value=y;panner.positionZ.value=z;}
    else panner.setPosition(x,y,z);
  }
  makePanner(position){
    if(!position)return null;
    const panner=this.context.createPanner();panner.panningModel='HRTF';panner.distanceModel='exponential';
    // Keep sounds within boot reach at their authored level. Beyond that,
    // each doubling of distance takes off about 4 dB.
    panner.refDistance=2;panner.maxDistance=250;panner.rolloffFactor=.68;
    this.position(panner,position);return panner;
  }
  finish(voice){
    if(voice.finished)return;voice.finished=true;this.voices.delete(voice);
    if(this.rolling===voice)this.rolling=null;
    if(voice.wind&&this.windVoices.get(voice.wind)===voice)this.windVoices.delete(voice.wind);
    voice.source.onended=null;voice.source.disconnect();voice.gain.disconnect();voice.panner?.disconnect();
  }
  stopVoice(voice,fade=.015){
    if(!voice||voice.finished)return;
    const now=this.context.currentTime;
    if(fade>0){
      const stopAt=now+fade;
      if(voice.stopping&&voice.stopAt<=stopAt)return;
      voice.stopping=true;voice.stopAt=stopAt;
      voice.gain.gain.cancelScheduledValues(now);voice.gain.gain.setTargetAtTime(0,now,fade/3);
      voice.source.stop(stopAt);
    }else{try{voice.source.stop(now);}catch{}this.finish(voice);}
  }
  voice(buffer,level,position,rate=1,loop=false,wind=null,when,worldTime=true){
    if(!this.available()||!buffer||!(level>=0))return null;
    if(wind){
      const previous=this.windVoices.get(wind);if(previous)this.stopVoice(previous,0);
    }else while(this.voices.size-this.windVoices.size>=this.maxVoices){
      // Continuous ambience has its own two slots; impact bursts cannot evict it.
      for(const candidate of this.voices)if(!candidate.wind){this.stopVoice(candidate,0);break;}
    }
    const context=this.context,source=context.createBufferSource(),gain=context.createGain(),panner=this.makePanner(position);
    source.buffer=buffer;source.playbackRate.value=rate;source.detune.value=worldTime?this.timeDetune:0;source.loop=loop;
    gain.gain.value=level;source.connect(gain);if(panner){gain.connect(panner);panner.connect(this.gain);}else gain.connect(this.gain);
    const voice={source,gain,panner,loop,wind,worldTime,stopping:false,finished:false};this.voices.add(voice);
    if(wind)this.windVoices.set(wind,voice);
    source.onended=()=>this.finish(voice);
    const start=Number.isFinite(when)?Math.max(context.currentTime,when):context.currentTime;
    if(wind){voice.windPosition=0;voice.windTime=start;}
    source.start(start);return voice;
  }
  play(id,level,position,rate=1,worldTime=true){
    const entry=FootballAudio.bank.get(id);
    if(!entry?.buffer)return false;
    return !!this.voice(entry.buffer,level*footballClamp(entry.definition.gain??1,0,4),position,rate,false,null,undefined,worldTime);
  }
  kick(value=5,position,pitchRate=1){
    if(!this.available())return false;const speed=this.speed(value);if(speed<.05)return false;
    const id=speed<1.5?'ball_touch_soft_01':speed<5?'ball_kick_medium_01':speed<14?('ball_kick_strong_0'+(1+(this.strongVariant++%2))):'ball_kick_hard_01';
    // Feather contacts rise smoothly from silence; firm strikes keep their level.
    const soft=footballClamp(speed/1.5,0,1);
    const level=footballClamp(.16+.035*speed,.16,1.1)*(soft*soft*(3-2*soft));
    return this.play(id,level,position,pitchRate*this.variation())||!!this.voice(this.fallbackKick,level*.7,position,pitchRate);
  }
  keeperKick(value=5,position){
    const speed=this.speed(value),strength=footballClamp((speed-3)/12,0,1);
    const semitones=3-7*strength;
    return this.kick(speed,position,2**(semitones/12));
  }
  frame(value,position){
    if(!this.available())return false;const speed=this.speed(value);if(speed<.1)return false;
    const level=footballClamp(.2+speed*.035,.2,1);
    return this.play(speed<6?'goal_frame_soft_01':'goal_frame_hard_01',level,position,this.variation())||!!this.voice(this.fallbackKick,level*.5,position);
  }
  seatImpact(material,stage,value,position,secondary=false){
    if(!this.available())return false;
    const speed=this.speed(value);
    if(speed<.45)return false;
    const level=footballClamp(.11+.016*speed,.12,.66)*(secondary?.48:1);
    const rate=this.variation();
    const tap=stage==='tap'||secondary;
    if(material==='metal')return this.metalImpact(speed,level,!tap,position,rate,!secondary);
    if(material!=='wood'&&material!=='plastic')return false;
    const entry=FootballAudio.bank.get(material+'_impact');
    if(!entry?.buffer)return false;
    const buffer=tap?entry.tapBuffer||entry.buffer:entry.buffer;
    const pitch=tap?1.04:stage==='crack'?.98:.90;
    return !!this.voice(buffer,level*entry.definition.gain,position,rate*pitch);
  }
  sceneryImpact(material,value,position){
    if(!this.available()||value<1.4)return false;
    if(material==='stand-metal')return this.seatImpact('metal','tap',value,position);
    if(material==='wood'||material==='plastic')return this.seatImpact(material,'tap',value,position);
    const level=footballClamp(.07+value*.017,.09,.55);
    if(material==='wire')return this.play('goal_net_01',level,position,.73*this.variation());
    if(material==='metal')return this.play('goal_frame_soft_01',level,position,.86*this.variation());
    if(material==='foliage')return this.voice(this.fallbackNet,level*.46,position,.72);
    const rate=(material==='stone'?1.04:.75)*this.variation();
    return this.play('ball_touch_soft_01',level,position,rate)||this.voice(this.fallbackKick,level*.65,position,rate);
  }
  fixtureImpact(fixture,material,stage,value,position){
    if(fixture!=='mesh'&&fixture!=='lamp')return this.seatImpact(material,stage,value,position);
    if(!this.available())return false;
    const speed=this.speed(value);
    if(speed<.45)return false;
    const level=footballClamp(.07+speed*.014,.08,.56),rate=this.variation();
    const released=stage==='break'||stage==='detach';
    if(fixture==='mesh'){
      // The short net recording supplies the wire rattle. A pulled fastening
      // also rings against the frame, at a lower level than a direct rail hit.
      const rattle=this.play('goal_net_01',level*.58,position,rate*(released?.84:1.04));
      if(released)return this.play('goal_frame_soft_01',level*.32,position,rate*1.22)||rattle;
      return rattle||!!this.voice(this.fallbackNet,level*.46,position,rate);
    }
    return this.play(stage==='tap'?'goal_frame_soft_01':'goal_frame_hard_01',
      level*(stage==='tap'?.64:.80),position,rate*(released?.90:1.32))||!!this.voice(this.fallbackKick,level*.45,position,rate);
  }
  obstacleImpact(material,action,value,position){
    if(!this.available())return false;
    const speed=this.speed(value);
    if(speed<.45)return false;
    const level=footballClamp(.11+.027*speed,.12,.87);
    const rate=this.variation();
    if(material==='cardboard'){
      const torn=action==='tear'||action==='break';
      return this.play(torn?'cardboard_tear':'cardboard_thump',level,position,rate)||
        !!this.voice(torn?this.fallbackNet:this.fallbackKick,level*.48,position,rate);
    }
    const dented=action==='bend'||action==='break';
    return this.metalImpact(speed,level,dented,position,rate,material==='metal');
  }
  metalImpact(speed,level,dented,position,rate,allowPipe){
    if(allowPipe&&Math.random()<METAL_PIPE_CHANCE&&this.play('metal_pipe_falling',level*1.1,position,rate))return true;
    const sample=dented||speed>13?'goal_frame_hard_01':'goal_frame_soft_01';
    return this.play(sample,level*.82,position,rate*(dented?.77:1.13))||
      !!this.voice(this.fallbackKick,level*.5,position,rate);
  }
  save(value,position,surface){
    if(!this.available())return false;const speed=this.speed(value);if(speed<.1)return false;
    const level=footballClamp(.2+speed*.035,.2,.95)*(surface==='glove' ? .85 : 1);
    return this.play('keeper_hit_01',level,position,this.variation())||!!this.voice(this.fallbackKick,level*.6,position);
  }
  net(value=1,position,footId){
    if(!this.available())return false;const speed=this.speed(value);if(speed<.1)return false;
    const id='goal_net_0'+(1+(this.netVariant++%3)),level=footballClamp(.15+speed*.018,.15,.72)*(footId!=null ? .55 : 1);
    return this.play(id,level,position,this.variation())||!!this.voice(this.fallbackNet,level,position);
  }
  whistle(worldTime=true){return this.available()&&this.play('whistle_start_01',.65,null,1,worldTime);}
  treeUnlock(){return !!this.voice(this.unlockChime,.69,null);}
  rewardReveal(){
    const cue=FootballAudio.bank.get('reward_shimmer');
    return !!(cue?.buffer&&this.voice(cue.buffer,cue.definition.gain,null,1,false,null,undefined,false));
  }
  reelTick(){
    // The reel moves in menu time even while the world and its sound slow down.
    return !!this.voice(this.reelClick,.085,null,this.variation()/this.timeScale);
  }
  statUpgrade(){return !!this.voice(this.statChime,.42,null,1,false,null,undefined,false);}
  recapTick(step,total,when){return this.scoreTick(step,total,when,false);}
  scoreTick(step,total,when,worldTime=true){
    if(!this.available()||!Number.isSafeInteger(step)||!Number.isSafeInteger(total)||step<1||step>total)return false;
    const semitones=9*(step-1)/Math.max(4,total-1);
    return !!this.voice(this.scoreClick,.22,null,1.55*2**(semitones/12),false,null,when,worldTime);
  }
  updateListener(controls){
    if(!controls?.headWorld||!controls.viewOrientation)return;
    const listener=this.context.listener;
    // Web Audio keeps the last value. Walking and turning can change these
    // independently, so only send the part of the pose that actually moved.
    if(!this.listenerPosition.equals(controls.headWorld)){
      const p=this.listenerPosition.copy(controls.headWorld);
      if(listener.positionX){listener.positionX.value=p.x;listener.positionY.value=p.y;listener.positionZ.value=p.z;}
      else listener.setPosition(p.x,p.y,p.z);
    }
    if(!this.listenerOrientation.equals(controls.viewOrientation)){
      const q=this.listenerOrientation.copy(controls.viewOrientation);
      const f=this.forward.set(0,0,-1).applyQuaternion(q),u=this.up.set(0,1,0).applyQuaternion(q);
      if(listener.forwardX){
        listener.forwardX.value=f.x;listener.forwardY.value=f.y;listener.forwardZ.value=f.z;
        listener.upX.value=u.x;listener.upY.value=u.y;listener.upZ.value=u.z;
      }else listener.setOrientation(f.x,f.y,f.z,u.x,u.y,u.z);
    }
  }
  update(ball,controls,active,dt,ambientActive=active){
    if(!this.context||this.disposed)return;
    this.updateListener(controls);
    this.updateWind(ambientActive&&this.available());
    if(!active||!this.available()||!ball){this.resetBall();return;}
    const speed=Math.hypot(ball.velocity.x,ball.velocity.z),grounded=ball.position.y<=ball.radius+.018&&Math.abs(ball.velocity.y)<.25;
    if(!Number.isFinite(speed)||!grounded||speed<(this.rolling ? .1 : .18)){this.resetBall();return;}
    const entry=FootballAudio.bank.get('ball_roll_grass_loop');if(!entry?.buffer)return;
    if(!this.rolling)this.rolling=this.voice(entry.buffer,0,ball.position,1,true);
    const voice=this.rolling;if(!voice)return;
    this.position(voice.panner,ball.position);
    // Rolling is close-range texture, approximately 24 dB below the previous mix.
    const level=(.025+.155*Math.sqrt(Math.min(speed,12)/12))*.06*footballClamp(entry.definition.gain??1,0,4);
    const rate=.8+.35*Math.min(speed/8,1),now=this.context.currentTime;
    voice.gain.gain.setTargetAtTime(level,now,.035);voice.source.playbackRate.setTargetAtTime(rate,now,.06);
  }
  resetBall(){if(this.rolling){const voice=this.rolling;this.rolling=null;this.stopVoice(voice,.08);}}
  pause(paused){
    this.paused=!!paused;
    if(this.paused){
      this.silentWindTime=0;this.silentWindPosition=0;
      for(const kind of WIND_TYPES){
        const voice=this.silentWind[kind];
        voice.windFrom=0;voice.windTo=kind===this.wind?this.windGain(kind):0;voice.windFadeStart=0;
      }
    }
    if(!this.context)return;
    if(this.paused){this.windActive=false;this.windApplied=null;this.resetBall();for(const voice of this.voices)this.stopVoice(voice,.015);}
    this.gain.gain.setTargetAtTime(this.paused?0:this.masterLevel,this.context.currentTime,.02);
    if(!this.paused&&this.context.state==='suspended')this.context.resume().catch(()=>{});
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.rolling=null;this.windActive=false;this.windApplied=null;
    for(const voice of this.voices)this.stopVoice(voice,0);
    this.gain?.disconnect();this.ceiling?.disconnect();this.context?.close().catch(()=>{});
  }
}

export { FootballAudio };
