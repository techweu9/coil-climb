const assert = require("assert");
const GameLogic = require("./game-logic.js");

function test(name, fn) {
  try {
    fn();
    console.log("PASS " + name);
  } catch (e) {
    console.log("FAIL " + name + " - " + e.message);
    process.exitCode = 1;
  }
}

test("board is well-formed (no conflicts, no chains)", () => {
  GameLogic.validateBoard(); // throws on failure
});

test("cellToRowCol zigzag numbering", () => {
  assert.deepStrictEqual(GameLogic.cellToRowCol(1), { row: 0, col: 0 });
  assert.deepStrictEqual(GameLogic.cellToRowCol(10), { row: 0, col: 9 });
  assert.deepStrictEqual(GameLogic.cellToRowCol(11), { row: 1, col: 9 });
  assert.deepStrictEqual(GameLogic.cellToRowCol(20), { row: 1, col: 0 });
  assert.deepStrictEqual(GameLogic.cellToRowCol(50), { row: 4, col: 9 });
});

test("rollDice respects an injected RNG across the full 1-6 range", () => {
  assert.strictEqual(GameLogic.rollDice(() => 0), 1);
  assert.strictEqual(GameLogic.rollDice(() => 0.999999), 6);
  assert.strictEqual(GameLogic.rollDice(() => 0.5), 4);
});

test("a plain move with no special cell just advances", () => {
  const state = GameLogic.createInitialState();
  const result = GameLogic.applyRoll(state, 2); // cell 2 is not a ladder/snake on this board
  assert.strictEqual(result.moved, true);
  assert.strictEqual(result.state.positions.player, 2);
  assert.strictEqual(result.state.currentTurn, "ai");
  assert.deepStrictEqual(result.path, [1, 2]);
  assert.strictEqual(result.special, null);
});

test("landing exactly on a ladder bottom climbs to the top", () => {
  const state = GameLogic.createInitialState();
  const result = GameLogic.applyRoll(state, 3); // lands on cell 3, a ladder to 20
  assert.strictEqual(result.state.positions.player, 20);
  assert.deepStrictEqual(result.special, { type: "ladder", from: 3, to: 20 });
});

test("landing exactly on a snake head slides to the tail", () => {
  const state = {
    positions: { player: 21, ai: 0 },
    currentTurn: "player",
    winner: null,
  };
  const result = GameLogic.applyRoll(state, 6); // 21 + 6 = 27, a snake to 6
  assert.strictEqual(result.state.positions.player, 6);
  assert.deepStrictEqual(result.special, { type: "snake", from: 27, to: 6 });
});

test("overshooting 50 forfeits the move but still passes the turn", () => {
  const state = {
    positions: { player: 48, ai: 0 },
    currentTurn: "player",
    winner: null,
  };
  const result = GameLogic.applyRoll(state, 5); // 48+5=53, overshoot
  assert.strictEqual(result.moved, false);
  assert.strictEqual(result.state.positions.player, 48); // unchanged
  assert.strictEqual(result.state.currentTurn, "ai");
});

test("landing exactly on 50 wins and does not pass the turn", () => {
  const state = {
    positions: { player: 44, ai: 0 },
    currentTurn: "player",
    winner: null,
  };
  const result = GameLogic.applyRoll(state, 6); // 44+6=50
  assert.strictEqual(result.state.positions.player, 50);
  assert.strictEqual(result.state.winner, "player");
  assert.strictEqual(result.state.currentTurn, "player"); // turn doesn't pass once won
});

test("applyRoll throws if called after the game already has a winner", () => {
  const state = { positions: { player: 50, ai: 0 }, currentTurn: "player", winner: "player" };
  assert.throws(() => GameLogic.applyRoll(state, 3));
});

test("a full simulated game with real randomness always terminates", () => {
  for (let trial = 0; trial < 200; trial++) {
    let state = GameLogic.createInitialState();
    let turns = 0;
    while (!state.winner && turns < 2000) {
      const dice = GameLogic.rollDice();
      state = GameLogic.applyRoll(state, dice).state;
      turns++;
    }
    assert.ok(state.winner, "game " + trial + " did not terminate within 2000 turns");
  }
});

if (process.exitCode) {
  console.log("\nSome tests FAILED");
} else {
  console.log("\nAll tests passed");
}
