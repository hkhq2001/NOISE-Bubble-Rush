const COLORS=["#ff3b5f","#22a7ff","#20d6a1","#ffc247","#a879ff","#ff70bd","#8bdc3f","#ff8747","#48e0e8","#d4e34a","#bd76ff","#ff6688"];

/*
 * Each crossing is authored once as a pair, not inferred from rendered pixels.
 * The lower thread stores the exact upper-thread ID that blocks it and the
 * crossing marker. SVG draw order uses the same layer values.
 */
export function makePuzzle(n,difficulty="medium"){
  if(!Number.isInteger(n)||n<2||n>100)throw new RangeError("thread count must be 2..100");
  const pairCount=Math.floor(n/2),cellCount=pairCount+(n%2),columns=Math.max(1,Math.round(Math.sqrt(cellCount*1000/700))),rows=Math.ceil(cellCount/columns);
  const cellW=1000/columns,cellH=700/rows;
  const nodes=[],threads=[];
  for(let pair=0;pair<pairCount;pair++){
    const col=pair%columns,row=Math.floor(pair/columns),x=col*cellW,y=row*cellH;
    const cx=x+cellW/2,cy=y+cellH/2;
    const dx=cellW*.31,dy=cellH*.31;
    const p1=[{x:cx-dx,y:cy-dy},{x:cx,y:cy},{x:cx+dx,y:cy+dy}];
    const p2=[{x:cx-dx,y:cy+dy},{x:cx,y:cy},{x:cx+dx,y:cy-dy}];
    const firstId="t"+(pair*2),secondId="t"+(pair*2+1);
    const firstIsUpper=Math.random()<.5;
    const lowerId=firstIsUpper?secondId:firstId,upperId=firstIsUpper?firstId:secondId;
    const firstLayer=firstIsUpper?pair*2+1:pair*2;
    const secondLayer=firstIsUpper?pair*2:pair*2+1;
    const firstA=nodes.length,firstB=firstA+1;
    nodes.push(p1[0],p1[p1.length-1]);
    const secondA=nodes.length,secondB=secondA+1;
    nodes.push(p2[0],p2[p2.length-1]);
    threads.push({id:firstId,a:firstA,b:firstB,points:p1,color:COLORS[(pair*2)%COLORS.length],layer:firstLayer,blockedBy:firstIsUpper?[]:[secondId],blockerPoints:firstIsUpper?[]:[{x:cx,y:cy,with:secondId}]});
    threads.push({id:secondId,a:secondA,b:secondB,points:p2,color:COLORS[(pair*2+1)%COLORS.length],layer:secondLayer,blockedBy:firstIsUpper?[firstId]:[],blockerPoints:firstIsUpper?[{x:cx,y:cy,with:firstId}]:[]});
  }
  if(n%2){
    const pair=pairCount,col=pair%columns,row=Math.floor(pair/columns),x=col*cellW,y=row*cellH;
    const cy=y+cellH/2,dx=cellW*.31,a=nodes.length,b=a+1;
    const points=[{x:x+cellW/2-dx,y:cy},{x:x+cellW/2,y:cy-cellH*.08},{x:x+cellW/2+dx,y:cy}];
    nodes.push(points[0],points[points.length-1]);
    threads.push({id:"t"+(n-1),a,b,points,color:COLORS[(n-1)%COLORS.length],layer:n,blockedBy:[],blockerPoints:[]});
  }
  return{width:1000,height:700,shape:"tangle",outline:[],nodes,threads,crossings:pairCount,difficulty};
}

export function activeBlockerDetails(puzzle,thread,removed=[]){
  const removedSet=removed instanceof Set?removed:new Set(removed);
  const blockers=(thread.blockedBy||[]).filter(id=>!removedSet.has(id));
  const points=(thread.blockerPoints||[]).filter(point=>blockers.includes(point.with)).map(({x,y})=>({x,y}));
  return{blockers,points};
}

export function isThreadBlocked(puzzle,thread,removed=[]){
  return activeBlockerDetails(puzzle,thread,removed).blockers.length>0;
}

export function evaluateThreadAttempt(puzzle,thread,removed=[],errors=0){
  if(isThreadBlocked(puzzle,thread,removed)){
    const nextErrors=errors+1;
    return{blocked:true,errors:nextErrors,reset:nextErrors>=3,removed:nextErrors>=3?[]:[...removed]};
  }
  return{blocked:false,errors,reset:false,removed:[...removed,thread.id]};
}
