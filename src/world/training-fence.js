import {benchSections,eachBenchSection,seatRange} from './bench-sections.js';

// All dimensions are metres. Rings run anticlockwise when seen from above.
function extrude(builder, low, high, color, cap=color, underside=true) {
  for(let i=0;i<low.length;i++){
    const next=(i+1)%low.length;
    builder.quad(low[i],low[next],high[next],high[i],color);
  }
  builder.quad(high[0],high[1],high[2],high[3],cap);
  if(underside)builder.quad(low[3],low[2],low[1],low[0],color);
}

function box(builder,x0,y0,z0,x1,y1,z1,color,slope=0){
  const rise=(z1-z0)*slope;
  const ring=y=>[[x0,y+rise,z1],[x1,y+rise,z1],[x1,y,z0],[x0,y,z0]];
  extrude(builder,ring(y0),ring(y1),color,color,y0>0);
}

const postWood=[0x605340,0x574c3c,0x625543,0x594e40,0x665848];
const railWood=[0x665845,0x61513f,0x6a5944,0x5d503e,0x645440];

function post(builder,x,z,i,terminal){
  const width=terminal ? .26 : .205,half=width/2;
  const height=(terminal ? 1.22 : 1.13)+[0,.045,-.025,.018,-.015,.035][i%6];
  const ring=(y,h)=>[[x-h,y,z+h],[x+h,y,z+h],[x+h,y,z-h],[x-h,y,z-h]];
  const bottom=ring(-.035,half), shoulder=ring(height-.055,half), top=ring(height,half-.027);
  const side=postWood[i%postWood.length];
  const cut=0x756854;
  for(let j=0;j<4;j++){
    const k=(j+1)%4;
    builder.quad(bottom[j],bottom[k],shoulder[k],shoulder[j],side);
    builder.quad(shoulder[j],shoulder[k],top[k],top[j],side);
  }
  builder.quad(top[0],top[1],top[2],top[3],cut);
}

// Each rail meets its post. Varying the bays slightly keeps long runs of
// parallel lines readable in the headset.
function fenceRun(builder,x0,z0,x1,z1,bays,seed,omitFirst=false){
  const endLine=z0===z1;
  const dx=(x1-x0)/bays,dz=(z1-z0)/bays;
  const boards=[.42,.88],ply=[0,.09,-.08,.025,-.04,.07];
  let prevX=x0,prevZ=z0;
  if(!omitFirst)post(builder,x0,z0,seed,true);
  for(let n=1;n<=bays;n++){
    const i=n+seed;
    const t=n+(n===bays?0:ply[i%ply.length]);
    const x=x0+t*dx,z=z0+t*dz;
    for(let row=0;row<boards.length;row++){
      const y=boards[row],color=railWood[(i+2*row)%railWood.length];
      const first=builder.beginFixture?.();
      if(endLine){
        box(builder,prevX+.075,y,z+.025,x-.075,y+.12,z+.105,color);
      }else{
        const inner=x>0?x-.10:x+.026;
        box(builder,inner,y,prevZ+.075,inner+.078,y+.12,z-.075,color);
      }
      builder.endFixture?.(first,'wood','rail');
    }
    post(builder,x,z,i,n===bays);
    prevX=x;prevZ=z;
  }
}

// A knee brace cut from a single piece of timber. Its two sawn ends meet the
// column and eave at an angle instead of passing through the roof.
function kneeBrace(builder,x,hand,y,z) {
  const p=[[x,y,z],[x+hand*.48,y+.46,z],[x+hand*.34,y+.46,z],[x,y+.14,z]];
  if(hand<0)p.reverse();
  const front=p.map(([px,py,pz])=>[px,py,pz+.11]);
  builder.quad(...front,0x63533f);
  builder.quad(p[3],p[2],p[1],p[0],0x63533f);
  for(let i=0;i<4;i++){const j=(i+1)%4;builder.quad(p[i],p[j],front[j],front[i],0x63533f);}
}

