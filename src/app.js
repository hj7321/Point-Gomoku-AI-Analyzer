// Application Controller & Chart.js Win-Rate Visualization
let state = createInitialState(15, 'standard');
let historyStack = [];
let redoStack = [];
let winRateHistory = [{ label: 'Start', black: 50.0, white: 50.0 }];
let matchLog = [];
let currentAnalysis = null;
let analysisHistory = [];
let recHistoryCursor = -1; // -1 = live/current, >= 0 = viewing past index
let chartInstance = null;

let currentGameMode = 'analysis';
let currentBoardSize = '15';
let pendingConfirmAction = null;
let pendingCancelAction = null;

const GAME_MODE_LABELS = {
  analysis: '분석 모드 (양쪽 수동)',
  human_black: '인간(흑) vs AI(백)',
  human_white: 'AI(흑) vs 인간(백)',
};

function initChart() {
  if (typeof Chart !== 'undefined') {
    Chart.defaults.font.family = "'SUIT', -apple-system, BlinkMacSystemFont, sans-serif";
  }
  const ctx = document.getElementById('winRateChart').getContext('2d');
  chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: winRateHistory.map(h => h.label),
      datasets: [
        {
          label: '흑 (BLACK) 승률 %',
          data: winRateHistory.map(h => h.black),
          borderColor: '#f8fafc',
          backgroundColor: 'rgba(248, 250, 252, 0.12)',
          borderWidth: 2.5,
          tension: 0.25,
          fill: true,
          pointRadius: 3,
        },
        {
          label: '백 (WHITE) 승률 %',
          data: winRateHistory.map(h => h.white),
          borderColor: '#7dd3fc',
          backgroundColor: 'rgba(125, 211, 252, 0.08)',
          borderWidth: 2,
          borderDash: [4, 3],
          tension: 0.25,
          fill: false,
          pointRadius: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { min: 0, max: 100, grid: { color: '#1e293b' }, ticks: { color: '#94a3b8', font: { size: 12 } } },
        x: { grid: { color: '#1e293b' }, ticks: { color: '#94a3b8', maxRotation: 0, font: { size: 12 } } },
      },
      plugins: {
        legend: { labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 13 } } },
      },
    },
  });
}

function updateChart() {
  if (!chartInstance) return;
  chartInstance.data.labels = winRateHistory.map(h => h.label);
  chartInstance.data.datasets[0].data = winRateHistory.map(h => h.black);
  chartInstance.data.datasets[1].data = winRateHistory.map(h => h.white);
  chartInstance.update();
}

function pushUndoSnapshot() {
  historyStack.push({
    state: cloneState(state),
    winRateHistory: winRateHistory.map(h => ({ ...h })),
    matchLog: [...matchLog],
  });
  redoStack = [];
}

function isGameInProgress() {
  return (
    historyStack.length > 0 ||
    matchLog.length > 0 ||
    state.selectedCells.length > 0 ||
    state.phase !== 'SELECT'
  );
}

function renderBoard() {
  const grid = document.getElementById('boardGrid');
  const N = state.size;
  grid.style.gridTemplateColumns = `repeat(${N}, minmax(0, 1fr))`;
  grid.innerHTML = '';

  const selKeys = new Set(state.selectedCells.map(c => `${c.r},${c.c}`));
  const winKeys = new Set();
  for (const line of state.winningLines) {
    for (const p of line) winKeys.add(`${p.r},${p.c}`);
  }

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      const key = `${r},${c}`;
      const isSelected = selKeys.has(key);
      const isWin = winKeys.has(key);
      const val = state.board[r][c];

      cell.className = `relative aspect-square border border-amber-900/40 flex items-center justify-center transition-all ${
        isSelected ? 'bg-amber-400/35 ring-2 ring-amber-300 z-10' : 'bg-[#d9a86c]/90 hover:bg-[#e4b880]'
      }`;
      cell.title = coordLabel(N, r, c);

      const starCoords = N === 15 ? [3, 7, 11] : [3, 9, 15];
      if (val === EMPTY && !isSelected && starCoords.includes(r) && starCoords.includes(c)) {
        const dot = document.createElement('span');
        dot.className = 'w-1.5 h-1.5 rounded-full bg-amber-950/60';
        cell.appendChild(dot);
      }

      if (val === BLACK || val === WHITE) {
        const stone = document.createElement('span');
        stone.className = `w-[78%] h-[78%] rounded-full shadow-md ${
          val === BLACK
            ? 'bg-gradient-to-br from-slate-700 to-slate-950 border border-slate-600'
            : 'bg-gradient-to-br from-white to-slate-200 border border-slate-300'
        } ${isWin ? 'ring-2 ring-emerald-300 scale-105' : ''}`;
        cell.appendChild(stone);
      } else if (isSelected) {
        const idx = state.selectedCells.findIndex(p => p.r === r && p.c === c);
        const badge = document.createElement('span');
        badge.className = 'text-xs font-bold text-amber-950 mono';
        badge.textContent = `${idx + 1}`;
        cell.appendChild(badge);
      }

      cell.addEventListener('click', () => handleCellClick(r, c));
      grid.appendChild(cell);
    }
  }
}

