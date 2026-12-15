"""CLI self-play runner for Point Gomoku win-rate tracking."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from is_mcts_ai import best_bid_for_line, evaluate_black_win_prob, score_cell
from point_gomoku_engine import BLACK, DRAW, WHITE, PointGomokuState


def main() -> None:
    parser = argparse.ArgumentParser(description="Point Gomoku (포인트 오목) AI Win-Rate CLI")
    parser.add_argument("--size", type=int, default=15, help="Board size (default: 15)")
    parser.add_argument("--max-turns", type=int, default=12, help="Max rounds in self-play")
    parser.add_argument("--self-play", action="store_true", help="Run AI vs AI self-play")
    args = parser.parse_args()

    st = PointGomokuState(size=args.size)
    wr = evaluate_black_win_prob(st) * 100.0
    print(f"Start | BLACK {wr:.1f}% vs WHITE {100.0 - wr:.1f}% (10 pt each)")
    if not args.self_play:
        return

    for r_idx in range(1, args.max_turns + 1):
        lines = st.get_valid_three_lines(near_stones_only=True)
        if not lines or st.winner != 0:
            break
        best_line = max(
            lines,
            key=lambda ln: sum(
                max(score_cell(st.board, st.size, r, c, BLACK), score_cell(st.board, st.size, r, c, WHITE))
                for r, c in ln
            ),
        )
        b_bid = best_bid_for_line(st, best_line, BLACK)
        w_bid = best_bid_for_line(st, best_line, WHITE)
        st.resolve_round(best_line, b_bid, w_bid)
        wr = evaluate_black_win_prob(st) * 100.0
        print(
            f"R{r_idx:02d} | B:{b_bid} vs W:{w_bid} | "
            f"BLACK {wr:.1f}% vs WHITE {100.0 - wr:.1f}% | Next Pts B:{st.points[BLACK]} W:{st.points[WHITE]}"
        )
        if st.winner != 0:
            w_str = "BLACK" if st.winner == BLACK else ("WHITE" if st.winner == WHITE else "DRAW")
            print(f"Game Over! Winner: {w_str}")
            break


if __name__ == "__main__":
    main()
