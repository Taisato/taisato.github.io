import {buildGrandstandSeats} from './grandstand-decks.js';
import {buildGalleryWindows} from './arena-gallery.js';
import {grandstandProfile} from './grandstand-profile.js';

// Bay coordinates are metres. Positive depth leads away from the pitch.
const halfPassage=2.45,portal=3.20,back=16.65,ground=.038;
const doorStart=9.525,doorEnd=10.625,doorHead=2.14,jamb=.035;
const roomSide=-8.60,roomFront=8.15,roomBack=15.65;
const bayLights=[3.38,6.66,8.48,12.50,15.70];
const mouth=d=>halfPassage+1.20*Math.max(0,1-d/portal);
const topOfBridge=d=>d<=portal?.16+(3.04-.16)*d/portal:
  Math.max(2.60,3.04-.44*(d-portal)/(6.36-portal));

function painter(builder,point){
  const pen=(surface,finish)=>{builder.surface(surface);builder.finish(finish);};
  const quad=(a,b,c,d,colour,light=.28)=>{
    const vertex=([u,y,z,shade=1,tint])=>[...point(u,y,z),shade,light,tint];
    builder.quad(vertex(a),vertex(b),vertex(c),vertex(d),colour);
  };
  const floor=(l,r,h,d,e,c,light)=>quad([l,h,e],[r,h,e],[r,h,d],[l,h,d],c,light);
  const front=(l,r,b,t,d,c,light)=>quad([l,b,d],[l,t,d],[r,t,d],[r,b,d],c,light);
  const side=(u,b,t,d,e,c,light)=>quad([u,b,d],[u,t,d],[u,t,e],[u,b,e],c,light);
  const box=(l,r,b,t,d,e,c,light)=>{
    floor(l,r,t,d,e,c,light);floor(r,l,b,d,e,c,light);
    front(l,r,b,t,d,c,light);front(r,l,b,t,e,c,light);
    side(l,b,t,e,d,c,light);side(r,b,t,d,e,c,light);
  };
  return {pen,quad,floor,front,side,box};
}

