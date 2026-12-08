import {SOUNDTRACK_TRACKS} from '../music/soundtrack.js';
import {PRACTICE_OBSTACLE_LIMIT} from '../game/training-ground.js';
import {CareerMenu} from './career-menu.js';

const PRACTICE_OBSTACLES=Object.freeze([
  {kind:'cardboard',name:'Cardboard player'},
  {kind:'metal',name:'Yellow steel mannequin'},
  {kind:'hurdle',name:'Low hurdle'}
]);
function obstacleCountLabel(count){return count+' / '+PRACTICE_OBSTACLE_LIMIT;}
function obstacleStatus(message,full){return message||(full?'Clear obstacles to make room.':'');}

// Launcher pages are available before the graphics and sound finish loading.
const PROGRESS_ACTIONS=Object.freeze({
  'unlock-all':{
    question:'Unlock all skill trees and songs?',confirm:'Unlock trees and music',done:'All skill trees and songs unlocked.',
    lines:['Rare abilities unlock at high scores of 25, 50 and 75.','Your current deck stays selected.']
  },
  'reset-progress':{
    question:'Reset your progress?',confirm:'Reset progress',done:'Progress reset.',
    lines:['Clear your score, goal balance, stat upgrades and unlocks.','Restore the starter deck and clear practice and music progress.','Any active 3 Touch run will restart.']
  }
});

