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
  // Each strand is a one-off organic wandering path. There are no named
  // silhouettes or reusable shape templates: every board gets fresh anchors.
  let a=edgePoint(),d=edgePoint(),tries=0;
  while((distance(a,d)<260 || (Math.abs(a.x-d.x)<70&&Math.abs(a.y-d.y)<70))&&tries++<30)d=edgePoint();

  const anchors=[a];
  const count=8+Math.floor(Math.random()*5); // 8..12 irregular waypoints
  for(let i=0;i<count;i++){
    const previous=anchors[anchors.length-1];
    let candidate=null;
    // Mostly jump to a fresh random region; sometimes curl back near the
    // previous waypoint. This creates incidental bends and loops, never icons.
    for(let attempt=0;attempt<18;attempt++){
      if(Math.random()<.28){
        const angle=rand(0,Math.PI*2),radius=rand(75,235);
        candidate={x:previous.x+Math.cos(angle)*radius,y:previous.y+Math.sin(angle)*radius};
      }else{
        candidate={x:rand(65,935),y:rand(65,635)};
      }
      candidate.x=Math.max(55,Math.min(945,candidate.x));
      candidate.y=Math.max(55,Math.min(645,candidate.y));
      if(distance(previous,candidate)>58){break;}
    }
    anchors.push(candidate||{x:rand(65,935),y:rand(65,635)});
  }
  anchors.push(d);

  // Catmull-Rom interpolation turns the random anchor chain into a continuous,
  // flowing strand. Slight random tension variation keeps curves from repeating.
  const points=[];
  const samples=10;
  const tension=rand(.13,.22);
  for(let i=0;i<anchors.length-1;i++){
    const p0=anchors[Math.max(0,i-1)],p1=anchors[i];
    const p2=anchors[i+1],p3=anchors[Math.min(anchors.length-1,i+2)];
    for(let step=0;step<samples;step++){
      const t=step/samples,t2=t*t,t3=t2*t;
      const x=.5*((2*p1.x)+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3);
      const y=.5*((2*p1.y)+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3);
      points.push({
        x:Math.max(38,Math.min(962,x+(Math.random()-.5)*tension*12)),
        y:Math.max(38,Math.min(662,y+(Math.random()-.5)*tension*12))
      });
    }
  }
  points.push({...d});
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
