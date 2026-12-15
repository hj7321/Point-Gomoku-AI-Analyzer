"""Belief-Sampling Heuristic Evaluator for Point Gomoku."""
from __future__ import annotations

import math
import random
from typing import List, Tuple

from point_gomoku_engine import BLACK, DRAW, EMPTY, LINE_DIRS, WHITE, PointGomokuState


def score_cell(board: List[List[int]], size: int, r: int, c: int, color: int) -> float:
    score = 0.0
    for dr, dc in LINE_DIRS:
        fwd = bwd = 0
        open_fwd = open_bwd = False
        nr, nc = r + dr, c + dc
        while 0 <= nr < size and 0 <= nc < size and board[nr][nc] == color:
            fwd += 1
            nr += dr
            nc += dc
        if 0 <= nr < size and 0 <= nc < size and board[nr][nc] == EMPTY:
            open_fwd = True

        nr, nc = r - dr, c - dc
        while 0 <= nr < size and 0 <= nc < size and board[nr][nc] == color:
            bwd += 1
            nr -= dr
            nc -= dc
        if 0 <= nr < size and 0 <= nc < size and board[nr][nc] == EMPTY:
            open_bwd = True

        total = 1 + fwd + bwd
        if total == 5:
            score += 10000.0
        elif total > 5:
            score -= 50.0
        elif total == 4:
            score += 1400.0 if (open_fwd and open_bwd) else (420.0 if (open_fwd or open_bwd) else 20.0)
        elif total == 3:
            score += 260.0 if (open_fwd and open_bwd) else (65.0 if (open_fwd or open_bwd) else 10.0)
        elif total == 2:
            score += 35.0 if (open_fwd and open_bwd) else (12.0 if (open_fwd or open_bwd) else 2.0)

    mid = size // 2
    score += max(0, 6 - (abs(r - mid) + abs(c - mid)))
    return score


def evaluate_black_win_prob(st: PointGomokuState) -> float:
    if st.winner == BLACK:
        return 1.0
    if st.winner == WHITE:
        return 0.0
    if st.winner == DRAW:
        return 0.5

    b_sc = w_sc = 0.0
    n = st.size
    for r in range(n):
        for c in range(n):
            if st.board[r][c] != EMPTY:
                continue
            b_sc += score_cell(st.board, n, r, c, BLACK) * 0.12
            w_sc += score_cell(st.board, n, r, c, WHITE) * 0.12

    diff = (b_sc - w_sc) + (st.points[BLACK] - st.points[WHITE]) * 12.0
    return 1.0 / (1.0 + math.exp(-diff * 0.0025))


def best_bid_for_line(
    st: PointGomokuState, line: List[Tuple[int, int]], color: int
) -> Tuple[int, int, int]:
    total = st.points[color]
    vals = [
        max(score_cell(st.board, st.size, r, c, BLACK), score_cell(st.board, st.size, r, c, WHITE))
        for r, c in line
    ]
    top = max(range(3), key=lambda i: vals[i])
    bid = [1, 1, 1]
    bid[top] = max(1, total - 2)
    return (bid[0], bid[1], bid[2])
