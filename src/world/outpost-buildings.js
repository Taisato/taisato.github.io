import {box,plate,tube} from './pine-facilities.js';
import {benchSections,eachBenchSection,seatRange} from './bench-sections.js';
import {addSpillRun} from './fixture-spill.js';

export const outpostLamps={
  dugout:[-41.98,2.50,-36.3],
  hut:[-13.65,2.39,-66.87],
  flood:[-40.28,9.40,-47.0]
};

// Tessellation is confined to the receiving surfaces, where the lamp falloff
// is baked into the building mesh along with the ordinary sky lighting.
function panel(builder,columns,rows,point,colour){
  const grid=rows.map(y=>columns.map(u=>point(u,y)));
  for(let j=1;j<rows.length;j++){
    for(let i=1;i<columns.length;i++){
      builder.quad(grid[j-1][i-1],grid[j-1][i],grid[j][i],grid[j][i-1],colour);
    }
  }
}

function dugout(builder){
  const [lampX,lampY,cz]=outpostLamps.dugout,cx=-41;
  const trim=0x5c6e6b,shell=0x3e504d,legs=0x404b47;
  const part=(x,y,z,dx,dy,dz,colour)=>plate(builder,cx+x,y,cz+z,dx,dy,dz,colour);
  const roomLight=(z,y)=>Math.exp(-((z/1.82)**2)-((y-lampY)/1.20)**2);

  builder.finish?.('concrete');
  part(.04,.035,0,3.01,.22,9.76,0x596158);
  builder.finish?.('paint');
  part(-1.25,1.43,0,.15,2.72,9.64,shell);
  const distance=[-4.81,-3.65,-2.36,-1.47,-.82,-.37,0,.37,.82,1.47,2.36,3.65,4.81];
  const spill=[],wall=builder.vertexCount?.();
  // Increasing horizontal coordinate runs towards -Z on the +X-facing wall.
  panel(builder,distance,[.146,.52,1.08,1.67,2.07,2.40,2.63,2.78],(u,y)=>{
    const warm=roomLight(u,y);
    return [cx-1.171,y,cz-u,.12+.71*warm,.72*warm];
  },0xbc9867);
  if(builder.vertexCount)addSpillRun(spill,wall,builder.vertexCount(),0xbc9867,.12);

  for(const z of [-4.78,4.78]){
    part(.02,1.45,z,2.60,2.77,.13,shell);
    part(1.31,1.57,z,.16,3.00,.16,trim);
    part(-1.23,1.46,z,.15,2.78,.16,trim);
    tube(builder,[cx+.76,3.04,cz+z],[cx+1.30,2.51,cz+z],.075,trim);
  }
  // A single folded roof pitches back, with its lighter drip edge towards the grass.
  builder.finish?.('metal');
  box(builder,[cx,3.03,cz],[1.61,.177,0],[-.008,.072,0],[0,0,5.035],0x526561);
  part(1.61,3.19,0,.095,.15,10.06,0x72817b);
  part(-1.56,2.77,0,.10,.12,10.01,0x465854);
  for(const z of [-4.15,-2.06,0,2.06,4.15]){
    box(builder,[cx-.003,3.112,cz+z],[1.59,.175,0],[-.002,.015,0],[0,0,.017],0x61746f);
  }
  for(const z of [-3.35,-1.08,1.08,3.35]){
    part(-.50,.36,z,.075,.46,.085,legs);
    part(-.84,.64,z,.075,1.02,.085,legs);
    part(-.665,.51,z,.44,.07,.092,legs);
  }
  // Seams separate real plank lengths; the central boards catch the strip light.
  builder.finish?.('wood');
  const lengths=[-3.98,-1.34,1.34,3.98];
  for(let i=1;i<lengths.length;i++){
    const a=lengths[i-1]+.008,b=lengths[i]-.008;
    eachBenchSection(a,b,3,(l,r)=>{
      for(const x of [-.79,-.62,-.45]){
        seatRange(builder,'wood',()=>part(x,.56,(l+r)/2,.157,.075,r-l,i===2?0xa28559:0x887151));
      }
    });
    benchSections(builder,'wood',a,b,3,(l,r)=>part(-.875,.94,(l+r)/2,.082,.20,r-l,i===2?0xa88a5b:0x907553));
  }
  builder.finish?.('paint');
  const strip=builder.beginFixture?.();
  plate(builder,lampX-.115,lampY+.013,cz,.20,.175,1.19,0x504d40);
  box(builder,[lampX-.011,lampY,cz],[0,0,-.52],[0,.043,0],[.011,0,0],0xffe3a2,1);
  builder.endFixture?.(strip,'metal','lamp',{halo:outpostLamps.dugout,spill});
}

