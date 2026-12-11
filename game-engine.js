const COLORS=["#ff3b5f","#22a7ff","#20d6a1","#ffc247","#a879ff","#ff70bd","#8bdc3f","#ff8747","#48e0e8","#d4e34a","#bd76ff","#ff6688"];

const rand=(min,max)=>min+Math.random()*(max-min);\nconst randBend=radius=>(Math.random()<.5?-1:1)*rand(radius*.18,radius*.38);
const point=(cx,cy,r,a)=>({x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r});
const quad=(a,c,b,t)=>({x:(1-t)*(1-t)*a.x+2*(1-t)*t*c.x+t*t*b.x,y:(1-t)*(1-t)*a.y+2*(1-t)*t*c.y+t*t*b.y});

/* A single thread bends through its crossing point. Both endpoints and bends
   vary, while the exact shared crossing remains stable for blocker logic. */
function curvedThread(cx,cy,radius,angle,bend){
  const start=point(cx,cy,radius,angle+Math.PI);
  const end=point(cx,cy,radius,angle);
  const normal={x:-Math.sin(angle),y:Math.cos(angle)};
  const c1={x:(start.x+cx)/2+normal.x*bend,y:(start.y+cy)/2+normal.y*bend};
  const c2={x:(cx+end.x)/2-normal.x*bend*.72,y:(cy+end.y)/2-normal.y*bend*.72};
  const points=[];
  for(let i=0;i<=4;i++)points.push(quad(start,c1,{x:cx,y:cy},i/4));
  for(let i=1;i<=4;i++)points.push(quad({x:cx,y:cy},c2,end,i/4));
  return points;
}

/*
 * Every pair has one authored crossing and an explicit upper/lower relation.
 * Pair orientation, curvature, length and crossing angle are randomized so
 * the board does not become a repeated grid of identical X shapes.
 */
export function makePuzzle(n,difficulty="medium"){
  if(!Number.isInteger(n)||n<2||n>100)throw new RangeError("thread count must be 2..100");
  const pairCount=Math.floor(n/2),cellCount=pairCount+(n%2),columns=Math.max(1,Math.round(Math.sqrt(cellCount*1000/700))),rows=Math.ceil(cellCount/columns);
  const cellW=1000/columns,cellH=700/rows;
  const nodes=[],threads=[];
  for(let pair=0;pair<pairCount;pair++){
    const col=pair%columns,row=Math.floor(pair/columns),x=col*cellW,y=row*cellH;
    const cx=x+cellW/2+rand(-cellW*.055,cellW*.055),cy=y+cellH/2+rand(-cellH*.055,cellH*.055);
    const radius=Math.min(cellW,cellH)*rand(.27,.36);
    const angle=rand(0,Math.PI*2);
    const crossingAngle=angle+rand(Math.PI*.34,Math.PI*.66);
    const bendA=randBend(radius),bendB=randBend(radius);
    const p1=curvedThread(cx,cy,radius*rand(.9,1.08),angle,bendA);
    const p2=curvedThread(cx,cy,radius*rand(.9,1.08),crossingAngle,bendB);
    const firstId="t"+(pair*2),secondId="t"+(pair*2+1);
    const firstIsUpper=Math.random()<.5;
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
    const cx=x+cellW/2,cy=y+cellH/2,angle=rand(0,Math.PI*2),radius=Math.min(cellW,cellH)*rand(.25,.34);
    const bend=randBend(radius),points=curvedThread(cx,cy,radius,angle,bend),a=nodes.length,b=a+1;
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