class FootballMenuPages {
  constructor(navigate) {
    this.launcher=document.querySelector('#launcher');
    this.sections={
      main:document.querySelector('#menu-main'),
      settings:document.querySelector('#settings-page'),
      credits:document.querySelector('#credits-page'),
      abilities:document.querySelector('#abilities-page'),
      obstacles:document.querySelector('#obstacles-page'),
      soundtrack:document.querySelector('#soundtrack-page'),
      progression:document.querySelector('#progression-page'),
      recap:document.querySelector('#recap-page')
    };
    this.settingsButton=document.querySelector('#settings');
    this.career=new CareerMenu((outId,inId)=>this.onDeckSwap?.(outId,inId),key=>this.onStatBuy?.(key),ids=>this.onCareerSeen?.(ids),()=>this.onTreeBuy?.());
    this.careerCanvas=document.querySelector('#career-body');
    this.careerOpener=document.querySelector('#career-open');
    this.careerOpener.addEventListener('click',()=>navigate('progression'));
    this.selectCareer=id=>{
      if(id==='progression-back'){navigate('main');return;}
      const pending=this.career.select(id);
      this.career.renderDOM(this.careerCanvas,this.selectCareer);
      pending?.then(()=>{if(this.page==='progression')this.career.renderDOM(this.careerCanvas,this.selectCareer);});
    };
    this.creditsButton=document.querySelector('#credits');
    this.abilitiesButton=document.querySelector('#abilities');
    this.calibrateButton=document.querySelector('#calibrate');
    this.calibrateButton.addEventListener('click',()=>{
      if(this.page==='settings'&&this.category==='gameplay'&&!this.calibrateButton.disabled)this.onCalibrate?.();
    });
    this.spectatorRow=document.querySelector('#spectator-row');
    this.spectatorButton=document.querySelector('#toggle-spectator');
    this.spectatorButton.addEventListener('click',()=>{
      if(this.page==='settings'&&this.category==='gameplay'&&!this.spectatorButton.disabled)this.onToggleSpectator?.();
    });
    this.obstaclesButton=document.querySelector('#obstacles');
    this.obstaclesTitle=document.querySelector('#obstacles-title');
    this.obstacleCount=document.querySelector('#obstacle-count');
    this.obstacleStatus=document.querySelector('#obstacle-status');
    this.clearObstaclesButton=document.querySelector('#obstacles-clear');
    const obstacleList=document.querySelector('#obstacle-options');
    this.obstacleChoices=PRACTICE_OBSTACLES.map(({kind,name})=>{
      const button=document.createElement('button');
      button.id='spawn-'+kind;button.type='button';button.className='secondary';
      button.textContent=name;button.setAttribute('aria-label','Place '+name);
      button.addEventListener('click',()=>{if(this.page==='obstacles'&&!button.disabled)this.onSpawnObstacle?.(kind);});
      obstacleList.append(button);return button;
    });
    this.clearObstaclesButton.addEventListener('click',()=>{
      if(this.page==='obstacles'&&!this.clearObstaclesButton.disabled)this.onClearObstacles?.();
    });
    this.setObstacleAccess(false);
    this.setObstacleState(0);
    this.soundtrackButton=document.querySelector('#soundtrack');
    this.soundtrackCount=document.querySelector('#soundtrack-count');
    this.soundtrackHelp=document.querySelector('#soundtrack-help');
    this.soundtrackTitle=document.querySelector('#soundtrack-title');
    this.autoplayButton=document.querySelector('#soundtrack-autoplay');
    this.autoplayState=document.querySelector('#autoplay-state');
    this.autoplayButton.addEventListener('click',()=>{if(!this.autoplayButton.disabled)this.onToggleAutoplay?.();});
    this.musicVolume=document.querySelector('#music-volume');
    const trackList=document.querySelector('#soundtrack-tracks');
    this.trackButtons=SOUNDTRACK_TRACKS.map(track=>{
      const item=document.createElement('li'),button=document.createElement('button');
      const name=document.createElement('span'),action=document.createElement('span');
      button.type='button';button.className='soundtrack-track';
      button.addEventListener('click',()=>{if(!button.disabled)this.onPreviewTrack?.(track.id);});
      button.append(name,action);item.append(button);trackList.append(item);
      return {button,name,action};
    });
    this.setTrackLibrary(new Set(),'');
    this.tabs=[...document.querySelectorAll('[data-settings-category]')];
    this.category='graphics';
    this.creditsTitle=document.querySelector('#credits-title');
    this.abilitiesTitle=document.querySelector('#abilities-title');
    this.highScores=this.launcher.querySelectorAll('[data-high-score]');
    this.page='main';
    this.progressButtons=[...document.querySelectorAll('#other-options .progress-actions button')];
    this.otherOptions=document.querySelector('#other-options');
    this.progressPrompt=document.querySelector('#progress-prompt');
    this.progressTitle=document.querySelector('#progress-title');
    this.progressDescription=document.querySelector('#progress-description');
    this.progressCancel=document.querySelector('#progress-cancel');
    this.progressConfirm=document.querySelector('#progress-confirm');
    this.progressStatus=document.querySelector('#progress-status');
    this.nowPlaying=document.querySelector('#now-playing');
    this.pendingProgress=null;this.progressHandler=null;
    for(const button of this.progressButtons)button.addEventListener('click',()=>this.openProgressPrompt(button.id));
    this.progressCancel.addEventListener('click',()=>this.closeProgressPrompt(true));
    this.progressConfirm.addEventListener('click',()=>{
      const action=this.pendingProgress;
      if(!action||!this.progressHandler||this.page!=='settings'||this.category!=='other')return;
      this.closeProgressPrompt(true);
      this.progressHandler(action);
      if(this.page==='settings'&&this.category==='other')this.progressStatus.textContent=PROGRESS_ACTIONS[action].done;
    });

    this.settingsButton.addEventListener('click',()=>navigate('settings'));
    this.creditsButton.addEventListener('click',()=>navigate('credits'));
    this.abilitiesButton.addEventListener('click',()=>navigate('abilities'));
    this.obstaclesButton.addEventListener('click',()=>{if(!this.obstaclesButton.disabled)navigate('obstacles');});
    document.querySelector('#obstacles-back').addEventListener('click',()=>navigate('settings','gameplay'));
    this.soundtrackButton.addEventListener('click',()=>navigate('soundtrack'));
    document.querySelector('#soundtrack-back').addEventListener('click',()=>navigate('settings','audio'));
    document.querySelector('#settings-back').addEventListener('click',()=>navigate('main'));
    document.querySelector('#credits-back').addEventListener('click',()=>navigate('settings'));
    document.querySelector('#abilities-back').addEventListener('click',()=>navigate('settings'));
    this.tabs.forEach((tab,index)=>{
      tab.addEventListener('click',()=>navigate('settings',tab.dataset.settingsCategory));
      tab.addEventListener('keydown',event=>{
        const count=this.tabs.length;
        const next={ArrowLeft:(index+count-1)%count,ArrowRight:(index+1)%count,Home:0,End:count-1}[event.key];
        if(next===undefined)return;
        event.preventDefault();
        event.stopPropagation();
        navigate('settings',this.tabs[next].dataset.settingsCategory);
      });
    });
    this.settingsButton.disabled=false;
  }