// Boot traffic narrows to a single path at the break in the fence. Behind
// the gate it fans into the compacted gravel around the concrete foundation.
function dugoutApron(builder){
  const sections=[
    // z, left and right limits, width of the grass-stained edge
    [-58.12,-18.48,-17.77,.16],[-58.72,-19.05,-17.30,.24],
    [-59.62,-19.44,-16.91,.37],[-60.28,-19.98,-16.53,.39],
    [-61.05,-22.73,-13.71,.69],[-62.35,-24.83,-11.28,.97],
    [-64.31,-25.23,-10.89,1.14],[-66.44,-24.65,-11.10,1.07],
    [-68.42,-23.53,-12.69,1.22],[-69.73,-20.71,-15.58,.85]
  ];
  let front;
  for(const [z,left,right,rim] of sections){
    const back=[
      [left,.018,z],[left+rim,.023,z-.06],[right-rim,.025,z+.06],[right,.019,z]
    ];
    if(front){
      for(let i=0;i<3;i++){
        const earth=i===1 ? 0x585445 : 0x46523d;
        builder.finish?.(i===1?'earth':'grass');
        builder.quad(front[i],front[i+1],back[i+1],back[i],earth);
      }
    }
    front=back;
  }
}

function shelter(builder){
  const cx=-18,cz=-63;
  const part=(x0,y0,z0,x1,y1,z1,color,slope=0)=>
    box(builder,cx+x0,y0,cz+z0,cx+x1,y1,cz+z1,color,slope);
  // Slightly raised concrete sill and a worn step between the gate and bench.
  builder.finish?.('concrete');
  part(-3.78,0,-1.19,3.78,.11,1.35,0x53594e);
  part(-3.18,0,1.35,3.18,.055,1.78,0x616359);

  // A darker back wall reads as a recess under the steel roof. Wide timber
  // courses show through the open front; the two ends are half-height.
  builder.finish?.('wood');
  const wall=[0x51483b,0x4a4337,0x584e40,0x4f473b];
  for(let row=0;row<9;row++){
    const y=.11+row*.239;
    const first=builder.beginFixture?.();
    part(-3.55,y,-1.13,3.55,y+.233,-1.00,wall[row%wall.length]);
    builder.endFixture?.(first,'wood','board');
    if(row<4){
      for(const x of [-3.6,3.48]){
        const side=builder.beginFixture?.();
        part(x,y,-1.00,x+.12,y+.232,.93,wall[(row+1)%wall.length]);
        builder.endFixture?.(side,'wood','board');
      }
    }
  }
  for(const x of [-3.59,3.43]){
    part(x,.11,-1.15,x+.16,2.38,-.97,0x544736);
    part(x,.11,.86,x+.16,2.65,1.04,0x615240);
    part(x-.025,1.065,-1.03,x+.185,1.14,1.04,0x756854);
  }
  part(-.07,.11,-1.01,.07,2.31,-.90,0x584b3d);
  part(-3.65,2.49,.84,3.65,2.66,1.08,0x675844);
  kneeBrace(builder,cx-3.44,1,2.04,cz+.87);
  kneeBrace(builder,cx+3.44,-1,2.04,cz+.87);

  // Folded standing seams on a single pitched metal sheet, draining toward
  // the trees. The pale cut edge gives the roof a silhouette at night.
  builder.finish?.('metal');
  const pitch=.115,roofBack=-1.42,roofFront=1.48;
  part(-3.92,2.315,roofBack,3.92,2.42,roofFront,0x4c6059,pitch);
  for(let seam=-3.68;seam<3.9;seam+=.81)
    part(seam,2.42,roofBack,seam+.032,2.452,roofFront,0x61736a,pitch);
  part(-3.92,2.64,1.475,3.92,2.75,1.50,0x6f7969);

  const seatWood=0x8c7458;
  for(const x of [-2.85,-.13,2.52]){
    part(x,.10,-.69,x+.13,.49,-.13,0x49473c);
  }
  builder.finish?.('wood');
  eachBenchSection(-3.15,3.03,7,(l,r,i)=>{
    builder.finish?.('wood');
    for(const z of [-.67,-.39])seatRange(builder,'wood',()=>part(l,.48,z,r,.55,z+.235,seatWood));
    if(i===5){
      builder.finish?.('none');
      part(1.64,.55,-.56,2.15,.59,-.13,0x817549);
      part(1.68,.37,-.148,2.12,.566,-.113,0x85774d);
    }
  });
  builder.finish?.('wood');
  benchSections(builder,'wood',-3.15,3.03,7,(l,r)=>part(l,.80,-.84,r,.97,-.75,0x7b684f));
}

export function buildBoundary(builder){
  fenceRun(builder,-40,-60,-20.4,-60,6,3);
  fenceRun(builder,-15.6,-60,40,-60,16,13);
  fenceRun(builder,-40,-60,-40,-12,14,9,true);
  fenceRun(builder,40,-60,40,-12,14,4,true);
  dugoutApron(builder);
  shelter(builder);
}
