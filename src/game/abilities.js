const PHASE_LABELS = ['I', 'II', 'III'];

const THREE_TOUCH_TREES = Object.freeze([
  ['first-time-finish', 'First-Time Finish', [
    ['Score with a genuine strike on first contact to add one goal.', {firstTimeFinish: 1}],
    ['First-touch shots gain 25% shot power.', {firstTouchStrength: .25}],
    ['A first-touch goal banks one retry. Replay a missed chance from the same spot. Holds one.', {firstTouchRetry: 1}]
  ]],
  ['double-from-distance', 'Double From Distance', [
    ['Score from outside the penalty area to add one goal.', {doubleFromDistance: 1}],
    ['Shots from outside the penalty area gain 25% forward pace.', {outsideShotPace: .25}],
    ['Score from 23 m or farther to bank a retry for an outside shot that goes straight out.', {distanceProtection: 1}]
  ]],
  ['bend-it', 'Wanna see a right curve?', [
    ['Amplify the natural sideways bend of every shot by 25%.', {shotCurveBonus: .25}],
    ['Amplify the natural sideways bend of every shot by 50% in total.', {shotCurveBonus: .25}],
    ['Score with a shot that bends even slightly in either direction to add one goal.', {curveGoal: 1}]
  ]],
  ['grass-cutter', 'Grass Cutter', [
    ['Firm ground shots have up to 40% less rolling resistance.', {grassCutter: 1}],
    ['Increase the rolling resistance reduction to 55%.', {grassCutter: 1}],
    ['Drive a knee-high ball downward to activate the bonus on landing.', {grassAirLanding: 1}]
  ]],
  ['volley-boost', 'Volley Boost', [
    ['Airborne strikes gain 25% shot strength.', {airShotStrength: .25}],
    ['Keep the volley bonus for 0.25 s after a bounce.', {volleyBounceGrace: .25}],
    ['Downward volleys retain more forward pace.', {volleyDriven: 1}]
  ]],
  ['woodwork-credit', 'Woodwork Credit', [
    ['The first post or bar hit each chance refunds one touch.', {woodworkCredit: 1}],
    ['A shot out directly off the frame costs a life but carries one touch to the next chance.', {woodworkCarry: 1}],
    ['Score off a post or the crossbar to add one goal.', {woodworkGoal: 1}]
  ]],
  ['quick-feet', 'Room Runner', [
    ['Move 10% faster. The extra run-up can add up to 10% shot speed.', {playerSpeed: .10}],
    ['Move 25% faster in total. The extra run-up can add up to 15% shot speed.', {playerSpeed: .15, runUpCapBonus: .05}],
    ['Player speed transfers more into the ball on shot. Removes the run-up bonus cap.', {uncappedRunUp: 1, shotStrength: .05}]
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
    ['Instep shots gain 10% shot power.', {instepShotStrength: .10}],
    ['Instep volleys gain 10% forward pace.', {instepVolleyPace: .10}],
    ['Score with an instep volley to add one goal.', {instepVolleyGoal: 1}]
  ], 10],
  ['left-foot-maestro', 'Left foot maestro', [
    ['Left-foot strikes gain 25% shot power.', {leftFootShotPace: .25}],
    ['Left-foot shots gain 25% sideways curve.', {leftFootCurve: .25}],
    ['Score with your left foot to add one goal.', {leftFootGoalBonus: 1}]
  ], 20],
  ['switch-hitter', 'Switch Hitter', [
    ['Control with one foot, then shoot with the other within 2 s for 10% more forward pace.', {switchPace: .10}],
    ['That opposite-foot shot also gains 15% sideways curve.', {switchCurve: .15}],
    ['Once per chance, that shot is free if it would spend a touch.', {switchFree: 1}]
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
    ['Shoot across goal from at least 4 m off centre to gain 10% sideways curve.', {farCurve: .10}],
    ['That cross-goal shot also gains 10% forward pace.', {farPace: .10}],
    ['Put that shot into the far outer third of the goal to add one goal.', {farGoal: 1}]
  ], 60],
  ['dragshot-expert', 'Dragshot expert', [
    ['Drag the ball with one boot, then launch it with the same boot for 25% more speed.', {dragshotPace: .25}],
    ['Your dragshots launch 50% faster in total.', {dragshotPace: .25}],
    ['Score with a dragshot to add one goal.', {dragshotGoal: 1}]
  ], 70, 'hot-streak'],
  ['half-volley', 'Half Volley', [
    ['Strike within 0.30 s of a bounce for 12% more shot power. Take the shot before your next control touch.', {halfVolleyStrength: .12}],
    ['The half-volley window extends to 0.50 s.', {halfVolleyWindow: .20}],
    ['Once per chance, a half-volley is free if it would spend a touch.', {halfVolleyFree: 1}]
  ], 80],
  ['top-bins', 'Top Bins', [
    ['Score in the upper third of the goal to restore one extra life.', {highHeal: 1}],
    ['Find either top corner to start the next chance with an extra touch.', {cornerTouch: 1}],
    ['Finish in both the upper third and an outer third of the goal to add one goal.', {cornerGoal: 1}]
  ], 90],
  ['clutch-captain', 'Clutch Captain', [
    ['Scoring on your last life restores one extra life.', {clutchHeal: 1}],
    ['Score with the strike that spends your final touch to carry one touch into the next chance.', {lastShotCarry: 1}],
    ['On your last life, score with that final-touch strike to add one goal.', {clutchGoal: 1}]
  ], 100]
].map(([treeId, name, phases, unlockAt=0, previousId]) => Object.freeze({
  id: treeId,
  name,
  unlockAt,
  previousId,
  phases: Object.freeze(phases.map(([description, effects], index) => Object.freeze({
    id: index === 0 ? treeId : `${treeId}-${index + 1}`,
    treeId,
    treeName: name,
    name: `${name} ${PHASE_LABELS[index]}`,
    phase: index + 1,
    description,
    effects: Object.freeze(effects)
  })))
})));

