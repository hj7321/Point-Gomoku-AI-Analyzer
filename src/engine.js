// Point Gomoku (포인트 오목) Game Engine
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const DRAW = 3;

const LINE_DIRS = [
  [0, 1],  // Horizontal
  [1, 0],  // Vertical
  [1, 1],  // Diagonal   [1, -1], // Diagonal /
];

function createInitialState(boardSize = 15, preset = 'standard') {
  const board = Array.from({ length: boardSize }, () => new Uint8Array(boardSize));
  const state = {
    size: boardSize,
    board,
    round: 1,
    selector: BLACK,
    phase: 'SELECT', // 'SELECT' | 'BID' | 'GAMEOVER'
    selectedCells: [], // [{r, c}, {r, c}, {r, c}]
    points: { [BLACK]: 10, [WHITE]: 10 },
    carryover: { [BLACK]: 0, [WHITE]: 0 },
    winner: 0,
    winningLines: [],
  };

  if (preset === 'final_15pt') {
    const mid = Math.floor(boardSize / 2);
    // Simulate a tense mid/late-game board where both players hold 15 points (10 + 5 carryover)
    const stones = [
      [mid, mid - 2, BLACK], [mid, mid - 1, BLACK], [mid, mid, BLACK], [mid, mid + 1, WHITE],
      [mid - 2, mid, WHITE], [mid - 1, mid, WHITE], [mid + 1, mid, WHITE],
      [mid - 1, mid - 1, BLACK], [mid + 1, mid + 1, BLACK],
      [mid - 2, mid + 2, WHITE], [mid + 2, mid - 2, BLACK],
      [mid + 2, mid, WHITE], [mid - 1, mid + 2, BLACK],
    ];
    for (const [r, c, color] of stones) {
      if (r >= 0 && r < boardSize && c >= 0 && c < boardSize) {
        state.board[r][c] = color;
      }
    }
    state.round = 8;
    state.selector = WHITE;
    state.points = { [BLACK]: 15, [WHITE]: 15 };
    state.carryover = { [BLACK]: 5, [WHITE]: 5 };
    // Pre-select a dramatic 3-cell line threatening WHITE's 5-in-a-row at (mid+3, mid)!
    if (mid + 3 < boardSize && mid - 3 >= 0) {
      state.selectedCells = [
        { r: mid - 3, c: mid },
        { r: mid + 3, c: mid },
        { r: mid + 4 < boardSize ? mid + 4 : mid - 4, c: mid },
      ];
      // Ensure 3 consecutive empty cells: pick (mid+3, mid) if we place a contiguous 3-cell line
      state.selectedCells = [];
    }
  }
  return state;
}

function cloneState(st) {
  return {
    size: st.size,
    board: st.board.map(row => new Uint8Array(row)),
    round: st.round,
    selector: st.selector,
    phase: st.phase,
    selectedCells: st.selectedCells.map(c => ({ ...c })),
    points: { [BLACK]: st.points[BLACK], [WHITE]: st.points[WHITE] },
    carryover: { [BLACK]: st.carryover[BLACK], [WHITE]: st.carryover[WHITE] },
    winner: st.winner,
    winningLines: st.winningLines.map(l => l.map(p => ({ ...p }))),
  };
}

function coordLabel(size, r, c) {
  const col = String.fromCharCode(65 + c);
  return `${col}${size - r}`;
}

function isValidThreeLine(st, cells) {
  if (!cells || cells.length !== 3) return false;
  for (const cell of cells) {
    if (cell.r < 0 || cell.r >= st.size || cell.c < 0 || cell.c >= st.size) return false;
    if (st.board[cell.r][cell.c] !== EMPTY) return false;
  }
  // Check collinearity and adjacency
  const sorted = [...cells].sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
  const dr1 = sorted[1].r - sorted[0].r;
  const dc1 = sorted[1].c - sorted[0].c;
  const dr2 = sorted[2].r - sorted[1].r;
  const dc2 = sorted[2].c - sorted[1].c;
  if (dr1 !== dr2 || dc1 !== dc2) return false;
  return Math.abs(dr1) <= 1 && Math.abs(dc1) <= 1 && (dr1 !== 0 || dc1 !== 0);
}

