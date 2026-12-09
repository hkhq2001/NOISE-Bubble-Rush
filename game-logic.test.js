import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePaths } from './game-logic.js';
const puzzle = { size: 3, pairs: [{a:0,b:2},{a:6,b:8}] };
test('accepts complete adjacent non-overlapping paths', () => {
  assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:1,cells:[6,7,8]}], puzzle), true);
});
test('accepts a valid partial set when explicitly allowed', () => {
  assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]}], puzzle, true), true);
});
test('rejects partial set when completion is required', () => {
  assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]}], puzzle), false);
});
test('rejects non-adjacent jumps', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,8,2]},{pairIndex:1,cells:[6,7,8]}], puzzle), false));
test('rejects overlapping paths', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:1,cells:[6,7,8,5,2]}], puzzle), false));
test('rejects wrong endpoint', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,8]},{pairIndex:1,cells:[6,7,8]}], puzzle), false));
test('rejects repeated cells', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,0,2]},{pairIndex:1,cells:[6,7,8]}], puzzle), false));
test('rejects another pair endpoint', () => {
 const p={size:3,pairs:[{a:0,b:2},{a:3,b:5}]};
 assert.equal(validatePaths([{pairIndex:0,cells:[0,3,4,5,2]},{pairIndex:1,cells:[3,4,5]}],p),false);
});
test('rejects duplicate pair indexes', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:0,cells:[0,3,6]}],puzzle),false));
test('rejects overlapping puzzle endpoints', () => assert.equal(validatePaths([{pairIndex:0,cells:[0,1,2]},{pairIndex:1,cells:[2,5,8]}],{size:3,pairs:[{a:0,b:2},{a:2,b:8}]}),false));