function enterBidPhaseWithSelection(cells) {
  pushUndoSnapshot();
  state.selectedCells = cells.map(c => ({ ...c }));
  state.phase = 'BID';
  resetBidInputs();
  runAnalysis();
  renderAll();
}

function cancelSelectionToSelectPhase() {
  if (state.phase !== 'BID') return;
  pushUndoSnapshot();
  state.selectedCells = [];
  state.phase = 'SELECT';
  SoundFX.play('select');
  runAnalysis();
  renderAll();
}

function handleCellClick(r, c) {
  if (state.phase !== 'SELECT') return;
  if (state.board[r][c] !== EMPTY) return;

  const existingIdx = state.selectedCells.findIndex(p => p.r === r && p.c === c);
  if (existingIdx !== -1) {
    state.selectedCells.splice(existingIdx, 1);
    SoundFX.play('select');
    renderAll();
    return;
  }

  if (state.selectedCells.length >= 3) {
    state.selectedCells = [{ r, c }];
  } else {
    state.selectedCells.push({ r, c });
  }
  SoundFX.play('select');

  if (state.selectedCells.length === 3) {
    if (isValidThreeLine(state, state.selectedCells)) {
      const chosen = state.selectedCells.map(p => ({ ...p }));
      state.selectedCells = [];
      enterBidPhaseWithSelection(chosen);
      return;
    } else {
      showToast('가로·세로·대각선으로 바로 이어진 빈 칸 3개를 선택해야 합니다.');
    }
  }
  renderAll();
}

function maybeAutoSelectForAI() {
  if (state.phase !== 'SELECT') return;
  const mode = document.getElementById('gameMode').value;
  const isAISelector =
    (mode === 'human_black' && state.selector === WHITE) ||
    (mode === 'human_white' && state.selector === BLACK);
  if (isAISelector && currentAnalysis?.topLines?.length > 0) {
    const bestLine = currentAnalysis.topLines[0].line;
    state.selectedCells = bestLine.map(c => ({ ...c }));
    state.phase = 'BID';
    resetBidInputs();
    runAnalysis();
    showToast(`AI(${state.selector === BLACK ? '흑' : '백'})가 3칸을 선택했습니다. 배팅을 입력하세요!`);
  }
}

function resetBidInputs() {
  const bMax = state.points[BLACK];
  const wMax = state.points[WHITE];
  document.getElementById('bidB1').value = 1;
  document.getElementById('bidB2').value = 1;
  document.getElementById('bidB3').value = 1;
  document.getElementById('bidW1').value = 1;
  document.getElementById('bidW2').value = 1;
  document.getElementById('bidW3').value = 1;
  document.getElementById('blackBudgetLabel').textContent = `${bMax} pt (이월 ${state.carryover[BLACK]})`;
  document.getElementById('whiteBudgetLabel').textContent = `${wMax} pt (이월 ${state.carryover[WHITE]})`;
}

