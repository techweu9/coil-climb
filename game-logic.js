(function (root) {
  "use strict";

  const BOARD_SIZE = 100;

  // Classic-style layout, hand-picked and validated below: no cell is both a
  // ladder-bottom and a snake-head, and no ladder/snake lands on another
  // special cell (no chaining) - keeps the rules unambiguous.
  const LADDERS = new Map([
    [4, 14], [9, 31], [20, 38], [28, 84],
    [40, 59], [51, 67], [63, 81], [71, 91],
  ]);

  const SNAKES = new Map([
    [17, 7], [54, 34], [62, 19], [64, 60],
    [87, 24], [93, 73], [95, 75], [99, 78],
  ]);

  function validateBoard() {
    const starts = new Set();
    for (const k of LADDERS.keys()) {
      if (starts.has(k)) throw new Error("duplicate special cell " + k);
      starts.add(k);
    }
    for (const k of SNAKES.keys()) {
      if (starts.has(k)) throw new Error("duplicate special cell " + k);
      starts.add(k);
    }
    for (const [s, e] of LADDERS) {
      if (e <= s) throw new Error("ladder " + s + "->" + e + " must climb up");
      if (LADDERS.has(e) || SNAKES.has(e)) throw new Error("chained special cell " + e + " not supported");
    }
    for (const [s, e] of SNAKES) {
      if (e >= s) throw new Error("snake " + s + "->" + e + " must slide down");
      if (LADDERS.has(e) || SNAKES.has(e)) throw new Error("chained special cell " + e + " not supported");
    }
    if (LADDERS.has(BOARD_SIZE) || SNAKES.has(BOARD_SIZE)) {
      throw new Error("cell " + BOARD_SIZE + " must not be a special cell");
    }
  }

  // Zigzag (boustrophedon) numbering: row 0 is cells 1-10 left-to-right,
  // row 1 is cells 11-20 right-to-left, and so on.
  function cellToRowCol(cell) {
    const idx = cell - 1;
    const row = Math.floor(idx / 10);
    const colInRow = idx % 10;
    const col = row % 2 === 0 ? colInRow : 9 - colInRow;
    return { row, col };
  }

  function rollDice(rng) {
    const random = rng || Math.random;
    return 1 + Math.floor(random() * 6);
  }

  function createInitialState() {
    return {
      positions: { player: 0, ai: 0 },
      currentTurn: "player",
      winner: null,
    };
  }

  function otherPlayer(p) {
    return p === "player" ? "ai" : "player";
  }

  // Resolves one dice roll for the current player. Returns the new state plus
  // metadata (the cell-by-cell path and any ladder/snake triggered) so the
  // presentation layer can animate exactly what happened without re-deriving
  // any of it from raw numbers.
  function applyRoll(state, diceValue) {
    if (state.winner) {
      throw new Error("game already has a winner");
    }
    const player = state.currentTurn;
    const from = state.positions[player];
    const target = from + diceValue;

    if (target > BOARD_SIZE) {
      // Must land exactly on BOARD_SIZE; overshooting forfeits the move.
      return {
        state: { ...state, currentTurn: otherPlayer(player) },
        path: [],
        special: null,
        moved: false,
      };
    }

    const path = [];
    for (let c = from + 1; c <= target; c++) path.push(c);

    let finalCell = target;
    let special = null;
    if (LADDERS.has(target)) {
      finalCell = LADDERS.get(target);
      special = { type: "ladder", from: target, to: finalCell };
    } else if (SNAKES.has(target)) {
      finalCell = SNAKES.get(target);
      special = { type: "snake", from: target, to: finalCell };
    }

    const winner = finalCell === BOARD_SIZE ? player : null;
    const newState = {
      positions: { ...state.positions, [player]: finalCell },
      currentTurn: winner ? state.currentTurn : otherPlayer(player),
      winner,
    };

    return { state: newState, path, special, moved: true };
  }

  const api = {
    BOARD_SIZE,
    LADDERS,
    SNAKES,
    validateBoard,
    cellToRowCol,
    rollDice,
    createInitialState,
    applyRoll,
    otherPlayer,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.GameLogic = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
