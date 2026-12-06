import {menuBackdrop,menuGraphics} from './menu-art.js';

const UI=Object.freeze({ink:'#0b171b',panel:'#15282c',raised:'#263e42',selected:'#203b37',line:'#446064',muted:'#a8bebb',white:'#eeefdc',mint:'#d9fa82',lilac:'#adc9ee',red:'#ff8394',creditBlue:'#a9c8ff'});
function shape(c,x,y,w,h,cut=14){c.beginPath();c.moveTo(x+cut,y);c.lineTo(x+w,y);c.lineTo(x+w,y+h-cut);c.lineTo(x+w-cut,y+h);c.lineTo(x,y+h);c.lineTo(x,y+cut);c.closePath();}
function panel(c,w,h,variant='menu'){
 c.clearRect(0,0,w,h);c.save();shape(c,1,1,w-2,h-2,12);c.clip();
 menuBackdrop(c,w,h,variant==='home');c.restore();
 shape(c,1,1,w-2,h-2,12);c.strokeStyle=UI.line;c.lineWidth=2;c.stroke();
}
function label(c,value,x,y,size=24,color=UI.white,align='left',weight=600,maxWidth){
 c.fillStyle=color;c.font=weight+' '+size+'px Arial, "Liberation Sans", sans-serif';
 c.textAlign=align;c.textBaseline='middle';
 if(maxWidth===undefined)c.fillText(value,x,y);
 else c.fillText(value,x,y,maxWidth);
}
function creditLine(c,text,x,y,size,centered=false){
 const dash=text.indexOf(' - ');
 const by=text.lastIndexOf(' by ');
 if(dash<0&&by<0){label(c,text,x,y,size,UI.muted,centered?'center':'left',500);return;}
 const nameFirst=dash>=0,split=nameFirst?dash:by+4;
 const first=text.slice(0,split),second=text.slice(split),font=size+'px Arial, "Liberation Sans", sans-serif';
 c.font=(nameFirst?'700 ':'500 ')+font;
 const firstWidth=c.measureText(first).width;
 if(centered){c.font=(nameFirst?'500 ':'700 ')+font;x-=(firstWidth+c.measureText(second).width)/2;}
 label(c,first,x,y,size,nameFirst?UI.creditBlue:UI.white,'left',nameFirst?700:500);
 label(c,second,x+firstWidth,y,size,nameFirst?UI.white:UI.creditBlue,'left',nameFirst?500:700);
}
function tracked(c,value,x,y,size=18,color=UI.muted,spacing=3){c.fillStyle=color;c.font='600 '+size+'px Arial, "Liberation Sans", sans-serif';c.textAlign='left';c.textBaseline='middle';for(const char of value){c.fillText(char,x,y);x+=c.measureText(char).width+spacing;}}
function heading(c,value,x,y,size=42){
 c.save();c.translate(x,y);c.transform(1,0,-.10,1,0,0);
 if(menuGraphics.chromatic){
  const offset=size*.035;
  label(c,value,-offset,offset*.45,size,'#dc5779','left',900);
  label(c,value,offset,-offset*.45,size,'#62dce1','left',900);
 }
 label(c,value,0,0,size,UI.white,'left',900);c.restore();
}
function brand(c,x,y,scale=1){heading(c,'THE THIRD TOUCH',x,y,34*scale);}
function heart(c,x,y,size,active=true){
 c.save();c.translate(x,y);c.scale(size/24,size/24);c.beginPath();c.moveTo(0,9);c.bezierCurveTo(-3,5,-12,-1,-12,-7);c.bezierCurveTo(-12,-14,-3,-15,0,-9);c.bezierCurveTo(3,-15,12,-14,12,-7);c.bezierCurveTo(12,-1,3,5,0,9);c.closePath();c.fillStyle=active?UI.lilac:'#1b2740';c.fill();c.strokeStyle=active?UI.lilac:'#59667f';c.lineWidth=1.5;c.stroke();c.restore();
}
function touch(c,x,y,size,active=true){
 c.beginPath();c.arc(x,y,size*.5,0,Math.PI*2);c.fillStyle=active?UI.mint:'#17273a';c.fill();c.strokeStyle=active?UI.mint:'#52647a';c.lineWidth=2;c.stroke();
 if(active){c.beginPath();for(let i=0;i<5;i++){const a=-Math.PI/2+i*Math.PI*2/5,px=x+Math.cos(a)*size*.17,py=y+Math.sin(a)*size*.17;i?c.lineTo(px,py):c.moveTo(px,py);}c.closePath();c.fillStyle='#17372f';c.fill();}
}
function pitch(c,x,y,w,h,color=UI.mint){c.save();c.strokeStyle=color;c.lineWidth=2.5;c.strokeRect(x,y,w,h);c.beginPath();c.moveTo(x+w*.5,y);c.lineTo(x+w*.5,y+h);c.stroke();c.beginPath();c.arc(x+w*.5,y+h*.5,h*.18,0,Math.PI*2);c.stroke();c.strokeRect(x,y+h*.28,w*.15,h*.44);c.strokeRect(x+w*.85,y+h*.28,w*.15,h*.44);c.restore();}
function button(c,b,{hover=false,selected=false,primary=false,arrow=false}={}){
 const {x,y,w,h}=b;
 if(primary){
  if(menuGraphics.chromatic){
   c.fillStyle='#df5268';c.fillRect(x-2,y+2,w,h);
   c.fillStyle='#4bced3';c.fillRect(x+2,y-2,w,h);
  }
  c.fillStyle=hover?'#ecffb2':UI.mint;c.fillRect(x,y,w,h);
 }else{
  shape(c,x,y,w,h,5);c.fillStyle=hover?UI.raised:selected?UI.selected:UI.panel;c.fill();
  c.strokeStyle=selected?UI.mint:hover?'#b4d2cc':UI.line;c.lineWidth=selected?2.5:1.5;c.stroke();
  if(selected){c.fillStyle=UI.mint;c.fillRect(x+1,y+7,3,h-14);}
 }
 const color=primary?UI.ink:UI.white;
 label(c,b.label,arrow?x+22:x+w/2,y+h/2,primary?31:26,color,arrow?'left':'center',primary?750:600);
 if(arrow){
  const end=x+w-24,cy=y+h/2;
  c.strokeStyle=color;c.lineWidth=2.6;c.beginPath();c.moveTo(end-22,cy);c.lineTo(end,cy);
  c.moveTo(end-8,cy-8);c.lineTo(end,cy);c.lineTo(end-8,cy+8);c.stroke();
 }
}
export {UI,shape,panel,label,creditLine,tracked,heading,brand,heart,touch,pitch,button};
