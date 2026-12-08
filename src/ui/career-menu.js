import {UI,button,label,panel,shape} from './theme.js';
import {drawUnlockMark,UNLOCK_GOLD} from './ability-switcher.js';
import {LUCK_CAP,rareDraftChance} from '../game/ability-draft.js';

const TABS=[['stats','Stats'],['trees','Tree deck'],['rares','Rare deck']];
const STATS=[
 ['curve','Curve','Sideways bend on spinning shots'],
 ['power','Shot power','Power on every strike'],
 ['luck','Luck','']
];
const PHASES=['I','II','III'];
const PAGE_SIZE=4;
const EMPTY={trees:[],rares:[],deck:{trees:[],rares:[]},balance:0,stats:{curve:0,power:0,luck:0},upgradeCosts:{curve:10,power:10,luck:10},unseenIds:[],remainingTreeCount:0};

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
 constructor(swap,buy,seen,buyTree){
  this.swap=swap;this.buy=buy;this.seen=seen;this.buyTree=buyTree;this.buyingTree=false;this.data=EMPTY;this.open();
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
 async purchaseTree(){
  const {remainingTreeCount,randomTreeCost,balance}=this.data;
  if(this.buyingTree||this.tab!=='trees'||this.detail||!remainingTreeCount||balance<randomTreeCost)return;
  const pages=this.pages;
  this.buyingTree=true;
  try{
   const tree=await this.buyTree();
   if(pages!==this.pages||this.detail)return;
   this.message='';
   if(tree){
    const index=this.groups().reserve.findIndex(entry=>entry.id===tree.id);
    if(index>=0)this.pages.reserve=Math.floor(index/PAGE_SIZE);
    this.message='Unlocked '+tree.name;
   }else if(this.data.remainingTreeCount&&this.data.balance>=randomTreeCost){
    this.message='Purchase unavailable. Try again.';
   }
  }catch{
   if(pages===this.pages&&!this.detail)this.message='Purchase unavailable. Try again.';
  }finally{this.buyingTree=false;}
 }
 select(id){
  const [action,value,step]=id.split(':');
  if(action==='career-tab'){this.tab=value;this.resetList();return;}
  if(action==='career-buy-tree')return this.purchaseTree();
  if(action==='career-buy'){
   if(this.data.balance>=this.data.upgradeCosts[value]&&(value!=='luck'||this.data.stats.luck<LUCK_CAP))this.buy(value);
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
  let footerNote='Applies next run',footerAction=null;
  const text=(value,x,y,size,options={})=>items.push({type:'text',value,x,y,size,...options});
  const control=(id,value,x,y,w,h,options={})=>items.push({type:'button',id,label:value,x,y,w,h,...options});
  const line=y=>items.push({type:'line',x:48,y,w:864});
  const pager=(group,list,size,x,y,name)=>{
   const total=Math.max(1,Math.ceil(list.length/size));
   const page=Math.max(0,Math.min(this.pages[group],total-1));this.pages[group]=page;
   if(total>1){
    control('career-page:'+group+':-1','‹',x,y,54,50,{disabled:page===0,aria:'Previous page of '+name});
    text((page+1)+' / '+total,x+86,y+25,20,{align:'center',color:UI.muted});
    control('career-page:'+group+':1','›',x+118,y,54,50,{disabled:page===total-1,aria:'Next page of '+name});
   }
   return list.slice(page*size,(page+1)*size);
  };
  text('Progression',48,55,42,{weight:700});
  text('Balance',912,34,19,{align:'right',color:UI.muted});
  text(data.balance+' goals',912,65,31,{align:'right',color:UI.mint,weight:700});
  TABS.forEach(([key,name],i)=>control('career-tab:'+key,name,48+i*294,96,276,54,{selected:this.tab===key}));
  if(this.tab==='stats'){
   const {curve,power,luck}=data.upgradeCosts;
   const missing=Math.min(curve,power,data.stats.luck<LUCK_CAP?luck:Infinity)-data.balance;
   if(!data.balance)footerNote='Goals are banked at the end of each run.';
   else if(missing>0)footerNote=missing+' more '+(missing===1?'goal':'goals')+' to upgrade';
   STATS.forEach(([key,name,description],i)=>{
    const level=data.stats[key],max=key==='luck'&&level>=LUCK_CAP,top=182+i*120;
    if(i)line(top);
    text(name,48,top+40,30,{weight:700});
    text('+'+level+'%',356,top+40,28,{align:'right',color:UI.mint});
    text(key==='luck'?'Rare draft chance  '+Math.round(100*rareDraftChance(level))+'%':description,48,top+78,22,{color:UI.muted});
    const cost=data.upgradeCosts[key];
    if(!max)text(cost+' goals',689,top+57,24,{align:'right',w:160});
    control('career-buy:'+key,max?'Max':'Buy +1%',714,top+25,198,66,{disabled:max||data.balance<cost,
      aria:max?name+' is at maximum':'Upgrade '+name+' by 1 percent for '+cost+' goals'});
   });
  }else{
   const groups=this.groups(),groupName=this.tab==='trees'?'trees':'rares';
   const chosen=data[this.tab].find(entry=>entry.id===this.detail);
   if(!chosen){
    ['active','reserve'].forEach((group,col)=>{
     const x=col?469:48,w=col?443:381,list=groups[group],name=col?'Reserve':'In deck';
     text(name+'  ·  '+list.length,x,206,25,{weight:700,color:col?UI.muted:UI.mint});
     pager(group,list,PAGE_SIZE,x+w-172,181,col?'reserve':'your deck').forEach((entry,i)=>{
      const y=251+i*74;
      control('career-item:'+entry.id,entry.name,x,y,col?w-125:w,58,{row:true,mark:data.unseenIds?.includes(entry.id)});
      if(col)control('career-add:'+entry.id,'Swap in',x+w-111,y,111,58,{aria:'Swap in '+entry.name,compact:true});
     });
     if(!list.length)text('Unlock '+groupName+' to make swaps.',x,280,23,{color:UI.muted,w});
    });
   }else{
    const inDeck=data.deck[this.tab].includes(chosen.id);
    const choices=inDeck?groups.reserve:groups.active;
    if(this.picking){
     text(inDeck?'Choose from reserve':'Choose a slot to replace',48,199,28,{weight:700});
     text(chosen.name,48,235,23,{color:UI.mint,w:632});
     pager('pick',choices,6,740,190,'replacement options').forEach((entry,i)=>{
      control('career-replace:'+entry.id,entry.name,48+(i%2)*450,274+Math.floor(i/2)*91,414,68,{row:true});
     });
    }else{
     text(chosen.name,48,207,32,{weight:700,w:688});
     text(inDeck?'In deck':'Reserve',912,207,22,{color:inDeck?UI.mint:UI.muted,align:'right'});
     const descriptions=chosen.rare?[chosen.description]:chosen.phases.map(p=>p.description);
     descriptions.forEach((value,i)=>{
      const top=248+i*95;line(top);
      text(chosen.rare?'Rare':'Phase '+PHASES[i],48,top+47,22,{color:chosen.rare?UNLOCK_GOLD:UI.mint,weight:700});
      text(value,190,top+47,23,{w:722,wrap:true,weight:500});
     });
     if(choices.length)footerAction=inDeck?'Swap out':'Add to deck';
    }
   }
  }
  line(556);
  const treeShop=this.tab==='trees'&&!this.detail;
  control(this.detail?'career-return':'progression-back','Back',48,576,treeShop?150:180,60);
  if(treeShop){
   const {randomTreeCost,remainingTreeCount,balance}=data;
   const complete=!remainingTreeCount,short=randomTreeCost-balance;
   let status=this.message;
   if(this.buyingTree)status='Choosing a tree…';
   else if(!status&&!complete){
    status=short>0?short+' more '+(short===1?'goal':'goals')+' needed':remainingTreeCount+(remainingTreeCount===1?' tree':' trees')+' to discover';
   }
   if(status)text(status,219,606,22,{color:this.message?UI.mint:UI.muted,w:295,wrap:true,role:'status'});
   control('career-buy-tree',complete?'All trees unlocked':'Buy random tree · '+randomTreeCost+' goals',528,576,384,60,
    {accent:!complete&&short<=0,disabled:complete||short>0||this.buyingTree,aria:complete?'All trees unlocked':'Buy a random locked skill tree for '+randomTreeCost+' goals'});
  }else if(footerAction)control('career-choose',footerAction,642,576,270,60,{accent:true});
  else text(this.message||footerNote,912,606,22,{align:'right',color:this.message?UI.mint:UI.muted,w:650});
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
   }else button(c,item,{selected:item.selected||item.accent,hover:!item.disabled&&hover===item.id});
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
    if(item.role)el.setAttribute('role',item.role);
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
