import {buildGrandstandSeats} from './grandstand-decks.js';
import {buildGalleryWindows} from './arena-gallery.js';
import {grandstandProfile} from './grandstand-profile.js';
import {benchSections,eachBenchSection,seatRange} from './bench-sections.js';
import {FT} from '../../vendor/three.js';
import {sceneryLightUniforms,sceneryVertexLight} from '../render/scenery-light.js';

// Bay coordinates are metres. Positive depth leads away from the pitch.
const halfPassage=2.45,portal=3.20,back=16.65,ground=.038;
const doorStart=9.525,doorEnd=10.625,doorHead=2.14,jamb=.035;
const roomSide=-8.60,roomFront=8.15,roomBack=15.65;
const lockerLeft=roomSide+.27,lockerRight=-halfPassage-.19-.30,lockerBack=roomBack-.11;
// In increasing local u (viewer's right to left): Taisato, empty, 2FootTimmy, DyadVR, Devious Fellow.
const lockerAtlasCells=[3,null,2,0,1],emptyLocker=lockerAtlasCells.indexOf(null);
const lockerCount=lockerAtlasCells.length,lockerWidth=(lockerRight-lockerLeft)/lockerCount,lockerSeatTop=.418;
const lockerCentre=i=>lockerLeft+(i+.5)*lockerWidth;
export function finalLockerNotePosition(point){
  return point(lockerCentre(emptyLocker),lockerSeatTop+.003,lockerBack-.35);
}
const bayLights=[3.38,6.66,8.48,12.50,15.70];
const mouth=d=>halfPassage+1.20*Math.max(0,1-d/portal);
const topOfBridge=d=>d<=portal?.16+(3.04-.16)*d/portal:
  Math.max(2.60,3.04-.44*(d-portal)/(6.36-portal));

function painter(builder,point){
  const pen=(surface,finish)=>{builder.surface(surface);builder.finish(finish);};
  const vertex=([u,y,z,shade=1,tint],light)=>[...point(u,y,z),shade,light,tint];
  const quad=(a,b,c,d,colour,light=.28)=>
    builder.quad(vertex(a,light),vertex(b,light),vertex(c,light),vertex(d,light),colour);
  const triangle=(a,b,c,colour,light=.28)=>
    builder.triangle(vertex(a,light),vertex(b,light),vertex(c,light),colour);
  const floor=(l,r,h,d,e,c,light)=>quad([l,h,e],[r,h,e],[r,h,d],[l,h,d],c,light);
  const front=(l,r,b,t,d,c,light)=>quad([l,b,d],[l,t,d],[r,t,d],[r,b,d],c,light);
  const side=(u,b,t,d,e,c,light)=>quad([u,b,d],[u,t,d],[u,t,e],[u,b,e],c,light);
  const box=(l,r,b,t,d,e,c,light)=>{
    floor(l,r,t,d,e,c,light);floor(r,l,b,d,e,c,light);
    front(l,r,b,t,d,c,light);front(r,l,b,t,e,c,light);
    side(l,b,t,e,d,c,light);side(r,b,t,d,e,c,light);
  };
  return {pen,quad,triangle,floor,front,side,box};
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

function makeLockerShirts(field,point,shirts,depth){
  const positions=[],uvs=[],indices=[],cols=12,rows=5,size=.92;
  for(const {cell,centre} of shirts){
    const first=positions.length/3;
    for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
      const x=col/cols,v=row/rows;
      const fold=Math.cos(x*15+.8*cell+(1-v)*.8);
      const drape=.026*Math.sin(Math.PI*x)+.011*fold*(1-.5*v);
      // Across the locker wall the viewer's right points towards decreasing u.
      positions.push(...point(centre+(.5-x)*size,.80+v*size+.004*fold*(1-v),depth-drape));
      uvs.push((cell+x)/4,v);
      if(row&&col){
        const d=first+row*(cols+1)+col,a=d-cols-2;
        indices.push(a,a+1,d,a,d,d-1);
      }
    }
  }
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
  geometry.setAttribute('uv',new FT.BufferAttribute(new Float32Array(uvs),2));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return makeShirtMesh(field,geometry);
}

