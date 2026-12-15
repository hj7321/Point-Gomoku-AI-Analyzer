// Point Gomoku Heuristic Evaluator & Belief-Sampling IS-MCTS AI

function scoreLineThreat(board, size, r, c, color) {
  // Evaluate how valuable cell (r, c) is for `color`
  let score = 0;
  for (const [dr, dc] of LINE_DIRS) {
    let fwd = 0, bwd = 0;
    let openFwd = false, openBwd = false;

    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === color) {
      fwd++; nr += dr; nc += dc;
    }
    if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === EMPTY) openFwd = true;

    nr = r - dr; nc = c - dc;
    while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === color) {
      bwd++; nr -= dr; nc -= dc;
    }
    if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === EMPTY) openBwd = true;

    const total = 1 + fwd + bwd;
    if (total === 5) score += 10000; // Immediate winning 5-in-a-row!
    else if (total > 5) score -= 50; // Overline penalty
    else if (total === 4) score += (openFwd && openBwd) ? 1400 : (openFwd || openBwd ? 420 : 20);
    else if (total === 3) score += (openFwd && openBwd) ? 260 : (openFwd || openBwd ? 65 : 10);
    else if (total === 2) score += (openFwd && openBwd) ? 35 : (openFwd || openBwd ? 12 : 2);
  }
  // Slight center preference
  const mid = Math.floor(size / 2);
  score += Math.max(0, 6 - (Math.abs(r - mid) + Math.abs(c - mid)));
  return score;
}

function evaluateBoardHeuristic(st) {
  if (st.winner === BLACK) return 1.0;
  if (st.winner === WHITE) return 0.0;
  if (st.winner === DRAW) return 0.5;

  let blackScore = 0;
  let whiteScore = 0;
  const N = st.size;

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (st.board[r][c] !== EMPTY) continue;
      // Only check cells near existing stones
      let near = false;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < N && nc >= 0 && nc < N && st.board[nr][nc] !== EMPTY) {
            near = true; break;
          }
        }
        if (near) break;
      }
      if (!near) continue;
      blackScore += scoreLineThreat(st.board, N, r, c, BLACK) * 0.12;
      whiteScore += scoreLineThreat(st.board, N, r, c, WHITE) * 0.12;
    }
  }

  // Point advantage factor
  const ptDiff = (st.points[BLACK] - st.points[WHITE]) * 12;
  const diff = (blackScore - whiteScore) + ptDiff;
  return 1 / (1 + Math.exp(-diff * 0.0025));
}

function generateCandidateBids(totalPts, cellValues, isSelector) {
  // Generate realistic candidate 3-cell bid distributions [b0, b1, b2]
  const cands = [];
  const maxSingle = totalPts - 2;
  if (maxSingle < 1) return [[1, 1, 1]];

  // Find index of highest and second-highest value cell
  const idxOrder = [0, 1, 2].sort((a, b) => cellValues[b] - cellValues[a]);
  const top = idxOrder[0];
  const sec = idxOrder[1];
  const thd = idxOrder[2];

  const addUnique = (arr) => {
    if (arr[0] + arr[1] + arr[2] <= totalPts && arr.every(x => x >= 1)) {
      const key = arr.join('-');
      if (!cands.some(c => c.join('-') === key)) cands.push(arr);
    }
  };

  // 1. All-in on top cell
  const allIn = [1, 1, 1];
  allIn[top] = maxSingle;
  addUnique(allIn);

  // 2. Near-all-in (save 2 -> +1 carryover)
  if (maxSingle - 2 >= 1) {
    const save2 = [1, 1, 1];
    save2[top] = maxSingle - 2;
    addUnique(save2);
  }

  // 3. Split between top 2
  const half = Math.max(1, Math.floor((totalPts - 1) * 0.6));
  const split2 = [1, 1, 1];
  split2[top] = half;
  split2[sec] = Math.max(1, totalPts - 1 - half);
  addUnique(split2);

  // 4. Balanced / proportional
  const prop = [1, 1, 1];
  const sumV = Math.max(1, cellValues[0] + cellValues[1] + cellValues[2]);
  const rem = totalPts - 3;
  prop[0] += Math.floor((rem * cellValues[0]) / sumV);
  prop[1] += Math.floor((rem * cellValues[1]) / sumV);
  prop[2] += Math.floor((rem * cellValues[2]) / sumV);
  addUnique(prop);

  // 5. Economy / Save for next round (1-1-1 or 2-2-1)
  addUnique([1, 1, 1]);
  const eco = [1, 1, 1];
  eco[top] = Math.min(maxSingle, 4);
  eco[sec] = Math.min(maxSingle, 2);
  addUnique(eco);

  // 6. Bluff on second cell
  const bluff = [1, 1, 1];
  bluff[sec] = Math.max(1, Math.floor(totalPts * 0.55));
  bluff[top] = Math.max(1, totalPts - 1 - bluff[sec]);
  addUnique(bluff);

  return cands;
}