function getBidArrays() {
  const b = [
    parseInt(document.getElementById('bidB1').value || '1', 10),
    parseInt(document.getElementById('bidB2').value || '1', 10),
    parseInt(document.getElementById('bidB3').value || '1', 10),
  ];
  const w = [
    parseInt(document.getElementById('bidW1').value || '1', 10),
    parseInt(document.getElementById('bidW2').value || '1', 10),
    parseInt(document.getElementById('bidW3').value || '1', 10),
  ];
  return { b, w };
}

function submitRoundBids() {
  if (state.phase !== 'BID') return;
  const mode = document.getElementById('gameMode').value;
  let { b, w } = getBidArrays();

  if (mode === 'human_black' && currentAnalysis?.topBidsWhite?.length) {
    w = currentAnalysis.topBidsWhite[0].bid;
  } else if (mode === 'human_white' && currentAnalysis?.topBidsBlack?.length) {
    b = currentAnalysis.topBidsBlack[0].bid;
  }

  try {
    pushUndoSnapshot();
    const coords = state.selectedCells.map(c => coordLabel(state.size, c.r, c.c)).join(', ');
    resolveRound(state, b, w);
    SoundFX.play(state.phase === 'GAMEOVER' ? 'win' : 'place');

    runAnalysis();
    const bWR = currentAnalysis ? currentAnalysis.blackWinRate : 50;
    const wWR = 100 - bWR;
    winRateHistory.push({
      label: `R${matchLog.length + 1}`,
      black: Number(bWR.toFixed(1)),
      white: Number(wWR.toFixed(1)),
    });
    matchLog.unshift(
      `R${matchLog.length + 1} [${coords}] B(${b.join('-')}) vs W(${w.join('-')}) → 흑 ${bWR.toFixed(1)}%`
    );

    maybeAutoSelectForAI();
    renderAll();
    updateChart();
  } catch (err) {
    historyStack.pop();
    showToast('배팅은 각 칸 최소 1점 이상, 총합이 보유 포인트를 넘을 수 없습니다.');
  }
}

function makePhaseScopeLabel() {
  const selectorText = state.selector === BLACK ? '흑' : '백';
  if (state.phase === 'SELECT') return `R${state.round} · ${selectorText} 3칸 선택`;
  if (state.phase === 'BID') {
    const coords = state.selectedCells.map(c => coordLabel(state.size, c.r, c.c)).join('·');
    return `R${state.round} · 비밀 배팅 (${coords})`;
  }
  return `R${state.round} · 게임 종료`;
}

function recordAnalysisSnapshot(analysis) {
  if (!analysis || state.phase === 'GAMEOVER') return;
  const snap = {
    label: makePhaseScopeLabel(),
    phase: state.phase,
    boardSize: state.size,
    analysis: JSON.parse(JSON.stringify(analysis)),
  };
  const last = analysisHistory[analysisHistory.length - 1];
  if (last && last.label === snap.label && last.phase === snap.phase) {
    analysisHistory[analysisHistory.length - 1] = snap;
  } else {
    analysisHistory.push(snap);
  }
  recHistoryCursor = -1;
}

function runAnalysis() {
  const sims = parseInt(document.getElementById('simCount').value || '180', 10);
  currentAnalysis = analyzePointGomoku(state, sims);
  recordAnalysisSnapshot(currentAnalysis);
  renderAnalysisPanel();
}