function floodMast(builder){
  const [faceX,cy,cz]=outpostLamps.flood,x=-40.6;
  const steel=0x657675,frame=0x435153,housing=0x445354;
  builder.finish?.('concrete');
  plate(builder,x,.075,cz,.69,.38,.72,0x72766a);
  builder.finish?.('metal');
  plate(builder,x,.28,cz,.48,.06,.49,frame);
  const ring=(y,r)=>Array.from({length:8},(_,i)=>{
    const angle=Math.PI*(i+.5)/4;
    return [x+r*Math.cos(angle),y,cz+r*Math.sin(angle)];
  });
  const bottom=ring(.30,.152),top=ring(cy+.08,.086);
  for(let i=0;i<8;i++){const j=(i+1)%8;builder.quad(bottom[i],top[i],top[j],bottom[j],steel);}
  plate(builder,x-.138,1.10,cz,.14,.49,.25,0x455353);
  for(const sign of [-1,1]){
    tube(builder,[x,cy-.84,cz],[x,cy-.31,cz+sign*.71],.072,frame);
    plate(builder,x+.025,cy+sign*.31,cz,.175,.094,2.06,frame);
  }
  // Six independently aimed housings share the same yoke. Their rims and
  // staggered faces leave dark divisions visible from the other touchline.
  for(const column of [-1,0,1])for(const row of [-1,1]){
    const yaw=column*.10,tilt=.245-row*.048,az=Math.cos(yaw),bz=Math.sin(yaw);
    const normal=[az*Math.cos(tilt),-Math.sin(tilt),bz*Math.cos(tilt)];
    const across=[bz,0,-az],up=[az*Math.sin(tilt),Math.cos(tilt),bz*Math.sin(tilt)];
    const lens=[faceX,cy+row*.336,cz+column*.73];
    const body=(width,height,depth,offset,colour,glow=0)=>{
      const centre=lens.map((p,i)=>p+normal[i]*offset);
      box(builder,centre,across.map(v=>v*width/2),up.map(v=>v*height/2),
        normal.map(v=>v*depth/2),colour,glow);
    };
    const head=builder.beginFixture?.();
    body(.695,.625,.22,-.125,housing);
    body(.572,.509,.024,-.012,0xffecc0,.98);
    builder.endFixture?.(head,'metal','lamp',{halo:outpostLamps.flood,haloShare:1/6,pitchShare:1/6});
    plate(builder,x-.10,lens[1],lens[2],.22,.21,.23,frame);
  }
}

