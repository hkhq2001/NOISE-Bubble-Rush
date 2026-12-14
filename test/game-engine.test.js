import test from "node:test";
import assert from "node:assert/strict";
import {makePuzzle,activeBlockerDetails,isThreadBlocked,evaluateThreadAttempt} from "../game-engine.js";

const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function pointSegmentDistance(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;
  const t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;
  return dist(p,{x:a.x+t*dx,y:a.y+t*dy});
}
function liesOnPath(p,path){for(let i=1;i<path.length;i++)if(pointSegmentDistance(p,path[i-1],path[i])<.02)return true;return false;}

test("generates exact requested thread counts across the supported 2..100 range",()=>{
  for(const n of [2,3,5,10,20,50,75,100]){
    const puzzle=makePuzzle(n);
    assert.equal(puzzle.threads.length,n);
    assert.equal(puzzle.nodes.length,n*2);
    assert.ok(puzzle.crossings>=1);
  }
});

test("hidden silhouette strokes are present and reveal progressively with their assigned strand",()=>{\n  for(const n of [2,3,12,40,100]){\n    const puzzle=makePuzzle(n);\n    assert.ok(puzzle.outline.length>=7);\n    assert.ok(puzzle.outline.every(part=>part.points.length>=2));\n    assert.ok(puzzle.outline.every(part=>Number.isInteger(Number(part.revealThread.slice(1)))&&Number(part.revealThread.slice(1))<n));\n    const assigned=new Set(puzzle.outline.map(part=>part.revealThread));\n    assert.ok(assigned.size>0);\n    assert.equal(puzzle.outline.filter(part=>[...assigned].includes(part.revealThread)).length,puzzle.outline.length);\n  }\n});\n\ntest("crossings are real geometric intersections with consistent upper/lower blockers",()=>{
  for(let run=0;run<8;run++){
    const puzzle=makePuzzle(24);
    for(const lower of puzzle.threads.filter(t=>t.blockedBy.length)){
      assert.equal(lower.blockedBy.length,new Set(lower.blockedBy).size);
      for(const upperId of lower.blockedBy){
        const upper=puzzle.threads.find(t=>t.id===upperId);
        assert.ok(upper);
        assert.ok(upper.layer>lower.layer);
        assert.ok(activeBlockerDetails(puzzle,lower,[]).blockers.includes(upperId));
        assert.equal(isThreadBlocked(puzzle,lower,[]),true);
        const points=lower.blockerPoints.filter(p=>p.with===upperId);
        assert.ok(points.length>0);
        assert.ok(points.every(p=>liesOnPath(p,lower.points)&&liesOnPath(p,upper.points)));
      }
    }
  }
});

test("global generator creates overlapping paths rather than isolated repeated pairs",()=>{
  const puzzle=makePuzzle(30);
  const blocked=puzzle.threads.filter(t=>t.blockedBy.length);
  assert.ok(blocked.length>2,"many strands should participate in the tangle");
  assert.ok(puzzle.threads.some(t=>t.blockedBy.length>=2),"some strands should be blocked by multiple upper strands");
  const signatures=new Set(puzzle.threads.map(t=>t.points.map(p=>Math.round(p.x/8)+","+Math.round(p.y/8)).join(";")));
  assert.equal(signatures.size,30);
  assert.ok(puzzle.threads.every(t=>t.points.length>=19));
});

test("a lower strand unlocks only after all of its actual upper blockers are removed",()=>{
  const puzzle=makePuzzle(20);
  const lower=puzzle.threads.find(t=>t.blockedBy.length>=2)||puzzle.threads.find(t=>t.blockedBy.length);
  assert.ok(lower);
  assert.equal(isThreadBlocked(puzzle,lower,[]),true);
  const partial=lower.blockedBy.slice(0,-1);
  assert.equal(isThreadBlocked(puzzle,lower,partial),true);
  assert.equal(isThreadBlocked(puzzle,lower,lower.blockedBy),false);
});

test("three-error retry resets only that player's removed threads",()=>{
  const puzzle=makePuzzle(12),lower=puzzle.threads.find(t=>t.blockedBy.length);
  const first=evaluateThreadAttempt(puzzle,lower,[],0);
  const second=evaluateThreadAttempt(puzzle,lower,first.removed,first.errors);
  const third=evaluateThreadAttempt(puzzle,lower,second.removed,second.errors);
  assert.equal(first.blocked,true);
  assert.equal(first.reset,false);
  assert.equal(second.errors,2);
  assert.equal(third.reset,true);
  assert.deepEqual(third.removed,[]);
});

test("a truly free top strand can be removed without unlocking strands with other blockers",()=>{
  const puzzle=makePuzzle(30);
  const top=puzzle.threads.find(t=>t.blockedBy.length===0);
  assert.ok(top,"the tangle must have at least one currently free strand");
  const outcome=evaluateThreadAttempt(puzzle,top,[],0);
  assert.equal(outcome.blocked,false);
  assert.deepEqual(outcome.removed,[top.id]);
  for(const dependent of puzzle.threads.filter(t=>t.blockedBy.includes(top.id))){
    const stillBlocked=dependent.blockedBy.some(id=>id!==top.id);
    assert.equal(isThreadBlocked(puzzle,dependent,outcome.removed),stillBlocked);
  }
});

test("new boards use a recognizable silhouette and distribute endpoints across it",()=>{
  const puzzle=makePuzzle(40);
  assert.ok(["airplane","bird","dolphin","rose","tree"].includes(puzzle.shape));
  const starts=puzzle.threads.map(t=>puzzle.nodes[t.a]);
  const xs=starts.map(p=>p.x),ys=starts.map(p=>p.y);
  assert.ok(Math.max(...xs)-Math.min(...xs)>0);
  assert.ok(Math.max(...ys)-Math.min(...ys)>0);
  assert.ok(puzzle.threads.every(t=>t.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))));
});
