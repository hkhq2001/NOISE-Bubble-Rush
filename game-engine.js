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
  while(distance(a,d)<360&&tries++<20)d=edgePoint();
  const bend1={x:rand(95,905),y:rand(90,610)},bend2={x:rand(95,905),y:rand(90,610)};
  const points=[];
  for(let i=0;i<=18;i++)points.push(bezier(a,bend1,bend2,d,i/18));
  // Add a second, independently randomized wave so paths are not all one smooth arc.
  const amp=rand(18,95),phase=rand(0,Math.PI*2);
  for(let i=1;i<points.length-1;i++){
    const t=i/(points.length-1),dx=d.x-a.x,dy=d.y-a.y,len=Math.hypot(dx,dy)||1;
    const wave=Math.sin(t*Math.PI*rand(1.3,2.8)+phase)*amp;
    points[i].x+=(-dy/len)*wave;
    points[i].y+=(dx/len)*wave;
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
  const cx=500+rand(-100,100),cy=350+rand(-70,70),angle=rand(0,Math.PI*2),r1=rand(390,470),r2=rand(390,470);
  const make=(a,b,bend)=>Array.from({length:19},(_,i)=>{
    const t=i/18,base={x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)};
    const wave=Math.sin(Math.PI*t)*bend;
    return{x:base.x-Math.sin(angle)*wave,y:base.y+Math.cos(angle)*wave};
  });
  const a={x:cx-Math.cos(angle)*r1,y:cy-Math.sin(angle)*r1},b={x:cx+Math.cos(angle)*r1,y:cy+Math.sin(angle)*r1};
  const c={x:cx+Math.sin(angle)*r2,y:cy-Math.cos(angle)*r2},d={x:cx-Math.sin(angle)*r2,y:cy+Math.cos(angle)*r2};
  return[make(a,b,rand(-65,65)),make(c,d,rand(-65,65))];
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