const THREE_TOUCH_RARES = Object.freeze([
  ['life-slot', '1 Life Slot', 'Add one life slot and refill one life.', {maxLives: 1}],
  ['extra-touch', 'Extra Touch', 'Add one touch to each chance.', {maxTouches: 1}],
  ['power-strike', 'Power Strike', 'Add 10% shot strength.', {shotStrength: .10}],
  ['extra-reroll', 'Extra Reroll', 'Reroll open cards once per future 3 Touch draft. Pinned trees stay in place.', {extraReroll: 1}, 25, 1],
  ['bonus-goal', 'Bonus Goal', 'Every finish earns one extra goal per copy.', {bonusGoal: 1}, 50],
  ['double-goals', 'Double Goals', 'Double the full value of each goal, including all bonuses.', {doubleGoals: 1}, 75, 1]
].map(([id, name, description, effects, unlockAt=0, maxStacks=Number.MAX_SAFE_INTEGER]) =>
  Object.freeze({id, name, description, rare: true, unlockAt, maxStacks, effects: Object.freeze(effects)})));

const THREE_TOUCH_ABILITIES = Object.freeze([...THREE_TOUCH_TREES, ...THREE_TOUCH_RARES]);

const THREE_TOUCH_BASE_EFFECTS = Object.freeze({
  shotStrength: 1, curve: 1, airShotStrength: 1, playerSpeed: 1,
  maxLives: 3, maxTouches: 3, keeperLevelOffset: 0, touchCooldown: .5,
  firstTimeFinish: 0, firstTouchStrength: 0, firstTouchRetry: 0,
  doubleFromDistance: 0, outsideShotPace: 0, distanceProtection: 0,
  shotCurveBonus: 0, curveGoal: 0, grassCutter: 0, grassAirLanding: 0, volleyBounceGrace: 0, volleyDriven: 0,
  woodworkCredit: 0, woodworkCarry: 0, woodworkGoal: 0, runUpCapBonus: 0, uncappedRunUp: 0,
  gentleTouchCooldown: 0, touchWindowStrength: 0,
  instepShotStrength: 0, instepVolleyPace: 0, instepVolleyGoal: 0,
  keeperReverseDelay: 0, keeperWrongFootParry: 0, lastChance: 0, lastLifeTouch: 0,
  leftFootShotPace: 0, leftFootCurve: 0, leftFootGoalBonus: 0,
  switchPace: 0, switchCurve: 0, switchFree: 0, boxRefund: 0, boxPace: 0, boxGoal: 0,
  reboundPace: 0, reboundWindow: 0, reboundGoal: 0, farCurve: 0, farPace: 0, farGoal: 0,
  dragshotPace: 0, dragshotGoal: 0, halfVolleyStrength: 0, halfVolleyWindow: 0, halfVolleyFree: 0,
  highHeal: 0, cornerTouch: 0, cornerGoal: 0, clutchHeal: 0, lastShotCarry: 0, clutchGoal: 0,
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

function buildAbilityEffects(levels) {
  const normalized = normalizeAbilityLevels(levels);
  const effects = {...THREE_TOUCH_BASE_EFFECTS};
  for (const ability of THREE_TOUCH_ABILITIES) {
    const level = normalized[ability.id];
    if (!level) continue;
    if (ability.rare) addAbilityEffects(effects, ability.effects, level);
    else for (let index = 0; index < level; index++) addAbilityEffects(effects, ability.phases[index].effects);
  }
  return effects;
}

export { THREE_TOUCH_ABILITIES, THREE_TOUCH_TREES, THREE_TOUCH_RARES, THREE_TOUCH_BASE_EFFECTS,
  availableTrees, availableRares, normalizeDeck, DECK_LIMITS, normalizeAbilityLevels, buildAbilityEffects, addAbilityEffects, continuesTouchWindow };
