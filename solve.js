// Nonogram solver: exact line propagation, probing and depth-first
// search.
//
// A cell is 0 (unknown), 1 (filled) or 2 (empty). Line solving treats
// one row or column as a small automaton whose states track how much of
// each clue block has been placed so far; a forward and a backward pass
// over the line find the cells that take the same value in every
// completion of that line, and those cells are fixed. Propagation
// repeats to a fixed point. Probing then tests unknown cells one at a
// time: a value whose propagation contradicts itself is impossible, so
// the cell takes the other value. When probing stalls too, the search
// branches on the unknown cell whose row and column hold the fewest
// other unknowns. Every limit is counted in search nodes, probes or
// line solves, never in time, so two runs of the program on the same
// set write the same bytes. A puzzle whose allowances run out is given
// up on, so the set as a whole always finishes inside its wall.

export function parsePuzzle(text) {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const head = lines[0].split(/\s+/).map(Number);
  const w = head[0];
  const h = head[1];
  const rows = [];
  for (let r = 0; r < h; r++) rows.push(parseClue(lines[1 + r]));
  const cols = [];
  for (let c = 0; c < w; c++) cols.push(parseClue(lines[1 + h + c]));
  return { w, h, rows, cols };
}

function parseClue(line) {
  if (line === undefined) return [];
  return line
    .split(/\s+/)
    .map(Number)
    .filter((n) => n > 0);
}

// Build the automaton for one line's clue. State (j, r) means the first
// j blocks are finished and r cells of block j are placed; state (j, 0)
// is the gap before block j. One extra state is the end of the line,
// reached from the last block's end by an empty cell and accepting on
// its own.
function buildAutomaton(clue) {
  const k = clue.length;
  const off = new Int32Array(k + 1);
  for (let j = 0; j < k; j++) off[j + 1] = off[j] + clue[j] + 1;
  const fin = off[k];
  const total = fin + 1;
  const transF = new Int32Array(total).fill(-1);
  const transE = new Int32Array(total).fill(-1);
  const accept = new Uint8Array(total);
  for (let j = 0; j < k; j++) {
    const b = clue[j];
    const base = off[j];
    transE[base] = base;
    transF[base] = base + 1;
    for (let r = 1; r < b; r++) transF[base + r] = base + r + 1;
    transE[base + b] = j + 1 < k ? off[j + 1] : fin;
  }
  transE[fin] = fin;
  accept[fin] = 1;
  if (k > 0) accept[off[k - 1] + clue[k - 1]] = 1;
  return { transF, transE, accept, total };
}

// One line to solve: its automaton, the grid indices of its cells in
// order, and scratch space for the two passes.
function makeLine(clue, cells) {
  const auto = buildAutomaton(clue);
  const n = cells.length;
  const fwd = [];
  const bwd = [];
  for (let i = 0; i <= n; i++) {
    fwd.push(new Uint8Array(auto.total));
    bwd.push(new Uint8Array(auto.total));
  }
  return {
    auto,
    cells,
    n,
    fwd,
    bwd,
    vals: new Int8Array(n),
    out: new Int8Array(n),
  };
}

// Solve one line exactly against the values in line.vals. On success
// returns true and line.out holds every forced cell set; on a
// contradiction returns false.
function solveLine(line) {
  const { transF, transE, accept, total } = line.auto;
  const vals = line.vals;
  const n = line.n;
  const fwd = line.fwd;
  const bwd = line.bwd;
  for (let i = 0; i <= n; i++) fwd[i].fill(0);
  fwd[0][0] = 1;
  for (let i = 0; i < n; i++) {
    const cur = fwd[i];
    const nxt = fwd[i + 1];
    const v = vals[i];
    if (v !== 2) {
      for (let s = 0; s < total; s++) {
        if (cur[s] === 1 && transF[s] >= 0) nxt[transF[s]] = 1;
      }
    }
    if (v !== 1) {
      for (let s = 0; s < total; s++) {
        if (cur[s] === 1 && transE[s] >= 0) nxt[transE[s]] = 1;
      }
    }
  }
  let alive = false;
  for (let s = 0; s < total; s++) {
    if (fwd[n][s] === 1 && accept[s] === 1) alive = true;
  }
  if (!alive) return false;
  bwd[n].set(accept);
  for (let i = n - 1; i >= 0; i--) {
    const cur = bwd[i];
    const nxt = bwd[i + 1];
    const v = vals[i];
    cur.fill(0);
    for (let s = 0; s < total; s++) {
      if (v !== 2 && transF[s] >= 0 && nxt[transF[s]] === 1) cur[s] = 1;
      else if (v !== 1 && transE[s] >= 0 && nxt[transE[s]] === 1) cur[s] = 1;
    }
  }
  const out = line.out;
  out.set(vals);
  for (let i = 0; i < n; i++) {
    if (vals[i] !== 0) continue;
    let canF = false;
    let canE = false;
    const fi = fwd[i];
    const bi = bwd[i + 1];
    for (let s = 0; s < total; s++) {
      if (fi[s] !== 1) continue;
      if (transF[s] >= 0 && bi[transF[s]] === 1) canF = true;
      if (transE[s] >= 0 && bi[transE[s]] === 1) canE = true;
      if (canF && canE) break;
    }
    if (!canF && !canE) return false;
    if (canF && !canE) out[i] = 1;
    else if (canE && !canF) out[i] = 2;
  }
  return true;
}

