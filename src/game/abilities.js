import { ENHANCED_PHASES } from './enhanced-abilities.js';

const PHASE_LABELS = ['I', 'II', 'III'];

function makePhases(treeId, name, phases, enhanced = false) {
  return Object.freeze(phases.map(([description, effects], index) => Object.freeze({
    id: index === 0 ? treeId : `${treeId}-${index + 1}`,
    treeId,
    treeName: name,
    name: `${name} ${PHASE_LABELS[index]}`,
    phase: index + 1,
    enhanced,
    description,
    effects: Object.freeze(effects)
  })));
}

const THREE_TOUCH_TREES = Object.freeze([
  ['first-time-finish', 'First-Time Finish', [
    ['Score straight from your first touch for +1 goal.', {firstTimeFinish: 1}],
    ['Shoot first time for 15% more shot power.', {firstTouchStrength: .15}],
    ['A first-touch goal banks one retry. Replay a missed chance from the same spot. Holds one.', {firstTouchRetry: 1}]
  ]],
  ['double-from-distance', 'Double From Distance', [
    ['Score from outside the penalty area to add one goal.', {doubleFromDistance: 1}],
    ['Shoot from outside the penalty area for 15% more shot power.', {outsideShotStrength: .15}],
    ['Score from outside the box at 23 m or more. Bank a retry for an outside shot that goes straight out.', {distanceProtection: 1}]
  ]],
  ['bend-it', 'Wanna see a right curve?', [
    ['Amplify the natural sideways bend of every shot by 25%.', {shotCurveBonus: .25}],
    ['Amplify the natural sideways bend of every shot by 50% in total.', {shotCurveBonus: .25}],
    ['Score with a shot that bends even slightly in either direction to add one goal.', {curveGoal: 1}]
  ]],
  ['grass-cutter', 'Grass Cutter', [
    ['Drive the ball low along the turf for 15% more shot power.', {groundShotStrength: .15}],
    ['Firm ground shots gain 25% more sideways bend.', {groundShotCurve: .25}],
    ['Keep shots flatter. Every shot launches with 50% less vertical speed.', {shotLiftReduction: .50}]
  ]],
  ['volley-boost', 'Volley Boost', [
    ['Airborne strikes gain 25% shot strength.', {airShotStrength: .25}],
    ['Keep the volley bonus for 0.25 s after a bounce.', {volleyBounceGrace: .25}],
    ['Score with a volley for +1 goal. Shares this bonus with Half Volley.', {volleyGoal: 1}]
  ]],
  ['woodwork-credit', 'Woodwork Credit', [
    ['The first post or bar hit each chance refunds one touch.', {woodworkCredit: 1}],
    ['Hit the post or bar and go straight out to replay the chance from the same spot.', {woodworkRetry: 1}],
    ['Score off a post or the crossbar to add one goal.', {woodworkGoal: 1}]
  ]],
  ['quick-feet', 'Room Runner', [
    ['Move 10% faster. The extra run-up can add up to 10% shot speed.', {playerSpeed: .10}],
    ['Move 25% faster in total. The extra run-up can add up to 15% shot speed.', {playerSpeed: .15, runUpCapBonus: .05}],
    ['Your run-up can now add shot speed beyond the 15% cap.', {uncappedRunUp: 1, shotStrength: .10}]
  ]],
  ['touch-window', 'Touch Window', [
    ['Add 0.5 s to the gap needed to count a new touch.', {touchCooldown: .5}],
    ['Gentle touches open a 1.5 s window for your next touch or shot.', {gentleTouchCooldown: .5}],
    ['Shots gain 10% power for each earlier touch in the same window.', {touchWindowStrength: .10}]
  ]],
  ['keeper-setback', 'Keeper Setback', [
    ['The keeper plays 5 levels below the current difficulty.', {keeperLevelOffset: 5}],
    ['The keeper plays 10 levels below the current difficulty.', {keeperLevelOffset: 5}],
    ['The keeper plays 15 levels below the current difficulty.', {keeperLevelOffset: 5}]
  ]],
  ['last-chance', 'Last Chance', [
    ['Once per run, a miss on your last life gives a same-spot retry.', {lastChance: 1}],
    ['Start a chance or retry on your last life with one extra touch.', {lastLifeTouch: 1}],
    ['Your run can use two retries in total.', {lastChance: 1}]
  ]],
  ['instep', 'Instep Specialist', [
    ['Strike with your instep for 15% more shot power.', {instepShotStrength: .15}],
    ['Instep volleys gain 10% forward pace.', {instepVolleyPace: .10}],
    ['Score with an instep volley to add one goal.', {instepVolleyGoal: 1}]
  ], 10],
  ['left-foot-maestro', 'Left foot maestro', [
    ['Left-foot strikes gain 25% shot power.', {leftFootShotPace: .25}],
    ['Left-foot shots gain 25% sideways curve.', {leftFootCurve: .25}],
    ['Score with your left foot to add one goal.', {leftFootGoalBonus: 1}]
  ], 20],
  ['switch-hitter', 'Switch Hitter', [
    ['Control with one foot, then shoot with the other within 2 s for 15% more forward pace.', {switchPace: .15}],
    ['That opposite-foot shot gains 25% more sideways bend.', {switchCurve: .25}],
    ['Score with the opposite-foot shot for +1 goal.', {switchGoal: 1}]
  ], 30],
  ['box-raider', 'Box Raider', [
    ['Control outside the box, then control inside to refund one touch. Once per chance.', {boxRefund: 1}],
    ['Your first shot after that entry gains 10% forward pace if struck inside the box.', {boxPace: .10}],
    ['Score with that inside-box shot to add one goal.', {boxGoal: 1}]
  ], 40],
  ['second-ball', 'Second Ball', [
    ['Your first shot within 2 s of a keeper parry or a live frame rebound gains 15% forward pace.', {reboundPace: .15}],
    ['You have 4 s to reach the rebound and take that shot.', {reboundWindow: 2}],
    ['Score with that follow-up to add one goal.', {reboundGoal: 1}]
  ], 50],
  ['far-post', 'Far Post', [
    ['Shoot across goal from at least 4 m off centre for 25% more sideways bend.', {farCurve: .25}],
    ['That cross-goal shot gains 15% more forward pace.', {farPace: .15}],
    ['Put that shot into the far outer third of the goal to add one goal.', {farGoal: 1}]
  ], 60],
  ['dragshot-expert', 'Dragshot expert', [
    ['Drag the ball with one boot, then launch it with the same boot for 25% more speed.', {dragshotPace: .25}],
    ['Your dragshots launch 50% faster in total.', {dragshotPace: .25}],
    ['Score with a dragshot to add one goal.', {dragshotGoal: 1}]
  ], 70, 'hot-streak'],
  ['half-volley', 'Half Volley', [
    ['Shoot within 0.30 s of a bounce, before another control touch, for 12.5% more power.', {halfVolleyStrength: .125}],
    ['You have 0.60 s after the bounce to strike a half-volley.', {halfVolleyWindow: .30}],
    ['Score with a half-volley for +1 goal. Shares this bonus with Volley Boost.', {halfVolleyGoal: 1}]
  ], 80],
  ['top-bins', 'Top Bins', [
    ['Score in the upper third for +1 goal and one extra life.', {highGoal: 1, highHeal: 1}],
    ['Find either top corner to start the next chance with an extra touch.', {cornerTouch: 1}],
    ['Find either top corner to double the full value of the goal.', {cornerDouble: 1}]
  ], 90],
  ['clutch-captain', 'Clutch Captain', [
    ['Score on your last life for +1 goal and one extra life.', {clutchGoalOnLastLife: 1, clutchHeal: 1}],
    ['Score with the strike that spends your final touch to carry one touch into the next chance.', {lastShotCarry: 1}],
    ['On your last life, score with your final touch to double the full value of the goal.', {clutchDouble: 1}]
  ], 100]
].map(([treeId, name, phases, unlockAt=0, previousId]) => Object.freeze({
  id: treeId,
  name,
  unlockAt,
  previousId,
  phases: makePhases(treeId, name, phases),
  enhancedPhases: makePhases(treeId, name, ENHANCED_PHASES[treeId], true)
})));

