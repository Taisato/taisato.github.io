// Add full-size rows while preserving the tread, riser and gallery headroom.
function profile(lowerRows,upperRows){
  const lowerDepth=(lowerRows-5)*.82,upperDepth=(upperRows-5)*.80;
  const lowerLift=(lowerRows-5)*.36,roofLift=(lowerRows+upperRows-10)*.36;
  const extension=lowerDepth+upperDepth;
  return {
    lowerRows,upperRows,roofLift,extension,
    lowerBack:4.72+lowerDepth,lowerY:1.88+lowerLift,
    balconyFront:4.92+lowerDepth,gallery:4.04+lowerLift,
    upperFront:8.20+lowerDepth,upperBack:12.20+extension,upperY:5.84+roofLift,
    rear:12.96+extension,wallTop:8.40+roofLift
  };
}
const grandstand=profile(5,5),arena=profile(7,8);
// The final bowl continues the same risers and stair pitch for a third tier.
const thirdGallery=arena.upperY+2.16,thirdLip=arena.upperBack+.20,thirdFront=arena.upperBack+3.48;
const thirdRows=8,thirdBack=thirdFront+.80*thirdRows,thirdTop=thirdGallery+.36*thirdRows;
const extraDepth=thirdBack-arena.upperBack,extraHeight=thirdTop-arena.upperY;
const finalBowl={...arena,thirdGallery,thirdLip,thirdFront,thirdRows,thirdBack,thirdTop,
  rear:arena.rear+extraDepth,extension:arena.extension+extraDepth,
  wallTop:arena.wallTop+extraHeight,roofLift:arena.roofLift+extraHeight};
export const grandstandProfile=(isArena,final=false)=>final?finalBowl:isArena?arena:grandstand;
