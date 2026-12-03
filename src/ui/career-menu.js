import {UI,button,label,panel,shape} from './theme.js';
import {drawUnlockMark,UNLOCK_GOLD} from './ability-switcher.js';

const TABS=[['stats','Stats'],['trees','Tree deck'],['rares','Rare deck']];
const STATS=[
 ['curve','Curve','Sideways bend on spinning shots'],
 ['power','Shot power','Power on every strike'],
 ['luck','Luck','']
];
const PHASES=['I','II','III'];
const PAGE_SIZE=4;
const EMPTY={trees:[],rares:[],deck:{trees:[],rares:[]},balance:0,stats:{curve:0,power:0,luck:0},upgradeCosts:{curve:10,power:10,luck:10},unseenIds:[]};

function wrapped(c,text,maxWidth,size){
 c.font='500 '+size+'px Arial, "Liberation Sans", sans-serif';
 const lines=[];let line='';
 for(const word of text.split(/\s+/)){
  const next=line?line+' '+word:word;
  if(line&&c.measureText(next).width>maxWidth){lines.push(line);line=word;}else line=next;
 }
 if(line)lines.push(line);
 return lines;
}

class CareerMenu {
 constructor(swap,buy,seen){
  this.swap=swap;this.buy=buy;this.seen=seen;this.data=EMPTY;this.open();
 }
 open(){this.tab='stats';this.resetList();}
 resetList(){this.detail=null;this.picking=false;this.pages={active:0,reserve:0,pick:0};this.message='';}
 setData(data){
  this.data=data;
  if(this.detail&&!this.data[this.tab]?.some(item=>item.id===this.detail))this.resetList();
 }
 groups(){
  const entries=this.data[this.tab],ids=this.data.deck[this.tab];
  return {active:ids.map(id=>entries.find(entry=>entry.id===id)).filter(Boolean),
   reserve:entries.filter(entry=>!ids.includes(entry.id))};
 }
 select(id){
  const [action,value,step]=id.split(':');
  if(action==='career-tab'){this.tab=value;this.resetList();return;}
  if(action==='career-buy'){
   if(this.data.balance>=this.data.upgradeCosts[value]&&(value!=='luck'||this.data.stats.luck<80))this.buy(value);
   return;
  }
  if(action==='career-page'){this.pages[value]+=Number(step);return;}
  if(action==='career-item'||action==='career-add'){
   this.detail=value;this.picking=action==='career-add';this.pages.pick=0;this.message='';
   if(this.data.unseenIds?.includes(value))this.seen?.([value]);
   return;
  }
  if(action==='career-choose'){this.picking=true;this.pages.pick=0;return;}
  if(action==='career-return'){if(this.picking)this.picking=false;else this.detail=null;return;}
  if(action==='career-replace'){
   const incoming=this.data.deck[this.tab].includes(this.detail)?value:this.detail;
   const outgoing=incoming===value?this.detail:value;
   const name=this.data[this.tab].find(entry=>entry.id===incoming)?.name;
   this.detail=null;this.picking=false;
   this.swap(outgoing,incoming);
   this.message=this.data.deck[this.tab].includes(incoming)?name+' added to deck.':'Deck changed. Choose again.';
  }
 }
 layout(){
  const items=[],data=this.data;
  const text=(value,x,y,size,options={})=>items.push({type:'text',value,x,y,size,...options});
  const control=(id,value,x,y,w,h,options={})=>items.push({type:'button',id,label:value,x,y,w,h,...options});
  const line=(y)=>items.push({type:'line',x:48,y,w:864});
  const pager=(group,list,size,x,y,w)=>{
   const total=Math.max(1,Math.ceil(list.length/size));
   const p=Math.max(0,Math.min(this.pages[group],total-1));this.pages[group]=p;
   if(total>1){
    control('career-page:'+group+':-1','‹',x,y,66,50,{disabled:p===0,aria:'Previous page'});
    text((p+1)+' / '+total,x+w/2,y+25,20,{align:'center',color:UI.muted});
    control('career-page:'+group+':1','›',x+w-66,y,66,50,{disabled:p===total-1,aria:'Next page'});
   }
   return list.slice(p*size,(p+1)*size);
  };
  text('Progression',48,56,42,{weight:700});
  text('Balance',912,34,19,{align:'right',color:UI.muted});
  text(data.balance+' goals',912,68,31,{align:'right',color:UI.mint,weight:700});
  TABS.forEach(([key,name],i)=>control('career-tab:'+key,name,48+i*294,105,276,55,{selected:this.tab===key}));
  if(this.tab==='stats'){
   const {curve,power,luck}=data.upgradeCosts;
   const missing=Math.min(curve,power,data.stats.luck<80?luck:Infinity)-data.balance;
   const hint=!data.balance?'Bank your goals at the end of each run.':missing>0?
    missing+' more '+(missing===1?'goal':'goals')+' to upgrade':'Choose a stat to upgrade.';
   text(hint,48,204,22,{color:UI.muted});
   STATS.forEach(([key,name,description],i)=>{
    const level=data.stats[key],max=key==='luck'&&level>=80,top=236+i*91;
    line(top);text(name,54,top+29,28,{weight:700});
    text(key==='luck'?'Rare draft chance  '+Math.min(100,20+level)+'%':description,54,top+60,21,{color:UI.muted});
    text('+'+level+'%',535,top+43,29,{align:'right',color:UI.mint});
    const cost=data.upgradeCosts[key];
    if(!max)text(cost+' goals',701,top+43,24,{align:'right',color:UI.white,w:149});
    control('career-buy:'+key,max?'Max':'Buy +1%',722,top+13,190,60,{disabled:max||data.balance<cost,
      aria:max?name+' is at maximum':'Upgrade '+name+' by 1 percent for '+cost+' goals'});
   });
  }else{
   const groups=this.groups(),groupName=this.tab==='trees'?'trees':'rares';
   const chosen=data[this.tab].find(entry=>entry.id===this.detail);
   if(!chosen){
    ['active','reserve'].forEach((group,col)=>{
     const x=48+col*440,list=groups[group];
     text((col?'Reserve':'In deck')+'  ·  '+list.length,x,202,25,{weight:700,color:col?UI.muted:UI.mint});
     pager(group,list,PAGE_SIZE,x,480,424).forEach((entry,i)=>{
      const y=230+i*60;
      control('career-item:'+entry.id,entry.name,x,y,col?312:424,53,{row:true,mark:data.unseenIds?.includes(entry.id)});
      if(col)control('career-add:'+entry.id,'Swap in',x+320,y,104,53,{aria:'Swap in '+entry.name,compact:true});
     });
     if(!list.length)text('Unlock '+groupName+' to make swaps.',x,258,23,{color:UI.muted,w:424});
    });
   }else{
    const inDeck=data.deck[this.tab].includes(chosen.id);
    const choices=inDeck?groups.reserve:groups.active;
    if(this.picking){
     text(inDeck?'Choose from reserve':'Choose a slot to replace',48,200,26,{weight:700});
     text(chosen.name,912,200,23,{color:UI.mint,align:'right',w:458});
     pager('pick',choices,6,320,480,320).forEach((entry,i)=>{
      control('career-replace:'+entry.id,entry.name,48+(i%2)*440,234+Math.floor(i/2)*76,424,62,{row:true});
     });
    }else{
     text(chosen.name,48,205,32,{weight:700,w:690});
     text(inDeck?'In deck':'Reserve',912,205,22,{color:inDeck?UI.mint:UI.muted,align:'right'});
     const descriptions=chosen.rare?[chosen.description]:chosen.phases.map(p=>p.description);
     descriptions.forEach((value,i)=>{
      const top=238+i*68;line(top);
      text(chosen.rare?'Rare':'Phase '+PHASES[i],52,top+30,22,{color:chosen.rare?UNLOCK_GOLD:UI.mint,weight:700});
      text(value,178,top+30,22,{w:723,wrap:true,weight:500});
     });
     if(choices.length)control('career-choose',inDeck?'Swap out':'Add to deck',48,465,320,59,{selected:true});
    }
   }
  }
  line(546);
  control(this.detail?'career-return':'progression-back','Back',48,565,192,60);
  text(this.message||'Applies next run',912,595,22,{align:'right',color:this.message?UI.mint:UI.muted,w:638});
  return items;
 }
 draw(c,hover){
  panel(c,960,660);
  const items=this.layout(),buttons=[];
  for(const item of items){
   if(item.type==='line'){c.fillStyle=UI.line;c.fillRect(item.x,item.y,item.w,1);continue;}
   if(item.type==='text'){
    const lines=item.wrap?wrapped(c,item.value,item.w,item.size):[item.value];
    lines.forEach((line,i)=>label(c,line,item.x,item.y+(i-(lines.length-1)/2)*(item.size+3),item.size,item.color||UI.white,item.align||'left',item.weight||500,item.w));
    continue;
   }
   c.save();if(item.disabled)c.globalAlpha=.4;
   if(item.row){
    shape(c,item.x,item.y,item.w,item.h,10);c.fillStyle=hover===item.id?'#263653':UI.panel;c.fill();
    c.strokeStyle=item.mark?UNLOCK_GOLD:hover===item.id?UI.muted:UI.line;c.lineWidth=item.mark?2.5:1.5;c.stroke();
    label(c,item.label,item.x+15,item.y+item.h/2,24,UI.white,'left',600,item.w-(item.mark?69:35));
    if(item.mark)drawUnlockMark(c,item.x+item.w-26,item.y+item.h/2);
   }else if(item.compact){
    shape(c,item.x,item.y,item.w,item.h,10);c.fillStyle=hover===item.id?'#294640':UI.panel;c.fill();
    c.strokeStyle=hover===item.id?UI.mint:UI.line;c.lineWidth=1.5;c.stroke();
    label(c,item.label,item.x+item.w/2,item.y+item.h/2,22,UI.mint,'center',700);
   }else button(c,item,{selected:item.selected,hover:!item.disabled&&hover===item.id});
   c.restore();buttons.push(item);
  }
  return buttons;
 }
 renderDOM(container,select){
  const fragment=document.createDocumentFragment(),previous=document.activeElement?.dataset.career;
  for(const item of this.layout()){
   if(item.type==='line')continue;
   const target=item.type==='button',el=document.createElement(target?'button':'span');
   el.textContent=target?item.label+(item.mark?' ?':''):item.value;
   if(target){
    el.type='button';el.className='secondary';el.disabled=!!item.disabled;el.dataset.career=item.id;
    if(item.aria)el.setAttribute('aria-label',item.aria);
    if(item.selected!==undefined)el.setAttribute('aria-pressed',String(item.selected));
    el.addEventListener('click',()=>select(item.id));
   }else{
    el.style.fontSize=item.size/9.6+'cqw';el.style.fontWeight=item.weight||500;
    el.style.color=item.color||UI.white;el.style.textAlign=item.align||'left';
   }
   el.style.left=item.x/9.6+'%';el.style.top=item.y/6.6+'%';
   if(item.w)el.style.width=item.w/9.6+'%';
   if(target)el.style.height=item.h/6.6+'%';
   else el.style.transform='translate('+(item.align==='right'?'-100%':item.align==='center'?'-50%':'0')+', -50%)';
   fragment.append(el);
  }
  container.replaceChildren(fragment);
  if(previous&&container.getClientRects().length){
   const next=[...container.querySelectorAll('button')].find(el=>el.dataset.career===previous&&!el.disabled);
   (next||container.querySelector('button[aria-pressed="true"]'))?.focus({preventScroll:true});
  }
 }
}

export {CareerMenu};
