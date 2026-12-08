// Recessed hospitality-suite glazing. The warm ceiling, dark furniture and
// aluminium mullions all use the opaque stadium batch, including at a corner.
export function buildGalleryWindows(builder,point,left,right,y,top,depth,{plainGlass=false}={}){
  const count=Math.max(2,Math.round((right-left)/2.15)),bay=(right-left)/count;
  const post=.065,pane=depth+.14,sill=y+.46,head=top-.23;
  const p=(u,h,d,shade=1,light=.16)=>[...point(u,h,d),shade,light];
  const quad=(a,b,c,d,colour)=>builder.quad(a,b,c,d,colour);
  const front=(l,r,b,t,d,colour,light=.16)=>
    quad(p(l,b,d,.91,light),p(l,t,d,1,light),p(r,t,d,1,light),p(r,b,d,.91,light),colour);
  const shelf=(l,r,h,d,e,colour)=>
    quad(p(l,h,e),p(r,h,e),p(r,h,d),p(l,h,d),colour);
  builder.surface('structure');builder.finish('concrete');
  front(left,right,y,sill,depth,0x596670);
  front(left,right,head,top,depth,0x46525c);
  shelf(left,right,sill,depth,pane,0x738080);
  shelf(right,left,head,depth,pane,0x414951);

  for(let i=0;i<count;i++){
    const bayLeft=left+i*bay,bayRight=left+(i+1)*bay;
    const l=bayLeft+post,r=bayRight-post,mid=(l+r)/2;
    builder.surface('metal');builder.finish('metal');
    front(bayLeft,l,sill,head,depth,0x353f48);
    front(r,bayRight,sill,head,depth,0x353f48);
    for(const [a,b] of [[l,r],[r,l]]){
      const d0=a<b?depth:pane,d1=a<b?pane:depth;
      quad(p(a,sill,d0),p(a,head,d0),p(a,head,d1),p(a,sill,d1),0x6a6b63);
    }

    const glass=(u,stop,shade)=>[...point(u,stop[0],pane),shade,stop[2],stop[1]];
    if(plainGlass){
      // Flush glazing in the Finals galleries picks up the pitch below and
      // warm soffit light above. All reflections are part of the pane itself.
      builder.finish('none');
      const span=head-sill;
      const stops=[[sill,0x697b80,.39],[sill+span*.54,0x899691,.47],
        [sill+span*.87,0xb5ab92,.62],[head,0x989789,.51]];
      for(let j=1;j<stops.length;j++){
        const low=stops[j-1],high=stops[j];
        quad(glass(l,low,.96),glass(l,high,.96),glass(r,high,1),glass(r,low,1),low[1]);
      }
      continue;
    }

    // The compressed view into the room has a cool lower reflection, a
    // honey-coloured ceiling and a shadow at the edge of each window bay.
    const bright=i%4!==2;
    const stops=[[sill,0x485156,.31],[sill+.22,0x5f625e,.36],
      [head-.40,bright?0xa29378:0x777e79,bright?.55:.39],
      [head-.13,bright?0xc1aa83:0x92907d,bright?.64:.43],
      [head,0x786f60,.42]];
    builder.finish('none');
    for(let j=1;j<stops.length;j++){
      const a=stops[j-1],b=stops[j];
      for(const [u,w,s,t] of [[l,mid,.71,1],[mid,r,1,.76]])
        quad(glass(u,a,s),glass(u,b,s),glass(w,b,t),glass(w,a,t),a[1]);
    }
    // Thin strip luminaires recede above the lounge. A few dark chair backs
    // and occasional tabletops give the glass a recognisable interior scale.
    const lightWidth=Math.min(.57,bay*.26);
    if(bright)front(mid-lightWidth,mid+lightWidth,head-.169,head-.140,pane-.012,0xffe7bb,.94);
    builder.finish('paint');
    const chair=(u,lift)=>{
      const b=sill+.01,t=sill+lift,d=pane-.045;
      quad(p(u-.15,b,d),p(u-.132,t,d),p(u+.132,t,d),p(u+.15,b,d),0x394244);
    };
    if(i%3!==1){
      chair(mid-bay*.21,.24);chair(mid+bay*.20,.28);
      front(mid-.36,mid+.34,sill+.16,sill+.20,pane-.058,0x414644);
      front(mid-.034,mid+.034,sill+.003,sill+.16,pane-.058,0x414644);
    }
  }
}
