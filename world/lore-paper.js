import { FT } from '../../vendor/three.js';

const WIDTH=.16, HEIGHT=.195;

function paperTexture(text){
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=624;
  const c=canvas.getContext('2d');
  const sheet=c.createLinearGradient(0,0,canvas.width,canvas.height);
  sheet.addColorStop(0,'#faf9f2');
  sheet.addColorStop(.58,'#f2f1e8');
  sheet.addColorStop(1,'#e8e7dc');
  c.fillStyle=sheet;
  c.fillRect(0,0,canvas.width,canvas.height);

  // A small repeat gives the stock a faint tooth up close.
  const tile=document.createElement('canvas');
  tile.width=64;tile.height=64;
  const fibres=tile.getContext('2d'),noise=fibres.createImageData(64,64);
  let seed=2147;
  for(let i=3;i<noise.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    noise.data[i]=seed>>>27;
  }
  fibres.putImageData(noise,0,0);
  c.globalAlpha=.19;
  c.fillStyle=c.createPattern(tile,'repeat');
  c.fillRect(0,0,canvas.width,canvas.height);
  c.globalAlpha=1;

  const margin=43,top=60,usableHeight=canvas.height-top-51;
  const paragraphs=text.trim().split(/\r?\n/);
  let size=35,lines,lineHeight;
  do{
    lines=[];
    c.font=`500 ${size}px Georgia, "Noto Serif", serif`;
    for(const paragraph of paragraphs){
      let line='';
      for(const word of paragraph.trim().split(/\s+/)){
        const next=line?line+' '+word:word;
        if(line&&c.measureText(next).width>canvas.width-2*margin){
          lines.push(line);line=word;
        }else line=next;
      }
      lines.push(line);
    }
    lineHeight=size*1.35;
    if(lines.length*lineHeight<=usableHeight||size<=12)break;
    size--;
  }while(true);
  c.fillStyle='#19282b';
  c.textBaseline='top';
  lines.forEach((line,i)=>c.fillText(line,margin,top+i*lineHeight));

  const texture=new FT.CanvasTexture(canvas);
  texture.colorSpace=FT.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function paperGeometry(){
  const columns=[0,.18,.5,.82,1], rows=[1,.72,.52,.49,.24,0];
  const positions=[],uvs=[],indices=[];
  // A shallow crease and one curled corner break up the flat silhouette.
  for(const back of [false,true]){
    const first=positions.length/3;
    for(const v of rows)for(const u of columns){
      const corner=Math.max(0,(u-.72)/.28)*Math.max(0,(.24-v)/.24);
      const bottom=v===0? .0008*Math.cos(u*11)+.002*corner:0;
      const fold=v===.52?.0014:0;
      const lift=.001*(1-v)*(u-.35)+fold+.006*corner;
      positions.push((u-.5)*WIDTH-.001*corner,(v-.5)*HEIGHT+bottom,lift-(back?.000175:0));
      if(back)uvs.push(.024,.024);else uvs.push(u,v);
    }
    for(let j=0;j<rows.length-1;j++)for(let i=0;i<columns.length-1;i++){
      const a=first+j*columns.length+i,b=a+1,d=a+columns.length,e=d+1;
      if(back)indices.push(a,b,d,b,e,d);else indices.push(a,d,b,b,d,e);
    }
  }
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
  geometry.setAttribute('uv',new FT.BufferAttribute(new Float32Array(uvs),2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

export function createLorePaper(text){
  const map=paperTexture(text);
  const material=new FT.MeshStandardMaterial({
    map,roughness:1,metalness:0,emissive:0x535353,emissiveMap:map
  });
  const paper=new FT.Mesh(paperGeometry(),material);
  paper.name='Lore note';
  return paper;
}

export function disposeLorePaper(paper){
  paper.removeFromParent();
  paper.geometry.dispose();paper.material.map.dispose();paper.material.dispose();
}