export function makeShirtMesh(field,geometry){
  const image=typeof Image==='undefined'?null:new Image();
  const map=new FT.CanvasTexture(image);
  map.colorSpace=FT.SRGBColorSpace;map.anisotropy=4;
  field.textures.add(map);
  const material=new FT.ShaderMaterial({
    uniforms:{kit:{value:map},...sceneryLightUniforms(field),
      keyDir:{value:field.keyLight.position.clone().normalize()},fillDir:{value:field.fillLight.position.clone().normalize()}},
    vertexShader:`
      uniform vec3 keyDir,fillDir;
      varying vec2 shirtUV;
      varying vec3 clothLight;
      ${sceneryVertexLight}
      void main(){
        vec4 weights=vec4(.5+.5*normal.y,max(0.,dot(normal,keyDir)),max(0.,dot(normal,fillDir)),.48);
        clothLight=mix(vec3(.99,.97,.94),sceneryIrradiance(weights,position.xz),.40);
        shirtUV=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D kit;
      varying vec2 shirtUV;
      varying vec3 clothLight;
      void main(){
        vec4 cloth=texture2D(kit,shirtUV);
        if(cloth.a<.45)discard;
        // Bring out the navy and red knit under the locker lights. The lift
        // rolls off toward the pale lettering so the printed names keep detail.
        float luma=dot(cloth.rgb,vec3(.2126,.7152,.0722));
        vec3 dye=clamp(mix(vec3(luma),cloth.rgb,1.42),0.,1.);
        dye+=.36*dye*(1.-dye);
        gl_FragColor=vec4(dye*clothLight,1.);
        #include <colorspace_fragment>
      }`,
    toneMapped:false
  });
  const mesh=new FT.Mesh(geometry,material);
  mesh.name='Hanging dressing-room shirts';mesh.visible=false;
  if(image){
    image.onload=()=>{map.needsUpdate=true;mesh.visible=true;};
    map.addEventListener('dispose',()=>{image.onload=null;});
    const url=new URL('../../assets/kit/locker-shirts.png',import.meta.url);
    url.search=new URL(import.meta.url).search;
    image.src=url.href;
  }
  return mesh;
}

// Sweep a round metal section along a planar bend. The shared rings keep
// the elbow continuous, including when it is inspected from below.
function bentRod(p,path,axis,sides,colour){
  const rings=path.map(([u,y,d,r],i)=>{
    const before=path[Math.max(0,i-1)],after=path[Math.min(path.length-1,i+1)];
    const tangent=new FT.Vector3(after[0]-before[0],after[1]-before[1],after[2]-before[2]).normalize();
    const across=tangent.cross(axis);
    return Array.from({length:sides},(_,j)=>{
      const angle=Math.PI*2*j/sides,a=r*Math.cos(angle),b=r*Math.sin(angle);
      return [u+a*axis.x+b*across.x,y+a*axis.y+b*across.y,d+a*axis.z+b*across.z];
    });
  });
  for(let i=1;i<rings.length;i++)for(let j=0;j<sides;j++){
    const k=(j+1)%sides;
    p.quad(rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j],colour,.38);
  }
  const end=rings.length-1,tip=path[end].slice(0,3);
  for(let j=0;j<sides;j++)p.triangle(rings[end][j],rings[end][(j+1)%sides],tip,colour,.40);
}