const THREE_TOUCH_RARES = Object.freeze([
  ['life-slot', '1 Life Slot', 'Add one life slot and refill one life.', {maxLives: 1}],
  ['extra-touch', 'Extra Touch', 'Add one touch to each chance.', {maxTouches: 1}],
  ['power-strike', 'Power Strike', 'Gain 25% shot power on every shot. Each copy adds another 25%.', {shotStrength: .25, flatShotPower: .25}],
  ['extra-reroll', 'Extra Reroll', 'Reroll open cards once per future 3 Touch draft. Pinned trees stay in place.', {extraReroll: 1}, 25, 1],
  ['bonus-goal', 'Bonus Goal', 'Every finish earns one extra goal per copy.', {bonusGoal: 1}, 50],
  ['double-goals', 'Double Goals', 'Double the full value of each goal, including all bonuses.', {doubleGoals: 1}, 75, 1]
].map(([id, name, description, effects, unlockAt=0, maxStacks=Number.MAX_SAFE_INTEGER]) =>
  Object.freeze({id, name, description, rare: true, unlockAt, maxStacks, effects: Object.freeze(effects)})));

const THREE_TOUCH_ABILITIES = Object.freeze([...THREE_TOUCH_TREES, ...THREE_TOUCH_RARES]);

const THREE_TOUCH_BASE_EFFECTS = Object.freeze({
  shotStrength: 1, flatShotPower: 0, curve: 1, airShotStrength: 1, playerSpeed: 1,
  maxLives: 3, maxTouches: 3, keeperLevelOffset: 0, touchCooldown: .5,
  firstTimeFinish: 0, firstTouchStrength: 0, firstTouchRetry: 0,
  doubleFromDistance: 0, outsideShotStrength: 0, distanceProtection: 0,
  shotCurveBonus: 0, curveGoal: 0, groundShotStrength: 0, groundShotCurve: 0, shotLiftReduction: 0,
  volleyBounceGrace: 0, volleyGoal: 0,
  woodworkCredit: 0, woodworkRetry: 0, woodworkGoal: 0, runUpCapBonus: 0, uncappedRunUp: 0,
  gentleTouchCooldown: 0, touchWindowStrength: 0,
  instepShotStrength: 0, instepVolleyPace: 0, instepVolleyGoal: 0,
  keeperReverseDelay: 0, keeperWrongFootParry: 0, lastChance: 0, lastLifeTouch: 0,
  leftFootShotPace: 0, leftFootCurve: 0, leftFootGoalBonus: 0,
  switchPace: 0, switchCurve: 0, switchGoal: 0, boxRefund: 0, boxPace: 0, boxGoal: 0,
  reboundPace: 0, reboundWindow: 0, reboundGoal: 0, farCurve: 0, farPace: 0, farGoal: 0,
  dragshotPace: 0, dragshotGoal: 0, halfVolleyStrength: 0, halfVolleyWindow: 0, halfVolleyGoal: 0,
  highHeal: 0, highGoal: 0, cornerTouch: 0, cornerDouble: 0,
  clutchHeal: 0, clutchGoalOnLastLife: 0, lastShotCarry: 0, clutchDouble: 0,
  extraReroll: 0, bonusGoal: 0, doubleGoals: 0
});

