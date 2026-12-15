"""Point Gomoku (포인트 오목) game engine in pure Python."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Tuple

EMPTY = 0
BLACK = 1
WHITE = 2
DRAW = 3
LINE_DIRS = [(0, 1), (1, 0), (1, 1), (1, -1)]


@dataclass
class RoundOutcome:
    placements: List[Tuple[int, int, int]]  # (r, c, owner)
    carry_black: int
    carry_white: int
    winner: int


class PointGomokuState:
    def __init__(self, size: int = 15) -> None:
        self.size = size
        self.board: List[List[int]] = [[EMPTY] * size for _ in range(size)]
        self.round = 1
        self.selector = BLACK
        self.points: Dict[int, int] = {BLACK: 10, WHITE: 10}
        self.carryover: Dict[int, int] = {BLACK: 0, WHITE: 0}
        self.winner = 0

    def clone(self) -> "PointGomokuState":
        st = PointGomokuState(self.size)
        st.board = [row[:] for row in self.board]
        st.round = self.round
        st.selector = self.selector
        st.points = dict(self.points)
        st.carryover = dict(self.carryover)
        st.winner = self.winner
        return st

    def get_valid_three_lines(self, near_stones_only: bool = True) -> List[List[Tuple[int, int]]]:
        n = self.size
        has_stones = any(self.board[r][c] != EMPTY for r in range(n) for c in range(n))
        lines: List[List[Tuple[int, int]]] = []

        for r in range(n):
            for c in range(n):
                if self.board[r][c] != EMPTY:
                    continue
                for dr, dc in LINE_DIRS:
                    r2, c2 = r + dr, c + dc
                    r3, c3 = r + 2 * dr, c + 2 * dc
                    if not (0 <= r3 < n and 0 <= c3 < n):
                        continue
                    if self.board[r2][c2] != EMPTY or self.board[r3][c3] != EMPTY:
                        continue
                    if near_stones_only and has_stones:
                        near = False
                        for cr, cc in ((r, c), (r2, c2), (r3, c3)):
                            for nr in range(max(0, cr - 2), min(n, cr + 3)):
                                for nc in range(max(0, cc - 2), min(n, cc + 3)):
                                    if self.board[nr][nc] != EMPTY:
                                        near = True
                                        break
                                if near:
                                    break
                            if near:
                                break
                        if not near:
                            continue
                    lines.append([(r, c), (r2, c2), (r3, c3)])

        if not lines and near_stones_only:
            return self.get_valid_three_lines(near_stones_only=False)
        return lines

    def check_exact_five(self) -> Dict[int, int]:
        counts = {BLACK: 0, WHITE: 0}
        n = self.size
        for r in range(n):
            for c in range(n):
                color = self.board[r][c]
                if color == EMPTY:
                    continue
                for dr, dc in LINE_DIRS:
                    pr, pc = r - dr, c - dc
                    if 0 <= pr < n and 0 <= pc < n and self.board[pr][pc] == color:
                        continue
                    length = 1
                    nr, nc = r + dr, c + dc
                    while 0 <= nr < n and 0 <= nc < n and self.board[nr][nc] == color:
                        length += 1
                        nr += dr
                        nc += dc
                    if length == 5:
                        counts[color] += 1
        return counts

    def resolve_round(
        self,
        cells: List[Tuple[int, int]],
        black_bids: Tuple[int, int, int],
        white_bids: Tuple[int, int, int],
    ) -> RoundOutcome:
        if len(cells) != 3:
            raise ValueError("Must select exactly 3 cells")
        if any(b < 1 for b in black_bids) or sum(black_bids) > self.points[BLACK]:
            raise ValueError("Invalid BLACK bid")
        if any(b < 1 for b in white_bids) or sum(white_bids) > self.points[WHITE]:
            raise ValueError("Invalid WHITE bid")

        non_selector = WHITE if self.selector == BLACK else BLACK
        placements: List[Tuple[int, int, int]] = []
        for (r, c), b_b, b_w in zip(cells, black_bids, white_bids):
            if b_b > b_w:
                owner = BLACK
            elif b_w > b_b:
                owner = WHITE
            else:
                owner = non_selector
            self.board[r][c] = owner
            placements.append((r, c, owner))

        rem_b = self.points[BLACK] - sum(black_bids)
        rem_w = self.points[WHITE] - sum(white_bids)
        carry_b = rem_b // 2
        carry_w = rem_w // 2

        counts = self.check_exact_five()
        if counts[BLACK] > 0 or counts[WHITE] > 0:
            if counts[BLACK] > counts[WHITE]:
                self.winner = BLACK
            elif counts[WHITE] > counts[BLACK]:
                self.winner = WHITE
            else:
                self.winner = DRAW
        elif not self.get_valid_three_lines(near_stones_only=False):
            self.winner = DRAW
        else:
            self.round += 1
            self.selector = non_selector
            self.carryover = {BLACK: carry_b, WHITE: carry_w}
            self.points = {BLACK: 10 + carry_b, WHITE: 10 + carry_w}

        return RoundOutcome(placements, carry_b, carry_w, self.winner)