function lockerHanger(p,mid,wall,depth,occupied){
  const {pen,quad,triangle}=p;
  pen('metal','metal');
  // Stamped backplate, clipped at the corners with a bright rolled bevel.
  const outline=[[-.033,-.085],[-.045,-.072],[-.045,.072],[-.033,.085],
    [.033,.085],[.045,.072],[.045,-.072],[.033,-.085]];
  const plate=(i,scale,d)=>[mid+outline[i][0]*scale,1.662+outline[i][1]*scale,d];
  const face=wall-.010;
  for(let i=0;i<outline.length;i++){
    const j=(i+1)%outline.length;
    quad(plate(i,1,wall),plate(j,1,wall),plate(j,1,face+.003),plate(i,1,face+.003),0x63767b,.42);
    quad(plate(i,1,face+.003),plate(j,1,face+.003),plate(j,.94,face),plate(i,.94,face),0xb9c6c5,.47);
    triangle(plate(i,.94,face),plate(j,.94,face),[mid,1.662,face],0x8c9da0,.46);
  }
  // Two countersunk hex screws. The dark socket sits inside the head and
  // has its own walls, so the detail holds up when seen at a shallow angle.
  for(const height of [1.602,1.722]){
    const ring=(i,r,z)=>[mid+r*Math.cos(i*Math.PI/3),height-r*Math.sin(i*Math.PI/3),z];
    for(let i=0;i<6;i++){
      const j=(i+1)%6,cap=face-.003;
      quad(ring(i,.009,face),ring(j,.009,face),ring(j,.0078,cap),ring(i,.0078,cap),0xb6c0bf,.50);
      quad(ring(i,.0078,cap),ring(j,.0078,cap),ring(j,.0033,cap),ring(i,.0033,cap),0xc4cdca,.48);
      quad(ring(i,.0033,cap),ring(j,.0033,cap),ring(j,.0033,face-.0008),ring(i,.0033,face-.0008),0x47575b,.43);
      triangle(ring(i,.0033,face-.0008),ring(j,.0033,face-.0008),[mid,height,face-.0008],0x48565a,.41);
    }
  }
  const seat=depth+.006;
  // The load bears on the horizontal saddle, behind the upturned nose.
  bentRod(p,[
    [mid,1.656,face,.024],[mid,1.654,face-.024,.019],
    [mid,1.642,seat+.045,.014],[mid,1.641,seat-.008,.014],
    [mid,1.645,seat-.020,.015],[mid,1.657,seat-.030,.015],
    [mid,1.677,seat-.036,.013],[mid,1.684,seat-.037,.008],
    [mid,1.686,seat-.037,.004]
  ],new FT.Vector3(1,0,0),8,0x98a9aa);
  if(!occupied)return;
  // A separate spring-steel crook curves around the saddle. The lower stem
  // enters the hanger at its centre; the open end is visible beside the peg.
  bentRod(p,[
    [mid,1.563,seat,.0046],[mid,1.602,seat,.0046],[mid+.005,1.613,seat,.0046],
    [mid+.020,1.625,seat,.0046],[mid+.024,1.638,seat,.0046],[mid+.019,1.651,seat,.0046],
    [mid+.010,1.658,seat,.0046],[mid,1.660,seat,.0046],[mid-.012,1.656,seat,.0046],
    [mid-.020,1.647,seat,.0046],[mid-.021,1.634,seat,.004]
  ],new FT.Vector3(0,0,1),6,0xc3cbc7);
  pen('wood','wood');
  const shoulder=[[-.24,1.497,.009],[-.19,1.518,.014],[-.055,1.562,.018],
    [0,1.566,.020],[.055,1.562,.018],[.19,1.518,.014],[.24,1.497,.009]];
  const at=(s,h,sign)=>[mid+s[0],s[1]+h*s[2],seat+sign*s[2]];
  for(let i=1;i<shoulder.length;i++){
    const a=shoulder[i-1],b=shoulder[i];
    quad(at(a,-1,-1),at(a,1,-1),at(b,1,-1),at(b,-1,-1),0x9b8166,.59);
    quad(at(b,-1,1),at(b,1,1),at(a,1,1),at(a,-1,1),0x89715c,.56);
    quad(at(a,1,1),at(b,1,1),at(b,1,-1),at(a,1,-1),0xb29676,.62);
    quad(at(a,-1,-1),at(b,-1,-1),at(b,-1,1),at(a,-1,1),0x806a56,.47);
  }
  const a=shoulder[0],b=shoulder.at(-1);
  quad(at(a,-1,1),at(a,1,1),at(a,1,-1),at(a,-1,-1),0x8b7158,.55);
  quad(at(b,-1,-1),at(b,1,-1),at(b,1,1),at(b,-1,1),0x8b7158,.55);
}

