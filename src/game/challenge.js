import { FB, footballClamp, KEEPER_FREEROAM_LEVEL, CHALLENGE_SKIES } from '../config.js';
import { outsidePenaltyArea } from '../physics/shot-surface.js';
import { THREE_TOUCH_TREES, THREE_TOUCH_BASE_EFFECTS, addAbilityEffects, buildAbilityEffects, continuesTouchWindow, normalizeAbilityLevels } from './abilities.js';
import { abilityReelPool, draftAbilityChoices, emptyAbilitySlots } from './ability-draft.js';

const EMPTY_REWARDS=Object.freeze([]);
const GOALS_PER_REWARD=10;
const SHOT_BONUS_PER_LEVEL=.0025;
const DISTANCE_BANK_METERS=23;
const AWAY_FROM_GOAL_SECONDS=3;
const RED_CARD_FOUL=5;
// A chord between two contact-resolved samples can cut a rounded post by a
// fraction of a millimetre. Allow 2 mm on actual woodwork deflections.
const FRAME_SWEEP_SLOP=.002;

// Shuffle neighboring hues once per run. Keep Crimson for the base-game finale.
function rollSkyOrder(random) {
  const order=[...CHALLENGE_SKIES];
  for(const [first,last] of [[0,2],[3,4],[5,6],[7,8]]){
    for(let i=last;i>first;i--){
      const j=first+Math.floor(random()*(i-first+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
  }
  return order;
}

class FootballChallenge {
  constructor({random=Math.random,drafts=true,highScore=0,extraTreeIds=[]}={}) {
    this.random=random;this.drafts=drafts;this.skyOrder=CHALLENGE_SKIES;
    this.setHighScore(highScore,extraTreeIds);
    this.active=false;this.phase='idle';this.score=0;this.lives=3;this.touches=3;
    this.round=0;this.outcome=null;this.resultAge=0;this.chance=null;this.goalValue=0;
    this.time=0;this.lastTouchTime=0;this.settledAge=0;
    this._lastPhysicalTouchTime=-Infinity;this._lastTouchGentle=false;
    this._motion=null;this._motionObserved=false;
    this.effects={...THREE_TOUCH_BASE_EFFECTS};
    this._practiceLevels={};this._practiceEnhancedIds=[];this.runSummary=null;
    this.rewardSlots=emptyAbilitySlots();this.rewardChoices=EMPTY_REWARDS;this._acceptedRewards=0;this.rerollsLeft=0;
    this._chanceBonusTouches=0;
    this._snapshot={mode:drafts?'challenge':'freeroam',practice:!drafts,phase:'idle',score:0,lives:3,touches:3,
      maxLives:3,maxTouches:3,round:0,outcome:null,goalValue:0};
  }

  get maxLives() {return this.effects.maxLives;}
  get maxTouches() {return this.effects.maxTouches+this._chanceBonusTouches;}
  get acceptedRewardCount() {return this._acceptedRewards;}
  get completedMilestones() {
    // The opening pick grants an ability only. Later picks reveal a new sky.
    return this.rewardSlots.every(slot=>slot?.phase===3)
      ? Math.floor(this.score/GOALS_PER_REWARD) : Math.max(0,this._acceptedRewards-1);
  }
  get skyId() {
    const stage=this.completedMilestones, n=this.skyOrder.length;
    // Endless play stays in the three hottest skies from this run's sequence.
    return this.skyOrder[stage<n?stage:n-3+(stage-n)%3];
  }
  setHighScore(score,extraTreeIds=this.extraTreeIds) {
    this.highScore=Number.isSafeInteger(score)&&score>=0?score:0;
    this.extraTreeIds=extraTreeIds;
  }
  get rewardPool() {return abilityReelPool(this.rewardSlots,this.highScore,this.effects,this.draftDeck,this.extraTreeIds);}
  get canReroll() {return this.phase==='reward'&&this.rerollsLeft>0&&this.rewardSlots.includes(null);}
  get movementSpeedMultiplier() {
    return this.effects.playerSpeed;
  }
  get keeperDifficulty() {
    const level=this.drafts?this.score:KEEPER_FREEROAM_LEVEL;
    return Math.max(0,level-this.effects.keeperLevelOffset);
  }

  get snapshot() {
    const s=this._snapshot;
    s.phase=this.phase;s.score=this.score;s.lives=this.lives;s.touches=this.touches;
    s.maxLives=this.maxLives;s.maxTouches=this.maxTouches;
    s.round=this.round;s.outcome=this.outcome;s.goalValue=this.goalValue;
    return s;
  }

  get rewardDue() {
    const next=this._acceptedRewards===0?1:this._acceptedRewards*GOALS_PER_REWARD;
    return this.drafts&&this.active&&this.phase==='result'&&this.outcome==='goal'&&
      this.score>=next&&this.rewardSlots.some(slot=>slot?.phase!==3);
  }

  beginReward() {
    if(!this.rewardDue)return null;
    this.rewardChoices=draftAbilityChoices(this.rewardSlots,()=>this._random(),this.highScore,this.effects,EMPTY_REWARDS,this.draftDeck,this.draftLuck,this.extraTreeIds);
    this.rerollsLeft=this.effects.extraReroll&&this.rewardSlots.includes(null)?1:0;
    this.phase='reward';
    return this.rewardChoices;
  }

  rerollReward() {
    if(!this.canReroll)return null;
    this.rewardChoices=draftAbilityChoices(this.rewardSlots,()=>this._random(),this.highScore,this.effects,this.rewardChoices,this.draftDeck,this.draftLuck,this.extraTreeIds);
    this.rerollsLeft=0;
    return this.rewardChoices;
  }

  chooseReward(id) {
    if(!this.active||this.phase!=='reward')return false;
    const reward=this.rewardChoices.find(choice=>!choice.closed&&choice.id===id);
    if(!reward)return false;
    addAbilityEffects(this.effects,reward.effects);
    if(reward.effects.maxLives)this.lives=Math.min(this.maxLives,this.lives+reward.effects.maxLives);
    if(!reward.rare)this.rewardSlots[reward.slot]={treeId:reward.treeId,phase:reward.phase,enhanced:!!reward.enhanced};
    const idForRun=reward.treeId??reward.id;
    let stack=1;
    if(reward.rare){
      stack=(this._rareStacks.get(idForRun)??0)+1;
      this._rareStacks.set(idForRun,stack);
    }
    this.runSummary.abilities.push({id:idForRun,name:reward.treeName??reward.name,rare:!!reward.rare,enhanced:!!reward.enhanced,
      phase:reward.phase??null,stack,atGoals:this.score});
    this._acceptedRewards++;
    this.rewardChoices=EMPTY_REWARDS;this.rerollsLeft=0;
    this.phase='result';
    return true;
  }

  start({deck=null,stats={}}={}) {
    Object.assign(this.effects,this.drafts?THREE_TOUCH_BASE_EFFECTS:buildAbilityEffects(this._practiceLevels,this._practiceEnhancedIds));
    if(this.drafts){
      this.keeperFouls=0;
      this.runSummary={goals:0,levels:[],abilities:[]};
      this._rareStacks=new Map();
      // A run keeps its starting deck and permanent stats through all of its drafts.
      this.draftDeck=deck?{trees:[...deck.trees],rares:[...deck.rares]}:null;
      this.draftLuck=Number.isSafeInteger(stats?.luck)?footballClamp(stats.luck,0,80):0;
      if(Number.isSafeInteger(stats?.power)&&stats.power>0)this.effects.shotStrength+=stats.power/100;
      if(Number.isSafeInteger(stats?.curve)&&stats.curve>0)this.effects.curve+=stats.curve/100;
      this.skyOrder=rollSkyOrder(()=>this._random());
    }
    this.rewardSlots=emptyAbilitySlots();this.rewardChoices=EMPTY_REWARDS;this._acceptedRewards=0;this.rerollsLeft=0;
    this._chanceBonusTouches=0;
    this._goalCarry=null;
    this._lastChanceRetries=0;this._distanceProtected=0;this._firstTouchRetryBanked=0;
    this._practiceLifeCredit=this.maxLives;
    this.active=true;this.score=0;this.lives=this.maxLives;this.round=0;this.time=0;
    this.chance=null;
    return this.drafts?this._newChance():this._newPracticeChance();
  }

  next() {
    if(!this.active||this.phase!=='result'||this.lives<=0||this.rewardDue)return null;
    if(this.outcome==='retry'){this._resetAttempt();return this.chance;}
    return this.drafts?this._newChance():this._newPracticeChance();
  }

  setPracticeBuild(levels,enhancedIds=this._practiceEnhancedIds) {
    if(this.drafts)return this.effects;
    this._practiceLevels=normalizeAbilityLevels(levels,this.highScore,this.extraTreeIds);
    const enhanced=new Set(enhancedIds);
    this._practiceEnhancedIds=THREE_TOUCH_TREES.filter(tree=>this._practiceLevels[tree.id]&&enhanced.has(tree.id)).map(tree=>tree.id);
    Object.assign(this.effects,buildAbilityEffects(this._practiceLevels,this._practiceEnhancedIds));
    this._firstTouchRetryBanked=Math.min(this._firstTouchRetryBanked||0,this.effects.firstTouchRetry);
    this._distanceProtected=Math.min(this._distanceProtected||0,this.effects.distanceProtection);
    if(this.effects.woodworkRetry<2)this._frameRetryReserve=0;
    if(this.active){
      this.lives=Math.min(this.maxLives,this.lives+Math.max(0,this.maxLives-this._practiceLifeCredit));
      this.touches=Math.min(this.maxTouches,this.touches+Math.max(0,this.effects.maxTouches-this._practiceTouchCredit));
      this._practiceLifeCredit=Math.max(this._practiceLifeCredit,this.maxLives);
      this._practiceTouchCredit=Math.max(this._practiceTouchCredit,this.effects.maxTouches);
    }
    return this.effects;
  }

  practiceBall(levels=this._practiceLevels,enhancedIds=this._practiceEnhancedIds) {
    if(this.drafts)return null;
    this.setPracticeBuild(levels,enhancedIds);
    if(!this.active||this.phase==='gameover')return this.start();
    if(this.outcome==='retry'){this._resetAttempt();return this.chance;}
    return this._newPracticeChance();
  }

  recordKeeperKnockdown() {
    if(!this.drafts||!this.active||(this.phase!=='ready'&&this.phase!=='live'))return 0;
    const count=++this.keeperFouls;
    if(count===RED_CARD_FOUL)this.endRun('red-card');
    return count;
  }

  endRun(reason) {
    if(!this.drafts||!this.active||this.phase==='gameover')return false;
    this.phase='gameover';this.outcome=reason??'ended';this.resultAge=0;this.goalValue=0;
    if(reason)this.runSummary.endReason=reason;
    this.rewardChoices=EMPTY_REWARDS;this.rerollsLeft=0;
    this._motion=null;this._motionObserved=false;
    return true;
  }

  stop() {
    this.active=false;this.phase='idle';this.outcome=null;this.resultAge=0;
    this.rewardChoices=EMPTY_REWARDS;this.rerollsLeft=0;
    this._motion=null;this._motionObserved=false;this._lastPhysicalTouchTime=-Infinity;this._lastTouchGentle=false;
  }

  _random() {
    const n=this.random();return Number.isFinite(n)?footballClamp(n,0,1-.000000001):.5;
  }

  _newPracticeChance() {
    this.chance={difficulty:this.keeperDifficulty};
    this._prepareChance();
    return this.chance;
  }

  _newChance() {
    const progress=1-Math.exp(-Math.max(0,this.score)/6);
    let depth=11+progress*6+this._random()*(4+progress*6);
    let x=(this._random()*2-1)*(3+progress*10);
    // Both central and angled chances move back with score. At 15 goals their
    // combined mean depth is about 20.7 m; the furthest limit approaches 27 m.
    if(this._random()<progress*.62){
      depth=11+progress*7+this._random()*(4+progress*2);
      x=(this._random()<.5?-1:1)*(4+progress*6+this._random()*(3+progress*5));
    }
    const z=-FB.halfLength+depth,previous=this.chance?.ball;
    if(previous&&Math.hypot(x-previous.x,z-previous.z)<2){
      x=Math.abs(x)>2?-x:(x<=0?2.8:-2.8);
    }
    const distance=Math.hypot(x,depth),forwardX=-x/distance,forwardZ=-depth/distance;
    this.chance={
      ball:{x,y:FB.ballRadius,z},
      player:{x:x-forwardX*.84,y:0,z:z-forwardZ*.84},
      yaw:Math.atan2(-forwardX,-forwardZ),difficulty:this.keeperDifficulty
    };
    this._prepareChance();
    return this.chance;
  }

  _prepareChance() {
    this.round++;
    const carry=this._goalCarry,e=this.effects;
    this._chanceGoalTouches=carry?(carry.corner?e.cornerTouch:0)+(carry.lastShot?e.lastShotCarry:0):0;
    this._goalCarry=null;
    this._frameRetryReserve=0;
    this._resetAttempt();
  }

  _resetAttempt() {
    // Levels follow the score; a replay from the same spot is another try.
    if(this.runSummary){
      const level=this.score+1,rows=this.runSummary.levels,last=rows[rows.length-1];
      if(last?.from===level)last.attempts++;
      else rows.push({from:level,to:level,attempts:1});
    }
    const lastLifeTouch=this.lives===1?this.effects.lastLifeTouch:0;
    this._chanceBonusTouches=this._chanceGoalTouches+lastLifeTouch;
    this._practiceTouchCredit=this.effects.maxTouches;
    this.touches=this.maxTouches;this.phase='ready';this.outcome=null;this.resultAge=0;
    this.goalValue=0;
    this.lastTouchTime=this.time;this.settledAge=0;this.awayFromGoalAge=0;
    this._physicalTouches=0;this._lastTouchLeft=false;this._woodworkUsed=false;this._lastTouchOutsideBox=false;this._shotDistance=0;
    this._lastTouchInstepVolley=false;
    this._lastShot=null;this._lastTouchSpentFinal=false;
    this._boxRefundUsed=false;
    this._lastFrameEnd=0;this._directOutsideShot=false;
    this._firstTimeQualified=false;
    this._lastPhysicalTouchTime=-Infinity;this._lastTouchGentle=false;this._motion=null;this._motionObserved=false;
    this._throughGoalMouth=false;
  }

  _crossing(from,to,plane) {
    return from<plane&&to>=plane?(plane-from)/(to-from):Infinity;
  }

  observeMotion(previous,current,radius=FB.ballRadius,events=null,offWoodwork) {
    if(!this.active||(this.phase!=='ready'&&this.phase!=='live')||!previous||!current)return;
    this._motionObserved=true;
    if(this._motion||!Number.isFinite(previous.x+previous.y+previous.z+current.x+current.y+current.z))return;
    const r=Number.isFinite(radius)?Math.max(0,radius):FB.ballRadius;
    let first=Infinity,kind=null,goalX=0,goalY=0;
    // Test the aperture at the posts, then wait for the trailing edge to clear.
    // An angled shot can already be moving around the back of a post or the bar
    // by the time the whole ball is over. Keep its entry across physics ticks.
    const lineZ=-FB.halfLength;
    if(current.z>lineZ)this._throughGoalMouth=false;
    else if(previous.z>=lineZ&&current.z<previous.z){
      const t=(lineZ-previous.z)/(current.z-previous.z);
      const x=previous.x+(current.x-previous.x)*t;
      const y=previous.y+(current.y-previous.y)*t;
      const clearance=r-(offWoodwork?FRAME_SWEEP_SLOP:1e-6);
      this._throughGoalMouth=Math.abs(x)<=FB.goalWidth*.5-clearance&&y>=r-.005&&y<=FB.goalHeight-clearance;
    }
    const end=this._crossing(-previous.z,-current.z,FB.halfLength+r);
    if(end<first){
      first=end;
      kind=this._throughGoalMouth?'goal':'out';
      goalX=previous.x+(current.x-previous.x)*end;
      goalY=previous.y+(current.y-previous.y)*end;
    }
    // At halfway the whole ball fades using its centre, at any height.
    const voidEdge=previous.z>=FB.voidEdgeZ?0:this._crossing(previous.z,current.z,FB.voidEdgeZ);
    const right=this._crossing(previous.x,current.x,FB.halfWidth+r);
    const left=this._crossing(-previous.x,-current.x,FB.halfWidth+r);
    const outside=Math.min(voidEdge,right,left);
    if(outside<first){first=outside;kind='out';}
    if(kind)this._motion={kind,eventCount:events?events.length:Infinity,offWoodwork,goalX,goalY};
  }

  _touch(event) {
    const time=Number.isFinite(event.time)?event.time:this.time;
    const gap=time-this._lastPhysicalTouchTime;
    const gentle=!event.shot&&(event.control??(Number.isFinite(event.speed)&&event.speed<=2.2));
    // Releasing a ball still on the same boot updates the shot that can score.
    // The setup already paid for this contact, however long the drag lasted.
    const continued=event.continuedContact===true&&this._physicalTouches>0;
    const inWindow=continued||continuesTouchWindow(gap,this.effects,gentle,this._lastTouchGentle);
    // The required gap is shared by both feet. Every physical contact slides
    // the window forward, including contacts in the same touch sequence.
    this._lastPhysicalTouchTime=time;this._lastTouchGentle=gentle;
    this.lastTouchTime=this.time;this.settledAge=0;
    this.phase='live';
    if(!continued){
      this._physicalTouches++;
      this._lastTouchSpentFinal=false;
    }
    // The latest ball contact owns the finish, even during the touch cooldown.
    this._lastTouchLeft=event.footId==='left';
    this._lastShot=event.shot===true?event:null;
    this._lastTouchInstepVolley=event.shot===true&&event.instep===true&&event.airborne===true;
    this._firstTimeQualified=!!event.shot&&!event.dragshot&&!continued&&this._physicalTouches===1;

    const point=event.position;
    this._lastTouchOutsideBox=outsidePenaltyArea(point);
    this._shotDistance=this._lastTouchOutsideBox?Math.hypot(point.x,point.z+FB.halfLength):0;
    this._directOutsideShot=this._lastTouchOutsideBox&&!!event.shot;
    this._lastFrameEnd=0;
    if(!inWindow){
      if(this.touches===0)return true;
      this.touches--;
      this._lastTouchSpentFinal=this.touches===0;
    }
    if(gentle&&event.boxEntry&&this.effects.boxRefund&&!this._boxRefundUsed){
      this._boxRefundUsed=true;
      this.touches=Math.min(this.maxTouches,this.touches+this.effects.boxRefund);
      this._lastTouchSpentFinal=false;
    }
    return false;
  }

  _frameHit(event) {
    if(this.phase!=='live')return;
    this._lastFrameEnd=event.position?.z>0?1:-1;
    this._directOutsideShot=false;
    if(this.effects.woodworkCredit&&!this._woodworkUsed){
      this._woodworkUsed=true;
      this.touches=Math.min(this.maxTouches,this.touches+this.effects.woodworkCredit);
    }
  }

  _scoreGoal(offWoodwork,x,y) {
    const e=this.effects,shot=this._lastShot;
    const high=y>=FB.goalHeight*2/3,outer=Math.abs(x)>=FB.goalWidth/6,corner=high&&outer;
    const lastLife=this.lives===1;
    const finalStrike=!!shot&&this._lastTouchSpentFinal;
    let points=1+e.bonusGoal;
    if(this._firstTimeQualified)points+=e.firstTimeFinish;
    if(this._lastTouchOutsideBox)points+=e.doubleFromDistance;
    if(shot?.curved)points+=e.curveGoal;
    if(offWoodwork)points+=e.woodworkGoal;
    if(this._lastTouchLeft)points+=e.leftFootGoalBonus;
    if(this._lastTouchInstepVolley)points+=e.instepVolleyGoal;
    // Both volley trees can qualify on the same bounce. Award the higher one.
    points+=Math.max(shot?.volley?e.volleyGoal:0,shot?.halfVolley?e.halfVolleyGoal:0);
    if(shot?.switchShot)points+=e.switchGoal;
    if(shot?.boxShot)points+=e.boxGoal;
    if(shot?.reboundShot)points+=e.reboundGoal;
    if(outer&&shot?.farSide===Math.sign(x))points+=e.farGoal;
    if(shot?.dragshot)points+=e.dragshotGoal;
    if(high)points+=e.highGoal;
    if(lastLife)points+=e.clutchGoalOnLastLife;
    if(corner)points*=1+e.cornerDouble;
    if(lastLife&&finalStrike)points*=1+e.clutchDouble;
    if(e.doubleGoals)points*=2;
    this.goalValue=points;this.score+=points;
    if(this.drafts){
      const bonus=points*SHOT_BONUS_PER_LEVEL;
      e.shotStrength+=bonus;
      e.curve+=bonus;
      this.highScore=Math.max(this.highScore,this.score);
      this.runSummary.goals=this.score;
      if(points>1)this.runSummary.levels.push({from:this.score-points+2,to:this.score,attempts:0});
    }
    const healing=1+(high?e.highHeal:0)+(lastLife?e.clutchHeal:0);
    this.lives=Math.min(this.maxLives,this.lives+healing);
    this._goalCarry={corner:corner&&!!e.cornerTouch,lastShot:finalStrike&&!!e.lastShotCarry};
    if(e.distanceProtection&&this._shotDistance>=DISTANCE_BANK_METERS)this._distanceProtected=e.distanceProtection;
    if(e.firstTouchRetry&&this._firstTimeQualified)this._firstTouchRetryBanked=e.firstTouchRetry;
  }

  _resolve(outcome,offWoodwork=false,x=0,y=0) {
    if(this.phase!=='ready'&&this.phase!=='live')return null;
    if(outcome==='goal'){
      this._scoreGoal(offWoodwork,x,y);
    }else if(outcome==='out'&&offWoodwork&&this.phase==='live'&&this.effects.woodworkRetry){
      this._frameRetryReserve=this.effects.woodworkRetry-1;
      outcome='retry';
    }else if(this._frameRetryReserve>0){
      this._frameRetryReserve--;outcome='retry';
    }else if(outcome==='out'&&!offWoodwork&&this._directOutsideShot&&this.effects.distanceProtection&&this._distanceProtected){
      this._distanceProtected--;outcome='retry';
    }else if(this._firstTouchRetryBanked){
      this._firstTouchRetryBanked--;outcome='retry';
    }else if(this.lives===1&&this._lastChanceRetries<this.effects.lastChance){
      this._lastChanceRetries++;outcome='retry';
    }else{
      this.lives=Math.max(0,this.lives-1);
    }
    if(outcome!=='goal')this._goalCarry=null;
    this.outcome=outcome;this.resultAge=0;
    this.phase=this.lives>0?'result':'gameover';
    this._motion=null;this._motionObserved=false;
    return outcome;
  }

  update(dt,{ball,previous,events=[]}={}) {
    if(!this.active||!(dt>0)||!Number.isFinite(dt))return null;
    dt=Math.min(dt,.1);this.time+=dt;
    if(this.phase==='result'||this.phase==='gameover'){this.resultAge+=dt;return null;}
    if(this.phase==='reward')return null;
    if(!ball?.position||!ball.velocity)return null;
    const p=ball.position,v=ball.velocity,r=ball.radius??FB.ballRadius;
    if(!Number.isFinite(p.x+p.y+p.z+v.x+v.y+v.z))return this._resolve('miss');
    if(!this._motionObserved&&previous)this.observeMotion(previous,p,r,events,ball.offWoodwork);
    const motion=this._motion;
    const count=Math.min(events.length,motion?.eventCount??events.length);
    for(let i=0;i<count;i++){
      const event=events[i];
      if(event.type==='touch'){
        if(this._touch(event))return this._resolve('touches');
      }
      else if(event.type==='shot-curve'&&this._lastShot&&event.shot===this._lastShot){
        this._lastShot.curved=true;
      }
      else if(event.type==='frame'||event.type==='frame-graze')this._frameHit(event);
      else if(event.type==='save'||event.type==='obstacle-deflection'||
        (event.type==='net'&&event.footId==null)||(event.type==='scenery'&&event.material!=='earth')||
        (event.type==='keeper-contact'&&event.loosePart)){
        if(event.caught&&this.phase==='live')return this._resolve('saved');
        this._directOutsideShot=false;
        this._lastFrameEnd=0;
      }
    }
    this._motion=null;this._motionObserved=false;
    if(motion){
      if(motion.kind!=='goal'||this.phase==='live')return this._resolve(motion.kind,motion.offWoodwork??(this._lastFrameEnd===-1),motion.goalX,motion.goalY);
    }
    // Also handle a boundary state after a pause/relocalization without assuming
    // that a ball placed behind the goal entered through the mouth.
    if(Math.abs(p.x)>FB.halfWidth+r||p.z< -FB.halfLength-r||p.z>=FB.voidEdgeZ){
      return this._resolve('out',ball.offWoodwork??(this._lastFrameEnd===-1));
    }
    if(this.phase==='ready')return null;
    const speed=Math.hypot(v.x,v.y,v.z),grounded=p.y<=r+.045;
    this.settledAge=this.touches===0&&grounded&&speed<.16?this.settledAge+dt:0;
    if(this.settledAge>=.55)return this._resolve('touches');
    if(this.touches===0){
      // The horizontal dot product is positive when the distance to the
      // nearest point of the scoring mouth is increasing.
      const halfMouth=FB.goalWidth*.5-r;
      const dx=p.x-footballClamp(p.x,-halfMouth,halfMouth);
      const dz=p.z+FB.halfLength+r;
      this.awayFromGoalAge=dx*v.x+dz*v.z>0?this.awayFromGoalAge+dt:0;
      if(this.awayFromGoalAge>=AWAY_FROM_GOAL_SECONDS-1e-9)return this._resolve('touches');
    }else this.awayFromGoalAge=0;
    // The last shot gets time to complete its flight, bounces and goal-line
    // crossing. There is no time limit before shooting or with touches left.
    if(this.touches===0&&this.time-this.lastTouchTime>14)return this._resolve('touches');
    return null;
  }
}

export { FootballChallenge };