function makeContext(p) {
  const lines = [];
  for (let r = 0; r < p.h; r++) {
    const cells = new Int32Array(p.w);
    for (let c = 0; c < p.w; c++) cells[c] = r * p.w + c;
    lines.push({ ...makeLine(p.rows[r], cells), across: true });
  }
  for (let c = 0; c < p.w; c++) {
    const cells = new Int32Array(p.h);
    for (let r = 0; r < p.h; r++) cells[r] = r * p.w + c;
    lines.push({ ...makeLine(p.cols[c], cells), across: false });
  }
  let filled = 0;
  for (const clue of p.rows) for (const b of clue) filled += b;
  return { p, lines, filledFirst: filled * 2 >= p.w * p.h };
}

const PROP_CONTRA = 0;
const PROP_SOLVED = 1;
const PROP_OPEN = 2;
const PROP_BUDGET = 3;

// Propagate line solutions through the grid until a fixed point, a
// contradiction, or the line-solve budget running out. Mutates grid.
// Only the seeded lines are solved first; a cell that changes wakes
// the line crossing it, and so on.
function propagate(ctx, grid, budget, seeds) {
  const { p, lines } = ctx;
  const stack = [];
  const inStack = new Uint8Array(lines.length);
  for (const li of seeds) {
    if (inStack[li] === 0) {
      stack.push(li);
      inStack[li] = 1;
    }
  }
  while (stack.length > 0) {
    const li = stack.pop();
    inStack[li] = 0;
    if (budget.lineSolves <= 0) return PROP_BUDGET;
    budget.lineSolves--;
    const line = lines[li];
    const vals = line.vals;
    const cells = line.cells;
    for (let t = 0; t < line.n; t++) vals[t] = grid[cells[t]];
    if (!solveLine(line)) return PROP_CONTRA;
    const out = line.out;
    for (let t = 0; t < line.n; t++) {
      if (out[t] === vals[t]) continue;
      grid[cells[t]] = out[t];
      const cross = line.across ? p.h + t : t;
      if (inStack[cross] === 0) {
        stack.push(cross);
        inStack[cross] = 1;
      }
    }
  }
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 0) return PROP_OPEN;
  }
  return PROP_SOLVED;
}

function openCounts(ctx, grid) {
  const { p } = ctx;
  const rowOpen = new Int32Array(p.h);
  const colOpen = new Int32Array(p.w);
  for (let r = 0; r < p.h; r++) {
    for (let c = 0; c < p.w; c++) {
      if (grid[r * p.w + c] === 0) {
        rowOpen[r]++;
        colOpen[c]++;
      }
    }
  }
  return { rowOpen, colOpen };
}

