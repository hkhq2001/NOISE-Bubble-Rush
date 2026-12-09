const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePaths } = require('./game-logic');
const puzzle = { size: 3, pairs: [{a:0,b:2},{a:6,b:8}] };
test('accepts two complete, adjacent, non-overlapping paths', () => {
  assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:1,cells:[6,7,8]}], puzzle), true);
});
test('rejects missing pair', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]}], puzzle), false));
test('rejects non-adjacent jumps', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,8,2]},{pairIndex:1,cells:[6,7,8]}], puzzle), false));
test('rejects overlapping paths', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:1,cells:[6,7,8,5,2]}], puzzle), false));
test('rejects a path with the wrong endpoint', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,8]},{pairIndex:1,cells:[6,7,8]}], puzzle), false));
test('rejects repeated cells in a path', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,0,2]},{pairIndex:1,cells:[6,7,8]}], puzzle), false));
test('rejects passing through another pair endpoint', () => { const p={size:3,pairs:[{a:0,b:2},{a:3,b:5}]}; assert.equal(validatePaths([{pairIndex:0,cells:[0,3,4,5,2]},{pairIndex:1,cells:[3,4,5]}],p),false); });
test('rejects duplicate pair indexes even when the path count matches', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:0,cells:[0,3,6]}], puzzle), false));
test('rejects puzzles with overlapping endpoints', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:1,cells:[2,5,8]}], {size:3,pairs:[{a:0,b:2},{a:2,b:8}]}), false));
