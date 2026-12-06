import { FT } from '../../vendor/three.js';
import { createInterfaceMaterial } from '../render/optics.js';
import { UI, panel, heading, label, creditLine } from './theme.js';
import {menuGraphics} from './menu-art.js';

const WIDTH=960, HEIGHT=660, LEFT=52, TOP=116, ROLL_WIDTH=856, ROLL_HEIGHT=424;
const METRES_PER_PIXEL=1.38/WIDTH;

function canvas(width,height){
  const image=document.createElement('canvas');
  image.width=width;image.height=height;
  return image;
}

function texture(image){
  const map=new FT.CanvasTexture(image);
  map.colorSpace=FT.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=FT.LinearFilter;
  return map;
}

function creditSheet(credits){
  const sheet=canvas(ROLL_WIDTH,1),c=sheet.getContext('2d'),lines=[];
  let y=111;
  function write(value,size,color,weight=600){
    lines.push({value,size,color,weight,y});y+=size*1.35;
  }
  function description(value){
    c.font='500 27px Arial, "Liberation Sans", sans-serif';
    let line='';
    for(const word of value.split(/\s+/)){
      const next=line?line+' '+word:word;
      if(line&&c.measureText(next).width>ROLL_WIDTH-136){write(line,27,UI.muted,500);line=word;}
      else line=next;
    }
    if(line)write(line,27,UI.muted,500);
  }
  function role(value,color=UI.mint){y+=58;write(value,22,color,700);y+=5;}
  function person(element){
    const name=element.querySelector('strong').textContent;
    write(name,44,UI.white,700);
    description(element.textContent.slice(name.length).replace(/^[\s,—]+/,''));
  }
  write('3 Touch complete',30,UI.mint,600);
  y+=15;
  write('100 goals',68,UI.white,900);
  y+=58;
  for(const entry of credits.querySelectorAll('.credits-attribution [data-credit]:not([data-credit="effects"])')){
    lines.push({contributor:true,value:entry.textContent,y});
    y+=45;
  }
  role('Sound effects');
  description(credits.querySelector('[data-credit="effects"]').textContent);
  role(credits.querySelector('h3').textContent.replace(/:$/,''),UI.creditBlue);
  for(const entry of credits.querySelectorAll('li')){person(entry);y+=34;}
  y+=60;write('Thank you for playing',45,UI.white,700);
  const last=lines[lines.length-1];
  sheet.height=Math.ceil(last.y+ROLL_HEIGHT*.52);
  for(const line of lines){
    if(line.contributor)creditLine(c,line.value,ROLL_WIDTH/2,line.y,26,true);
    else label(c,line.value,ROLL_WIDTH/2,line.y,line.size,line.color,'center',line.weight);
  }
  return sheet;
}

