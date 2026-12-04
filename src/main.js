import {prepareStartupAudio} from './audio/startup.js';

// The browser title can run without loading Three, the pitch, or any recordings.
const title=document.getElementById('vr-title');
const button=document.getElementById('open-vr');
const status=document.getElementById('vr-status');
let supported=false;
let current=null;
let resolveReady;
export let footballApp=null;
export const ready=new Promise(resolve=>{resolveReady=resolve;});

async function loadGame(attempt){
  if(footballApp)return footballApp;
  const [{FootballApp},{FootballMenuPages},{FootballProgression},{FootballKeeperMeshes},{FootballAudio}]=await Promise.all([
    import('./app.js'),import('./ui/menu-pages.js'),import('./game/progression.js'),
    import('./keeper/meshes.js'),import('./audio.js')
  ]);
  if(current!==attempt)return null;
  const progression=new FootballProgression();
  attempt.startup.prepare(!progression.startupComplete);
  // SFX can finish decoding during the entrance. The keeper needs its meshes to construct the scene.
  void FootballAudio.load();
  // Restore purchased trees before validating the saved deck and Freeroam loadout.
  await Promise.all([FootballKeeperMeshes.load(),progression.recovery]);
  if(current!==attempt)return null;
  const pages=new FootballMenuPages((page,category)=>footballApp.setMenuPage(page,true,category));
  pages.setHighScore(progression.highScore);
  footballApp=new FootballApp(pages,progression);
  resolveReady(footballApp);
  return footballApp;
}

function showTitle(message=''){
  document.documentElement.classList.remove('xr-handoff');
  title.hidden=false;
  button.disabled=!supported;
  status.textContent=message;
}

function finishAttempt(attempt){
  if(current!==attempt)return;
  attempt.startup?.stop();
  current=null;
  showTitle(attempt.message);
}

async function openVR(){
  if(current||!supported)return;
  const attempt={session:null,startup:null,message:''};
  current=attempt;
  document.documentElement.classList.add('xr-handoff');
  button.disabled=true;
  status.textContent='Opening VR…';
  try{
    // Both audio permission and the headset request use this button gesture.
    attempt.startup=prepareStartupAudio();
    const session=await navigator.xr.requestSession('immersive-vr',{
      requiredFeatures:['local-floor'],optionalFeatures:['layers']
    });
    attempt.session=session;
    if(current!==attempt){await session.end();return;}
    session.addEventListener('end',()=>finishAttempt(attempt),{once:true});
    const app=await loadGame(attempt);
    if(current!==attempt)return;
    await app.enterVR(session,attempt.startup);
    if(current===attempt)title.hidden=true;
  }catch(error){
    if(current!==attempt)return;
    const declined=!attempt.session&&error?.name==='NotAllowedError';
    attempt.message=declined?'VR request declined. Try again.':'Could not open VR. Try again.';
    // Restore the button even if a failed layer allocation also rejects end().
    if(attempt.session)try{await attempt.session.end();}catch{}
    finishAttempt(attempt);
    console.warn('VR entry failed',error);
  }
}

async function checkSupport(){
  if(!window.isSecureContext){showTitle('VR requires HTTPS.');return;}
  try{supported=!!(await navigator.xr?.isSessionSupported('immersive-vr'));}catch{supported=false;}
  if(!current)showTitle(supported?'':'VR unavailable.');
}

button.disabled=true;
button.addEventListener('click',openVR);
navigator.xr?.addEventListener?.('devicechange',checkSupport);
window.addEventListener('pagehide',()=>{
  const session=current?.session;
  current?.startup?.stop();
  current=null;
  showTitle();
  session?.end().catch(()=>{});
});
checkSupport();
