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
  assert.deepStrictEqual(GameLogic.cellToRowCol(100), { row: 9, col: 0 });
});

test("rollDice respects an injected RNG across the full 1-6 range", () => {
  assert.strictEqual(GameLogic.rollDice(() => 0), 1);
  assert.strictEqual(GameLogic.rollDice(() => 0.999999), 6);
  assert.strictEqual(GameLogic.rollDice(() => 0.5), 4);
});

test("a plain move with no special cell just advances", () => {
  const state = GameLogic.createInitialState();
  const result = GameLogic.applyRoll(state, 3);
  assert.strictEqual(result.moved, true);
  assert.strictEqual(result.state.positions.player, 3);
  assert.strictEqual(result.state.currentTurn, "ai");
  assert.deepStrictEqual(result.path, [1, 2, 3]);
  assert.strictEqual(result.special, null);
});

test("landing exactly on a ladder bottom climbs to the top", () => {
  const state = GameLogic.createInitialState();
  const result = GameLogic.applyRoll(state, 4); // lands on cell 4, a ladder to 14
  assert.strictEqual(result.state.positions.player, 14);
  assert.deepStrictEqual(result.special, { type: "ladder", from: 4, to: 14 });
});

test("landing exactly on a snake head slides to the tail", () => {
  let state = GameLogic.createInitialState();
  state = GameLogic.applyRoll(state, 6).state; // player -> 6
  state.currentTurn = "player"; // force another player roll for this test
  const result = GameLogic.applyRoll(state, 11); // 6 + 11 = 17, a snake to 7
  assert.strictEqual(result.state.positions.player, 7);
  assert.deepStrictEqual(result.special, { type: "snake", from: 17, to: 7 });
});

test("overshooting 100 forfeits the move but still passes the turn", () => {
  const state = {
    positions: { player: 98, ai: 0 },
    currentTurn: "player",
    winner: null,
  };
  const result = GameLogic.applyRoll(state, 5); // 98+5=103, overshoot
  assert.strictEqual(result.moved, false);
  assert.strictEqual(result.state.positions.player, 98); // unchanged
  assert.strictEqual(result.state.currentTurn, "ai");
});

test("landing exactly on 100 wins and does not pass the turn", () => {
  const state = {
    positions: { player: 94, ai: 0 },
    currentTurn: "player",
    winner: null,
  };
  const result = GameLogic.applyRoll(state, 6); // 94+6=100
  assert.strictEqual(result.state.positions.player, 100);
  assert.strictEqual(result.state.winner, "player");
  assert.strictEqual(result.state.currentTurn, "player"); // turn doesn't pass once won
});

test("applyRoll throws if called after the game already has a winner", () => {
  const state = { positions: { player: 100, ai: 0 }, currentTurn: "player", winner: "player" };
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