  setHighScore(score) {
    for(const element of this.highScores)element.textContent=String(score);
  }

  bindRunRecap(recap,select) {
    this.recap=recap;recap.bindDOM(this.sections.recap,select);
  }

  setCareer(snapshot) {
    this.career.setData(snapshot);
    this.careerOpener.classList.toggle('has-unlock',snapshot.unseenIds.length>0);
    this.careerOpener.querySelector('.unlock-mark').hidden=!snapshot.unseenIds.length;
    this.careerOpener.querySelector('.career-bank').textContent=snapshot.balance+' goals';
    if(this.page==='progression')this.career.renderDOM(this.careerCanvas,this.selectCareer);
  }

  setCalibrationAccess(enabled) {
    this.calibrateButton.hidden=this.calibrateButton.disabled=!enabled;
  }

  setSpectatorState(available,enabled) {
    this.spectatorRow.hidden=this.spectatorButton.disabled=!available;
    this.spectatorButton.setAttribute('aria-checked',String(enabled));
    this.spectatorButton.textContent=enabled?'On':'Off';
  }

  setObstacleAccess(enabled) {
    this.obstaclesButton.hidden=this.obstaclesButton.disabled=!enabled;
    if(!enabled&&this.page==='obstacles')this.setPage('settings',false,'gameplay');
  }

  setObstacleState(count,message='',full=false) {
    const label=obstacleCountLabel(count),status=obstacleStatus(message,full);
    if(this.obstacleCount.textContent!==label)this.obstacleCount.textContent=label;
    if(this.obstacleStatus.textContent!==status)this.obstacleStatus.textContent=status;
    this.clearObstaclesButton.disabled=count===0;
    for(const button of this.obstacleChoices)button.disabled=full;
  }

  setNowPlaying(title) {
    const text=trackCredit(title);
    if(this.nowPlaying.textContent===text)return;
    this.nowPlaying.textContent=text;this.nowPlaying.hidden=!text;
  }

  setTrackLibrary(availableTracks,previewTrack,autoplay=false) {
    this.availableTrackCount=availableTracks.size;
    this.autoplay=autoplay;
    this.autoplayButton.disabled=!this.availableTrackCount;
    this.autoplayButton.setAttribute('aria-pressed',String(autoplay));
    this.autoplayState.textContent=autoplay?'On':'Off';
    SOUNDTRACK_TRACKS.forEach((track,i)=>{
      const unlocked=availableTracks.has(track.id),selected=unlocked&&track.id===previewTrack;
      const {button,name,action}=this.trackButtons[i];
      button.disabled=!unlocked;
      name.textContent=unlocked?track.name:'Locked';
      action.textContent=unlocked?(selected?'Stop':'Play'):'';
      if(unlocked){
        button.setAttribute('aria-label',action.textContent+' '+track.name);
        button.setAttribute('aria-pressed',String(selected));
      }else{
        button.removeAttribute('aria-pressed');button.removeAttribute('aria-label');
      }
    });
    this.soundtrackCount.textContent=this.availableTrackCount+' / '+SOUNDTRACK_TRACKS.length+' unlocked';
    this.soundtrackHelp.textContent=trackHelp(this.musicVolume.valueAsNumber,this.availableTrackCount,autoplay);
  }

  set onProgressAction(handler) {
    this.progressHandler=handler;
    for(const button of this.progressButtons)button.disabled=!handler;
  }