function renderAnalysisPanel() {
  if (!currentAnalysis) return;
  const bPct = currentAnalysis.blackWinRate.toFixed(1);
  const wPct = currentAnalysis.whiteWinRate.toFixed(1);
  document.getElementById('blackWinPct').textContent = `${bPct}%`;
  document.getElementById('whiteWinPct').textContent = `${wPct}%`;
  document.getElementById('winBarBlack').style.width = `${bPct}%`;

  const recList = document.getElementById('aiRecommendations');
  const recHint = document.getElementById('recHint');
  const recScope = document.getElementById('recScopeBadge');
  const prevBtn = document.getElementById('recPrevBtn');
  const currBtn = document.getElementById('recCurrBtn');
  const nextBtn = document.getElementById('recNextBtn');

  recList.innerHTML = '';

  const isViewingPast = recHistoryCursor >= 0 && recHistoryCursor < analysisHistory.length;
  const targetPhase = isViewingPast ? analysisHistory[recHistoryCursor].phase : state.phase;
  const targetAnalysis = isViewingPast ? analysisHistory[recHistoryCursor].analysis : currentAnalysis;
  const targetSize = isViewingPast ? analysisHistory[recHistoryCursor].boardSize : state.size;

  // Update history pager controls
  const effectiveIdx = isViewingPast ? recHistoryCursor : analysisHistory.length - 1;
  prevBtn.disabled = effectiveIdx <= 0;
  nextBtn.disabled = !isViewingPast;
  currBtn.disabled = !isViewingPast;

  if (isViewingPast) {
    recScope.textContent = `이전 기록 · ${analysisHistory[recHistoryCursor].label}`;
    recScope.className = 'text-[13px] font-semibold text-sky-200';
  } else {
    recScope.textContent = `현재 · ${makePhaseScopeLabel()}`;
    recScope.className = 'text-[13px] font-medium text-amber-200/90';
  }

  if (targetPhase === 'SELECT' && targetAnalysis.topLines.length > 0) {
    recHint.textContent = isViewingPast ? '이전 추천 (읽기 전용)' : '클릭 시 3칸 자동 선택 → 배팅 단계';
    targetAnalysis.topLines.forEach((item, i) => {
      const label = item.line.map(c => coordLabel(targetSize, c.r, c.c)).join(' · ');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = isViewingPast;
      btn.className = isViewingPast
        ? 'w-full text-left px-3.5 py-2.5 rounded-lg bg-slate-800/45 border border-slate-700/60 flex items-center justify-between text-sm opacity-85 cursor-default'
        : 'w-full text-left px-3.5 py-2.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 flex items-center justify-between text-sm transition';
      btn.innerHTML = `<span class="mono font-semibold text-amber-200">#${i + 1} ${label}</span><span class="text-slate-300">선택자 승률 ${item.selectorWinRate.toFixed(1)}%</span>`;
      if (!isViewingPast) {
        btn.addEventListener('click', () => {
          SoundFX.play('select');
          enterBidPhaseWithSelection(item.line);
        });
      }
      recList.appendChild(btn);
    });
  } else if (targetPhase === 'BID') {
    recHint.textContent = isViewingPast ? '이전 배팅 추천 (읽기 전용)' : '클릭 시 배팅 입력칸에 자동 입력';
    const bTop = targetAnalysis.topBidsBlack || [];
    const wTop = targetAnalysis.topBidsWhite || [];
    bTop.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = isViewingPast;
      btn.className = isViewingPast
        ? 'w-full text-left px-3.5 py-2.5 rounded-lg bg-slate-800/45 border border-slate-700/60 flex items-center justify-between text-sm opacity-85 cursor-default'
        : 'w-full text-left px-3.5 py-2.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 flex items-center justify-between text-sm transition';
      btn.innerHTML = `<span class="mono text-slate-100">흑 추천 #${i + 1}: [${item.bid.join(' - ')}]</span><span class="text-emerald-300 font-semibold">${item.winRate.toFixed(1)}%</span>`;
      if (!isViewingPast) {
        btn.addEventListener('click', () => {
          document.getElementById('bidB1').value = item.bid[0];
          document.getElementById('bidB2').value = item.bid[1];
          document.getElementById('bidB3').value = item.bid[2];
          SoundFX.play('select');
        });
      }
      recList.appendChild(btn);
    });
    wTop.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = isViewingPast;
      btn.className = isViewingPast
        ? 'w-full text-left px-3.5 py-2.5 rounded-lg bg-slate-800/45 border border-slate-700/60 flex items-center justify-between text-sm opacity-85 cursor-default'
        : 'w-full text-left px-3.5 py-2.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 flex items-center justify-between text-sm transition';
      btn.innerHTML = `<span class="mono text-sky-200">백 추천 #${i + 1}: [${item.bid.join(' - ')}]</span><span class="text-sky-300 font-semibold">${item.winRate.toFixed(1)}%</span>`;
      if (!isViewingPast) {
        btn.addEventListener('click', () => {
          document.getElementById('bidW1').value = item.bid[0];
          document.getElementById('bidW2').value = item.bid[1];
          document.getElementById('bidW3').value = item.bid[2];
          SoundFX.play('select');
        });
      }
      recList.appendChild(btn);
    });
  } else {
    recHint.textContent = '게임 종료';
  }
}

