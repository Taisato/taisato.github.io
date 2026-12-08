// Keep the full board silhouette and continuous grain. A hit owns only the
// local section of a long extrusion, even on a nine-metre bleacher row.
export function benchSections(builder,kind,start,end,count,draw){
  for(let i=0;i<count;i++){
    const first=builder.beginSeat?.();
    draw(start+(end-start)*i/count,start+(end-start)*(i+1)/count,i);
    builder.endSeat?.(first,kind);
  }
}
