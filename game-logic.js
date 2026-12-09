export function validatePaths(paths, puzzle, allowPartial = false) {
  if (!puzzle || !Number.isInteger(puzzle.size) || puzzle.size < 2 || !Array.isArray(puzzle.pairs)) return false;
  if (!Array.isArray(paths) || (!allowPartial && paths.length !== puzzle.pairs.length) || paths.length > puzzle.pairs.length) return false;
  const endpoints = new Map();
  for (let i = 0; i < puzzle.pairs.length; i++) {
    const pair = puzzle.pairs[i];
    if (!pair || !Number.isInteger(pair.a) || !Number.isInteger(pair.b) ||
        pair.a < 0 || pair.b < 0 || pair.a >= puzzle.size ** 2 ||
        pair.b >= puzzle.size ** 2 || pair.a === pair.b ||
        endpoints.has(pair.a) || endpoints.has(pair.b)) return false;
    endpoints.set(pair.a, i); endpoints.set(pair.b, i);
  }
  const byPair = new Set(), used = new Set();
  for (const item of paths) {
    if (!item || !Number.isInteger(item.pairIndex) || item.pairIndex < 0 ||
        item.pairIndex >= puzzle.pairs.length || byPair.has(item.pairIndex) ||
        !Array.isArray(item.cells) || item.cells.length < 2 ||
        item.cells.length > puzzle.size ** 2) return false;
    byPair.add(item.pairIndex);
    const pair = puzzle.pairs[item.pairIndex], cells = item.cells;
    if (cells[0] !== pair.a || cells[cells.length - 1] !== pair.b) return false;
    const local = new Set();
    for (let j = 0; j < cells.length; j++) {
      const cell = cells[j];
      if (!Number.isInteger(cell) || cell < 0 || cell >= puzzle.size ** 2 ||
          (endpoints.has(cell) && endpoints.get(cell) !== item.pairIndex) ||
          local.has(cell) || used.has(cell)) return false;
      local.add(cell); used.add(cell);
      if (j) {
        const prev = cells[j - 1];
        const dr = Math.abs(Math.floor(cell / puzzle.size) - Math.floor(prev / puzzle.size));
        const dc = Math.abs((cell % puzzle.size) - (prev % puzzle.size));
        if (dr + dc !== 1) return false;
      }
    }
  }
  return allowPartial || byPair.size === puzzle.pairs.length;
}