function buildEntryBanks(builder,section,p){
  const {pen,quad,floor,front,side,box}=p,{point,width}=section;
  const {lowerY,lowerBack,lowerRows,gallery,upperFront}=grandstandProfile(true);
  const half=width/2,stair=half-1.10,lowerWall=upperFront-.58;
  const tread=(lowerBack-.62)/lowerRows,rise=(lowerY-.08)/lowerRows;
  const inner=d=>mouth(d)+.21;
  function strip(s,d,e,height,border,edge,c){
    const a=[s*border(e),height,e],b=[s*edge,height,e];
    const f=[s*edge,height,d],g=[s*border(d),height,d];
    if(s>0)quad(a,b,f,g,c);else quad(g,f,b,a,c);
  }
  for(const s of [-1,1]){
    pen('structure','concrete');
    const rows=[];
    strip(s,0,.62,.08,inner,half,0x82938f);
    front(Math.min(s*inner(0),s*half),Math.max(s*inner(0),s*half),-.02,.08,0,0x606b72);
    for(let i=0;i<lowerRows;i++){
      const d=.62+i*tread,e=d+tread,m=(d+e)/2,y=.08+i*rise,h=y+rise;
      const l=Math.min(s*inner(d),s*stair),r=Math.max(s*inner(d),s*stair);
      front(l,r,y,h,d,0x667277);
      // The bank follows the splayed cheek until it meets the portal.
      for(const [a,b] of d<portal&&e>portal?[[d,portal],[portal,e]]:[[d,e]])
        strip(s,a,b,h,inner,stair,0x89938f);
      const aisleLeft=Math.min(s*stair,s*half),aisleRight=Math.max(s*stair,s*half);
      for(const [a,b,base,high] of [[d,m,y,y+rise/2],[m,e,y+rise/2,h]]){
        front(aisleLeft,aisleRight,base,high,a,0x79878a);
        floor(aisleLeft,aisleRight,high,a,a+.045,0xd7d1b3);
        floor(aisleLeft,aisleRight,high,a+.045,b,0x929d9e);
      }
      side(s*stair,y+rise/2,h,s>0?d:m,s>0?m:d,0x667277);
      // The unbroken bank in the neighbouring bay stands a half-step higher.
      side(s*half,y+rise/2,h,s<0?d:m,s<0?m:d,0x667277);
      const seatD=d+.73*tread;
      rows.push({depth:seatD,height:h,index:i,left:Math.min(s*inner(d),s*stair),right:Math.max(s*inner(d),s*stair)});
    }
    buildGrandstandSeats(builder,point,s>0?'blue':'red',rows);
    // Low rail in front of the occupied rows, with space for the outer aisle.
    const l=Math.min(s*inner(0),s*stair)+.07,r=Math.max(s*inner(0),s*stair)-.07;
    pen('metal','metal');
    const count=Math.ceil((r-l)/1.8);
    for(let i=0;i<=count;i++){
      const a=l+(r-l)*i/count;
      box(a-.023,a+.023,.08,.845,.087,.133,0x819194);
      if(i)for(const y of [.40,.79])box(a-(r-l)/count+.023,a-.023,y,y+.035,.093,.127,0x9aabad);
    }
  }
  pen('structure','concrete');
  // A continuous lower concourse includes the roof of the tunnel beyond row seven.
  floor(-half,half,lowerY,lowerBack,lowerWall,0x747e7d);
  buildGalleryWindows(builder,point,-half,half,lowerY,gallery-.19,lowerWall,{plainGlass:true});
  pen('structure','concrete');
  for(const s of [-1,1]){
    // Two cheeks rise from the apron, framing the mouth even at pitch level.
    for(const [d,e] of [[0,portal],[portal,lowerBack]]){
      const a=mouth(d),b=mouth(e),y=topOfBridge(d),h=topOfBridge(e);
      const pts=[[s*a,y,d],[s*(a+.21),y,d],[s*(b+.21),h,e],[s*b,h,e]];
      if(s>0)quad(...pts.slice().reverse(),0xaeb8b3);else quad(...pts,0xaeb8b3);
      const so=[s*(a+.21),.06,d],st=[s*(a+.21),y,d],et=[s*(b+.21),h,e],eo=[s*(b+.21),.06,e];
      if(s>0)quad(so,st,et,eo,0x626e74);else quad(eo,et,st,so,0x626e74);
    }
    const a=s*mouth(0),b=s*inner(0);
    front(Math.min(a,b),Math.max(a,b),ground,.16,0,0x748087);
  }
  // The bridge deck slopes gently back into the concourse. Its leading rail
  // and solid fascia read continuously across the opening from the pitch.
  quad([-halfPassage,lowerY,lowerBack],[halfPassage,lowerY,lowerBack],
    [halfPassage,3.04,portal],[-halfPassage,3.04,portal],0x81918e);
  // Split the face of the lintel around the two recessed light cassettes.
  // Their lenses face the pitch, remaining visible under the stadium roof.
  const low=2.812,high=2.942,edge=halfPassage-.16,gap=.075,recess=portal+.023;
  for(const [b,t] of [[2.77,low],[high,3.04]])front(-halfPassage,halfPassage,b,t,portal,0x968d7b,.60);
  for(const [l,r] of [[-halfPassage,-edge],[-gap,gap],[edge,halfPassage]])
    front(l,r,low,high,portal,0xb3a38b,.64);
  for(const [l,r] of [[-edge,-gap],[gap,edge]]){
    pen('metal','metal');
    floor(l,r,low,portal,recess,0xa49b85,.75);floor(r,l,high,portal,recess,0xa49b85,.75);
    side(l,low,high,portal,recess,0x988c75,.67);side(r,low,high,recess,portal,0x988c75,.67);
    pen('metal','none');front(l,r,low,high,recess,0xffefcf,1);
  }
  pen('metal','metal');
  for(let i=0;i<5;i++){
    const u=-halfPassage+i*halfPassage/2;
    box(u-.025,u+.025,3.04,3.90,portal+.04,portal+.09,0x718189);
    if(i)for(const y of [3.39,3.82])box(u-halfPassage/2+.025,u-.025,y,y+.042,portal+.044,portal+.086,0x97a8a9);
  }
}

