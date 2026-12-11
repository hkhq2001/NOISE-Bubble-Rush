import test from "node:test";
import assert from "node:assert/strict";
import {makePuzzle,activeBlockerDetails,isThreadBlocked,evaluateThreadAttempt} from "../game-engine.js";

test("generates exact requested thread counts from 2 through 100",()=>{
  for(let n=2;n<=100;n++){
    const puzzle=makePuzzle(n);
    assert.equal(puzzle.threads.length,n);
    assert.equal(puzzle.nodes.length,n*2);
    assert.equal(puzzle.crossings,Math.floor(n/2));
  }
});

test("every generated crossing has one visible upper thread and one blocked lower thread",()=>{
  for(let n=2;n<=100;n++){
    const puzzle=makePuzzle(n);
    assert.ok(puzzle.threads.every(thread=>thread&&Number.isFinite(thread.layer)));
    for(const lower of puzzle.threads.filter(thread=>thread.blockedBy.length>0)){
      assert.equal(lower.blockedBy.length,1);
      const upper=puzzle.threads.find(thread=>thread.id===lower.blockedBy[0]);
      assert.ok(upper);
      assert.ok(upper.layer>lower.layer);
      assert.deepEqual(activeBlockerDetails(puzzle,lower,[]).blockers,[upper.id]);
      assert.equal(isThreadBlocked(puzzle,lower,[]),true);
      assert.equal(isThreadBlocked(puzzle,upper,[]),false);
      assert.equal(lower.blockerPoints.length,1);
      const marker=lower.blockerPoints[0];
      assert.ok(lower.points.some(point=>point.x===marker.x&&point.y===marker.y));
      assert.ok(upper.points.some(point=>point.x===marker.x&&point.y===marker.y));
    }
    assert.equal(puzzle.threads.filter(thread=>thread.blockedBy.length>0).length,Math.floor(n/2));
  }
});

test("removing the upper thread releases only its paired lower thread",()=>{
  const puzzle=makePuzzle(8);
  for(let i=0;i<8;i+=2){
    const a=puzzle.threads[i],b=puzzle.threads[i+1];
    const lower=a.layer<b.layer?a:b,upper=lower===a?b:a;
    assert.equal(isThreadBlocked(puzzle,lower,[]),true);
    assert.equal(isThreadBlocked(puzzle,lower,[upper.id]),false);
    assert.equal(isThreadBlocked(puzzle,lower,[upper.id]),false);
    assert.equal(isThreadBlocked(puzzle,lower,[puzzle.threads[(i+2)%8].id]),true);
  }
});

test("three-error retry can reuse the same puzzle and restores all blockers",()=>{
  const puzzle=makePuzzle(12),lower=puzzle.threads.find(t=>t.blockedBy.length);
  const upperId=lower.blockedBy[0];
  assert.equal(isThreadBlocked(puzzle,lower,[]),true);
  assert.equal(isThreadBlocked(puzzle,lower,[upperId]),false);
  assert.equal(isThreadBlocked(puzzle,lower,[]),true);
});

test("a blocked thread is rejected, and the third error resets only the attempt state",()=>{
  const puzzle=makePuzzle(6);
  const lower=puzzle.threads.find(thread=>thread.blockedBy.length);
  const first=evaluateThreadAttempt(puzzle,lower,[],0);
  const second=evaluateThreadAttempt(puzzle,lower,first.removed,first.errors);
  const third=evaluateThreadAttempt(puzzle,lower,second.removed,second.errors);
  assert.equal(first.blocked,true);
  assert.equal(first.reset,false);
  assert.equal(second.errors,2);
  assert.equal(third.reset,true);
  assert.deepEqual(third.removed,[]);
  assert.equal(isThreadBlocked(puzzle,lower,third.removed),true);
});

test("a valid upper-thread move removes only that thread and unlocks its partner",()=>{
  const puzzle=makePuzzle(6);
  const lower=puzzle.threads.find(thread=>thread.blockedBy.length);
  const upper=puzzle.threads.find(thread=>thread.id===lower.blockedBy[0]);
  const outcome=evaluateThreadAttempt(puzzle,upper,[],0);
  assert.equal(outcome.blocked,false);
  assert.deepEqual(outcome.removed,[upper.id]);
  assert.equal(isThreadBlocked(puzzle,lower,outcome.removed),false);
});

test("generated threads use varied curved paths rather than repeated straight X shapes",()=>{
  const puzzle=makePuzzle(30);
  const signatures=new Set();
  for(const thread of puzzle.threads){
    assert.ok(thread.points.length>=9);
    const [start,...rest]=thread.points;
    const end=rest[rest.length-1];
    const dx=end.x-start.x,dy=end.y-start.y;
    const length=Math.hypot(dx,dy);
    const maxDeviation=Math.max(...thread.points.map(p=>Math.abs(dx*(p.y-start.y)-dy*(p.x-start.x))/length));
    assert.ok(maxDeviation>0.5,"thread should have a visible bend");
    signatures.add(thread.points.map(p=>Math.round(p.x/10)+","+Math.round(p.y/10)).join(";"));
  }
  assert.ok(signatures.size>=25,"most generated paths should have distinct geometry");
});