function renderAll() {
  renderBoard();
  const phaseBadge = document.getElementById('phaseBadge');
  const phaseHint = document.getElementById('phaseHint');
  const cancelBtn = document.getElementById('cancelSelectionBtn');
  const selectorText = state.selector === BLACK ? '흑(BLACK)' : '백(WHITE)';

  if (state.phase === 'SELECT') {
    phaseBadge.textContent = `R${state.round} · ${selectorText} 3칸 선택 중`;
    phaseHint.textContent = '빈 교차점 3개를 한 줄로 클릭하거나 오른쪽 AI Top 3를 누르세요';
    cancelBtn.classList.add('hidden');
    document.getElementById('bidPanel').classList.add('opacity-50', 'pointer-events-none');
    document.getElementById('selectedCoordsLabel').textContent = '-';
  } else if (state.phase === 'BID') {
    phaseBadge.textContent = `R${state.round} · 비밀 배팅 (동점 시 비선택자 획득)`;
    phaseHint.textContent = '배팅을 입력하거나 [← 3칸 다시 고르기]로 돌아갈 수 있습니다';
    cancelBtn.classList.remove('hidden');
    document.getElementById('bidPanel').classList.remove('opacity-50', 'pointer-events-none');
    const coords = state.selectedCells.map(c => coordLabel(state.size, c.r, c.c));
    document.getElementById('selectedCoordsLabel').textContent = coords.join(' / ');
  } else {
    const wStr = state.winner === BLACK ? '흑(BLACK) 승리!' : state.winner === WHITE ? '백(WHITE) 승리!' : '무승부!';
    phaseBadge.textContent = `게임 종료 · ${wStr}`;
    phaseHint.textContent = 'Undo로 되돌리거나 초기화로 새 게임을 시작하세요';
    cancelBtn.classList.add('hidden');
    document.getElementById('bidPanel').classList.add('opacity-50', 'pointer-events-none');
  }

  document.getElementById('blackBudgetLabel').textContent = `${state.points[BLACK]} pt (이월 ${state.carryover[BLACK]})`;
  document.getElementById('whiteBudgetLabel').textContent = `${state.points[WHITE]} pt (이월 ${state.carryover[WHITE]})`;

  const logEl = document.getElementById('matchLog');
  logEl.innerHTML = matchLog.map(item => `<div class="py-1.5 border-b border-slate-800/80 text-[13px] mono text-slate-300">${item}</div>`).join('');
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 2800);
}

function resetGame(preset = 'standard') {
  const size = parseInt(document.getElementById('boardSizeSelect').value || '15', 10);
  currentBoardSize = String(size);
  state = createInitialState(size, preset);
  historyStack = [];
  redoStack = [];
  winRateHistory = [{ label: 'Start', black: 50.0, white: 50.0 }];
  matchLog = [];
  analysisHistory = [];
  recHistoryCursor = -1;
  runAnalysis();
  if (preset === 'final_15pt') {
    winRateHistory = [{ label: 'R8', black: Number(currentAnalysis.blackWinRate.toFixed(1)), white: Number(currentAnalysis.whiteWinRate.toFixed(1)) }];
  }
  maybeAutoSelectForAI();
  renderAll();
  updateChart();
}

function openConfirmModal({ title, message, confirmText = '확인', variant = 'danger', onConfirm, onCancel = null }) {
  const modal = document.getElementById('confirmModal');
  const iconEl = document.getElementById('confirmModalIcon');
  const titleEl = document.getElementById('confirmModalTitle');
  const msgEl = document.getElementById('confirmModalMessage');
  const okBtn = document.getElementById('confirmOkBtn');

  titleEl.textContent = title;
  msgEl.textContent = message;
  okBtn.textContent = confirmText;

  if (variant === 'info') {
    iconEl.className = 'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-indigo-200/15 border border-indigo-300/30 text-indigo-200 shrink-0';
    iconEl.innerHTML = '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>';
    okBtn.className = 'px-4 py-2 rounded-xl bg-indigo-200/90 hover:bg-indigo-200 border border-indigo-300/60 text-sm font-bold text-indigo-950 shadow-sm transition';
  } else {
    iconEl.className = 'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-200/15 border border-rose-300/30 text-rose-200 shrink-0';
    iconEl.innerHTML = '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
    okBtn.className = 'px-4 py-2 rounded-xl bg-rose-200/90 hover:bg-rose-200 border border-rose-300/60 text-sm font-bold text-rose-950 shadow-sm transition';
  }

  pendingConfirmAction = onConfirm;
  pendingCancelAction = onCancel;
  modal.classList.remove('hidden');
}