function continuesTouchWindow(gap, effects, gentle, previousGentle) {
  const base = effects.touchCooldown ?? THREE_TOUCH_BASE_EFFECTS.touchCooldown;
  const extension = effects.gentleTouchCooldown ?? 0;
  const duration = base + (gentle || previousGentle ? extension : 0);
  return gap < duration - 1e-9;
}

function availableTrees(highScore,extraTreeIds=[]) {
  return THREE_TOUCH_TREES.filter(tree=>tree.unlockAt<=highScore||extraTreeIds.includes(tree.id));
}
function availableRares(highScore) {
  return THREE_TOUCH_RARES.filter(rare=>rare.unlockAt<=highScore);
}

const DECK_LIMITS=Object.freeze({trees:10,rares:3});

function normalizeDeck(deck,highScore=0,extraTreeIds=[]) {
  function choose(candidates,field) {
    const ids=[];
    const requested=Array.isArray(deck?.[field])?deck[field]:[];
    for(const id of requested) {
      const match=candidates.find(ability=>ability.id===id||(ability.previousId&&ability.previousId===id));
      if(match&&!ids.includes(match.id))ids.push(match.id);
      if(ids.length===DECK_LIMITS[field])break;
    }
    for(const ability of candidates){
      if(ids.length===DECK_LIMITS[field])break;
      if(!ids.includes(ability.id))ids.push(ability.id);
    }
    return Object.freeze(ids);
  }
  return Object.freeze({trees:choose(availableTrees(highScore,extraTreeIds),'trees'),rares:choose(availableRares(highScore),'rares')});
}

function normalizeAbilityLevels(levels,highScore=Infinity,extraTreeIds=[]) {
  const normalized = {};
  for (const ability of THREE_TOUCH_ABILITIES) {
    const level = levels?.[ability.id] ?? (ability.previousId && levels?.[ability.previousId]);
    if ((ability.unlockAt<=highScore||(!ability.rare&&extraTreeIds.includes(ability.id))) && Number.isSafeInteger(level) && level > 0) {
      normalized[ability.id] = Math.min(ability.rare ? ability.maxStacks : ability.phases.length,level);
    }
  }
  return normalized;
}

function addAbilityEffects(effects, added, multiplier = 1) {
  for (const [stat, amount] of Object.entries(added)) effects[stat] += amount * multiplier;
}

function buildAbilityEffects(levels, enhancedIds = []) {
  const normalized = normalizeAbilityLevels(levels);
  const enhanced = new Set(enhancedIds);
  const effects = {...THREE_TOUCH_BASE_EFFECTS};
  for (const ability of THREE_TOUCH_ABILITIES) {
    const level = normalized[ability.id];
    if (!level) continue;
    if (ability.rare) addAbilityEffects(effects, ability.effects, level);
    else {
      const phases = enhanced.has(ability.id) ? ability.enhancedPhases : ability.phases;
      for (let index = 0; index < level; index++) addAbilityEffects(effects, phases[index].effects);
    }
  }
  return effects;
}

export { THREE_TOUCH_ABILITIES, THREE_TOUCH_TREES, THREE_TOUCH_RARES, THREE_TOUCH_BASE_EFFECTS,
  availableTrees, availableRares, normalizeDeck, DECK_LIMITS, normalizeAbilityLevels, buildAbilityEffects, addAbilityEffects, continuesTouchWindow };
