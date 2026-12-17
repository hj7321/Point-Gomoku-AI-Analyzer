# Point Gomoku AI Win-Rate Analyzer

<img src="assets/full-screenshot.png" alt="Full screenshot of Point Gomoku AI Win-Rate Analyzer" width="750" />

An implementation of **Point Gomoku (포인트 오목)**—featured as the final Exile Match in _The Devil's Plan: Dead Again_—that analyzes **BLACK / WHITE win-rate shifts** and **Top 3 recommended selections and bid distributions** every round in real time using a **Gomoku threat heuristic + Monte Carlo bid sampling (Belief Sampling)**.

🌐 **Play Live on the Web:** [https://hj7321.github.io/Point-Gomoku-AI-Analyzer/](https://hj7321.github.io/Point-Gomoku-AI-Analyzer/)

## Table of Contents

- [Key Features](#Key-Features)
- [How the Monte Carlo Bid Sampling AI Works](#How-the-Monte-Carlo-Bid-Sampling-AI-Works)
- [Project Structure](#Project-Structure)
- [How to Run](#How-to-Run)

## Key Features

- **Official Point Gomoku Rules (2-Player)**
  - **Select 3 Cells → Secret Bidding → Placement**: The selector chooses 3 collinear empty intersections (horizontal, vertical, or diagonal). Both players secretly allocate at least `1pt` to each cell, and the higher bidder places their stone on that intersection.
  - **Tie-Breaker & Half-Point Carryover**: On a tied bid, the non-selector wins the intersection. Each round grants `10pt` base points plus half of the previous round's remaining points (rounded down).
  - **Exact 5-in-a-Row Victory (Overlines Excluded)**: Lines of 6 or more stones do not count as a win. If both players complete 5-in-a-row simultaneously, the player with more 5-in-a-row lines wins.
- **Real-Time Win-Rate Graph & Top 3 Recommendations**
  - Tracks round-by-round win-rate changes on a Chart.js line chart via adjustable AI simulations.
  - Supports Undo / Redo, Analysis Mode (manual control for both sides), Human vs. AI, 15×15 / 19×19 board switching, and a **15pt vs. 15pt Crucial Endgame Preset**.
- **Python CLI & Unit Tests Included**
  - Run AI self-play and inspect round-by-round win-rate logs in the terminal via `python/cli.py`.

## How the Monte Carlo Bid Sampling AI Works

### What Is Gomoku Heuristic + Monte Carlo Sampling?

Unlike Wall Go II—a perfect-information game where everything on the board is visible—Point Gomoku is a **simultaneous-bidding (imperfect-information)** game where neither player knows how the opponent will split points across the 3 selected cells.

Instead of relying on a single deterministic search, the AI combines a **Gomoku threat heuristic** (quantifying board value) with **Monte Carlo sampling** (simulating multiple plausible opponent bid distributions to compute average win probability):

1. **Board & Threat Evaluation (Heuristic Scoring)**: Scans empty intersections in 4 directions (horizontal, vertical, and both diagonals) to score patterns such as `Immediate 5 (+10000)`, `Open 4 (+1400)`, `Open 3 (+260)`, and `Overline 6+ Penalty (-50)`.
2. **Candidate Pruning**: Rather than brute-forcing the entire board, narrows the search space to key 3-cell groups around existing stones and representative bid profiles (`All-in`, `2pt-Save`, `Split`, `Bluff`, `1-1-1 Save`).
3. **Monte Carlo Bid Sampling**: Randomly samples plausible opponent bid allocations for each candidate, simulates the round outcome, and converts the expected advantage into a win rate via a sigmoid function.
4. **Top 3 Recommendations**: During selection, recommends the Top 3 cell triplets maximizing the selector's win rate; during bidding, recommends the Top 3 point allocations for both Black and White.

### Core Design Choices (`src/ai.js`, `python/is_mcts_ai.py`)

- **Point-Aware Win-Rate Conversion**: Factors in both board score difference (`blackScore - whiteScore`) and **remaining point advantage (`points[BLACK] - points[WHITE]`)** carrying over into future rounds to weigh saving versus going all-in.
- **Non-Selector Tie-Breaker Modeling**: Applies the exact tie-breaker rule (ties go to the non-selector) inside simulations, naturally nudging the selector to bid at least `+1pt` higher on must-win intersections.
- **15pt vs. 15pt Crucial Endgame Preset**: Lets you immediately load the decisive broadcast endgame state and compare win-rate differences between a `13pt all-in` and an `11pt save`.

## Project Structure

```text
point-gomoku-ai-analyzer/
├── index.html                   # Web app entry point (no build step required)
├── src/
│   ├── styles.css               # Custom styles
│   ├── sound.js                 # Web Audio API sound effects
│   ├── engine.js                # Point Gomoku rules, bidding/carryover & exact-5 engine
│   ├── ai.js                    # Gomoku heuristic & Monte Carlo bid sampling AI
│   └── app.js                   # UI controller & Chart.js win-rate graph
├── python/
│   ├── point_gomoku_engine.py   # Python Point Gomoku engine
│   ├── is_mcts_ai.py            # Python heuristic win-rate evaluator
│   └── cli.py                   # Terminal CLI runner
├── tests/
│   └── test_engine.py           # Python engine unit tests
├── .gitignore
├── LICENSE
└── README.md
```

## How to Run

### 1. Web App (Local & GitHub Pages)

Runs directly in the browser with no build step (`npm run build`, etc.) or backend server required.

- **Option A: Open `index.html` directly**
  - Double-click `index.html` in the project folder to launch it right away in your browser.
- **Option B: Run with a local static server**
  - Run one of the commands below in your terminal, then open **`http://127.0.0.1:8000`** (or `http://localhost:8000`) in your browser.

  ```bash
  # Windows
  python -m http.server 8000 --bind 127.0.0.1

  # macOS / Linux
  python3 -m http.server 8000 --bind 127.0.0.1
  ```

  > 💡 If you omit `--bind 127.0.0.1`, the terminal may print `http://[::]:8000/`. That address is not meant to be clicked directly—enter `http://localhost:8000` in your browser's address bar.

### 2. Python CLI & Unit Tests

Works with the Python 3.9+ standard library only—no external packages needed. (On macOS/Linux, use `python3` instead of `python`.)

- **Unit Tests (`tests/test_engine.py`)**: Automatically verifies (`OK`) after code changes that core rules—non-selector tie-breakers, half-point carryover, overline (`6+`) exclusion, and exact 5-in-a-row win detection—remain intact.
- **Python CLI (`python/cli.py`)**: Runs fast AI self-play matches in the terminal without opening a browser and outputs round-by-round win-rate logs (e.g., `"R01 | B:(1, 8, 1) vs W:(1, 8, 1) | BLACK 26.3% vs WHITE 73.7%"`), useful for tuning AI logic or running batch simulations.

```bash
# Run unit tests
python -m unittest discover -s tests -v

# Run AI self-play and print round-by-round win-rate shifts
python python/cli.py --self-play --max-turns 10
```
