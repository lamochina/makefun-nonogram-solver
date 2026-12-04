import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parsePuzzle, renderGrid, solvePuzzle } from './solve.js';

// One run answers every instance of the set: each instance directory
// under the input directory holds a puzzle.txt, and its answer belongs
// in the output directory as <id>/solution.txt. The harness names the
// two directories with MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR and
// leaves them at /input and /output in the sandbox. The set-wide
// allowance of line solves is counted in work, never read from a
// clock, so a second run of this program on the same set writes the
// same bytes as the first.
const SET_LINE_SOLVES = 650000;

function main() {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(inputDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const budget = { lineSolves: SET_LINE_SOLVES };
  for (const id of ids) {
    const text = readFileSync(inputDir + '/' + id + '/puzzle.txt', 'utf8');
    const puzzle = parsePuzzle(text);
    const grid = solvePuzzle(puzzle, budget);
    mkdirSync(outputDir + '/' + id, { recursive: true });
    writeFileSync(outputDir + '/' + id + '/solution.txt', renderGrid(puzzle, grid));
  }
}

main();
