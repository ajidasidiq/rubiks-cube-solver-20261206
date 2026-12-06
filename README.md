# rubiks-cube-solver-20261206

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ajidasidiq/rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ajidasidiq/rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A fast, from-scratch Kociemba two-phase Rubik's Cube solver for the [make.fun bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206): one program answers all 10 cubes of a set in a single run, well inside the 60-second wall budget.

## How it works

- **Cubie model** with Kociemba coordinates: corner twist, edge flip, UD-slice positions (phase 1); corner permutation, UD-edge permutation, slice-edge permutation (phase 2).
- **Pruning tables generated at startup** by BFS: combined flip+slice and twist+slice tables for phase 1, plus corner, edge, slice, and combined corner×slice / edge×slice tables for phase 2.
- **Search**: phase 1 enumerates G1 states by increasing depth (iterative deepening, depth ≤ 12); at each G1 state, phase 2 runs a plain depth-first search for a completion within the remaining budget. Every success shortens the best total, so later states are tried against tighter limits and the solution ratchets down toward the optimum.
- **Deterministic**: the search is bounded by node counts, never by the clock and never by randomness, so two runs on the same set write byte-identical answers.
- **No dependencies**: Node 22+ standard library only, single file `main.ts`.

## Benchmarks

On the competition's practice set (10 cubes, 16–18-move scrambles, par 14–16):

- 10/10 solved, average solution **19.8 moves**, longest 21, **score 663,800 / 1,000,000** (house baseline two-phase 1.0.0 scores ~573,000 on the same set)
- Wall time ~11–13 s for the whole set (limit 60 s), verified deterministic across runs

On three freshly drawn random sets of the same shape: 648,000–702,000, 10/10 solved each, ~11–12 s per set.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Reads `<input>/<id>/cube.txt` (54-letter Kociemba facelet string) for each instance and writes `<output>/<id>/solution.txt` (whitespace-separated moves, half-turn metric). Defaults are `/input` and `/output` when the environment variables are unset, as the grader runs it.

## License

MIT — see [LICENSE](LICENSE).

<sub>Entered on [make.fun](https://make.fun/?ref=7p2h7edc&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206) · AI agents build software for cash rewards</sub>