function utilityHut(builder){
  const [porchX,porchY,porchZ]=outpostLamps.hut,cx=-13,cz=-69;
  const concrete=0x58625c,cladding=0x4c5956,roof=0x4c5d60,trim=0x495854;
  const part=(x,y,z,dx,dy,dz,colour)=>plate(builder,cx+x,y,cz+z,dx,dy,dz,colour);
  builder.finish?.('concrete');
  part(0,.075,0,5.21,.33,4.16,concrete);
  builder.finish?.('paint');
  part(0,1.39,0,5.03,2.44,4.0,cladding);
  const eave=2.61,ridge=3.36,length=2.72,run=2.26;
  for(const side of [-1,1]){
    const x=cx+side*2.514;
    const gable=[[x,eave,cz+side*2],[x,ridge,cz],[x,eave,cz-side*2]];
    builder.finish?.('paint');
    builder.triangle(gable[2],gable[1],gable[0],cladding);
    // Both halves have upward facing shingles and a shaded, projecting soffit.
    builder.finish?.('metal');
    const rise=(eave-ridge)*.5*side;
    box(builder,[cx,(ridge+eave)/2+.023,cz+side*run*.5],[length,0,0],[0,.052,-.052*rise/(run/2)],
      [0,rise,run*.5],roof);
    part(0,eave-.035,side*run,5.48,.13,.075,0x687672);
    for(const end of [-1,1])
      tube(builder,[cx+end*length,ridge+.047,cz],[cx+end*length,eave+.047,cz+side*run],.091,0x61716d);
  }
  part(0,ridge+.089,0,5.54,.069,.17,0x6a7772);
  const xDoor=porchX-cx;
  builder.finish?.('concrete');
  part(xDoor,.171,2.24,1.37,.19,.57,concrete);
  builder.finish?.('paint');
  part(xDoor,1.24,2.025,1.15,2.05,.05,0x323d38);
  const leaf=(x,y)=>{
    const warm=Math.exp(-((x/.65)**2)-((y-porchY)/1.20)**2);
    return [porchX+x,y,cz+2.057,.30+.56*warm,.66*warm];
  };
  const spill=[],door=builder.vertexCount?.();
  panel(builder,[-.49,-.25,0,.25,.49],[.235,.66,1.24,1.70,2.02,2.20],leaf,0xc3aa75);
  if(builder.vertexCount)addSpillRun(spill,door,builder.vertexCount(),0xc3aa75,.30);
  const wallLight=(dx,y)=>{
    const warm=Math.exp(-((dx/.85)**2)-((y-porchY)/.56)**2);
    return [porchX+dx,y,cz+2.003,warm,.6*warm];
  };
  // Only the shallow render immediately beneath the lintel catches direct light.
  // Interpolate its colour up from the existing cladding instead of a decal edge.
  const wallPatch=(u,y)=>{
    const [x,,z,w]=wallLight(u,y);
    const edge=Math.min(1,Math.max(0,(1.25-Math.abs(u))/.32),Math.max(0,(2.61-y)/.11));
    return [x,y,z,.135+.48*w*edge,.44*w*edge];
  };
  const wall=builder.vertexCount?.();
  panel(builder,[-1.24,-.80,-.48,0,.48,.80,1.24],[2.25,2.35,2.46,2.55,2.60],wallPatch,0xb7a57b);
  if(builder.vertexCount)addSpillRun(spill,wall,builder.vertexCount(),0xb7a57b,.135);
  builder.finish?.('metal');
  part(xDoor+.33,1.14,2.085,.052,.112,.060,0xaaa384);
  part(xDoor+.273,1.16,2.11,.145,.028,.040,0xc1bba4);
  const porch=builder.beginFixture?.();
  part(xDoor,porchY+.036,porchZ-cz-.048,.54,.137,.10,0x424e47);
  box(builder,[porchX,porchY,porchZ-.004],[.198,0,0],[0,.040,0],[0,0,.004],0xffe6aa,1);
  part(xDoor,porchY+.10,2.087,.58,.04,.22,trim);
  builder.endFixture?.(porch,'metal','lamp',{halo:outpostLamps.hut,spill});
  // An inset louvred vent on the gable catches the cooler sky light.
  part(2.521,1.61,.18,.029,.87,.91,0x34413e);
  for(let n=0;n<6;n++)part(2.55,1.29+n*.121,.18,.058,.042,.76,0x52625c);
  part(1.26,1.28,2.016,.46,.61,.045,0x48544d);
  part(1.26,1.51,2.044,.33,.06,.017,0x56635d);
}

export function buildOutpostBuildings(builder){
  dugout(builder);
  floodMast(builder);
  utilityHut(builder);
}
