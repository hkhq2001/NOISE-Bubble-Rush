function validatePaths(paths, puzzle) {
  if (!puzzle || !Number.isInteger(puzzle.size) || puzzle.size < 2 || !Array.isArray(puzzle.pairs)) return false;
  if (!Array.isArray(paths) || paths.length !== puzzle.pairs.length) return false;

  const endpointOwner = new Map();
  for (let i = 0; i < puzzle.pairs.length; i++) {
    const pair = puzzle.pairs[i];
    if (!pair || !Number.isInteger(pair.a) || !Number.isInteger(pair.b)) return false;
    if (pair.a < 0 || pair.b < 0 || pair.a >= puzzle.size ** 2 || pair.b >= puzzle.size ** 2 || pair.a === pair.b) return false;
    if (endpointOwner.has(pair.a) || endpointOwner.has(pair.b)) return false;
    endpointOwner.set(pair.a, i);
    endpointOwner.set(pair.b, i);
  }

  const byPair = new Map();
  for (const item of paths) {
    if (!item || !Number.isInteger(item.pairIndex) || item.pairIndex < 0 || item.pairIndex >= puzzle.pairs.length || byPair.has(item.pairIndex)) return false;
    byPair.set(item.pairIndex, item);
  }
  if (byPair.size !== puzzle.pairs.length) return false;

  const used = new Set();
  for (let i = 0; i < puzzle.pairs.length; i++) {
    const item = byPair.get(i);
    if (!Array.isArray(item.cells) || item.cells.length < 2 || item.cells.length > puzzle.size ** 2) return false;
    const cells = item.cells;
    const pair = puzzle.pairs[i];
    if (cells[0] !== pair.a || cells[cells.length - 1] !== pair.b) return false;

    const local = new Set();
    for (let j = 0; j < cells.length; j++) {
      const cell = cells[j];
      if (!Number.isInteger(cell) || cell < 0 || cell >= puzzle.size ** 2) return false;
      if (endpointOwner.has(cell) && endpointOwner.get(cell) !== i) return false;
      if (local.has(cell) || used.has(cell)) return false;
      local.add(cell);
      used.add(cell);
      if (j > 0) {
        const prev = cells[j - 1];
        const dr = Math.abs(Math.floor(cell / puzzle.size) - Math.floor(prev / puzzle.size));
        const dc = Math.abs((cell % puzzle.size) - (prev % puzzle.size));
        if (dr + dc !== 1) return false;
      }
    }
  }
  return true;
}

module.exports = { validatePaths };