function closeConfirmModal(runCancel = true) {
  const modal = document.getElementById('confirmModal');
  if (modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  const cancelFn = pendingCancelAction;
  pendingConfirmAction = null;
  pendingCancelAction = null;
  if (runCancel && typeof cancelFn === 'function') cancelFn();
}

document.addEventListener('DOMContentLoaded', () => {
  initChart();
  runAnalysis();
  renderAll();

  document.getElementById('submitBidBtn').addEventListener('click', submitRoundBids);
  document.getElementById('cancelSelectionBtn').addEventListener('click', cancelSelectionToSelectPhase);

  document.getElementById('resetBtn').addEventListener('click', () => {
    openConfirmModal({
      title: '게임을 초기화할까요?',
      message: '현재 진행 중인 바둑판, 승률 그래프, 라운드 기록 및 AI 추천 이력이 모두 초기 상태로 돌아갑니다.',
      confirmText: '초기화 실행',
      variant: 'danger',
      onConfirm: () => {
        resetGame('standard');
        showToast('게임이 초기화되었습니다.');
      },
    });
  });

  document.getElementById('confirmCancelBtn').addEventListener('click', () => closeConfirmModal(true));
  document.getElementById('confirmOkBtn').addEventListener('click', () => {
    const fn = pendingConfirmAction;
    closeConfirmModal(false);
    if (typeof fn === 'function') fn();
  });
  document.getElementById('confirmModal').addEventListener('click', (e) => {
    if (e.target.id === 'confirmModal') closeConfirmModal(true);
  });

  document.getElementById('presetFinalBtn').addEventListener('click', () => resetGame('final_15pt'));

  document.getElementById('boardSizeSelect').addEventListener('change', (e) => {
    const nextSize = e.target.value;
    if (nextSize === currentBoardSize) return;
    if (!isGameInProgress()) {
      currentBoardSize = nextSize;
      resetGame('standard');
      return;
    }
    e.target.value = currentBoardSize;
    openConfirmModal({
      title: '바둑판 크기를 변경할까요?',
      message: `${nextSize}×${nextSize} 규격으로 변경하면 현재 진행 중인 게임이 초기화됩니다.`,
      confirmText: '변경 및 초기화',
      variant: 'danger',
      onConfirm: () => {
        currentBoardSize = nextSize;
        e.target.value = nextSize;
        resetGame('standard');
        showToast(`${nextSize}×${nextSize} 바둑판으로 초기화되었습니다.`);
      },
    });
  });

  document.getElementById('gameMode').addEventListener('change', (e) => {
    const nextMode = e.target.value;
    if (nextMode === currentGameMode) return;
    if (!isGameInProgress()) {
      currentGameMode = nextMode;
      maybeAutoSelectForAI();
      renderAll();
      return;
    }
    e.target.value = currentGameMode;
    openConfirmModal({
      title: '게임 모드를 변경할까요?',
      message: `「${GAME_MODE_LABELS[nextMode]}」 모드로 전환합니다. 현재 진행 중인 판은 초기화되지 않고 그대로 이어지며, AI 차례인 경우 즉시 AI가 응수합니다.`,
      confirmText: '모드 변경',
      variant: 'info',
      onConfirm: () => {
        currentGameMode = nextMode;
        e.target.value = nextMode;
        maybeAutoSelectForAI();
        renderAll();
        showToast(`모드가 「${GAME_MODE_LABELS[nextMode]}」으로 변경되었습니다.`);
      },
    });
  });

  document.getElementById('recPrevBtn').addEventListener('click', () => {
    if (analysisHistory.length <= 1) return;
    if (recHistoryCursor === -1) {
      recHistoryCursor = analysisHistory.length - 2;
    } else if (recHistoryCursor > 0) {
      recHistoryCursor -= 1;
    }
    renderAnalysisPanel();
  });

  document.getElementById('recNextBtn').addEventListener('click', () => {
    if (recHistoryCursor === -1) return;
    if (recHistoryCursor >= analysisHistory.length - 2) {
      recHistoryCursor = -1;
    } else {
      recHistoryCursor += 1;
    }
    renderAnalysisPanel();
  });

  document.getElementById('recCurrBtn').addEventListener('click', () => {
    recHistoryCursor = -1;
    renderAnalysisPanel();
  });

  initHelpTooltips();

  document.getElementById('undoBtn').addEventListener('click', () => {
    if (historyStack.length === 0) return;
    redoStack.push({ state: cloneState(state), winRateHistory: [...winRateHistory], matchLog: [...matchLog] });
    const prev = historyStack.pop();
    state = prev.state;
    winRateHistory = prev.winRateHistory;
    matchLog = prev.matchLog;
    runAnalysis();
    renderAll();
    updateChart();
  });

  document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length === 0) return;
    historyStack.push({ state: cloneState(state), winRateHistory: [...winRateHistory], matchLog: [...matchLog] });
    const nxt = redoStack.pop();
    state = nxt.state;
    winRateHistory = nxt.winRateHistory;
    matchLog = nxt.matchLog;
    runAnalysis();
    renderAll();
    updateChart();
  });

  document.getElementById('reAnalyzeBtn').addEventListener('click', runAnalysis);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeConfirmModal(true);
    }
  });
});