function corridor(p){
  const {pen,quad,floor,front,side,box}=p;
  const clear=d=>Math.max(2.40,2.77-.37*(d-portal)/(6.36-portal));
  const stops=[0,portal,3.38,4.9,6.36,6.66,7.56,8.48,doorStart,10.06,doorEnd,12.5,14.05,15.70,back];
  const wash=d=>Math.max(0,...bayLights.map(z=>1-Math.abs(z-d)/1.65));
  const shade=d=>.60+.40*wash(d);
  const warmed=(tint,amount)=>{
    const target=0xe6b77d;
    const ch=k=>Math.round((tint>>>k&255)*(1-amount)+(target>>>k&255)*amount);
    return ch(16)<<16|ch(8)<<8|ch(0);
  };
  pen('structure','concrete');
  for(let i=1;i<stops.length;i++){
    const d=stops[i-1],e=stops[i],w=mouth(d),v=mouth(e);
    const h=d<portal?topOfBridge(d):clear(d),k=d<portal?topOfBridge(e):clear(e);
    // Broad low-sheen rubber runner with separate strips of exposed concrete.
    for(const [a,b,c] of [[-1,-.68,0x66696b],[-.68,.68,0x454e51],[.68,1,0x66696b]]){
      const tint=z=>warmed(c,wash(z)*.21);
      quad([a*v,ground,e,shade(e),tint(e)],[b*v,ground,e,shade(e),tint(e)],
        [b*w,ground,d,shade(d),tint(d)],[a*w,ground,d,shade(d),tint(d)],c,.51);
    }
    for(const s of [-1,1]){
      const gap=s<0&&d>=doorStart&&e<=doorEnd;
      const samples=gap?[[doorHead,h,k,0x536069]]:d<portal?[[ground,h,k,0x737e83]]:
        [[ground,.19,.19,0x48525b],[.19,.84,.84,0x59636a],[.84,.89,.89,0x929e9f],[.89,h,k,0x697279]];
      for(const [bottom,top,next,c] of samples){
        const tint=(z,y)=>warmed(c,Math.min(.55,(.18+.10*y)*wash(z)));
        const a=[s*w,bottom,d,shade(d),tint(d,bottom)],b=[s*w,top,d,shade(d),tint(d,top)];
        const f=[s*v,next,e,shade(e),tint(e,next)],g=[s*v,bottom,e,shade(e),tint(e,bottom)];
        if(s<0)quad(a,b,f,g,c,.46);else quad(g,f,b,a,c,.46);
      }
    }
    if(d>=portal)quad([-w,h,d,shade(d)],[w,h,d,shade(d)],[v,k,e,shade(e)],[-v,k,e,shade(e)],0x55616a,.48);
  }
  // Closed end with panel reveals. It is also the collision surface.
  front(-halfPassage,halfPassage,ground,2.40,back,0x46525c,.37);
  pen('metal','paint');
  for(const [l,r] of [[-1.25,-.016],[.016,1.25]])box(l,r,.045,2.17,back-.08,back-.03,0x48596b,.36);
  pen('metal','metal');
  for(const d of bayLights){
    const h=clear(d)-.035;
    for(const s of [-1,1]){
      const a=s*halfPassage,b=s*(halfPassage-.115);
      box(Math.min(a,b),Math.max(a,b),ground,h-.095,d-.065,d+.065,0x586371,.46);
      const u=s*(halfPassage-.117);
      side(u,.23,h-.20,s<0?d-.026:d+.026,s<0?d+.026:d-.026,0xffdca4,.98);
      const l=Math.min(a,b),r=Math.max(a,b);
      front(l+.020,r-.020,.23,h-.20,d-.067,0xffd9a1,.98);
    }
    box(-halfPassage,halfPassage,h-.095,h,d-.065,d+.065,0x607079,.42);
    floor(halfPassage-.15,-halfPassage+.15,h-.097,d-.030,d+.030,0xffe6bc,.99);
    front(-halfPassage+.13,halfPassage-.13,h-.078,h-.030,d-.067,0xffe5b7,.99);
  }
}

