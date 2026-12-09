import {benchSections} from './bench-sections.js';

// Local dimensions are metres. The seats face the pitch along +X.
const X=[1,0,0], Y=[0,1,0], Z=[0,0,1];

export function box(builder,centre,u,v,w,colour,faceLight=0) {
  const point=(i,j,k)=>centre.map((p,n)=>p+i*u[n]+j*v[n]+k*w[n]);
  const a=point(-1,-1,-1), b=point(1,-1,-1), c=point(1,1,-1), d=point(-1,1,-1);
  const e=point(-1,-1,1), f=point(1,-1,1), g=point(1,1,1), h=point(-1,1,1);
  builder.quad(d,h,g,c,colour);builder.quad(a,b,f,e,colour);
  if(faceLight){
    const face=[e,f,g,h].map(point=>[...point,1,faceLight]);
    builder.quad(...face,colour);
  }else builder.quad(e,f,g,h,colour);
  builder.quad(b,a,d,c,colour);
  builder.quad(a,e,h,d,colour);builder.quad(f,b,c,g,colour);
}

const scaled=(axis,n)=>axis.map(value=>value*n);

export function plate(builder,cx,cy,cz,sx,sy,sz,colour) {
  box(builder,[cx,cy,cz],scaled(X,sx/2),scaled(Y,sy/2),scaled(Z,sz/2),colour);
}

export function tube(builder,from,to,width,colour){
  const half=to.map((value,i)=>(value-from[i])*.5);
  const length=Math.hypot(...half), [x,y,z]=scaled(half,1/length);
  const flat=Math.hypot(x,z);
  const across=flat?[z/flat,0,-x/flat]:X;
  const back=[-across[2]*y,across[2]*x-across[0]*z,across[0]*y];
  box(builder,from.map((value,i)=>value+half[i]),scaled(across,width*.5),half,scaled(back,width*.5),colour);
}

function bleachers(builder){
  const cx=-41.9,cz=-37.5;
  const frame=0x586668,guard=0x7b8985,tread=0x697876,seat=0x8b9b99;
  const part=(x,y,z,w,h,l,colour)=>plate(builder,cx+x,y,cz+z,w,h,l,colour);
  const strut=(a,b,w,colour)=>tube(builder,[cx+a[0],a[1],cz+a[2]],[cx+b[0],b[1],cz+b[2]],w,colour);
  const seatX=i=>1.14-.79*i, seatY=i=>.52+.47*i;

  // Four trestles carry the bench and footboard extrusions. Splayed rear braces
  // and a continuous top rail leave open sky between the rows.
  for(const z of [-4.54,-1.5,1.51,4.52]){
    for(const x of [1.32,-1.57]){
      builder.finish?.('concrete');
      part(x,-.015,z,.46,.25,.44,0x676d65);
      builder.finish?.('metal');
      part(x,.12,z,.23,.04,.22,0x475553);
    }
    strut([1.32,.11,z],[1.32,.39,z],.085,frame);
    strut([-1.57,.11,z],[-1.57,2.01,z],.095,frame);
    strut([1.45,.27,z],[-1.64,1.93,z],.14,frame);
    strut([1.32,.18,z],[-1.57,1.59,z],.071,frame);
    strut([-1.57,.15,z],[-.16,1.12,z],.075,frame);
    strut([-1.57,1.95,z],[-1.57,3.01,z],.067,guard);
    for(let i=0;i<4;i++){
      const x=seatX(i),y=seatY(i);
      strut([x,y-.27,z],[x,y-.04,z],.075,frame);
    }
  }
  for(const y of [2.26,2.61,3.01])
    part(-1.57,y,0,.07,.07,9.42,guard);
  for(let i=0;i<4;i++){
    const x=seatX(i),y=seatY(i);
    benchSections(builder,'metal',-4.81,3.71,10,(l,r,i)=>{
      part(x,y,(l+r)/2,.43,.09,r-l,seat);
      const a=i===0?l+.01:l,b=i===9?r-.01:r;
      part(x+.19,y-.058,(a+b)/2,.046,.069,b-a,0x728989);
    });
    if(i>0)part(x+.36,y-.39,-.55,.48,.068,8.49,tread);
    // The full-width aisle at the near end has one half-rise between rows.
    for(let j=0;j<2;j++)
      part(x+.42-.395*j,y-.36+.235*j,4.23,.397,.094,.99,tread);
  }
  for(const z of [-4.67,4.69]){
    strut([-1.57,3.01,z],[1.43,1.22,z],.077,guard);
    strut([1.43,.30,z],[1.43,1.22,z],.07,guard);
    strut([-.14,1.11,z],[-.14,2.15,z],.063,guard);
  }
  // Longitudinal diagonal bracing is visible through the gaps between seats.
  for(const z of [-4.54,1.51])strut([-1.56,.18,z],[-1.56,1.84,z+3.00],.082,frame);
}