// Only the mapped window moves in VR. The credit lettering is uploaded once,
// so the headset can scroll it at its display rate without repainting a texture.
class FootballCreditsRoll{
  constructor(scene,onFinish){
    this.scene=scene;this.onFinish=onFinish;this.mesh=null;this.active=false;
    this.overlay=document.querySelector('#ending-credits');
    this.screen=document.querySelector('#ending-canvas');
    this.continueButton=document.querySelector('#ending-continue');
    this.onClick=()=>this.finish();
    this.onKey=event=>{
      if(!this.active||!this.desktop||!['Escape','Enter',' '].includes(event.key))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(!event.repeat)this.finish();
    };
    this.continueButton.addEventListener('click',this.onClick);
  }
  prepare(){
    if(this.mesh){
      if(this.plateVersion!==menuGraphics.revision){
        this.paintPlate();this.mesh.material.map.needsUpdate=true;
      }
      return;
    }
    const credits=document.querySelector('#credits-page');
    this.sheet=creditSheet(credits);
    document.querySelector('#ending-transcript').textContent=[
      credits.querySelector('.credits-attribution').textContent,
      credits.querySelector('h3').textContent,
      ...Array.from(credits.querySelectorAll('li'),item=>item.textContent)
    ].join(' ');
    this.plate=canvas(WIDTH,HEIGHT);
    this.vrPlate=canvas(WIDTH,HEIGHT);
    this.paintPlate();
    const base=texture(this.vrPlate);
    this.mesh=new FT.Mesh(new FT.PlaneGeometry(WIDTH*METRES_PER_PIXEL,HEIGHT*METRES_PER_PIXEL),
      createInterfaceMaterial({map:base,toneMapped:false}));
    this.mesh.frustumCulled=false;this.mesh.renderOrder=180;this.mesh.visible=false;
    this.scene.add(this.mesh);

    this.map=texture(this.sheet);
    this.map.repeat.y=ROLL_HEIGHT/this.sheet.height;
    const mask=canvas(2,128),maskCtx=mask.getContext('2d');
    const fade=maskCtx.createLinearGradient(0,0,0,128);
    fade.addColorStop(0,'black');fade.addColorStop(.075,'white');
    fade.addColorStop(.925,'white');fade.addColorStop(1,'black');
    maskCtx.fillStyle=fade;maskCtx.fillRect(0,0,2,128);
    const alpha=new FT.CanvasTexture(mask);
    alpha.minFilter=FT.LinearFilter;alpha.generateMipmaps=false;
    const text=new FT.Mesh(new FT.PlaneGeometry(ROLL_WIDTH*METRES_PER_PIXEL,ROLL_HEIGHT*METRES_PER_PIXEL),
      createInterfaceMaterial({map:this.map,alphaMap:alpha,toneMapped:false}));
    text.position.y=(HEIGHT/2-TOP-ROLL_HEIGHT/2)*METRES_PER_PIXEL;
    text.renderOrder=this.mesh.renderOrder+1;text.frustumCulled=false;this.mesh.add(text);
    this.band=canvas(ROLL_WIDTH,ROLL_HEIGHT);
    const ctx=this.band.getContext('2d');
    this.bandMask=ctx.createLinearGradient(0,0,0,ROLL_HEIGHT);
    this.bandMask.addColorStop(0,'transparent');this.bandMask.addColorStop(.075,'black');
    this.bandMask.addColorStop(.925,'black');this.bandMask.addColorStop(1,'transparent');
  }
  paintPlate(){
    const c=this.plate.getContext('2d');
    panel(c,WIDTH,HEIGHT);heading(c,'Credits',48,55,49);
    c.fillStyle=UI.line;c.fillRect(48,100,864,1);c.fillRect(48,562,864,1);
    const vr=this.vrPlate.getContext('2d');
    vr.clearRect(0,0,WIDTH,HEIGHT);vr.drawImage(this.plate,0,0);
    label(vr,'Trigger to continue',480,608,23,UI.muted,'center',500);
    this.plateVersion=menuGraphics.revision;
  }
  start(controls,durationSeconds=43.159){
    this.stop();this.prepare();
    this.duration=durationSeconds>0&&Number.isFinite(durationSeconds)?durationSeconds:43.159;
    this.elapsed=0;this.inputAge=0;this.active=true;this.desktop=controls.desktop;this.armed=false;
    this.mesh.visible=!this.desktop;this.overlay.hidden=!this.desktop;
    if(this.desktop){
      window.addEventListener('keydown',this.onKey,true);
      this.continueButton.focus({preventScroll:true});
    }else{
      controls.refreshHead();
      this.mesh.position.copy(controls.headWorld).addScaledVector(controls.forward,1.76);
      this.mesh.position.y=controls.headWorld.y-.045;
      this.mesh.rotation.set(0,Math.atan2(-controls.forward.x,-controls.forward.z),0);
      this.mesh.updateMatrixWorld(true);
    }
    this.draw();
  }
  draw(){
    const hold=Math.min(2,this.duration*.08);
    const progress=Math.max(0,Math.min(1,(this.elapsed-hold)/(this.duration-2*hold)));
    const offset=progress*(this.sheet.height-ROLL_HEIGHT);
    this.map.offset.y=1-(offset+ROLL_HEIGHT)/this.sheet.height;
    if(!this.desktop)return;
    const ctx=this.band.getContext('2d');
    ctx.clearRect(0,0,ROLL_WIDTH,ROLL_HEIGHT);
    ctx.drawImage(this.sheet,0,offset,ROLL_WIDTH,ROLL_HEIGHT,0,0,ROLL_WIDTH,ROLL_HEIGHT);
    ctx.globalCompositeOperation='destination-in';ctx.fillStyle=this.bandMask;ctx.fillRect(0,0,ROLL_WIDTH,ROLL_HEIGHT);
    ctx.globalCompositeOperation='source-over';
    const c=this.screen.getContext('2d');
    c.clearRect(0,0,WIDTH,HEIGHT);c.drawImage(this.plate,0,0);c.drawImage(this.band,LEFT,TOP);
  }
  update(dt,controls,playhead,durationSeconds){
    if(!this.active)return;
    if(Number.isFinite(durationSeconds)&&durationSeconds>0)this.duration=durationSeconds;
    if(Number.isFinite(dt)&&dt>0)this.inputAge+=dt;
    if(Number.isFinite(playhead)){
      this.elapsed=Math.max(this.elapsed,Math.min(this.duration,Math.max(0,playhead)));
    }else if(Number.isFinite(dt)&&dt>0)this.elapsed+=dt;
    if(this.elapsed>=this.duration){this.finish();return;}
    if(!this.desktop){
      const hands=controls.hands;
      if(this.armed&&hands.some(hand=>(hand.rayTracked??hand.tracked)&&hand.select)){this.finish();return;}
      if(this.inputAge>.55&&!hands.some(hand=>hand.trigger))this.armed=true;
    }
    this.draw();
  }
  finish(){
    if(!this.active)return;
    this.stop();this.onFinish();
  }
  stop(){
    if(!this.active)return;
    this.active=false;this.mesh.visible=false;this.overlay.hidden=true;
    if(this.desktop)window.removeEventListener('keydown',this.onKey,true);
  }
  dispose(){
    this.stop();this.continueButton.removeEventListener('click',this.onClick);
    if(!this.mesh)return;
    this.mesh.traverse(part=>{
      part.geometry.dispose();part.material.map.dispose();part.material.alphaMap?.dispose();part.material.dispose();
    });
    this.mesh.removeFromParent();
  }
}

export {FootballCreditsRoll};