function dressingRoomDoor(p,point,near,clearStart,clearEnd,clearHead){
  const {pen,quad}=p,width=clearEnd-clearStart-.015,bottom=.055,top=clearHead-.008,halfThickness=.022;
  const angle=96*Math.PI/180,alongU=-Math.sin(angle),alongD=-Math.cos(angle);
  const leaf=(w,y,v)=>[near-.025+w*alongU+v*alongD,y,clearEnd-.010+w*alongD-v*alongU];
  const face=(corners,colour,reverse=false,light=.57)=>quad(...(reverse?corners.reverse():corners),colour,light);
  const rect=(l,r,b,t,v)=>[leaf(l,b,v),leaf(r,b,v),leaf(r,t,v),leaf(l,t,v)];
  // Four solid stiles/rails surround a true opening at standing eye height.
  const l=width/2-.186,r=width/2+.186,b=1.245,t=1.885;
  for(const sign of [-1,1]){
    const v=sign*halfThickness;
    pen('metal','paint');
    for(const [left,right,low,high] of [[0,width,bottom,b],[0,width,t,top],[0,l,b,t],[r,width,b,t]])
      face(rect(left,right,low,high,v),0x526e79,sign>0);
    // The clipping bead has a bevel and a deep reveal down to the rubber seal.
    // Each ring shares its edge with the next, including at the mitred corners.
    const ring=(inset,z)=>rect(l+inset,r-inset,b+inset,t-inset,sign*z);
    const layers=[[0,halfThickness],[.003,.0265],[.015,.0265],[.020,.010],[.023,.008],[.026,0]];
    for(let i=1;i<layers.length;i++){
      const gasket=i>=4,a=ring(...layers[i-1]),c=ring(...layers[i]);
      pen('metal',gasket?'none':'metal');
      for(let j=0;j<4;j++){
        const k=(j+1)%4;
        const colour=gasket?(i===4?0x424e4e:0x344144):(i===3?0x75898c:0xa3b1b1);
        face([a[j],a[k],c[k],c[j]],colour,sign>0,gasket?.48:.53);
      }
    }
  }
  pen('metal','paint');
  for(const y of [bottom,top]){
    face([leaf(0,y,-halfThickness),leaf(width,y,-halfThickness),leaf(width,y,halfThickness),leaf(0,y,halfThickness)],
      0x6d8188,y===bottom);
  }
  // The door's local width and depth form a left-handed basis. The free
  // edge faces increasing width; the hinge edge faces decreasing width.
  const edge=(w,low,high,v0,v1,colour)=>face(
    [leaf(w,low,v0),leaf(w,low,v1),leaf(w,high,v1),leaf(w,high,v0)],
    colour,w===0,.54);
  edge(0,bottom,top,-halfThickness,halfThickness,0x59737d);
  const spindle=width-.084,height=1.015;
  const lockBottom=height-.068,lockTop=height+.068,plateHalf=.012;
  for(const [low,high,v0,v1] of [
    [bottom,lockBottom,-halfThickness,halfThickness],[lockTop,top,-halfThickness,halfThickness],
    [lockBottom,lockTop,-halfThickness,-plateHalf],[lockBottom,lockTop,plateHalf,halfThickness]
  ])edge(width,low,high,v0,v1,0x59737d);
  pen('metal','metal');
  // A flush lock faceplate occupies the opening in the folded paintwork.
  const boltLow=height-.010,boltHigh=height+.010,boltHalf=.007,boltTip=width+.006;
  for(const [low,high,v0,v1] of [
    [lockBottom,boltLow,-plateHalf,plateHalf],[boltHigh,lockTop,-plateHalf,plateHalf],
    [boltLow,boltHigh,-plateHalf,-boltHalf],[boltLow,boltHigh,boltHalf,plateHalf]
  ])edge(width,low,high,v0,v1,0x98a6a8);
  const latch=y=>[leaf(width,y,-boltHalf),leaf(width,y,boltHalf),leaf(boltTip,y,boltHalf)];
  const [lowToe,lowHeel,lowTip]=latch(boltLow),[highToe,highHeel,highTip]=latch(boltHigh);
  face([lowToe,lowTip,highTip,highToe],0xb0bcbc);
  face([lowTip,lowHeel,highHeel,highTip],0x75868c);
  p.triangle(lowToe,lowHeel,lowTip,0x75868c,.54);
  p.triangle(highTip,highHeel,highToe,0xb0bcbc,.54);
  const vertical=new FT.Vector3(0,1,0);
  for(const sign of [-1,1]){
    const tube=(path,sides,colour)=>bentRod(p,path.map(([w,y,v,radius])=>[...leaf(w,y,sign*v),radius]),vertical,sides,colour);
    // Brushed, bevelled rose and a narrower spindle hub, all on the same axis.
    tube([[spindle,height,.0221,.028],[spindle,height,.024,.030],[spindle,height,.029,.030],
      [spindle,height,.031,.027],[spindle,height,.032,.016],[spindle,height,.036,.014]],16,0xaab7b7);
    // The stem sweeps into the grip and returns towards the leaf at its open end.
    tube([[spindle,height,.034,.010],[spindle,height,.063,.010],[spindle-.003,height,.070,.010],
      [spindle-.009,height,.075,.011],[spindle-.017,height,.077,.011],
      [spindle-.122,height,.077,.011],[spindle-.130,height,.074,.011],
      [spindle-.136,height,.068,.011],[spindle-.138,height,.061,.010],[spindle-.138,height,.054,.0085]],10,0xc3cbc9);
  }
  // The barrel joins a jamb-side return to the edge of the open leaf.
  for(const y of [.25,1.04,1.84]){
    const axle=leaf(-.003,0,0),d=clearEnd-.010;
    p.box(axle[0],near+.001,y+.014,y+.084,d-.006,clearEnd+.004,0x899899,.48);
    bentRod(p,[[axle[0],y,axle[2],.009],[axle[0],y+.006,axle[2],.012],
      [axle[0],y+.091,axle[2],.012],[axle[0],y+.098,axle[2],.009]],new FT.Vector3(1,0,0),10,0xa0aeae);
  }
  // One two-sided, depth-tested pane. At normal incidence the reflection is
  // only four percent. Oblique views catch a little more of the corridor light.
  const geometry=new FT.BufferGeometry(),corners=rect(l+.026,r-.026,b+.026,t-.026,0);
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(corners.flatMap(c=>point(...c))),3));
  geometry.setIndex([0,1,2,0,2,3]);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return makeDoorPane(geometry);
}