const HELP_CONTENT = {
  boardSize: {
    title: '바둑판 크기 (15×15 vs 19×19)',
    body: '<p><strong class="tip-key-1">• 19×19 (방송 규격)</strong>: 실제 〈데블스 플랜 3〉 유배지 매치에 쓰인 <strong class="tip-plain">정식 바둑판 크기</strong>입니다.</p><p><strong class="tip-key-2">• 15×15 (웹 표준)</strong>: 웹·모바일 화면에서 한눈에 보기 좋고 <strong class="tip-plain">빠르게 승부를 낼 수 있는</strong> 표준 오목판 크기입니다.</p>',
  },
  gameMode: {
    title: '게임 모드 3가지 차이',
    body: '<p><strong class="tip-key-1">• 분석 모드 (양쪽 수동)</strong>: 흑·백 양쪽의 3칸 선택과 배팅을 모두 직접 입력해 <em>"13 vs 11"</em> 같은 <strong class="tip-plain">복기·시뮬레이션</strong>을 해보는 모드입니다.</p><p><strong class="tip-key-2">• 인간(흑) vs AI(백)</strong>: 내가 흑을 잡고, 백의 차례(3칸 선택·배팅)는 <strong class="tip-plain">AI가 자동 응수</strong>합니다.</p><p><strong class="tip-key-3">• AI(흑) vs 인간(백)</strong>: 내가 백을 잡고, 흑의 차례는 <strong class="tip-plain">AI가 자동 응수</strong>합니다.</p>',
  },
  presetFinal: {
    title: '15pt vs 15pt 승부처 프리셋',
    body: '<p>방송 13화에서 정원영과 서출구가 <strong>둘 다 15포인트(기본 10 + 이월 5)</strong>를 쥐고 마지막 승부를 겨뤘던 8라운드 상황을 모티브로 만든 <strong>가상 중반 연습 국면</strong>입니다.</p><p>승부처에서 <strong>올인(13pt)</strong>과 <strong>절약(11pt)</strong>의 승률 차이를 바로 실험해 볼 수 있습니다.</p>',
  },
  undoRedo: {
    title: 'Undo / Redo 버튼',
    body: '<p><strong class="tip-key-1">• Undo (되돌리기)</strong>: 방금 진행한 라운드나 3칸 선택을 <strong class="tip-plain">한 단계 전</strong>으로 되돌립니다.</p><p><strong class="tip-key-2">• Redo (다시 실행)</strong>: Undo로 되돌렸던 단계를 <strong class="tip-plain">다시 앞으로</strong> 복구합니다.</p>',
  },
  simCount: {
    title: 'AI 시뮬레이션 횟수 & 재분석',
    body: '<p>AI가 승률과 추천 수를 계산할 때 돌리는 <strong>몬테카를로 배팅 샘플링 횟수</strong>(기본 180회)입니다.</p><p>숫자를 높일수록(300~600) 승률 추정이 정교해지지만 계산 시간이 조금 더 걸립니다. 값을 바꾼 뒤 <strong>재분석</strong>을 누르면 즉시 반영됩니다.</p>',
  },
  aiTop3: {
    title: 'AI Top 3 추천 클릭 동작 & 이전 기록',
    body: '<p><strong class="tip-key-1">• 3칸 선택 단계</strong>: 추천을 누르면 해당 3칸이 판에 자동 선택되면서 <strong class="tip-plain">비밀 배팅 단계</strong>로 넘어갑니다. 다른 3칸을 고르려면 배팅 패널의 <strong class="tip-plain">[← 3칸 다시 고르기]</strong> 또는 <strong class="tip-plain">Undo</strong>를 누르세요.</p><p><strong class="tip-key-2">• 비밀 배팅 단계</strong>: 추천을 누르면 해당 포인트 분배(예: <code>13-1-1</code>)가 <strong class="tip-plain">입력칸에 자동 채워집니다</strong>.</p><p><strong class="tip-key-3">• ‹ 이전 / 현재 / 다음 ›</strong>: 방금 지나온 <strong class="tip-plain">선택·배팅 추천 기록</strong>을 다시 꺼내어 비교해 볼 수 있습니다.</p>',
  },
};

