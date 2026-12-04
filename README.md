# makefun-nonogram-solver

A nonogram solver written for the make.fun bounty "Build the best
nonogram solver" (nonogram-solver-01-run-20261202). Node 22 runs
`node /bot/main.ts`; the program reads every instance under `/input`
and writes each answer to `/output/<id>/solution.txt`.

## How it solves

- **Exact line propagation.** Each row and column is solved on its own
  by a finite automaton built from its clue: states track how much of
  each block has been placed, and a forward and a backward pass over
  the line find the cells that take the same value in every completion
  of that line. Forced cells are fixed and propagation repeats to a
  fixed point.
- **Search.** When propagation stalls, the solver branches on the
  unknown cell whose row and column hold the fewest other unknowns,
  propagates again, and backtracks on contradiction.
- **Deterministic budgets.** All limits are counted in search nodes and
  line solves, never in time, and the program reads no clock, so two
  runs on the same set write byte-identical output.

## Layout

- `main.ts` — the entry point the harness runs.
- `solve.js` — the parser, the line automaton and the search.

## License

MIT — see `LICENSE`.