function bleacherWalkSurface(builder){
  const cx=-41.9,cz=-37.5;
  const front=1.355,back=-1.57,toe=1.98,farEnd=-4.67,nearEnd=4.69,aisle=3.72;
  const rowRise=.47/.79;
  const point=(x,y,z)=>[cx+x,y,cz+z];

  // The rolled edges of the individual boards leave small gaps. Give boots
  // continuous support between board tops, including the end aisle, whose
  // treads sit about 11 cm lower than the seats at the same depth.
  const height=(x,z)=>{
    const across=Math.min(1,Math.max(0,(z-aisle)/.22));
    const seat=.565+rowRise*(1.14-Math.max(-1.23,Math.min(x,front)));
    const y=seat-.108*across;
    return x>front?y*(toe-x)/(toe-front):y;
  };
  const top=(x,z)=>point(x,height(x,z),z);
  const strip=(x1,x2,z1,z2)=>builder.quad(top(x1,z1),top(x2,z1),top(x2,z2),top(x1,z2));
  const edges=[front,-1.23,back];
  const spans=[farEnd,aisle,aisle+.22,nearEnd];
  for(let i=1;i<edges.length;i++){
    for(let j=1;j<spans.length;j++)strip(edges[i-1],edges[i],spans[j-1],spans[j]);
  }
  strip(toe,front,aisle,aisle+.22);
  strip(toe,front,aisle+.22,nearEnd);

  // Solid underframe and guards stop a body entering between trestles. The
  // front of the aisle stays open at grade; the back and ends follow the
  // height of the visible steel rails.
  const wall=(x1,z1,h1,x2,z2,h2)=>builder.quad(point(x1,0,z1),point(x2,0,z2),
    point(x2,h2,z2),point(x1,h1,z1));
  wall(front,farEnd,height(front,farEnd),front,aisle,height(front,aisle));
  builder.triangle(point(toe,0,aisle),point(front,0,aisle),top(front,aisle));
  wall(back,farEnd,3.01,back,nearEnd,3.01);
  for(const z of [farEnd,nearEnd])wall(back,z,3.01,1.43,z,1.22);
  const sideRailEnd=1.43;
  builder.triangle(point(toe,0,nearEnd),point(sideRailEnd,0,nearEnd),top(sideRailEnd,nearEnd));
}

function floodlights(builder){
  const x=-40.6,z=-46;
  const steel=0x687b79,bracket=0x4d5e60,dark=0x3e4c4e;
  builder.finish?.('concrete');
  plate(builder,x,.07,z,.72,.42,.69,0x797f72);
  builder.finish?.('metal');
  plate(builder,x,.30,z,.47,.045,.45,bracket);
  const ring=(y,r)=>Array.from({length:8},(_,i)=>{
    const a=2*Math.PI*i/8;return [x+r*Math.cos(a),y,z+r*Math.sin(a)];
  });
  const base=ring(.32,.145),top=ring(8.65,.093);
  for(let i=0;i<8;i++){const j=(i+1)%8;builder.quad(base[i],top[i],top[j],base[j],steel);}
  plate(builder,x,8.55,z,.19,.16,2.04,bracket);
  plate(builder,x-.14,1.05,z,.22,.46,.27,dark);
  tube(builder,[x,8.03,z],[x,8.51,z+.76],.075,bracket);
  tube(builder,[x,8.03,z],[x,8.51,z-.76],.075,bracket);

  for(const side of [-1,1]){
    const yaw=side*.29,down=.36,cy=8.91,cz=z+side*.59;
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const right=[sin,0,-cos],up=[cos*Math.sin(down),Math.cos(down),sin*Math.sin(down)];
    const face=[cos*Math.cos(down),-Math.sin(down),sin*Math.cos(down)];
    const centre=[x+.10,cy,cz];
    function lamp(u,v,w,width,height,depth,colour,faceLight=0){
      const at=centre.map((value,i)=>value+u*right[i]+v*up[i]+w*face[i]);
      box(builder,at,scaled(right,width/2),scaled(up,height/2),scaled(face,depth/2),colour,faceLight);
    }
    plate(builder,x,8.67,cz,.13,.29,.12,bracket);
    const first=builder.beginFixture?.();
    lamp(0,0,0,.88,.61,.20,dark);
    lamp(0,0,.11,.755,.493,.026,0xe5edda,.70);
    lamp(0,.302,.065,.93,.051,.37,steel);
    lamp(0,0,.134,.027,.497,.022,0x9ca99c);
    builder.endFixture?.(first,'metal','lamp');
  }
}

export function buildPineFacilities(builder){
  builder.withWalkSurface(bleachers,bleacherWalkSurface,'stand-metal');
  floodlights(builder);
}
