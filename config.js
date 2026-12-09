

const FB = Object.freeze({
  length:105, width:68, halfLength:52.5, halfWidth:34,
  halfwayFadeMetres:28, freeroamSpawnInset:6, voidEdgeZ:-1.13,
  goalWidth:7.32, goalHeight:2.44, goalDepth:2.4, postRadius:.06, goalAreaDepth:5.5, penaltyDepth:16.5,
  ballRadius:.11, ballMass:.43, gravity:9.81, fixedStep:1/120,
  walkSpeed:4.3, sprintSpeed:5.8, turnSpeed:1.8
});
const footballClamp = (value,min,max)=>Math.max(min,Math.min(max,value));
export const EXPLORE_LIMITS=Object.freeze({halfWidth:61,backZ:-85});
export const OPEN_OAK=Object.freeze({x:-55,z:-41});
// Allow a visit to the oak through the west verge. At either end the
// walking boundary curves back to the usual five metres beyond the line.
export function openPitchWestLimit(z){
  const normal=-FB.halfWidth-5;
  const t=footballClamp((22-Math.abs(z-OPEN_OAK.z))/16,0,1);
  return normal+(OPEN_OAK.x-4-normal)*t*t*(3-2*t);
}
const KEEPER_FREEROAM_LEVEL = 75;
const FINALE_START_GOALS = 80;
const BASE_GAME_GOALS = 100;

const SKY_OPTIONS = Object.freeze([
  {id:'quiet-orbit',name:'Blue'},
  {id:'solar-edge',name:'Amber'},
  {id:'violet-hour',name:'Violet'},
  {id:'jade',name:'Jade'},
  {id:'crimson',name:'Crimson'},
  {id:'turquoise',name:'Turquoise'},
  {id:'gold',name:'Gold'},
  {id:'indigo',name:'Indigo'},
  {id:'rose',name:'Rose'},
  {id:'lime',name:'Lime'}
].map(Object.freeze));
const CHALLENGE_SKIES = Object.freeze([
  'violet-hour', 'indigo', 'quiet-orbit', 'turquoise', 'jade',
  'lime', 'gold', 'solar-edge', 'rose', 'crimson'
]);
const SURROUNDINGS_OPTIONS = Object.freeze([
  {id:'open',name:'Open pitch',stage:0},
  {id:'woodland',name:'Woodland',stage:1},
  {id:'outpost',name:'Forest outpost',stage:2},
  {id:'pine',name:'Pine ground',stage:3},
  {id:'terrace',name:'Twin stands',stage:4},
  {id:'pavilions',name:'Pavilion ground',stage:5},
  {id:'corner-stand',name:'Corner stand',stage:6},
  {id:'grandstand',name:'Grandstand',stage:7},
  {id:'floodlight-arena',name:'Floodlight Arena',stage:8},
  {id:'finals-stadium',name:'Finals Stadium',stage:9}
].map(Object.freeze));
export { FB, footballClamp, KEEPER_FREEROAM_LEVEL, FINALE_START_GOALS, BASE_GAME_GOALS, SKY_OPTIONS, CHALLENGE_SKIES, SURROUNDINGS_OPTIONS };
