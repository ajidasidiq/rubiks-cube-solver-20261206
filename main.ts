// Amba Cube Solver — a from-scratch Kociemba two-phase solver for the
// make.fun Rubik's Cube bounty (rubiks-cube-solver-01-run-20261206).
//
// Written by hand for this bounty: cubie model, coordinates, pruning tables
// (generated at startup) and an iterative-deepening two-phase search with
// deterministic node-count budgets (no clock, no randomness), so two runs
// on the same set write identical bytes.
//
// Contract: cube.txt is a 54-letter Kociemba facelet string (faces U,R,F,D,L,B);
// answers are whitespace-separated moves (U, U2, U') in the half-turn metric,
// written to /output/<id>/solution.txt. One run answers all 10 instances
// within a 60 s wall budget; this solver targets well under that.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cube model
// Faces U R F D L B = 0..5. A move is face*3 + power (0 quarter, 1 half, 2 ccq).
const FACES = 'URFDLB';
// The six face turns as cubie permutations / orientation deltas (the cube
// definition: corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB
// DR DF DL DB FR FL BL BR).
const BASIC_CP: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const BASIC_CO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BASIC_EO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)],
  [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)],
  [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)],
  [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)],
  [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)],
  [f('U', 8), f('F', 2)],
  [f('U', 4), f('L', 2)],
  [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)],
  [f('D', 2), f('F', 8)],
  [f('D', 4), f('L', 8)],
  [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)],
  [f('F', 4), f('L', 6)],
  [f('B', 6), f('L', 4)],
  [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Apply one face turn (face 0..5) to cubie arrays in place.
function turnFace(cp: number[], co: number[], ep: number[], eo: number[], face: number): void {
  const mcp = BASIC_CP[face];
  const mco = BASIC_CO[face];
  const mep = BASIC_EP[face];
  const meo = BASIC_EO[face];
  const ncp = new Array<number>(8);
  const nco = new Array<number>(8);
  const nep = new Array<number>(12);
  const neo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    ncp[i] = cp[mcp[i]];
    nco[i] = (co[mcp[i]] + mco[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    nep[i] = ep[mep[i]];
    neo[i] = (eo[mep[i]] + meo[i]) % 2;
  }
  for (let i = 0; i < 8; i++) {
    cp[i] = ncp[i];
    co[i] = nco[i];
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = nep[i];
    eo[i] = neo[i];
  }
}

// Apply move m (0..17) in place.
function applyMove(cp: number[], co: number[], ep: number[], eo: number[], m: number): void {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) turnFace(cp, co, ep, eo, face);
}

function moveName(m: number): string {
  const face = (m / 3) | 0;
  const p = m % 3;
  return FACES[face] + (p === 1 ? '2' : p === 2 ? "'" : '');
}

// Parse a 54-letter facelet string into cubie arrays. Returns null if invalid.
function parseFacelets(s: string): { cp: number[]; co: number[]; ep: number[]; eo: number[] } | null {
  if (s.length !== 54) return null;
  const cp = new Array<number>(8).fill(-1);
  const co = new Array<number>(8).fill(0);
  const ep = new Array<number>(12).fill(-1);
  const eo = new Array<number>(12).fill(0);
  for (let pos = 0; pos < 8; pos++) {
    const letters = [
      s[CORNER_FACELET[pos][0]],
      s[CORNER_FACELET[pos][1]],
      s[CORNER_FACELET[pos][2]],
    ];
    const key = [...letters].sort().join('');
    let cubie = -1;
    for (let j = 0; j < 8; j++) {
      if ([...CORNER_COLOR[j]].sort().join('') === key) {
        cubie = j;
        break;
      }
    }
    if (cubie < 0) return null;
    cp[pos] = cubie;
    const primary = CORNER_COLOR[cubie][0]; // 'U' or 'D'
    co[pos] = letters.indexOf(primary);
    if (co[pos] < 0) return null;
  }
  for (let pos = 0; pos < 12; pos++) {
    const letters = [s[EDGE_FACELET[pos][0]], s[EDGE_FACELET[pos][1]]];
    const key = [...letters].sort().join('');
    let edge = -1;
    for (let j = 0; j < 12; j++) {
      if ([...EDGE_COLOR[j]].sort().join('') === key) {
        edge = j;
        break;
      }
    }
    if (edge < 0) return null;
    ep[pos] = edge;
    const primary = EDGE_COLOR[edge][0]; // 'U'/'D' for UR..DB, 'F'/'B' for FR..BR
    eo[pos] = letters.indexOf(primary);
    if (eo[pos] < 0) return null;
  }
  return { cp, co, ep, eo };
}

// ---------------------------------------------------------------- coordinates
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function twistOf(co: number[]): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = v * 3 + co[i];
  return v;
}
function coOf(twist: number, out: number[]): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    out[i] = twist % 3;
    sum += out[i];
    twist = (twist / 3) | 0;
  }
  out[7] = (3 - (sum % 3)) % 3;
}
function flipOf(eo: number[]): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = v * 2 + eo[i];
  return v;
}
function eoOf(flip: number, out: number[]): void {
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    out[i] = flip % 2;
    sum += out[i];
    flip = (flip / 2) | 0;
  }
  out[11] = sum % 2;
}
function cnk(n: number, k: number): number {
  if (n < k || k < 0) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
// Which 4 of the 12 edge slots hold the UD-slice edges (8..11), as a 0..494 index.
function sliceOf(ep: number[]): number {
  let idx = 0;
  let seen = 0;
  for (let slot = 0; slot < 12; slot++) {
    if (ep[slot] >= 8) {
      idx += cnk(slot, seen + 1);
      seen++;
    }
  }
  return idx;
}
function sliceSlots(idx: number): number[] {
  const slots: number[] = [];
  let rem = idx;
  let k = 4;
  for (let slot = 11; slot >= 0 && k > 0; slot--) {
    const c = cnk(slot, k);
    if (rem >= c) {
      rem -= c;
      slots.push(slot);
      k--;
    }
  }
  return slots.sort((a, b) => a - b);
}
// Lehmer code of a permutation (values 0..n-1).
function permIndex(p: number[]): number {
  let idx = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
function permFromIndex(idx: number, n: number, out: number[]): void {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
}

// ---------------------------------------------------------------- tables
// Move tables and pruning (distance-to-solved) tables, all built at startup.
// Phase 1 coordinates: twist (2187), flip (2048), slice (495); the combined
// flip+slice table (2048*495) is the strong phase-1 heuristic.
// Phase 2 (inside G1) coordinates: corner permutation (40320), UD-edge
// permutation (40320), slice-edge permutation (24).
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_CP = 40320;
const N_EP8 = 40320;

// G1 moves (10): U U2 U' D D2 D' R2 L2 F2 B2, as move numbers 0..17.
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

let twistMv: Uint16Array;
let flipMv: Uint16Array;
let sliceMv: Uint16Array;
let cpMv: Uint16Array; // [cp * 10 + g]
let epMv: Uint16Array; // [ep * 10 + g]
let spMv: Uint8Array; // [sp * 10 + g]
let flipSlicePr: Uint8Array; // [flip * 495 + slice]
let twistSlicePr: Uint8Array; // [twist * 495 + slice]
let cpPr: Uint8Array;
let epPr: Uint8Array;
let spPr: Uint8Array;
let cpSpPr: Uint8Array; // [cp * 24 + sp]
let epSpPr: Uint8Array; // [ep * 24 + sp]

function buildMoveTables(): void {
  twistMv = new Uint16Array(N_TWIST * 18);
  flipMv = new Uint16Array(N_FLIP * 18);
  sliceMv = new Uint16Array(N_SLICE * 18);
  const cp = [0, 1, 2, 3, 4, 5, 6, 7];
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const cpB = new Array<number>(8);
  const coB = new Array<number>(8);
  const epB = new Array<number>(12);
  const eoB = new Array<number>(12);
  // twist / flip move tables
  for (let t = 0; t < N_TWIST; t++) {
    coOf(t, coB);
    for (let i = 0; i < 8; i++) {
      cp[i] = i;
      co[i] = coB[i];
      ep[i] = i;
      eo[i] = 0;
    }
    for (let i = 8; i < 12; i++) {
      ep[i] = i;
      eo[i] = 0;
    }
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 8; i++) {
        cpB[i] = cp[i];
        coB[i] = co[i];
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      for (let i = 8; i < 12; i++) {
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      applyMove(cpB, coB, epB, eoB, m);
      twistMv[t * 18 + m] = twistOf(coB);
    }
  }
  for (let t = 0; t < N_FLIP; t++) {
    eoOf(t, eoB);
    for (let i = 0; i < 8; i++) {
      cp[i] = i;
      co[i] = 0;
      ep[i] = i;
      eo[i] = eoB[i];
    }
    for (let i = 8; i < 12; i++) {
      ep[i] = i;
      eo[i] = eoB[i];
    }
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 8; i++) {
        cpB[i] = cp[i];
        coB[i] = co[i];
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      for (let i = 8; i < 12; i++) {
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      applyMove(cpB, coB, epB, eoB, m);
      flipMv[t * 18 + m] = flipOf(eoB);
    }
  }
  // slice move table: slice edges sit in the decoded slots (ascending order).
  for (let t = 0; t < N_SLICE; t++) {
    const slots = sliceSlots(t);
    const isSlice = new Array<boolean>(12).fill(false);
    for (const s of slots) isSlice[s] = true;
    // Non-slice edges 0..7 fill the non-slice slots in order; slice edges
    // 8..11 fill the slice slots in order.
    let ni = 0;
    let si = 0;
    for (let i = 0; i < 12; i++) {
      if (isSlice[i]) ep[i] = 8 + si++;
      else ep[i] = ni++;
    }
    for (let i = 0; i < 8; i++) {
      cp[i] = i;
      co[i] = 0;
      eo[i] = 0;
    }
    for (let i = 8; i < 12; i++) eo[i] = 0;
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 8; i++) {
        cpB[i] = cp[i];
        coB[i] = co[i];
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      for (let i = 8; i < 12; i++) {
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      applyMove(cpB, coB, epB, eoB, m);
      sliceMv[t * 18 + m] = sliceOf(epB);
    }
  }
  // Phase-2 move tables (G1 moves only).
  cpMv = new Uint16Array(N_CP * 10);
  epMv = new Uint16Array(N_EP8 * 10);
  spMv = new Uint8Array(24 * 10);
  const p8 = new Array<number>(8);
  const p4 = new Array<number>(4);
  for (let t = 0; t < N_CP; t++) {
    permFromIndex(t, 8, p8);
    for (let i = 0; i < 8; i++) {
      cp[i] = p8[i];
      co[i] = 0;
      ep[i] = i;
      eo[i] = 0;
    }
    for (let i = 8; i < 12; i++) {
      ep[i] = i;
      eo[i] = 0;
    }
    for (let g = 0; g < 10; g++) {
      for (let i = 0; i < 8; i++) {
        cpB[i] = cp[i];
        coB[i] = co[i];
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      for (let i = 8; i < 12; i++) {
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      applyMove(cpB, coB, epB, eoB, G1_MOVES[g]);
      cpMv[t * 10 + g] = permIndex(cpB);
    }
  }
  for (let t = 0; t < N_EP8; t++) {
    permFromIndex(t, 8, p8);
    for (let i = 0; i < 8; i++) {
      cp[i] = i;
      co[i] = 0;
      ep[i] = p8[i];
      eo[i] = 0;
    }
    for (let i = 8; i < 12; i++) {
      ep[i] = i;
      eo[i] = 0;
    }
    for (let g = 0; g < 10; g++) {
      for (let i = 0; i < 8; i++) {
        cpB[i] = cp[i];
        coB[i] = co[i];
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      for (let i = 8; i < 12; i++) {
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      applyMove(cpB, coB, epB, eoB, G1_MOVES[g]);
      const sub = new Array<number>(8);
      for (let i = 0; i < 8; i++) sub[i] = epB[i];
      epMv[t * 10 + g] = permIndex(sub);
    }
  }
  for (let t = 0; t < 24; t++) {
    permFromIndex(t, 4, p4);
    for (let i = 0; i < 8; i++) {
      cp[i] = i;
      co[i] = 0;
      ep[i] = i;
      eo[i] = 0;
    }
    for (let i = 0; i < 4; i++) ep[8 + i] = 8 + p4[i];
    for (let i = 8; i < 12; i++) eo[i] = 0;
    for (let g = 0; g < 10; g++) {
      for (let i = 0; i < 8; i++) {
        cpB[i] = cp[i];
        coB[i] = co[i];
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      for (let i = 8; i < 12; i++) {
        epB[i] = ep[i];
        eoB[i] = eo[i];
      }
      applyMove(cpB, coB, epB, eoB, G1_MOVES[g]);
      const sub = new Array<number>(4);
      for (let i = 0; i < 4; i++) sub[i] = epB[8 + i] - 8;
      spMv[t * 10 + g] = permIndex(sub);
    }
  }
}

function bfsPrune(
  size: number,
  moveCount: number,
  moveFn: (state: number, mv: number) => number,
  start = 0,
): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  dist[start] = 0;
  queue[0] = start;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s];
    for (let m = 0; m < moveCount; m++) {
      const ns = moveFn(s, m);
      if (dist[ns] === 255) {
        dist[ns] = d + 1;
        queue[tail++] = ns;
      }
    }
  }
  return dist;
}

function buildPruneTables(): void {
  // Phase 1's goal is slice edges in the middle layer (slots 8..11), which
  // is slice index 494 — so the combined tables are BFS'd from 494, not 0.
  const SLICE_GOAL = 494;
  // Combined flip+slice table: index = flip * 495 + slice; goal is 494.
  const total = N_FLIP * N_SLICE;
  flipSlicePr = new Uint8Array(total).fill(255);
  const queue = new Int32Array(total);
  flipSlicePr[SLICE_GOAL] = 0;
  queue[0] = SLICE_GOAL;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = flipSlicePr[s];
    const fl = (s / N_SLICE) | 0;
    const sl = s % N_SLICE;
    const fb = fl * 18;
    const sb = sl * 18;
    for (let m = 0; m < 18; m++) {
      const ns = flipMv[fb + m] * N_SLICE + sliceMv[sb + m];
      if (flipSlicePr[ns] === 255) {
        flipSlicePr[ns] = d + 1;
        queue[tail++] = ns;
      }
    }
  }
  // Combined twist+slice table, same goal (twist 0, slice 494).
  const total2 = N_TWIST * N_SLICE;
  twistSlicePr = new Uint8Array(total2).fill(255);
  const queue2 = new Int32Array(total2);
  twistSlicePr[SLICE_GOAL] = 0;
  queue2[0] = SLICE_GOAL;
  let head2 = 0;
  let tail2 = 1;
  while (head2 < tail2) {
    const s = queue2[head2++];
    const d = twistSlicePr[s];
    const tw = (s / N_SLICE) | 0;
    const sl = s % N_SLICE;
    const tb = tw * 18;
    const sb = sl * 18;
    for (let m = 0; m < 18; m++) {
      const ns = twistMv[tb + m] * N_SLICE + sliceMv[sb + m];
      if (twistSlicePr[ns] === 255) {
        twistSlicePr[ns] = d + 1;
        queue2[tail2++] = ns;
      }
    }
  }
  cpPr = bfsPrune(N_CP, 10, (s, m) => cpMv[s * 10 + m]);
  epPr = bfsPrune(N_EP8, 10, (s, m) => epMv[s * 10 + m]);
  spPr = bfsPrune(24, 10, (s, m) => spMv[s * 10 + m]);
  // Combined (corner perm, slice perm) and (edge perm, slice perm) tables:
  // each is >= the max of its parts and often strictly stronger.
  cpSpPr = new Uint8Array(N_CP * 24).fill(255);
  {
    const total = N_CP * 24;
    const queue = new Int32Array(total);
    cpSpPr[0] = 0;
    queue[0] = 0;
    let head = 0;
    let tail = 1;
    while (head < tail) {
      const s = queue[head++];
      const d = cpSpPr[s];
      const c = (s / 24) | 0;
      const p = s % 24;
      const cb = c * 10;
      const pb = p * 10;
      for (let m = 0; m < 10; m++) {
        const ns = cpMv[cb + m] * 24 + spMv[pb + m];
        if (cpSpPr[ns] === 255) {
          cpSpPr[ns] = d + 1;
          queue[tail++] = ns;
        }
      }
    }
  }
  epSpPr = new Uint8Array(N_EP8 * 24).fill(255);
  {
    const total = N_EP8 * 24;
    const queue = new Int32Array(total);
    epSpPr[0] = 0;
    queue[0] = 0;
    let head = 0;
    let tail = 1;
    while (head < tail) {
      const s = queue[head++];
      const d = epSpPr[s];
      const e = (s / 24) | 0;
      const p = s % 24;
      const eb = e * 10;
      const pb = p * 10;
      for (let m = 0; m < 10; m++) {
        const ns = epMv[eb + m] * 24 + spMv[pb + m];
        if (epSpPr[ns] === 255) {
          epSpPr[ns] = d + 1;
          queue[tail++] = ns;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- search
// Two-phase search with deterministic node-count budgets (no clock, no
// randomness, so two runs write identical bytes).
//
// Single pass: phase 1 enumerates G1 states by increasing depth (iterative
// deepening, depth <= 12); at each G1 state, phase 2 runs a plain
// depth-first search (it plunges to the limit instead of proving no shorter
// solution exists at every level, which is what makes iterative deepening
// here cost millions of nodes per state) for a completion within
// bestLen - 1 - depth. Every success shortens bestLen, so later states are
// tried against tighter limits and the total ratchets down. A per-attempt
// node cap stops one hard G1 state from eating the cube's budget; a
// per-cube node budget stops the whole solve.
const OPPOSITE = [3, 4, 5, 0, 1, 2]; // opposite face of U R F D L B

interface Solver {
  nodes: number; // global per-cube counter
  budget: number; // global per-cube budget
  aborted: boolean; // global budget exhausted
  attemptNodes: number; // nodes spent in the current phase-2 attempt
  attemptCap: number; // per-attempt node cap
  attemptAborted: boolean;
  bestLen: number;
  bestMoves: number[] | null;
  path1: number[];
  path2: number[];
}

function h1Of(twist: number, flip: number, slice: number): number {
  const a = flipSlicePr[flip * N_SLICE + slice];
  const b = twistSlicePr[twist * N_SLICE + slice];
  return a > b ? a : b;
}

function h2Of(cp: number, ep: number, sp: number): number {
  let h = cpPr[cp];
  const e = epPr[ep];
  if (e > h) h = e;
  const s = spPr[sp];
  if (s > h) h = s;
  const cs = cpSpPr[cp * 24 + sp];
  if (cs > h) h = cs;
  const es = epSpPr[ep * 24 + sp];
  if (es > h) h = es;
  return h;
}

function bump(s: Solver): boolean {
  if (++s.nodes > s.budget) {
    s.aborted = true;
    return false;
  }
  if (++s.attemptNodes > s.attemptCap) {
    s.attemptAborted = true;
    return false;
  }
  return true;
}

// Phase-2 plain DFS from a G1 state, limit = max phase-2 length.
// On success fills solver.bestMoves/bestLen and returns true.
function phase2(
  s: Solver,
  cp0: number,
  ep0: number,
  sp0: number,
  depth1: number,
  limit: number,
): boolean {
  s.attemptNodes = 0;
  s.attemptAborted = false;
  return dfs2(s, cp0, ep0, sp0, 0, limit, -1, depth1);
}

function dfs2(
  s: Solver,
  cp: number,
  ep: number,
  sp: number,
  depth: number,
  maxD: number,
  lastFace: number,
  depth1: number,
): boolean {
  if (!bump(s)) return false;
  const h = h2Of(cp, ep, sp);
  if (depth + h > maxD) return false;
  if (h === 0) {
    s.bestLen = depth1 + depth;
    s.bestMoves = [...s.path1.slice(0, depth1), ...s.path2.slice(0, depth)];
    return true;
  }
  if (depth === maxD) return false;
  for (let g = 0; g < 10; g++) {
    const m = G1_MOVES[g];
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (lastFace >= 0 && face === OPPOSITE[lastFace] && face < lastFace) continue;
    s.path2[depth] = m;
    if (
      dfs2(
        s,
        cpMv[cp * 10 + g],
        epMv[ep * 10 + g],
        spMv[sp * 10 + g],
        depth + 1,
        maxD,
        face,
        depth1,
      )
    ) {
      return true;
    }
    if (s.aborted || s.attemptAborted) return false;
  }
  return false;
}

// Phase-1 depth-limited DFS. At G1 states reached at exactly maxD, tries phase 2.
function dfs1(
  s: Solver,
  twist: number,
  flip: number,
  slice: number,
  depth: number,
  maxD: number,
  lastFace: number,
  startCube: { cp: number[]; co: number[]; ep: number[]; eo: number[] },
): void {
  if (s.aborted) return;
  if (++s.nodes > s.budget) {
    s.aborted = true;
    return;
  }
  const h = h1Of(twist, flip, slice);
  if (depth + h > maxD) return;
  if (h === 0 && depth === maxD) {
    // In G1 at the target depth: replay the path to get permutations.
    const cp = [...startCube.cp];
    const co = [...startCube.co];
    const ep = [...startCube.ep];
    const eo = [...startCube.eo];
    for (let i = 0; i < depth; i++) applyMove(cp, co, ep, eo, s.path1[i]);
    const cpIdx = permIndex(cp);
    const epSub = new Array<number>(8);
    for (let i = 0; i < 8; i++) epSub[i] = ep[i];
    const epIdx = permIndex(epSub);
    const spSub = new Array<number>(4);
    for (let i = 0; i < 4; i++) spSub[i] = ep[8 + i] - 8;
    const spIdx = permIndex(spSub);
    const limit = s.bestLen - 1 - depth;
    if (limit >= h2Of(cpIdx, epIdx, spIdx)) {
      phase2(s, cpIdx, epIdx, spIdx, depth, limit);
    }
    return;
  }
  if (depth === maxD) return;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (lastFace >= 0 && face === OPPOSITE[lastFace] && face < lastFace) continue;
    s.path1[depth] = m;
    dfs1(
      s,
      twistMv[twist * 18 + m],
      flipMv[flip * 18 + m],
      sliceMv[slice * 18 + m],
      depth + 1,
      maxD,
      face,
      startCube,
    );
    if (s.aborted) return;
  }
}

// Solve one cube (facelet string) -> move numbers. Node budget is per cube.
function solveCube(facelets: string, budget: number, attemptCap: number): number[] {
  const start = parseFacelets(facelets);
  if (!start) return [];
  const twist = twistOf(start.co);
  const flip = flipOf(start.eo);
  const slice = sliceOf(start.ep);
  // Solved cube: twist 0, flip 0, slice edges in slots 8..11 (index 494).
  if (twist === 0 && flip === 0 && slice === 494) {
    const cpIdx = permIndex(start.cp);
    const epSub = start.ep.slice(0, 8);
    const spSub = start.ep.slice(8, 12).map((v) => v - 8);
    if (cpIdx === 0 && permIndex(epSub) === 0 && permIndex(spSub) === 0) return [];
  }
  const s: Solver = {
    nodes: 0,
    budget,
    aborted: false,
    attemptNodes: 0,
    attemptCap,
    attemptAborted: false,
    bestLen: 23, // first accept any solution of <= 22 moves, then improve
    bestMoves: null,
    path1: new Array<number>(13).fill(0),
    path2: new Array<number>(27).fill(0),
  };
  for (let d1 = 0; d1 <= 12 && d1 < s.bestLen && !s.aborted; d1++) {
    dfs1(s, twist, flip, slice, 0, d1, -1, start);
  }
  if (s.bestMoves) return s.bestMoves;
  // Emergency fallback: wider acceptance, fresh budget (should not happen).
  const s2: Solver = {
    nodes: 0,
    budget: budget * 2,
    aborted: false,
    attemptNodes: 0,
    attemptCap: attemptCap * 2,
    attemptAborted: false,
    bestLen: 27,
    bestMoves: null,
    path1: new Array<number>(13).fill(0),
    path2: new Array<number>(27).fill(0),
  };
  for (let d1 = 0; d1 <= 12 && d1 < s2.bestLen && !s2.aborted; d1++) {
    dfs1(s2, twist, flip, slice, 0, d1, -1, start);
  }
  return s2.bestMoves ?? [];
}

// ---------------------------------------------------------------- main
const PER_CUBE_BUDGET = 18_000_000;
const PER_ATTEMPT_CAP = 900_000;

function main(): void {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  buildMoveTables();
  buildPruneTables();
  for (const id of readdirSync(I).sort()) {
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const moves = solveCube(facelets, PER_CUBE_BUDGET, PER_ATTEMPT_CAP);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();
