import {FT} from '../../vendor/three.js';

// Each run describes the original finish underneath one lamp's baked hotspot.
// The bounds are vertex offsets within the existing merged colour attribute.
export function addSpillRun(runs,first,end,colour,shade,emission=0){
  if(end<=first)return;
  const prev=runs.at(-1);
  if(prev&&prev[1]===first&&prev[2]===colour&&prev[3]===shade&&prev[4]===emission)prev[1]=end;
  else runs.push([first,end,colour,shade,emission]);
}

export function darkenFixtureSpill(mesh,range){
  const runs=range.spill;
  if(!runs?.length)return null;
  const tint=mesh.geometry.attributes.tint;
  const saved=[],colour=new FT.Color();
  for(const [first,end,rgb,shade,emission] of runs){
    const start=first*4,stop=end*4;
    saved.push(tint.array.slice(start,stop));
    colour.setHex(rgb);
    const r=Math.round(65535*shade*colour.r),g=Math.round(65535*shade*colour.g);
    const b=Math.round(65535*shade*colour.b),a=Math.round(65535*(1-emission));
    for(let i=start;i<stop;i+=4){
      tint.array[i]=r;tint.array[i+1]=g;tint.array[i+2]=b;tint.array[i+3]=a;
    }
  }
  const start=runs[0][0]*4,count=runs.at(-1)[1]*4-start;
  tint.addUpdateRange(start,count);tint.needsUpdate=true;
  return ()=>{
    for(let i=0;i<runs.length;i++)tint.array.set(saved[i],runs[i][0]*4);
    tint.addUpdateRange(start,count);tint.needsUpdate=true;
  };
}
