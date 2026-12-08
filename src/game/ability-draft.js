import {THREE_TOUCH_TREES,availableRares,availableTrees,normalizeDeck} from './abilities.js';

const SLOT_COUNT=3;
const LUCK_CAP=80;
const ENHANCED_TREE_CHANCE=.05;

function rareDraftChance(luck=0) {
  return (10+Math.min(LUCK_CAP,Math.max(0,Number.isFinite(luck)?luck:0)))/100;
}

function emptyAbilitySlots() {
  return Array(SLOT_COUNT).fill(null);
}

function openPool(slots,highScore,effects,deck,extraTreeIds) {
  const selected=normalizeDeck(deck,highScore,extraTreeIds);
  const owned=new Set(slots.filter(Boolean).map(slot=>slot.treeId));
  return {
    trees:availableTrees(highScore,extraTreeIds).filter(tree=>selected.trees.includes(tree.id)&&!owned.has(tree.id)),
    rares:availableRares(highScore).filter(rare=>selected.rares.includes(rare.id)&&
      !(rare.effects.doubleGoals&&effects.doubleGoals)&&!(rare.effects.extraReroll&&effects.extraReroll))
  };
}

function abilityReelPool(slots,highScore=0,effects={},deck,extraTreeIds) {
  if(!slots.includes(null))return [];
  const {trees,rares}=openPool(slots,highScore,effects,deck,extraTreeIds);
  return [...trees.map(tree=>tree.phases[0]),...rares];
}

function draftAbilityChoices(slots,random,highScore=0,effects={},previous=[],deck,luck=0,extraTreeIds) {
  const openSlots=slots.flatMap((owned,index)=>owned===null?[index]:[]);
  const replace=new Set(previous.filter(choice=>choice.reel).map(choice=>choice.id));
  const pool=openPool(slots,highScore,effects,deck,extraTreeIds);
  const trees=pool.trees.filter(tree=>!replace.has(tree.id));
  const rares=pool.rares.filter(rare=>!replace.has(rare.id));
  const rareSlot=openSlots.length&&rares.length&&random()<rareDraftChance(luck)
    ?openSlots[Math.floor(random()*openSlots.length)]:-1;
  return Object.freeze(slots.map((owned,slot)=>{
    if(owned!==null) {
      if(previous[slot])return previous[slot];
      const tree=THREE_TOUCH_TREES.find(entry=>entry.id===owned.treeId);
      const next=(owned.enhanced?tree.enhancedPhases:tree.phases)[owned.phase];
      return Object.freeze(next?{...next,slot,pinned:true,reel:false}
        :{id:null,name:'Complete',description:'',closed:true,enhanced:!!owned.enhanced,masteredName:tree.name,slot,reel:false});
    }
    if(slot===rareSlot) {
      return Object.freeze({...rares[Math.floor(random()*rares.length)],slot,reel:true});
    }
    const [tree]=trees.splice(Math.floor(random()*trees.length),1);
    const phases=random()<ENHANCED_TREE_CHANCE?tree.enhancedPhases:tree.phases;
    return Object.freeze({...phases[0],slot,reel:true});
  }));
}

export {abilityReelPool,draftAbilityChoices,emptyAbilitySlots,rareDraftChance,LUCK_CAP};
