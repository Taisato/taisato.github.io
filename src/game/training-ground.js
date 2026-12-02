import { FB } from '../config.js';

// Spacing across and behind a row, in metres relative to the shooting angle.
const rows = [
  [[[0,0]]],
  [[[-.46,0],[.46,0]], [[-.68,0],[.68,1.65]]],
  [[[-.91,0],[0,.06],[.91,0]], [[-.55,0],[.55,.05],[-.65,2.05]],
    [[-.85,0],[.60,1.20],[-.55,2.90]]],
  [[[-.91,0],[0,.05],[.91,0],[.60,2.10]],
    [[-.62,0],[.55,.08],[-.58,2],[.74,2.12]]]
];
const insidePost = FB.goalWidth/2 - FB.ballRadius - FB.postRadius;
const stanceRadius = kind => kind==='hurdle' ? .55 : .425;
const radians = Math.PI/180;
const PRACTICE_OBSTACLE_LIMIT=6;

// Search a few nearby shooting lanes, starting on the player's actual heading.
// The front face of all three models points along local +Z.
function practiceObstaclePlacement(kind,head,forward,ball,keeper,props) {
  const length=Math.hypot(forward.x,forward.z);
  if(!(length>.001)||!Number.isFinite(head.x+head.z+length))return null;
  const fx=forward.x/length,fz=forward.z/length,r=stanceRadius(kind);
  for(const distance of [3.8,5.25,2.4,6.7]){
    for(const across of [0,1.22,-1.22,2.44,-2.44]){
      const x=head.x+fx*distance-fz*across,z=head.z+fz*distance+fx*across;
      if(Math.abs(x)+r>FB.halfWidth||z-r<-FB.halfLength||z+r>-FB.halfwayFadeMetres*.5)continue;
      // Leave space for the keeper to come off his line and dive across goal.
      if(Math.abs(x)<FB.goalWidth*.5+1+r&&z<-FB.halfLength+FB.goalAreaDepth+r)continue;
      if(Math.hypot(x-ball.x,z-ball.z)<r+FB.ballRadius+.28||Math.hypot(x-keeper.x,z-keeper.z)<r+1.25)continue;
      if(props.some(p=>{
        const height=p.kind==='hurdle'?.44:1.9;
        const footprint=stanceRadius(p.kind)+height*Math.abs(Math.sin(p.angle));
        return Math.hypot(x-p.x,z-p.z)<r+footprint+.08;
      }))continue;
      return {kind,x,z,yaw:Math.atan2(head.x-x,head.z-z),seed:Math.floor(Math.random()*0x7fffffff)};
    }
  }
  return null;
}

// Project the entire footprint onto the goal, including room for the ball.
// Treat even the open steel bars as solid when reserving a shooting lane.
function widestLane(layout, shooterX, shooterDepth) {
  const spans = [];
  for (const prop of layout) {
    const side = (prop.kind==='hurdle' ? .53 : .38) + FB.ballRadius;
    const fore = .32 + FB.ballRadius;
    const cs = Math.cos(prop.yaw), sn = Math.sin(prop.yaw);
    let left = Infinity, right = -Infinity;
    for (const x of [-side,side]) for (const z of [-fore,fore]) {
      const depth = prop.z+FB.halfLength-x*sn+z*cs;
      const target = shooterX+(prop.x+x*cs+z*sn-shooterX)*shooterDepth/(shooterDepth-depth);
      left=Math.min(left,target);right=Math.max(right,target);
    }
    spans.push([left,right]);
  }
  spans.sort((a,b)=>a[0]-b[0]);
  let at=-insidePost, best=0;
  for(const [left,right] of spans){
    best=Math.max(best,Math.min(left,insidePost)-at);
    at=Math.max(at,right);
  }
  return Math.max(best,insidePost-at);
}

class FootballTrainingGround {
  constructor(random=Math.random) {
    this.random=random;
    this.clear();
  }

  clear() { this.score=null;this.layout=[]; }

  enterLevel(score,ball) {
    if(score===this.score||!ball)return false;
    this.score=score;
    const hadProps=this.layout.length>0;
    // Sample only when entering a playable score. A clear pitch is a roll
    // worth remembering too, including when a miss changes the starting spot.
    const ramp=Math.max(0,Math.min(1,(score-20)/30));
    const chance=score<10?0:.50+.40*ramp;
    this.layout=chance>0&&this.random()<chance?this.build(score,ball):[];
    return hadProps||this.layout.length>0;
  }

  build(score,ball) {
    const random=this.random;
    const count=1+Number(score>=24)+Number(score>=48)+Number(score>=78);
    const depth=FB.halfLength+ball.z;
    const minSpawn=11+6*(1-Math.exp(-score/6)); // Closest possible new chance at this score.
    const sign=random()<.5?-1:1;
    const aim=sign*(count===1?.60+random()*1.20:.35+random()*.72);
    const heading=Math.atan2(ball.x-aim,depth);
    const cs=Math.cos(heading),sn=Math.sin(heading);
    const recipes=rows[count-1],recipe=recipes[Math.floor(random()*recipes.length)];
    const base=8.05+random()*1.02;
    const originX=aim+(ball.x-aim)*base/depth;
    const props=[];
    for(let i=0;i<recipe.length;i++){
      let [across,behind]=recipe[i];
      across*=sign;
      const z=base+behind*cs-across*sn;
      // The late back row remains clear of all future retry starting positions.
      const safeDepth=Math.max(FB.goalAreaDepth+2.10,Math.min(minSpawn-4.1,z));
      let kind=score<17||random()>(score>=48?.57:.40)?'cardboard':'metal';
      if((i===2&&score>=48&&random()<.58)||(i===1&&score>=32&&random()<.28))kind='hurdle';
      const startX=originX+across*cs+behind*sn;
      const facing=random(),jitter=random()*2-1;
      const prop={kind,x:startX,z:safeDepth-FB.halfLength,yaw:0,seed:Math.floor(random()*0x7fffffff)};
      // If the row would close the entire mouth from another retry angle,
      // move its last defender to the wing where it guards a dribbling route.
      for(const wing of [0,2.4,-2.4,3.8,-3.8,5.2,-5.2]){
        prop.x=startX+wing*sign;
        if(props.some(other=>Math.hypot(prop.x-other.x,prop.z-other.z)<
          stanceRadius(prop.kind)+stanceRadius(other.kind)+.03))continue;
        // Most equipment is set out square to the end line. Occasionally
        // turn a piece toward the shooter or leave it a few degrees askew.
        const toShooter=Math.atan2(ball.x-prop.x,ball.z-prop.z);
        const angle=facing<.65?jitter*1.5*radians:
          toShooter+(facing<.86?0:jitter*12*radians);
        prop.yaw=Math.max(-28*radians,Math.min(28*radians,angle));
        props.push(prop);
        let open=widestLane(props,ball.x,depth)>=1.25;
        for(let d=minSpawn;open&&d<=28;d+=2){
          for(let x=-18;open&&x<=18;x+=.75)open=widestLane(props,x,d)>=1.00;
        }
        if(open)break;
        props.pop();
      }
    }
    return props;
  }
}

export { FootballTrainingGround, PRACTICE_OBSTACLE_LIMIT, practiceObstaclePlacement };
