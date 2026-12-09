import {UI, button, label, panel, shape} from './theme.js';
import {GoalMeter, drawScoreDrum} from './hud.js';

const PAGE_SIZE={levels:5,abilities:4};
const COLUMNS=[
  {key:'levels',title:'Level attempts',empty:'No levels played',x:48,width:391},
  {key:'abilities',title:'Abilities picked',empty:'No abilities picked',x:490,width:422}
];
const PHASES=['I','II','III'];
const GOAL_WHEEL={x:802,y:92,scale:1.16};
const SENT_OFF='Red card · Sent off';

function levelRow(entry){
  const first=entry.from,last=entry.to;
  return {name:first===last?'Level '+first:'Levels '+first+'–'+last,
    detail:entry.attempts===0?'Skipped':entry.attempts===1?'1 try':entry.attempts+' tries',
    skipped:entry.attempts===0};
}
function abilityRow(pick){
  const tier=pick.rare?(pick.stack>1?'Rare ×'+pick.stack:'Rare'):(pick.enhanced?'Enhanced · Phase ':'Phase ')+PHASES[pick.phase-1];
  return {name:pick.name,detail:tier+'  ·  At '+pick.atGoals+(pick.atGoals===1?' goal':' goals'),rare:pick.rare,enhanced:pick.enhanced};
}

