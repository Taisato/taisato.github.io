// Keep the full board silhouette and continuous grain. A hit owns only the
// local section of a long extrusion, even on a nine-metre bleacher row.
export function eachBenchSection(start,end,count,draw){
  for(let i=0;i<count;i++){
    draw(start+(end-start)*i/count,start+(end-start)*(i+1)/count,i);
  }
}

export function seatRange(builder,kind,draw){
  const first=builder.beginSeat?.();
  draw();
  builder.endSeat?.(first,kind);
}

export function benchSections(builder,kind,start,end,count,draw){
  eachBenchSection(start,end,count,(a,b,i)=>seatRange(builder,kind,()=>draw(a,b,i)));
}
