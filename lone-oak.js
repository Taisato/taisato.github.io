import {FT} from '../../vendor/three.js';
import {OPEN_OAK} from '../config.js';

// Local coordinates are across the crown, height, and depth toward the pitch.
// The open fork faces the field, with a second layer of boughs behind it.
const {x:oakX,z:oakZ}=OPEN_OAK;
const tau=Math.PI*2;
const world=(across,y,depth,shade=1)=>[oakX+depth,y,oakZ-across,shade];
const bark=0x695746,youngBark=0x615343;

function bough(builder,path,sides,phase,colour=bark){
  const spine=path.map(([u,y,d])=>new FT.Vector3(oakX+d,y,oakZ-u));
  const tangent=new FT.Vector3(),across=new FT.Vector3(.87,.13,.47),around=new FT.Vector3();
  const rings=[];
  for(let i=0;i<spine.length;i++){
    const centre=spine[i],radius=path[i][3];
    tangent.subVectors(spine[Math.min(i+1,spine.length-1)],spine[Math.max(0,i-1)]).normalize();
    // Transport the last section's axes around bends to keep the flutes continuous.
    across.addScaledVector(tangent,-across.dot(tangent)).normalize();
    around.crossVectors(tangent,across);
    const ring=[];
    for(let j=0;j<sides;j++){
      const a=tau*j/sides+phase;
      const flute=1+.09*Math.sin(3*a+phase+.23*i)+.055*Math.cos(2*a-.22*i);
      const f=radius*flute*Math.cos(a+.045*i),g=radius*flute*Math.sin(a+.045*i)*.93;
      ring.push([centre.x+across.x*f+around.x*g,centre.y+across.y*f+around.y*g,
        centre.z+across.z*f+around.z*g,.90+.08*Math.cos(2*a+.13*i)]);
    }
    if(i){
      const prev=rings[i-1];
      for(let j=0;j<sides;j++){
        const k=(j+1)%sides;
        builder.quad(prev[j],prev[k],ring[k],ring[j],colour);
      }
    }
    rings.push(ring);
  }
}

function rootFlare(builder){
  const count=11,rim=[],shoulder=[],centre=world(.12,.22,.02,.56);
  for(let j=0;j<count;j++){
    const a=tau*j/count,r=1.77+.22*Math.cos(3*a+.3)+.19*Math.sin(2*a+.5);
    rim.push(world(r*Math.cos(a),-.032,r*.84*Math.sin(a),.95));
    shoulder.push(world(r*.54*Math.cos(a),.096+.037*Math.sin(a*4),r*.48*Math.sin(a),.72));
  }
  for(let j=0;j<count;j++){
    const k=(j+1)%count;
    builder.quad(rim[k],rim[j],shoulder[j],shoulder[k],0x554d35);
    builder.triangle(shoulder[k],shoulder[j],centre,0x514b34);
  }
}

// Compact connected ellipsoids form the oak's broad, broken crown. Each has
// a dark underside, an offset upper shoulder and a slightly uneven outer lip.
function leafCluster(builder,shape,seed){
  const [u,y,d,rx,ry,rz,colour]=shape;
  const n=7,angle=seed*2.399963,low=[],edge=[],high=[];
  // Leaf masses follow leaning boughs and have an asymmetric shoulder.
  // Tilt both axes so their lower edges do not line up across the crown.
  const tip=.27*Math.sin(angle+.4),bank=.25*Math.cos(angle-.7);
  const bottom=world(u+(.19+.19*Math.sin(angle))*rx,y-.85*ry,d-.17*rz,.86);
  const top=world(u-(.11+.18*Math.cos(angle))*rx,y+.91*ry,d+.17*rz,.99);
  for(let j=0;j<n;j++){
    const a=angle+tau*j/n,wave=Math.sin(3*a+seed);
    const radius=.98+.18*wave+.09*Math.sin(a*2-seed*.56);
    const point=(turn,r,h,shade)=>{
      const x=r*Math.cos(a+turn),z=r*Math.sin(a+turn);
      return world(u+rx*x,y+ry*h+rx*x*tip+rz*z*bank,d+rz*z,shade);
    };
    low.push(point(-.19,radius*(.70+.08*Math.cos(a)), -.52+.19*wave,.88+.04*wave));
    edge.push(point(.02,radius,.06+.22*Math.sin(a*2+.6),.93+.035*wave));
    high.push(point(.23,radius*.69,.61+.12*Math.sin(a+seed),.96+.035*wave));
  }
  for(let j=0;j<n;j++){
    const k=(j+1)%n;
    builder.triangle(bottom,low[j],low[k],colour);
    builder.quad(low[j],edge[j],edge[k],low[k],colour);
    builder.quad(edge[j],high[j],high[k],edge[k],colour);
    builder.triangle(high[j],top,high[k],colour);
  }
}