class RunRecap {
  constructor(){
    this.meter=new GoalMeter();
    // The drum spans at most 236 by 56 canvas pixels before scaling.
    const halfWidth=Math.ceil(118*GOAL_WHEEL.scale)+1, halfHeight=Math.ceil(28*GOAL_WHEEL.scale)+1;
    this.wheelBounds=[GOAL_WHEEL.x-halfWidth,GOAL_WHEEL.y-halfHeight,2*halfWidth,2*halfHeight];
    this.pages={levels:0,abilities:0};
    this.report=null;
    this.highScore=0;
  }
  load(report,highScore){
    if(report===this.report)return;
    this.report=report;
    this.highScore=highScore||0;
    this.pages={levels:0,abilities:0};
    this.meter.reset('recap',0);
    if(report?.goals){
      const goals=report.goals;
      // Smoothstep peaks at 1.5 times the average speed. Leave time to hear each tooth.
      const duration=.36+.14*Math.sqrt(goals)+.09*goals;
      this.meter.award({mode:'recap',score:goals,goalValue:goals},duration);
    }
    this.renderDOM();
  }
  advance(dt,onTick){
    if(!this.meter.roll)return false;
    const before=this.meter.position;
    // A long rendering frame can slow the tally; it cannot collapse several ticks into one.
    this.meter.advance(Math.min(dt,.05),onTick);
    return this.meter.position!==before;
  }
  group(key){
    const list=this.report?.[key]||[];
    const size=PAGE_SIZE[key],total=Math.max(1,Math.ceil(list.length/size));
    const page=this.pages[key];
    return {page,total,rows:list.slice(page*size,(page+1)*size).map(key==='levels'?levelRow:abilityRow)};
  }
  turn(id){
    const [,key,dir]=id.split(':');
    if(!Object.hasOwn(this.pages,key)||(dir!=='prev'&&dir!=='next'))return false;
    const {total,page}=this.group(key);
    const next=Math.max(0,Math.min(total-1,page+(dir==='prev'?-1:1)));
    if(next===page)return false;
    this.pages[key]=next;this.renderDOM();return true;
  }
  drawWheel(c){
    drawScoreDrum(c,this.meter.position,GOAL_WHEEL.x,GOAL_WHEEL.y,GOAL_WHEEL.scale);
  }
  draw(c,hover){
    panel(c,960,660);
    if(this.report?.endReason==='red-card'){
      c.save();c.translate(62,63);c.rotate(-.11);
      shape(c,-12,-19,24,38,3);c.fillStyle='#ff6678';c.fill();c.restore();
      label(c,SENT_OFF,92,64,43,UI.white,'left',750);
    }else label(c,'Run summary',48,64,43,UI.white,'left',750);
    label(c,'High score '+this.highScore,49,111,24,UI.muted,'left',550);
    label(c,'Goals banked',GOAL_WHEEL.x,36,22,UI.mint,'center',700);
    this.drawWheel(c);
    c.fillStyle=UI.line;c.fillRect(48,154,864,1);c.fillRect(464,186,1,345);
    const buttons=[];
    const control=(b,primary=false)=>{
      buttons.push(b);
      c.save();if(b.disabled)c.globalAlpha=.35;
      button(c,b,{primary,hover:!b.disabled&&hover===b.id});c.restore();
    };
    for(const {key,title,empty,x,width} of COLUMNS){
      const {page,total,rows}=this.group(key);
      label(c,title,x,191,28,UI.white,'left',700);
      if(!rows.length)label(c,empty,x,247,23,UI.muted,'left',500);
      rows.forEach((row,i)=>{
        const y=220+i*(key==='levels'?54:66);
        if(i){c.fillStyle=UI.line;c.fillRect(x,y-1,width,1);}
        if(key==='levels'){
          label(c,row.name,x,y+24,24,row.skipped?UI.muted:UI.white,'left',600,width-134);
          label(c,row.detail,x+width,y+24,23,row.skipped?UI.lilac:UI.mint,'right',row.skipped?550:650);
        }else{
          label(c,row.name,x,y+17,23,UI.white,'left',650,width);
          label(c,row.detail,x,y+45,19,row.enhanced?'#dbbdff':row.rare?'#efc877':UI.muted,'left',550,width);
        }
      });
      if(total>1){
        const center=x+width/2;
        control({id:'recap-page:'+key+':prev',label:'‹',x:center-103,y:493,w:64,h:48,disabled:page===0});
        label(c,(page+1)+' / '+total,center,517,21,UI.muted,'center',600);
        control({id:'recap-page:'+key+':next',label:'›',x:center+39,y:493,w:64,h:48,disabled:page===total-1});
      }
    }
    c.fillStyle=UI.line;c.fillRect(48,555,864,1);
    control({id:'recap-main',label:'Main menu',x:48,y:576,w:391,h:62});
    control({id:'recap-next',label:'Next run',x:490,y:576,w:422,h:62},true);
    return buttons;
  }
  bindDOM(section,select){
    this.section=section;
    section.addEventListener('click',event=>{
      const target=event.target.closest('button[data-recap]');
      if(target&&!target.disabled&&section.contains(target))select(target.dataset.recap);
    });
    this.renderDOM();
  }
  paintDOMWheel(){
    if(!this.section||this.section.hidden||!this.section.getClientRects().length)return;
    const canvas=this.section.querySelector('canvas'),c=canvas.getContext('2d');
    c.clearRect(0,0,canvas.width,canvas.height);
    drawScoreDrum(c,this.meter.position,canvas.width/2,canvas.height/2,1.3);
  }
  renderDOM(){
    if(!this.section)return;
    const sentOff=this.report?.endReason==='red-card',heading=this.section.querySelector('#recap-title');
    heading.textContent=sentOff?SENT_OFF:'Run summary';
    heading.classList.toggle('sent-off',sentOff);
    this.section.querySelector('[data-recap-best]').textContent='High score '+this.highScore;
    this.section.querySelector('canvas').setAttribute('aria-label',(this.report?.goals||0)+' goals banked');
    for(const {key,empty} of COLUMNS){
      const group=this.section.querySelector('[data-recap-group="'+key+'"]');
      const list=group.querySelector('ul'),nav=group.querySelector('nav');
      const {page,total,rows}=this.group(key);
      const elements=rows.map(row=>{
        const item=document.createElement('li'),name=document.createElement('b'),detail=document.createElement('span');
        name.textContent=row.name;detail.textContent=row.detail;
        if(row.skipped)item.className='skipped';
        if(row.rare)item.className='rare';
        if(row.enhanced)item.className='enhanced';
        item.append(name,detail);return item;
      });
      if(!elements.length){const item=document.createElement('li');item.className='empty';item.textContent=empty;elements.push(item);}
      list.replaceChildren(...elements);
      nav.hidden=total<2;
      nav.querySelector('output').textContent=(page+1)+' / '+total;
      nav.querySelector('[data-recap$="prev"]').disabled=page===0;
      nav.querySelector('[data-recap$="next"]').disabled=page===total-1;
    }
    this.paintDOMWheel();
  }
}
export {RunRecap};