  openProgressPrompt(action) {
    if(!this.progressHandler||this.page!=='settings'||this.category!=='other')return;
    const info=PROGRESS_ACTIONS[action];
    this.pendingProgress=action;this.progressStatus.textContent='';
    this.progressTitle.textContent=info.question;
    this.progressDescription.textContent=info.lines.join(' ');
    this.progressConfirm.textContent=info.confirm;
    this.progressPrompt.dataset.action=action;
    this.otherOptions.hidden=true;this.progressPrompt.hidden=false;
    this.progressCancel.focus();
  }

  closeProgressPrompt(focus=false) {
    const action=this.pendingProgress;
    this.pendingProgress=null;this.progressPrompt.hidden=true;this.otherOptions.hidden=false;
    if(focus&&action)document.getElementById(action).focus();
  }

  setPage(page,focus=true,category) {
    if(!Object.hasOwn(this.sections,page)||(page==='obstacles'&&this.obstaclesButton.disabled))return;
    const previous=this.page,lastCategory=this.category;
    if(page==='settings'){
      this.category=category??({credits:'other',abilities:'gameplay',obstacles:'gameplay',soundtrack:'audio',main:'graphics'}[previous]??this.category);
      for(const tab of this.tabs){
        const active=tab.dataset.settingsCategory===this.category;
        tab.setAttribute('aria-selected',String(active));
        tab.tabIndex=active?0:-1;
        const panel=document.getElementById(tab.getAttribute('aria-controls'));
        panel.hidden=!active;
        if(active&&(previous==='main'||this.category!==lastCategory))panel.scrollTop=0;
      }
    }
    if(page!==previous||this.category!==lastCategory){
      this.closeProgressPrompt();this.progressStatus.textContent='';
    }
    this.page=page;
    if(page==='progression'&&previous!==page){
      this.career.open();this.career.renderDOM(this.careerCanvas,this.selectCareer);
    }
    for(const [name,section] of Object.entries(this.sections))section.hidden=name!==page;
    if(page==='recap')this.recap?.renderDOM();
    this.settingsButton.setAttribute('aria-expanded',String(page==='settings'));
    this.careerOpener.setAttribute('aria-expanded',String(page==='progression'));
    this.creditsButton.setAttribute('aria-expanded',String(page==='credits'));
    this.abilitiesButton.setAttribute('aria-expanded',String(page==='abilities'));
    this.obstaclesButton.setAttribute('aria-expanded',String(page==='obstacles'));
    this.soundtrackButton.setAttribute('aria-expanded',String(page==='soundtrack'));
    if(page==='soundtrack')this.soundtrackHelp.textContent=trackHelp(this.musicVolume.valueAsNumber,this.availableTrackCount,this.autoplay);
    this.launcher.dataset.page=page;

    if(focus&&!this.launcher.hidden){
      const activeTab=this.tabs.find(tab=>tab.dataset.settingsCategory===this.category);
      const settingsFocus={credits:this.creditsButton,abilities:this.abilitiesButton,obstacles:this.obstaclesButton,soundtrack:this.soundtrackButton}[previous]??activeTab;
      const target={recap:this.sections.recap.querySelector('h2'),main:previous==='progression'?this.careerOpener:this.settingsButton,progression:this.careerCanvas.querySelector('button'),settings:settingsFocus,credits:this.creditsTitle,abilities:this.abilitiesTitle,obstacles:this.obstaclesTitle,soundtrack:this.soundtrackTitle};
      target[page].focus();
    }
  }

  get backPage() {return ['credits','abilities','obstacles','soundtrack'].includes(this.page)?'settings':'main';}
}

function trackCredit(title){return title?'Now playing '+title+' by Devious Fellow':'';}
function trackHelp(volume,availableCount,autoplay=false){
  if(volume===0)return 'Music is muted. Raise the volume in Audio to listen.';
  if(autoplay)return availableCount===1?'Repeating your unlocked track.':'Shuffling your unlocked tracks.';
  return availableCount===SOUNDTRACK_TRACKS.length?'Select a track to listen.':'Hear tracks in Three Touch to unlock them here.';
}

export { FootballMenuPages, PROGRESS_ACTIONS, PRACTICE_OBSTACLES, obstacleCountLabel, obstacleStatus, trackCredit, trackHelp };