function dressingRoom(p){
  const {pen,quad,floor,front,side,box}=p;
  const far=roomSide,near=-halfPassage-.19,ceiling=2.40;
  pen('structure','concrete');
  // The runner and room floor meet at a flush threshold. The folded steel
  // lining occupies the reveal itself on both sides of the wall.
  floor(near,-halfPassage,ground,doorStart,doorEnd,0x7d8383,.50);
  const clearStart=doorStart+jamb,clearEnd=doorEnd-jamb,clearHead=doorHead-jamb;
  pen('metal','paint');
  for(const u of [near,-halfPassage]){
    const face=(b,t,d,e)=>side(u,b,t,u===near?e:d,u===near?d:e,0x526874,.60);
    face(ground,clearHead,doorStart,clearStart);
    face(ground,clearHead,clearEnd,doorEnd);
    face(clearHead,doorHead,doorStart,doorEnd);
  }
  floor(-halfPassage,near,clearHead,clearStart,clearEnd,0x839296,.55);
  front(-halfPassage,near,ground,clearHead,clearStart,0x70858a,.56);
  front(near,-halfPassage,ground,clearHead,clearEnd,0x70858a,.56);
  pen('structure','concrete');
  for(const [a,b] of [[roomFront,doorStart],[doorEnd,roomBack]])side(near,ground,ceiling,b,a,0x829094,.51);
  side(near,doorHead,ceiling,doorEnd,doorStart,0x829094,.51);
  front(near,far,ground,ceiling,roomFront,0x72828c,.54);
  front(far,near,ground,ceiling,roomBack,0x536777,.50);
  side(far,ground,ceiling,roomFront,roomBack,0x6a7c84,.47);
  floor(near,far,ceiling,roomFront,roomBack,0x8c9798,.61);
  // Rubber floor panels with tight joints laid into the mesh.
  for(let j=0;j<5;j++)for(let i=0;i<4;i++){
    const w=(near-far)/4,d=(roomBack-roomFront)/5;
    floor(far+i*w,far+(i+1)*w,ground,roomFront+j*d,roomFront+(j+1)*d,
      (i+j)%3===0?0x555f63:0x586266,.56);
  }
  // A single, human-sized door swings just past 90 degrees into the room.
  const width=clearEnd-clearStart-.015,leafTop=clearHead-.008,thickness=.022;
  const hingeU=near-.025,hingeD=clearEnd-.010;
  const angle=96*Math.PI/180,alongU=-Math.sin(angle),alongD=-Math.cos(angle);
  const leaf=(w,y,v)=>[hingeU+w*alongU+v*alongD,y,hingeD+w*alongD-v*alongU];
  function leafFace(a,b,y,h,v,c,reverse=false){
    const corners=[leaf(a,y,v),leaf(b,y,v),leaf(b,h,v),leaf(a,h,v)];
    quad(...(reverse?corners.reverse():corners),c,.57);
  }
  for(const v of [-thickness,thickness]){
    const rev=v>0;
    pen('metal','paint');
    leafFace(0,width,.055,1.25,v,0x526e79,rev);
    leafFace(0,width,1.86,leafTop,v,0x526e79,rev);
    leafFace(0,.49,1.25,1.86,v,0x526e79,rev);leafFace(.76,width,1.25,1.86,v,0x526e79,rev);
    pen('metal','none');
    leafFace(.49,.76,1.25,1.86,v,0xa0b2b0,rev);
  }
  pen('metal','paint');
  for(const [y,flip] of [[.055,true],[leafTop,false]]){
    const edge=[leaf(0,y,-thickness),leaf(width,y,-thickness),leaf(width,y,thickness),leaf(0,y,thickness)];
    quad(...(flip?edge.reverse():edge),0x6d8188);
  }
  for(const w of [0,width]){
    const edge=[leaf(w,.055,-thickness),leaf(w,.055,thickness),leaf(w,leafTop,thickness),leaf(w,leafTop,-thickness)];
    quad(...(w===0?edge.reverse():edge),0x819393);
  }
  // Integral lever and return, with a grip on either side of the leaf.
  pen('metal','metal');
  for(const sign of [-1,1]){
    const outer=sign*.074,inner=sign*thickness;
    quad(leaf(.84,.966,inner),leaf(.84,.966,outer),leaf(.87,.966,outer),leaf(.87,.966,inner),0x98a6a7);
    quad(leaf(.84,.993,inner),leaf(.87,.993,inner),leaf(.87,.993,outer),leaf(.84,.993,outer),0xbdc7c5);
    leafFace(.74,.87,.966,.993,outer,0xb6c4c2,sign>0);
  }
  // Changing-room marker: a pressed shirt silhouette on an enamel plate.
  const badge=doorStart-.45;
  side(-halfPassage+.012,1.36,1.77,badge-.18,badge+.18,0x334c5a,.65);
  const mark=(x,y)=>[-halfPassage+.015,1.56+y,badge+x];
  quad(mark(-.068,-.105),mark(-.068,.072),mark(.068,.072),mark(.068,-.105),0xd6e0d5,.83);
  quad(mark(-.068,.026),mark(-.115,.003),mark(-.142,.069),mark(-.068,.106),0xd6e0d5,.83);
  quad(mark(.068,.106),mark(.142,.069),mark(.115,.003),mark(.068,.026),0xd6e0d5,.83);
  for(const z of [roomFront+1.9,roomBack-2.0]){
    box(far+.8,near-.8,ceiling-.058,ceiling-.01,z-.082,z+.082,0x51616a,.59);
    floor(near-.89,far+.89,ceiling-.059,z-.052,z+.052,0xffe8cb,.99);
  }
  // A small porch light picks out the jamb beside the shirt marker.
  box(-halfPassage,-halfPassage+.085,2.246,2.325,doorStart+.03,doorEnd-.03,0x566774,.53);
  side(-halfPassage+.087,2.257,2.308,doorStart+.13,doorEnd-.13,0xffe5b6,.99);

  // Five open timber lockers share a kickboard, seat and shoe shelf. The
  // open fronts, hanging kit and a low bench give the room a human scale.
  const l=far+.27,r=near-.30,bay=(r-l)/5,backPanel=roomBack-.11;
  pen('wood','wood');
  box(l,r,.095,.35,backPanel-.47,backPanel,0x594a40,.47);
  box(l,r,.36,.418,backPanel-.60,backPanel,0xb49269,.62);
  box(l,r,1.83,1.89,backPanel-.43,backPanel,0x947b60,.55);
  box(l,r,2.16,2.22,backPanel-.43,backPanel,0xa18a6c,.55);
  for(let i=0;i<=5;i++){
    const u=l+i*bay;
    for(const [bottom,top] of [[.42,1.83],[1.89,2.16]])box(u-.025,u+.025,bottom,top,backPanel-.43,backPanel,0xa18a6c,.56);
    if(i===5)break;
    const mid=u+bay/2;
    pen('metal','paint');
    front(u+.025,u+bay-.025,.419,1.83,backPanel-.025,i%2?0x435768:0x475c6b,.55);
    box(mid-.052,mid+.052,1.59,1.67,backPanel-.075,backPanel-.028,0xa1adab,.67);
    box(mid-.024,mid+.024,1.60,1.62,backPanel-.15,backPanel-.075,0xb9c4c0,.67);
    if(i===1||i===3){
      // Folded towels on the shoe bench, showing two soft overlapping hems.
      box(mid-.21,mid+.18,.42,.465,backPanel-.45,backPanel-.19,0xb8c3b9,.65);
      box(mid-.19,mid+.19,.465,.50,backPanel-.44,backPanel-.20,0xd7d9c8,.68);
    }else{
      const z=backPanel-.22,shirt=i===2?0xb7bdba:0x3c6b96;
      box(mid-.016,mid+.016,1.54,1.613,z+.008,backPanel-.15,0x7d8c8d,.62);
      quad([mid-.17,.91,z],[mid-.19,1.36,z],[mid+.19,1.36,z],[mid+.17,.91,z],shirt,.62);
      quad([mid-.19,1.36,z],[mid-.13,1.54,z],[mid+.13,1.54,z],[mid+.19,1.36,z],shirt,.62);
      quad([mid-.19,1.36,z],[mid-.29,1.30,z],[mid-.345,1.43,z],[mid-.13,1.54,z],shirt,.62);
      quad([mid+.19,1.36,z],[mid+.13,1.54,z],[mid+.345,1.43,z],[mid+.29,1.30,z],shirt,.62);
      front(mid-.074,mid+.074,1.51,1.54,z-.005,0x80969b,.65);
    }
    pen('wood','wood');
  }
  // A second bench faces the hanging kit, clear of the door swing.
  const bu=far+1.26;
  pen('metal','metal');
  for(const z of [roomFront+1.4,roomFront+3.65]){
    box(bu-.19,bu+.19,ground,.082,z-.080,z+.080,0x45535b,.52);
    box(bu-.075,bu+.075,.082,.39,z-.065,z+.065,0x687776,.57);
  }
  pen('wood','wood');
  for(const u of [bu-.157,bu,bu+.157])box(u-.072,u+.072,.39,.45,roomFront+.95,roomFront+4.10,0xa68a66,.62);
}

export function buildFinalTunnel(builder,section){
  const p=painter(builder,section.point);
  buildEntryBanks(builder,section,p);
  corridor(p);
  dressingRoom(p);
}