let pinnedHelpIcon = null;

function positionTooltip(anchorEl) {
  const tip = document.getElementById('smartTooltip');
  const rect = anchorEl.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  const margin = 8;

  let top = rect.bottom + margin;
  if (top + tipRect.height > window.innerHeight - 10) {
    top = Math.max(10, rect.top - tipRect.height - margin);
  }
  let left = rect.left - tipRect.width / 2 + rect.width / 2;
  if (left + tipRect.width > window.innerWidth - 12) {
    left = window.innerWidth - tipRect.width - 12;
  }
  if (left < 12) left = 12;

  tip.style.top = `${top}px`;
  tip.style.left = `${left}px`;
}

function showHelpTooltip(iconEl) {
  const key = iconEl.getAttribute('data-help-key');
  const data = HELP_CONTENT[key];
  if (!data) return;

  const tip = document.getElementById('smartTooltip');
  document.getElementById('smartTooltipTitle').textContent = data.title;
  document.getElementById('smartTooltipBody').innerHTML = data.body;

  tip.classList.remove('hidden');
  positionTooltip(iconEl);
}

function hideHelpTooltip() {
  document.getElementById('smartTooltip').classList.add('hidden');
  if (pinnedHelpIcon) {
    pinnedHelpIcon.classList.remove('is-pinned');
    pinnedHelpIcon = null;
  }
}

function initHelpTooltips() {
  const icons = document.querySelectorAll('.help-icon');
  const tip = document.getElementById('smartTooltip');

  icons.forEach(icon => {
    icon.addEventListener('mouseenter', () => {
      if (pinnedHelpIcon && pinnedHelpIcon !== icon) return;
      showHelpTooltip(icon);
    });
    icon.addEventListener('mouseleave', () => {
      if (pinnedHelpIcon) return;
      tip.classList.add('hidden');
    });
    icon.addEventListener('click', (e) => {
      e.stopPropagation();
      if (pinnedHelpIcon === icon) {
        hideHelpTooltip();
      } else {
        if (pinnedHelpIcon) pinnedHelpIcon.classList.remove('is-pinned');
        pinnedHelpIcon = icon;
        icon.classList.add('is-pinned');
        showHelpTooltip(icon);
      }
    });
  });

  tip.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    if (pinnedHelpIcon) hideHelpTooltip();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pinnedHelpIcon) hideHelpTooltip();
  });
}
