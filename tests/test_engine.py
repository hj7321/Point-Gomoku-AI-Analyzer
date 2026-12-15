"""Unit tests for Point Gomoku Python engine."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))

from point_gomoku_engine import BLACK, DRAW, WHITE, PointGomokuState


class TestPointGomokuEngine(unittest.TestCase):
    def test_tie_goes_to_non_selector_and_half_carryover(self):
        st = PointGomokuState(size=15)
        st.selector = BLACK
        cells = [(7, 6), (7, 7), (7, 8)]
        # Both bid (5, 3, 2)? Sum=10, tie on all 3 -> non-selector (WHITE) gets all 3!
        out = st.resolve_round(cells, (5, 2, 1), (5, 2, 1))
        for _, _, owner in out.placements:
            self.assertEqual(owner, WHITE)
        # 10 - 8 = 2 remaining -> floor(2/2) = 1 carryover -> 11 points next round
        self.assertEqual(out.carry_black, 1)
        self.assertEqual(st.points[BLACK], 11)
        self.assertEqual(st.selector, WHITE)

    def test_overline_six_does_not_win(self):
        st = PointGomokuState(size=15)
        for c in range(6):
            st.board[7][c] = BLACK
        counts = st.check_exact_five()
        self.assertEqual(counts[BLACK], 0)

    def test_exact_five_wins(self):
        st = PointGomokuState(size=15)
        for c in range(5):
            st.board[7][c] = BLACK
        counts = st.check_exact_five()
        self.assertEqual(counts[BLACK], 1)


if __name__ == "__main__":
    unittest.main()