// Smaller, pointed sprays at the ends of the boughs break up the mass of
// the canopy. Each is a crooked spindle with one full shoulder near its base.
function terminalSpray(builder,shape,seed){
  const [u0,y0,d0,u1,y1,d1,width,height,colour]=shape;
  const du=u1-u0,dy=y1-y0,dd=d1-d0,length=Math.hypot(du,dd);
  const nx=-dd/length,nz=du/length,base=world(u0,y0,d0,.91),tip=world(u1,y1,d1,.94);
  const makeRing=(t,size)=>{
    const ring=[];
    for(let i=0;i<5;i++){
      const a=i*tau/5+.42*Math.sin(seed)+t*.65;
      const breadth=Math.cos(a)*width*size*(1+.12*Math.sin(2*a+seed));
      const yoff=Math.sin(a)*height*size,tangent=.08*Math.sin(a+seed);
      ring.push(world(u0+du*(t+tangent)+nx*breadth,y0+dy*t+yoff+.12*size,
        d0+dd*(t+tangent)+nz*breadth,.91+.055*Math.sin(a)));
    }
    return ring;
  };
  const full=makeRing(.31,1),taper=makeRing(.73,.65);
  // Across and up form a frame around the direction of growth.
  for(let i=0;i<5;i++){
    const k=(i+1)%5;
    builder.triangle(base,full[i],full[k],colour);
    builder.quad(full[i],taper[i],taper[k],full[k],colour);
    builder.triangle(taper[k],taper[i],tip,colour);
  }
}