// One probing round over the grid's unknown cells, most constrained
// first: a cell whose tentative value propagates to a contradiction
// takes the other value in the grid itself, and a tentative value
// whose propagation completes the grid is the answer. Returns
// PROP_CONTRA or PROP_BUDGET when the search must stop, else whether
// any cell was fixed; the grid is left fully propagated either way.
function probeRound(ctx, grid, budget) {
  const { p } = ctx;
  const { rowOpen, colOpen } = openCounts(ctx, grid);
  const cells = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 0) cells.push(i);
  }
  cells.sort((a, b) => {
    const sa = rowOpen[(a / p.w) | 0] + colOpen[a % p.w];
    const sb = rowOpen[(b / p.w) | 0] + colOpen[b % p.w];
    return sa - sb || a - b;
  });
  let changed = false;
  for (const cell of cells) {
    if (grid[cell] !== 0) continue;
    if (budget.probes <= 0) return { st: PROP_BUDGET, changed };
    budget.probes--;
    const row = (cell / p.w) | 0;
    const col = cell % p.w;
    const seeds = [row, p.h + col];
    for (const v of [1, 2]) {
      const trial = grid.slice();
      trial[cell] = v;
      const st = propagate(ctx, trial, budget, seeds);
      if (st === PROP_BUDGET) return { st, changed };
      if (st === PROP_SOLVED) return { st, changed, solution: trial };
      if (st === PROP_CONTRA) {
        grid[cell] = v === 1 ? 2 : 1;
        const fix = propagate(ctx, grid, budget, seeds);
        if (fix === PROP_CONTRA) return { st: PROP_CONTRA, changed };
        if (fix === PROP_BUDGET) return { st: fix, changed };
        changed = true;
        break;
      }
    }
  }
  return { st: PROP_OPEN, changed };
}

// The unknown cell whose row and column together hold the fewest other
// unknown cells; the first such cell in reading order wins ties.
function pickCell(ctx, grid) {
  const { p } = ctx;
  const { rowOpen, colOpen } = openCounts(ctx, grid);
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] !== 0) continue;
    const score = rowOpen[(i / p.w) | 0] + colOpen[i % p.w];
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function search(ctx, grid, budget, seeds, depth) {
  let st = propagate(ctx, grid, budget, seeds);
  if (st === PROP_CONTRA || st === PROP_BUDGET) return null;
  if (st === PROP_OPEN && depth <= 8) {
    for (let round = 0; round < 12; round++) {
      const res = probeRound(ctx, grid, budget);
      if (res.st === PROP_CONTRA || res.st === PROP_BUDGET) return null;
      if (res.solution !== undefined) return res.solution;
      if (!res.changed) break;
    }
    let solved = true;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === 0) {
        solved = false;
        break;
      }
    }
    if (solved) return grid;
  }
  if (st === PROP_SOLVED) return grid;
  if (budget.nodes <= 0) return null;
  budget.nodes--;
  const cell = pickCell(ctx, grid);
  if (cell < 0) return grid;
  const { p } = ctx;
  const row = (cell / p.w) | 0;
  const col = cell % p.w;
  const childSeeds = [row, p.h + col];
  const first = ctx.filledFirst ? 1 : 2;
  const second = ctx.filledFirst ? 2 : 1;
  const tryA = grid.slice();
  tryA[cell] = first;
  const hitA = search(ctx, tryA, budget, childSeeds, depth + 1);
  if (hitA !== null) return hitA;
  const tryB = grid.slice();
  tryB[cell] = second;
  return search(ctx, tryB, budget, childSeeds, depth + 1);
}

// Solve one puzzle. budget is shared across the whole set: its
// lineSolves are the set-wide allowance, of which each puzzle may use
// at most a per-puzzle slice that grows with the puzzle's tiers; the
// node and probe allowances are per puzzle and grow with its area.
// Returns a completed grid, or null when the allowances run out first.
export function solvePuzzle(p, budget) {
  const ctx = makeContext(p);
  const area = p.w * p.h;
  const slice = area <= 900 ? 60000 : area <= 2200 ? 120000 : 30000;
  const start = Math.min(budget.lineSolves, slice);
  const local = {
    nodes: 2000 + area * 6,
    probes: 4000 + area * 5,
    lineSolves: start,
  };
  const all = [];
  for (let i = 0; i < ctx.lines.length; i++) all.push(i);
  const grid = new Int8Array(area);
  const solved = search(ctx, grid, local, all, 0);
  budget.lineSolves -= start - local.lineSolves;
  return solved;
}

export function renderGrid(p, grid) {
  const rows = [];
  for (let r = 0; r < p.h; r++) {
    let row = '';
    for (let c = 0; c < p.w; c++) {
      row += grid !== null && grid[r * p.w + c] === 1 ? '#' : '.';
    }
    rows.push(row);
  }
  return rows.join('\n') + '\n';
}
