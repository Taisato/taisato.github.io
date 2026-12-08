// Each entry is the new effect earned at that phase. Values from earlier phases
// stay active. Percentage text that says “total” includes those earlier phases.
export const ENHANCED_PHASES = {
  'first-time-finish': [
    ['Score straight from your first touch for +2 goals.', {firstTimeFinish: 2}],
    ['Shoot first time for 25% more shot power.', {firstTouchStrength: .25}],
    ['A first-touch goal stocks two same-spot retries. Holds two.', {firstTouchRetry: 2}]
  ],
  'double-from-distance': [
    ['Score from outside the penalty area for +2 goals.', {doubleFromDistance: 2}],
    ['Outside-box shots gain 25% power.', {outsideShotStrength: .25}],
    ['Score from outside the box at 23 m or more to stock two retries for outside shots that go straight out. Holds two.', {distanceProtection: 2}]
  ],
  'bend-it': [
    ['Shots with natural sideways bend curve 40% more.', {shotCurveBonus: .40}],
    ['Shots with natural sideways bend curve 80% more in total.', {shotCurveBonus: .40}],
    ['Score with even a gentle bend in either direction for +2 goals.', {curveGoal: 2}]
  ],
  'grass-cutter': [
    ['Firm shots along the turf gain 25% power.', {groundShotStrength: .25}],
    ['Firm ground shots gain 40% more sideways bend.', {groundShotCurve: .40}],
    ['Every shot launches with 75% less vertical speed.', {shotLiftReduction: .75}]
  ],
  'volley-boost': [
    ['Airborne strikes gain 40% shot power.', {airShotStrength: .40}],
    ['Keep the volley bonus for 0.50 s after a bounce.', {volleyBounceGrace: .50}],
    ['Score with a volley for +2 goals. Shares the higher bonus with Half Volley.', {volleyGoal: 2}]
  ],
  'woodwork-credit': [
    ['Your first post or crossbar hit of the chance refunds up to two spent touches.', {woodworkCredit: 2}],
    ['Go straight out off the frame to retry. If that replay also fails, take one more from the same spot.', {woodworkRetry: 2}],
    ['Score in off a post or the crossbar for +2 goals.', {woodworkGoal: 2}]
  ],
  'quick-feet': [
    ['Move 15% faster. The extra run-up can add up to 15% shot speed.', {playerSpeed: .15, runUpCapBonus: .05}],
    ['Move 40% faster in total. The extra run-up can add up to 25% shot speed.', {playerSpeed: .25, runUpCapBonus: .10}],
    ['Removes the 25% cap on the extra shot speed from your run-up.', {uncappedRunUp: 1, shotStrength: .15}]
  ],
  'touch-window': [
    ['Contacts less than 1.5 s apart count as one touch.', {touchCooldown: 1}],
    ['A gentle contact on either end extends the window to 2.5 s.', {gentleTouchCooldown: 1}],
    ['Shots gain 15% power for each earlier contact in the same window.', {touchWindowStrength: .15}]
  ],
  'keeper-setback': [
    ['The keeper plays 10 levels below the current difficulty.', {keeperLevelOffset: 10}],
    ['The keeper now plays 20 levels below the current difficulty.', {keeperLevelOffset: 10}],
    ['The keeper now plays 30 levels below the current difficulty, down to level zero.', {keeperLevelOffset: 10}]
  ],
  'last-chance': [
    ['Twice per run, a miss on your last life gives you a same-spot retry.', {lastChance: 2}],
    ['Start each chance or retry on your last life with two extra touches.', {lastLifeTouch: 2}],
    ['You can now use four final-life retries per run in total.', {lastChance: 2}]
  ],
  'instep': [
    ['Strike with your instep for 25% more shot power.', {instepShotStrength: .25}],
    ['Instep volleys gain 15% forward pace.', {instepVolleyPace: .15}],
    ['Score with an instep volley for +2 goals.', {instepVolleyGoal: 2}]
  ],
  'left-foot-maestro': [
    ['Left-foot strikes gain 40% shot power.', {leftFootShotPace: .40}],
    ['Left-foot shots gain 40% more sideways curve.', {leftFootCurve: .40}],
    ['Score with your left foot for +2 goals.', {leftFootGoalBonus: 2}]
  ],
  'switch-hitter': [
    ['Control with one foot, then shoot with the other within 2 s for 25% more forward pace.', {switchPace: .25}],
    ['That opposite-foot shot gains 40% more sideways bend.', {switchCurve: .40}],
    ['Score with that opposite-foot shot for +2 goals.', {switchGoal: 2}]
  ],
  'box-raider': [
    ['Control outside the box, then control inside to refund up to two spent touches. Once per chance.', {boxRefund: 2}],
    ['Your first shot after that entry gains 15% forward pace if struck inside the box.', {boxPace: .15}],
    ['Score with that inside-box shot for +2 goals.', {boxGoal: 2}]
  ],
  'second-ball': [
    ['Your first shot within 2 s of a keeper parry or live frame rebound gains 25% forward pace.', {reboundPace: .25}],
    ['You now have 6 s to reach the rebound and take that shot.', {reboundWindow: 4}],
    ['Score with that rebound shot for +2 goals.', {reboundGoal: 2}]
  ],
  'far-post': [
    ['Shoot across goal from at least 4 m off centre for 40% more sideways bend.', {farCurve: .40}],
    ['That cross-goal shot gains 25% forward pace.', {farPace: .25}],
    ['Finish in the far outer third with that shot for +2 goals.', {farGoal: 2}]
  ],
  'dragshot-expert': [
    ['Drag with one boot and launch with the same boot for 40% more speed.', {dragshotPace: .40}],
    ['Your dragshots launch 80% faster in total.', {dragshotPace: .40}],
    ['Score with a dragshot for +2 goals.', {dragshotGoal: 2}]
  ],
  'half-volley': [
    ['Strike within 0.30 s of a bounce, before another control touch, for 20% more power.', {halfVolleyStrength: .20}],
    ['You now have 0.90 s after the bounce to strike a half-volley.', {halfVolleyWindow: .60}],
    ['Score with a half-volley for +2 goals. Shares the higher bonus with Volley Boost.', {halfVolleyGoal: 2}]
  ],
  'top-bins': [
    ['Score in the upper third for +2 goals and two extra lives, up to your life cap.', {highGoal: 2, highHeal: 2}],
    ['Find either top corner to start the next chance with two extra touches.', {cornerTouch: 2}],
    ['Put it in either top corner to triple the full value of the goal.', {cornerDouble: 2}]
  ],
  'clutch-captain': [
    ['Score on your final life for +2 goals and two extra lives, up to your life cap.', {clutchGoalOnLastLife: 2, clutchHeal: 2}],
    ['Score with the strike that spends your last touch to carry two touches into the next chance.', {lastShotCarry: 2}],
    ['Score with your last touch on your last life to triple the full value of the goal.', {clutchDouble: 2}]
  ]
};
