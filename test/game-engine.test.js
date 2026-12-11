import test from "node:test";
import assert from "node:assert/strict";
import {makePuzzle,activeBlockerDetails,isThreadBlocked} from "../game-engine.js";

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
    for(let i=0;i<puzzle.threads.length;i+=2){
      const a=puzzle.threads[i],b=puzzle.threads[i+1];
      const lower=a.layer<b.layer?a:b,upper=lower===a?b:a;
      assert.ok(upper.layer>lower.layer);
      assert.deepEqual(lower.blockedBy,[upper.id]);
      assert.deepEqual(activeBlockerDetails(puzzle,lower,[]).blockers,[upper.id]);
      assert.equal(isThreadBlocked(puzzle,lower,[]),true);
      assert.equal(isThreadBlocked(puzzle,upper,[]),false);
    }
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