export function buildLoneOak(builder){
  builder.surface('earth');builder.finish?.('earth');
  rootFlare(builder);
  builder.surface('wood');builder.finish?.('bark');
  // An old trunk bends twice before its leaders separate. The screen-facing
  // leader returns toward the centre and leaves a glimpse of sky in the fork.
  bough(builder,[[0,-.13,0,.60],[.23,.33,.06,.52],[.48,.89,.13,.46],[.36,1.42,.09,.39],
    [-.09,2.03,-.01,.35],[-.45,2.59,-.06,.33],[-.43,3.08,-.14,.28],[-.08,3.69,-.27,.23],
    [.31,4.23,-.33,.18],[.52,4.77,-.27,.135],[.28,5.54,-.20,.073]],9,.31);
  bough(builder,[[.14,1.53,.06,.33],[.69,1.84,.13,.28],[1.13,2.25,.25,.24],[1.04,2.88,.27,.20],
    [1.22,3.38,.28,.18],[1.84,3.77,.33,.14],[2.46,4.10,.44,.10],[2.91,4.62,.50,.045]],7,1.04);
  bough(builder,[[-.38,2.54,-.06,.28],[-.94,2.87,.13,.24],[-1.28,3.32,.19,.19],
    [-1.90,3.62,.30,.15],[-2.65,3.74,.34,.11],[-3.32,3.49,.47,.073],[-3.91,3.34,.52,.034]],7,.77);
  bough(builder,[[-1.91,3.62,.30,.13],[-2.12,4.03,.67,.10],[-2.59,4.20,1.05,.049]],5,2.11,youngBark);
  bough(builder,[[-.14,3.65,-.27,.17],[-.84,4.04,-.52,.14],[-1.53,4.18,-.81,.10],
    [-2.17,4.58,-.98,.067],[-2.40,5.06,-.93,.034]],6,2.14);
  bough(builder,[[.48,4.54,-.28,.14],[1.09,4.97,-.45,.12],[1.58,5.22,-.77,.087],
    [1.82,5.80,-.72,.046],[2.15,6.32,-.57,.024]],6,1.27,youngBark);
  bough(builder,[[1.27,3.43,.28,.135],[1.01,3.98,.66,.095],[1.21,4.39,1.26,.071],
    [1.51,4.72,1.67,.032]],5,2.70,youngBark);
  bough(builder,[[-.49,2.73,-.13,.19],[-.68,3.01,-.86,.13],[-.44,3.60,-1.47,.10],
    [.06,4.03,-1.89,.06],[.35,4.42,-2.16,.031]],6,.40);
  bough(builder,[[-1.27,3.37,.19,.10],[-1.42,3.88,.79,.075],[-1.21,4.29,1.21,.044]],5,1.6,youngBark);
  bough(builder,[[2.08,3.93,.39,.09],[2.48,4.29,-.06,.063],[3.00,4.43,-.29,.032]],5,1.3,youngBark);
  // Buttresses run out into the turf with embedded tips.
  for(const [a,reach,r] of [[-.19,1.77,.24],[.91,1.35,.17],[1.91,1.52,.20],
    [2.74,2.04,.26],[3.85,1.55,.18],[5.01,1.74,.21]]){
    const joint=(t,y,rad,twist)=>[.11+t*reach*Math.cos(a+twist),y,t*reach*Math.sin(a+twist)*.84,rad];
    bough(builder,[joint(.11,.34,r,0),joint(.40,.18,r*.77,.09),
      joint(.76,.074,r*.39,-.045),joint(1,-.016,r*.19,-.12)],5,a);
  }
  builder.surface('foliage');builder.finish?.('leaf');
  const silver=0x496349,oak=0x3e5b40,leaf=0x405e45,shade=0x334f3a,tip=0x526a48;
  const crowns=[
    // Rear and front layers interlock while leaving the trunk's fork open.
    [-2.10,4.90,-1.12,1.62,1.18,1.05,shade],[.06,4.72,-1.55,1.68,1.05,1.13,oak],
    [1.74,5.25,-1.27,1.59,1.24,1.15,leaf],[-.72,5.84,-.83,1.81,1.19,1.16,oak],
    [1.31,6.73,-.43,1.59,1.08,1.05,silver],[2.70,5.97,-.15,1.27,1.08,1.17,oak],
    [-2.62,5.27,-.16,1.39,1.13,1.03,leaf],[-1.67,6.08,-.10,1.62,1.05,1.10,silver],
    [-.02,6.33,.37,1.59,1.11,1.17,leaf],[1.60,5.84,.65,1.65,1.18,1.33,oak],
    [3.07,4.89,.21,1.15,.85,1.03,leaf],[2.48,4.44,.63,1.08,.70,.90,shade],
    [1.16,4.97,1.51,1.23,.81,.94,leaf],[-.71,5.21,1.26,1.49,.94,1.07,oak],
    [-2.36,4.78,.93,1.43,.89,1.03,leaf],[-3.48,4.10,.53,1.22,.91,.93,oak],
    [-4.08,3.47,.62,.94,.71,.72,shade],[-3.24,4.66,-.32,1.03,.69,.78,tip],
    [.64,7.05,-.21,.96,.65,.81,leaf]
  ];
  crowns.forEach((shape,i)=>leafCluster(builder,shape,i+1));
  const sprays=[
    // The longest bough droops and forks into two narrow leaf tips.
    [-3.61,3.83,.40, -4.95,3.48,.63, .49,.34,leaf],
    [-4.26,3.60,.55, -5.23,2.95,.49, .35,.34,oak],
    [-4.30,3.60,.52, -4.96,2.81,1.00, .30,.33,shade],
    [-3.69,3.77,.41, -4.15,2.84,1.36, .34,.35,silver],
    [-3.21,4.27,-.23,-4.73,3.93,-.61, .38,.38,leaf],
    [-3.49,4.42,-.22,-4.27,4.60,-1.03, .44,.32,oak],
    [-2.32,4.90,1.08,-3.39,4.22,1.48, .43,.39,silver],
    [-2.03,4.89,1.12,-2.61,3.98,1.44, .31,.39,leaf],
    // Offset front and rear sprays allow small glimpses of sky between lobes.
    [  .12,5.25,1.60, -.62,4.67,2.24, .39,.40,silver],
    [  .38,5.29,1.33,  .61,4.65,2.20, .43,.41,leaf],
    [ 1.77,4.92,1.38, 2.64,4.04,1.88, .37,.37,oak],
    [ 2.66,4.78,.70,  3.80,4.26,1.11, .38,.36,leaf],
    [ 3.13,4.88,.27,  4.49,4.46,.01, .42,.33,silver],
    [ 3.67,4.74,.01,  4.45,4.09,-.34, .27,.34,oak],
    // A few upward sprays break the dome's continuous roofline.
    [-1.76,6.03,-.12,-2.87,6.40,-.35, .50,.36,leaf],
    [-.81,6.45,-.58, -1.32,7.15,-.98, .51,.36,silver],
    [ .66,7.08,-.28,  1.54,7.76,-.61, .46,.29,oak],
    [ 1.96,6.39,-.32, 3.09,6.85,-.85, .49,.38,leaf]
  ];
  sprays.forEach((shape,i)=>terminalSpray(builder,shape,i+1));
  builder.finish?.(null);
}