export function makeDoorPane(geometry){
  const material=new FT.ShaderMaterial({
    side:2,transparent:true,depthWrite:false,forceSinglePass:true,toneMapped:false,
    vertexShader:`
      varying vec3 eye,faceNormal;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=-mv.xyz;faceNormal=normalMatrix*normal;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 eye,faceNormal;
      void main(){
        float grazing=1.-abs(dot(normalize(eye),normalize(faceNormal)));
        gl_FragColor=vec4(.55,.65,.66,.04+.15*pow(grazing,3.));
        #include <colorspace_fragment>
      }`
  });
  const pane=new FT.Mesh(geometry,material);
  pane.name='Dressing-room vision panel';pane.userData.surface='scenery';
  return pane;
}

function dressingRoom(p,field,point,builder){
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
  const glass=dressingRoomDoor(p,point,near,clearStart,clearEnd,clearHead);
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

  // All five timber lockers share a continuous seat and top shelf.
  const l=lockerLeft,r=lockerRight,bay=lockerWidth,backPanel=lockerBack;
  const shirts=[],shirtDepth=backPanel-.22;
  pen('wood','wood');
  box(l,r,.095,.35,backPanel-.47,backPanel,0x594a40,.47);
  benchSections(builder,'wood',l,r,lockerCount,(a,b)=>box(a,b,.36,lockerSeatTop,backPanel-.60,backPanel,0xb49269,.62));
  box(l,r,1.83,1.89,backPanel-.43,backPanel,0x947b60,.55);
  box(l,r,2.16,2.22,backPanel-.43,backPanel,0xa18a6c,.55);
  for(let i=0;i<=lockerCount;i++){
    const u=l+i*bay;
    for(const [bottom,top] of [[.42,1.83],[1.89,2.16]])box(u-.025,u+.025,bottom,top,backPanel-.43,backPanel,0xa18a6c,.56);
    if(i===lockerCount)break;
    const mid=lockerCentre(i);
    pen('metal','paint');
    front(u+.025,u+bay-.025,.419,1.83,backPanel-.025,i%2?0x435768:0x475c6b,.55);
    if(i!==emptyLocker)shirts.unshift({cell:lockerAtlasCells[i],centre:mid});
    lockerHanger(p,mid,backPanel-.025,shirtDepth,i!==emptyLocker);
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
  eachBenchSection(roomFront+.95,roomFront+4.10,4,(a,b)=>{
    for(const u of [bu-.157,bu,bu+.157]){
      seatRange(builder,'wood',()=>box(u-.072,u+.072,.39,.45,a,b,0xa68a66,.62));
    }
  });
  return [makeLockerShirts(field,point,shirts,shirtDepth),glass];
}

export function buildFinalTunnel(builder,section,field){
  const p=painter(builder,section.point);
  buildEntryBanks(builder,section,p);
  corridor(p);
  return dressingRoom(p,field,section.point,builder);
}