function getAllValidThreeLines(st, nearStonesOnly = false) {
  const lines = [];
  const N = st.size;
  let hasStones = false;
  if (nearStonesOnly) {
    outer: for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (st.board[r][c] !== EMPTY) { hasStones = true; break outer; }
      }
    }
  }

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (st.board[r][c] !== EMPTY) continue;
      for (const [dr, dc] of LINE_DIRS) {
        const r2 = r + dr, c2 = c + dc;
        const r3 = r + 2 * dr, c3 = c + 2 * dc;
        if (r3 < 0 || r3 >= N || c3 < 0 || c3 >= N) continue;
        if (st.board[r2][c2] !== EMPTY || st.board[r3][c3] !== EMPTY) continue;

        if (nearStonesOnly && hasStones) {
          let near = false;
          for (const [cr, cc] of [[r, c], [r2, c2], [r3, c3]]) {
            for (let nr = Math.max(0, cr - 2); nr <= Math.min(N - 1, cr + 2); nr++) {
              for (let nc = Math.max(0, cc - 2); nc <= Math.min(N - 1, cc + 2); nc++) {
                if (st.board[nr][nc] !== EMPTY) { near = true; break; }
              }
              if (near) break;
            }
            if (near) break;
          }
          if (!near) continue;
        }
        lines.push([{ r, c }, { r: r2, c: c2 }, { r: r3, c: c3 }]);
      }
    }
  }

  // Fallback if nearStonesOnly returned nothing (e.g. board nearly full)
  if (lines.length === 0 && nearStonesOnly) {
    return getAllValidThreeLines(st, false);
  }
  return lines;
}

// Count exact 5-in-a-row lines (overline >= 6 is NOT counted!)
function checkExactFiveInARow(board, size) {
  const counts = { [BLACK]: 0, [WHITE]: 0 };
  const winningLines = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const color = board[r][c];
      if (color === EMPTY) continue;

      for (const [dr, dc] of LINE_DIRS) {
        const prevR = r - dr;
        const prevC = c - dc;
        // Only start counting at the beginning of a contiguous run
        if (prevR >= 0 && prevR < size && prevC >= 0 && prevC < size && board[prevR][prevC] === color) {
          continue;
        }
        let len = 1;
        const line = [{ r, c }];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === color) {
          line.push({ r: nr, c: nc });
          len++;
          nr += dr;
          nc += dc;
        }
        if (len === 5) {
          counts[color]++;
          winningLines.push(line);
        }
      }
    }
  }
  return { counts, winningLines };
}

function resolveRound(st, blackBids, whiteBids) {
  // Validate bids: each >= 1, sum <= points
  const sumB = blackBids[0] + blackBids[1] + blackBids[2];
  const sumW = whiteBids[0] + whiteBids[1] + whiteBids[2];
  if (blackBids.some(b => b < 1) || sumB > st.points[BLACK]) {
    throw new Error('Invalid BLACK bid');
  }
  if (whiteBids.some(b => b < 1) || sumW > st.points[WHITE]) {
    throw new Error('Invalid WHITE bid');
  }

  const placements = [];
  const nonSelector = st.selector === BLACK ? WHITE : BLACK;

  for (let i = 0; i < 3; i++) {
    const cell = st.selectedCells[i];
    const bB = blackBids[i];
    const bW = whiteBids[i];
    let owner;
    if (bB > bW) owner = BLACK;
    else if (bW > bB) owner = WHITE;
    else owner = nonSelector; // Tie goes to non-selector!

    st.board[cell.r][cell.c] = owner;
    placements.push({ ...cell, owner, blackBid: bB, whiteBid: bW });
  }

  const remB = st.points[BLACK] - sumB;
  const remW = st.points[WHITE] - sumW;
  const carryB = Math.floor(remB / 2);
  const carryW = Math.floor(remW / 2);

  const { counts, winningLines } = checkExactFiveInARow(st.board, st.size);
  if (counts[BLACK] > 0 || counts[WHITE] > 0) {
    if (counts[BLACK] > counts[WHITE]) st.winner = BLACK;
    else if (counts[WHITE] > counts[BLACK]) st.winner = WHITE;
    else st.winner = DRAW;
    st.winningLines = winningLines;
    st.phase = 'GAMEOVER';
  } else if (getAllValidThreeLines(st, false).length === 0) {
    st.winner = DRAW;
    st.phase = 'GAMEOVER';
  } else {
    st.round += 1;
    st.selector = nonSelector;
    st.selectedCells = [];
    st.carryover = { [BLACK]: carryB, [WHITE]: carryW };
    st.points = { [BLACK]: 10 + carryB, [WHITE]: 10 + carryW };
    st.phase = 'SELECT';
  }

  return {
    placements,
    remB,
    remW,
    carryB,
    carryW,
    winner: st.winner,
  };
}