function getCellValuesForLine(st, line) {
  return line.map(cell => {
    const atkB = scoreLineThreat(st.board, st.size, cell.r, cell.c, BLACK);
    const atkW = scoreLineThreat(st.board, st.size, cell.r, cell.c, WHITE);
    return Math.max(atkB, atkW) + Math.min(atkB, atkW) * 0.45;
  });
}

function analyzePointGomoku(st, simulations = 180) {
  if (st.phase === 'GAMEOVER') {
    const blackWR = st.winner === BLACK ? 100 : st.winner === WHITE ? 0 : 50;
    return { blackWinRate: blackWR, whiteWinRate: 100 - blackWR, topLines: [], topBids: [] };
  }

  // If in BID phase, evaluate top bid distributions for both sides via belief sampling
  if (st.phase === 'BID' && st.selectedCells.length === 3) {
    const line = st.selectedCells;
    const vals = getCellValuesForLine(st, line);
    const blackCands = generateCandidateBids(st.points[BLACK], vals, st.selector === BLACK);
    const whiteCands = generateCandidateBids(st.points[WHITE], vals, st.selector === WHITE);

    const blackResults = blackCands.map(bBid => {
      let winSum = 0;
      const trials = Math.max(20, Math.floor(simulations / blackCands.length));
      for (let t = 0; t < trials; t++) {
        // Sample plausible opponent bid (weighted toward higher-value cells)
        const wBid = whiteCands[Math.floor(Math.random() * whiteCands.length)];
        const sim = cloneState(st);
        resolveRound(sim, bBid, wBid);
        winSum += evaluateBoardHeuristic(sim);
      }
      return { bid: bBid, winRate: (winSum / trials) * 100 };
    }).sort((a, b) => b.winRate - a.winRate);

    const whiteResults = whiteCands.map(wBid => {
      let whiteWinSum = 0;
      const trials = Math.max(20, Math.floor(simulations / whiteCands.length));
      for (let t = 0; t < trials; t++) {
        const bBid = blackCands[Math.floor(Math.random() * blackCands.length)];
        const sim = cloneState(st);
        resolveRound(sim, bBid, wBid);
        whiteWinSum += (1 - evaluateBoardHeuristic(sim));
      }
      return { bid: wBid, winRate: (whiteWinSum / trials) * 100 };
    }).sort((a, b) => b.winRate - a.winRate);

    const baseWR = evaluateBoardHeuristic(st) * 100;
    return {
      blackWinRate: baseWR,
      whiteWinRate: 100 - baseWR,
      topLines: [],
      topBidsBlack: blackResults.slice(0, 3),
      topBidsWhite: whiteResults.slice(0, 3),
    };
  }

  // SELECT phase: rank top candidate 3-cell lines
  const allLines = getAllValidThreeLines(st, true);
  const scoredLines = allLines.map(line => {
    const vals = getCellValuesForLine(st, line);
    const totalVal = vals[0] + vals[1] + vals[2];
    return { line, vals, totalVal };
  }).sort((a, b) => b.totalVal - a.totalVal);

  const topPool = scoredLines.slice(0, Math.min(12, scoredLines.length));
  const evaluated = topPool.map(item => {
    const bCands = generateCandidateBids(st.points[BLACK], item.vals, st.selector === BLACK);
    const wCands = generateCandidateBids(st.points[WHITE], item.vals, st.selector === WHITE);
    let winSum = 0;
    const trials = Math.max(12, Math.floor(simulations / topPool.length));
    for (let t = 0; t < trials; t++) {
      const sim = cloneState(st);
      sim.selectedCells = item.line.map(c => ({ ...c }));
      sim.phase = 'BID';
      const bBid = bCands[Math.floor(Math.random() * Math.min(3, bCands.length))];
      const wBid = wCands[Math.floor(Math.random() * Math.min(3, wCands.length))];
      resolveRound(sim, bBid, wBid);
      winSum += evaluateBoardHeuristic(sim);
    }
    const blackWR = (winSum / trials) * 100;
    return {
      line: item.line,
      blackWinRate: blackWR,
      selectorWinRate: st.selector === BLACK ? blackWR : 100 - blackWR,
    };
  }).sort((a, b) => b.selectorWinRate - a.selectorWinRate);

  const overallBlackWR = evaluateBoardHeuristic(st) * 100;
  return {
    blackWinRate: overallBlackWR,
    whiteWinRate: 100 - overallBlackWR,
    topLines: evaluated.slice(0, 3),
    topBidsBlack: [],
    topBidsWhite: [],
  };
}
