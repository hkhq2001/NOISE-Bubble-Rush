const COLORS=["#ff3b5f","#22a7ff","#20d6a1","#ffc247","#a879ff","#ff70bd","#8bdc3f","#ff8747","#48e0e8","#d4e34a","#bd76ff","#ff6688"];
const rand=(a,b)=>a+Math.random()*(b-a);
const lerp=(a,b,t)=>a+(b-a)*t;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function edgePoint(){
  const side=Math.floor(Math.random()*4),u=rand(55,945);
  return side===0?{x:u,y:42}:side===1?{x:958,y:rand(55,645)}:side===2?{x:u,y:658}:{x:42,y:rand(55,645)};
}
function bezier(a,b,c,d,t){
  const s=1-t;
  return{x:s*s*s*a.x+3*s*s*t*b.x+3*s*t*t*c.x+t*t*t*d.x,y:s*s*s*a.y+3*s*s*t*b.y+3*s*t*t*c.y+t*t*t*d.y};
}
function makeRoute(){
  let a=edgePoint(),d=edgePoint(),tries=0;
  while((distance(a,d)<340 || (Math.abs(a.x-d.x)<100&&Math.abs(a.y-d.y)<100))&&tries++<24)d=edgePoint();
  const kind=Math.floor(Math.random()*8),points=[];
  const dx=d.x-a.x,dy=d.y-a.y,len=Math.hypot(dx,dy)||1;
  const tx=dx/len,ty=dy/len,nx=-ty,ny=tx;
  const amp=rand(105,245),phase=rand(0,Math.PI*2),freq=rand(2.2,4.8);
  const smoothStep=t=>t*t*(3-2*t);
  for(let i=0;i<=72;i++){
    const t=i/72,fade=Math.pow(Math.sin(Math.PI*t),.72);
    let off=0,along=0;
    switch(kind){
      case 0: // Deep asymmetric S with two broad opposing bends.
        off=fade*(Math.sin(2*Math.PI*t+phase)*amp*.9+Math.sin(4*Math.PI*t+phase*.4)*amp*.22);
        along=fade*Math.sin(3*Math.PI*t+phase)*amp*.12;break;
      case 1: // Tight irregular waves, unlike a straight crossing line.
        off=fade*(Math.sin(freq*Math.PI*t+phase)*amp*.72+Math.sin(2.7*freq*Math.PI*t)*amp*.2);
        along=fade*Math.sin(3*Math.PI*t+phase)*amp*.16;break;
      case 2: { // Large hook that curls back before heading to its endpoint.
        const turn=smoothStep(Math.min(1,Math.max(0,(t-.12)/.76)));
        off=fade*(Math.sin(Math.PI*turn)*amp*1.05+(t<.5?-1:1)*Math.sin(2*Math.PI*t+phase)*amp*.22);
        along=fade*Math.sin(2*Math.PI*t+phase)*amp*.25;break;
      }
      case 3: // Open loop / eye-shaped twist.
        off=fade*Math.sin(2*Math.PI*t+phase)*amp*1.08;
        along=fade*Math.sin(4*Math.PI*t+phase)*amp*.62;break;
      case 4: // Multi-cornered ribbon, softened into a flowing path.
        off=fade*(Math.sin(3*Math.PI*t+phase)*amp*.82+Math.sin(7*Math.PI*t+phase*.6)*amp*.13);
        along=fade*Math.sin(5*Math.PI*t+phase)*amp*.2;break;
      case 5: // Uneven double-loop with changing radius.
        off=fade*(Math.sin(4*Math.PI*t+phase)*amp*.78+Math.sin(2*Math.PI*t+phase)*amp*.28);
        along=fade*Math.cos(4*Math.PI*t+phase)*amp*.48;break;
      case 6: // Long sweeping arc with a sharp counter-bend.
        off=fade*(Math.sin(Math.PI*t+phase*.18)*amp*.55-Math.sin(3*Math.PI*t+phase)*amp*.78);
        along=fade*Math.sin(2*Math.PI*t+phase)*amp*.18;break;
      default: // Loose spiral-like wandering path.
        off=fade*(Math.sin(5*Math.PI*t+phase)*amp*.72+Math.sin(2*Math.PI*t+phase)*amp*.34);
        along=fade*(Math.cos(5*Math.PI*t+phase)*amp*.42);
    }
    const x=a.x+tx*(t*len+along)+nx*off;
    const y=a.y+ty*(t*len+along)+ny*off;
    points.push({x:Math.max(35,Math.min(965,x)),y:Math.max(35,Math.min(665,y))});
  }
  return points;
}
function intersection(a,b,c,d){
  const rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y,den=rx*sy-ry*sx;
  if(Math.abs(den)<1e-7)return null;
  const qx=c.x-a.x,qy=c.y-a.y,t=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den;
  if(t<=.035||t>=.965||u<=.035||u>=.965)return null;
  return{x:a.x+t*rx,y:a.y+t*ry};
}
function crossings(a,b){
  const hits=[];
  for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++){
    const p=intersection(a[i-1],a[i],b[j-1],b[j]);
    if(p&&!hits.some(q=>distance(p,q)<8))hits.push(p);
  }
  return hits;
}
function forcedCrossingRoutes(){
  const cx=rand(390,610),cy=rand(290,410),angle=rand(0,Math.PI*2);
  const boundary=(dx,dy)=>{
    const tx=dx>0?(965-cx)/dx:dx<0?(35-cx)/dx:Infinity;
    const ty=dy>0?(665-cy)/dy:dy<0?(35-cy)/dy:Infinity;
    return Math.min(tx>0?tx:Infinity,ty>0?ty:Infinity)*.88;
  };
  const route=(dx,dy,bend)=>{
    const radius=boundary(dx,dy),a={x:cx-dx*radius,y:cy-dy*radius},b={x:cx+dx*radius,y:cy+dy*radius};
    const normal={x:-dy,y:dx};
    return Array.from({length:20},(_,i)=>{
      const t=i/19,wave=Math.sin(2*Math.PI*t)*bend;
      return{x:lerp(a.x,b.x,t)+normal.x*wave,y:lerp(a.y,b.y,t)+normal.y*wave};
    });
  };
  return[
    route(Math.cos(angle),Math.sin(angle),rand(-42,42)),
    route(-Math.sin(angle),Math.cos(angle),rand(-42,42))
  ];
}
export function makePuzzle(n,difficulty="medium"){
  if(!Number.isInteger(n)||n<2||n>100)throw new RangeError("thread count must be 2..100");
  const routes=Array.from({length:n},()=>makeRoute());
  let hitCount=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)hitCount+=crossings(routes[i],routes[j]).length;
  if(hitCount===0){const forced=forcedCrossingRoutes();routes[0]=forced[0];routes[1]=forced[1];}
  // Randomized drawing order determines which strand lies visually on top.
  const order=Array.from({length:n},(_,i)=>i).sort(()=>Math.random()-.5);
  const layerByIndex=new Map(order.map((threadIndex,layer)=>[threadIndex,layer]));
  const threads=routes.map((points,i)=>({id:"t"+i,a:i*2,b:i*2+1,points,color:COLORS[i%COLORS.length],layer:layerByIndex.get(i),blockedBy:[],blockerPoints:[]}));
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const hits=crossings(routes[i],routes[j]);
    if(!hits.length)continue;
    const lower=threads[i].layer<threads[j].layer?threads[i]:threads[j];
    const upper=lower===threads[i]?threads[j]:threads[i];
    if(!lower.blockedBy.includes(upper.id))lower.blockedBy.push(upper.id);
    for(const p of hits)lower.blockerPoints.push({...p,with:upper.id});
  }
  const nodes=threads.flatMap(t=>[t.points[0],t.points[t.points.length-1]]);
  // Keep endpoint indexes stable and explicit for the client animation.
  threads.forEach((t,i)=>{t.a=i*2;t.b=i*2+1;});
  const actualCrossings=threads.reduce((sum,t)=>sum+t.blockerPoints.length,0);
  return{width:1000,height:700,shape:"organic-tangle",outline:[],nodes,threads,crossings:actualCrossings,difficulty};
}
export function activeBlockerDetails(puzzle,thread,removed=[]){
  const removedSet=removed instanceof Set?removed:new Set(removed);
  const blockers=(thread.blockedBy||[]).filter(id=>!removedSet.has(id));
  const points=(thread.blockerPoints||[]).filter(point=>blockers.includes(point.with)).map(({x,y,with:overId})=>({x,y,with:overId}));
  return{blockers,points};
}
export function isThreadBlocked(puzzle,thread,removed=[]){return activeBlockerDetails(puzzle,thread,removed).blockers.length>0;}
export function evaluateThreadAttempt(puzzle,thread,removed=[],errors=0){
  if(isThreadBlocked(puzzle,thread,removed)){
    const nextErrors=errors+1;
    return{blocked:true,errors:nextErrors,reset:nextErrors>=3,removed:nextErrors>=3?[]:[...removed]};
  }
  return{blocked:false,errors,reset:false,removed:[...removed,thread.id]};
}
