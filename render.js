import * as THREE from "./vendor/three.module.min.js";

const GameLogic = window.GameLogic;
const inPlayables = typeof ytgame !== "undefined" && ytgame.IN_PLAYABLES_ENV;
const DEBUG = new URLSearchParams(location.search).has("ccdebug");

// ---------- Audio (procedural, no external assets) ----------
let audioEnabled = inPlayables ? ytgame.system.isAudioEnabled() : true;
let audioCtx = null;

function ensureAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function beep(freq, duration, type = "sine", gain = 0.05, delay = 0) {
  if (!audioEnabled) return;
  try {
    const ac = ensureAudioCtx();
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    osc.connect(g).connect(ac.destination);
    const now = ac.currentTime + delay;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.start(now);
    osc.stop(now + duration);
  } catch (e) {
    /* audio is best-effort */
  }
}

function playLadderSound() {
  [523, 587, 659, 784].forEach((f, i) => beep(f, 0.15, "square", 0.03, i * 0.08));
}
function playSnakeSound() {
  beep(180, 0.15, "sawtooth", 0.06);
  beep(90, 0.35, "sawtooth", 0.05, 0.1);
}
function playDiceSound() {
  for (let i = 0; i < 5; i++) beep(200 + Math.random() * 300, 0.04, "square", 0.02, i * 0.07);
}
function playWinSound() {
  [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.2, "sine", 0.05, i * 0.12));
}

// ---------- Ambient background pad (procedural, no external audio files) ----------
let ambientNodes = null;

function startAmbientMusic() {
  if (!audioEnabled || ambientNodes) return;
  try {
    const ac = ensureAudioCtx();
    const master = ac.createGain();
    master.gain.value = 0.05;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    master.connect(filter).connect(ac.destination);

    const chordFreqs = [110, 130.81, 164.81, 196]; // A2, C3, E3, G3 - a warm sustained pad
    const oscillators = chordFreqs.map((freq, i) => {
      const osc = ac.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const voiceGain = ac.createGain();
      voiceGain.gain.value = 0.6 / chordFreqs.length;
      const lfo = ac.createOscillator();
      lfo.frequency.value = 0.08 + i * 0.015; // slow, slightly different per voice for movement
      const lfoGain = ac.createGain();
      lfoGain.gain.value = 0.15 / chordFreqs.length;
      lfo.connect(lfoGain).connect(voiceGain.gain);
      osc.connect(voiceGain).connect(master);
      osc.start();
      lfo.start();
      return { osc, lfo };
    });

    ambientNodes = { master, oscillators };
  } catch (e) {
    /* ambient music is best-effort */
  }
}

function stopAmbientMusic() {
  if (!ambientNodes) return;
  try {
    ambientNodes.oscillators.forEach(({ osc, lfo }) => {
      osc.stop();
      lfo.stop();
    });
    ambientNodes.master.disconnect();
  } catch (e) {
    /* best-effort cleanup */
  }
  ambientNodes = null;
}

if (inPlayables) {
  ytgame.system.onAudioEnabledChange((enabled) => {
    audioEnabled = enabled;
    if (enabled) startAmbientMusic();
    else stopAmbientMusic();
  });
}

// ---------- Persistence ----------
const SAVE_KEY = "coil_climb_save_v1";

async function loadSave() {
  try {
    if (inPlayables) {
      const raw = await ytgame.game.loadData();
      return raw ? JSON.parse(raw) : {};
    }
    const raw = window.localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveGame(data) {
  const raw = JSON.stringify(data);
  try {
    if (inPlayables) {
      ytgame.game.saveData(raw);
    } else {
      window.localStorage.setItem(SAVE_KEY, raw);
    }
  } catch (e) {
    /* best-effort save */
  }
}

function reportScore(value) {
  if (!inPlayables) return;
  ytgame.engagement.sendScore({ value: Math.floor(value) }).catch(() => {});
}

function logError() {
  if (inPlayables) {
    try {
      ytgame.health.logError();
    } catch (e) {
      /* best-effort */
    }
  }
}

// ---------- Scene setup ----------
const canvas = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a16);

const CELL = 1; // world units per board cell
const BOARD_COLS = 10;
const BOARD_ROWS = Math.ceil(GameLogic.BOARD_SIZE / BOARD_COLS);
const BOARD_WIDTH = CELL * BOARD_COLS;
const BOARD_DEPTH = CELL * BOARD_ROWS;

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
const CAMERA_TARGET = new THREE.Vector3(BOARD_WIDTH / 2, 0, BOARD_DEPTH / 2);
camera.position.set(BOARD_WIDTH / 2, 9, BOARD_DEPTH / 2 + 7);
camera.lookAt(CAMERA_TARGET);

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const ambient = new THREE.AmbientLight(0x8899cc, 0.7);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
sun.position.set(6, 14, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -12;
scene.add(sun);

// ---------- Board texture (checkerboard + numbers, drawn once) ----------
function cellCenterXZ(cell) {
  const { row, col } = GameLogic.cellToRowCol(cell);
  return { x: (col + 0.5) * CELL, z: (BOARD_ROWS - 1 - row + 0.5) * CELL };
}

function buildBoardTexture() {
  const cell = 100;
  const cvs = document.createElement("canvas");
  cvs.width = cell * BOARD_COLS;
  cvs.height = cell * BOARD_ROWS;
  const c = cvs.getContext("2d");
  for (let cellNum = 1; cellNum <= GameLogic.BOARD_SIZE; cellNum++) {
    const { row, col } = GameLogic.cellToRowCol(cellNum);
    const px = col * cell;
    const py = (BOARD_ROWS - 1 - row) * cell;
    const dark = (row + col) % 2 === 0;
    c.fillStyle = dark ? "#1c1c30" : "#232342";
    c.fillRect(px, py, cell, cell);
    if (GameLogic.LADDERS.has(cellNum)) {
      c.fillStyle = "rgba(255, 182, 77, 0.18)";
      c.fillRect(px, py, cell, cell);
    } else if (GameLogic.SNAKES.has(cellNum)) {
      c.fillStyle = "rgba(255, 93, 115, 0.18)";
      c.fillRect(px, py, cell, cell);
    }
    c.strokeStyle = "rgba(120, 220, 255, 0.15)";
    c.strokeRect(px, py, cell, cell);
    c.fillStyle = "rgba(234, 246, 255, 0.55)";
    c.font = "600 " + Math.floor(cell * 0.22) + "px system-ui, sans-serif";
    c.textAlign = "left";
    c.textBaseline = "top";
    c.fillText(String(cellNum), px + 6, py + 4);
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const boardTexture = buildBoardTexture();
const boardGeo = new THREE.BoxGeometry(BOARD_WIDTH, 0.4, BOARD_DEPTH);
const sideMat = new THREE.MeshStandardMaterial({ color: 0x14141f, roughness: 0.9 });
const topMat = new THREE.MeshStandardMaterial({ map: boardTexture, roughness: 0.8 });
const boardMesh = new THREE.Mesh(boardGeo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
boardMesh.position.set(BOARD_WIDTH / 2, -0.2, BOARD_DEPTH / 2);
boardMesh.receiveShadow = true;
scene.add(boardMesh);

// ---------- Ladders ----------
const ladderGroup = new THREE.Group();
scene.add(ladderGroup);
const ladderMat = new THREE.MeshStandardMaterial({ color: 0xffb64d, roughness: 0.6 });

function buildLadder(fromCell, toCell) {
  const a = cellCenterXZ(fromCell);
  const b = cellCenterXZ(toCell);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.sqrt(dx * dx + dz * dz);
  const angle = Math.atan2(dz, dx);
  const group = new THREE.Group();
  const railOffset = 0.12;
  const railGeo = new THREE.CylinderGeometry(0.03, 0.03, length, 6);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, ladderMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(length / 2, 0.05, side * railOffset);
    rail.castShadow = true;
    group.add(rail);
  }
  const rungCount = Math.max(3, Math.floor(length / 0.5));
  const rungGeo = new THREE.CylinderGeometry(0.025, 0.025, railOffset * 2, 6);
  for (let i = 1; i < rungCount; i++) {
    const rung = new THREE.Mesh(rungGeo, ladderMat);
    rung.rotation.x = Math.PI / 2;
    rung.position.set((length * i) / rungCount, 0.05, 0);
    group.add(rung);
  }
  group.position.set(a.x, 0, a.z);
  group.rotation.y = -angle;
  return group;
}

for (const [from, to] of GameLogic.LADDERS) {
  ladderGroup.add(buildLadder(from, to));
}

// ---------- Snakes ----------
const snakeGroup = new THREE.Group();
scene.add(snakeGroup);
const snakeMat = new THREE.MeshStandardMaterial({ color: 0x3fae6a, roughness: 0.5 });
const snakeCurves = new Map(); // headCell -> THREE.CatmullRomCurve3

function buildSnake(headCell, tailCell) {
  const a = cellCenterXZ(headCell);
  const b = cellCenterXZ(tailCell);
  const mid1 = { x: a.x + (b.x - a.x) * 0.33 + (Math.random() - 0.5) * 1.2, z: a.z + (b.z - a.z) * 0.33 + (Math.random() - 0.5) * 1.2 };
  const mid2 = { x: a.x + (b.x - a.x) * 0.66 + (Math.random() - 0.5) * 1.2, z: a.z + (b.z - a.z) * 0.66 + (Math.random() - 0.5) * 1.2 };
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(a.x, 0.15, a.z),
    new THREE.Vector3(mid1.x, 0.15, mid1.z),
    new THREE.Vector3(mid2.x, 0.15, mid2.z),
    new THREE.Vector3(b.x, 0.15, b.z),
  ]);
  snakeCurves.set(headCell, curve);
  const tubeGeo = new THREE.TubeGeometry(curve, 40, 0.09, 8, false);
  const tube = new THREE.Mesh(tubeGeo, snakeMat);
  tube.castShadow = true;
  snakeGroup.add(tube);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), snakeMat);
  const headPos = curve.getPointAt(0);
  headMesh.position.copy(headPos);
  headMesh.name = "snakeHead_" + headCell;
  snakeGroup.add(headMesh);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    eye.position.set(headPos.x, headPos.y + 0.06, headPos.z + side * 0.06);
    snakeGroup.add(eye);
  }
  return headMesh;
}

const snakeHeadMeshes = new Map();
for (const [head, tail] of GameLogic.SNAKES) {
  snakeHeadMeshes.set(head, buildSnake(head, tail));
}

// ---------- Dice ----------
function buildDiceFaceTexture(pips) {
  const size = 128;
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const c = cvs.getContext("2d");
  c.fillStyle = "#eaf6ff";
  c.fillRect(0, 0, size, size);
  c.fillStyle = "#0a0a12";
  const layout = {
    1: [[0.5, 0.5]],
    2: [[0.3, 0.3], [0.7, 0.7]],
    3: [[0.3, 0.3], [0.5, 0.5], [0.7, 0.7]],
    4: [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]],
    5: [[0.3, 0.3], [0.7, 0.3], [0.5, 0.5], [0.3, 0.7], [0.7, 0.7]],
    6: [[0.3, 0.3], [0.7, 0.3], [0.3, 0.5], [0.7, 0.5], [0.3, 0.7], [0.7, 0.7]],
  }[pips];
  for (const [px, py] of layout) {
    c.beginPath();
    c.arc(px * size, py * size, size * 0.09, 0, Math.PI * 2);
    c.fill();
  }
  return new THREE.CanvasTexture(cvs);
}

// BoxGeometry face order: +x, -x, +y, -y, +z, -z. Opposite faces sum to 7.
const diceFaceValues = [1, 6, 2, 5, 3, 4]; // value shown on +x,-x,+y,-y,+z,-z
const diceMaterials = diceFaceValues.map((v) => new THREE.MeshStandardMaterial({ map: buildDiceFaceTexture(v), roughness: 0.4 }));
const diceMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), diceMaterials);
diceMesh.castShadow = true;
diceMesh.position.set(BOARD_WIDTH + 1.2, 1, BOARD_DEPTH - 1);
scene.add(diceMesh);

// Rotation (Euler, radians) that puts the face showing `value` pointing +Y (up).
const DICE_UP_ROTATION = {
  1: new THREE.Euler(0, 0, Math.PI / 2), // +x face up
  6: new THREE.Euler(0, 0, -Math.PI / 2), // -x face up
  2: new THREE.Euler(0, 0, 0), // +y face up (identity)
  5: new THREE.Euler(Math.PI, 0, 0), // -y face up
  3: new THREE.Euler(Math.PI / 2, 0, 0), // +z face up
  4: new THREE.Euler(-Math.PI / 2, 0, 0), // -z face up
};

// ---------- Tokens ----------
const OFFBOARD_POS = { player: new THREE.Vector3(-1.2, 0.25, BOARD_DEPTH - 1), ai: new THREE.Vector3(-1.2, 0.25, BOARD_DEPTH - 2) };
const tokenMat = { player: new THREE.MeshStandardMaterial({ color: 0x7ff0d6 }), ai: new THREE.MeshStandardMaterial({ color: 0xffb64d }) };
const tokenMesh = {
  player: new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), tokenMat.player),
  ai: new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), tokenMat.ai),
};
tokenMesh.player.castShadow = true;
tokenMesh.ai.castShadow = true;
tokenMesh.player.position.copy(OFFBOARD_POS.player);
tokenMesh.ai.position.copy(OFFBOARD_POS.ai);
scene.add(tokenMesh.player, tokenMesh.ai);

function tokenTargetPos(cell, who) {
  if (cell <= 0) return OFFBOARD_POS[who].clone();
  const { x, z } = cellCenterXZ(cell);
  const stack = who === "ai" ? 0.12 : -0.12;
  return new THREE.Vector3(x + stack, 0.25, z);
}

// ---------- Win celebration: confetti ----------
const confettiGroup = new THREE.Group();
scene.add(confettiGroup);
let confettiParticles = [];
const CONFETTI_COLORS = [0x7ff0d6, 0xffb64d, 0xff5d73, 0xffe066, 0x66ccff];

function spawnConfetti() {
  for (let i = 0; i < 60; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: CONFETTI_COLORS[i % CONFETTI_COLORS.length] });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.18), mat);
    mesh.position.set(
      CAMERA_TARGET.x + (Math.random() - 0.5) * 3,
      4 + Math.random() * 1.5,
      CAMERA_TARGET.z + (Math.random() - 0.5) * 3
    );
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    confettiGroup.add(mesh);
    confettiParticles.push({
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 2.5, 2 + Math.random() * 2, (Math.random() - 0.5) * 2.5),
      spin: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
      life: 2.5 + Math.random(),
    });
  }
}

function updateConfetti(dt) {
  for (let i = confettiParticles.length - 1; i >= 0; i--) {
    const p = confettiParticles[i];
    p.velocity.y -= 4 * dt; // gravity
    p.mesh.position.addScaledVector(p.velocity, dt);
    p.mesh.rotation.x += p.spin.x * dt;
    p.mesh.rotation.y += p.spin.y * dt;
    p.mesh.rotation.z += p.spin.z * dt;
    p.life -= dt;
    if (p.life <= 0) {
      confettiGroup.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      confettiParticles.splice(i, 1);
    }
  }
}

// ---------- Tween helpers ----------
const activeTweens = [];
function tween(duration, onUpdate, onComplete) {
  return new Promise((resolve) => {
    activeTweens.push({ t: 0, duration, onUpdate, onComplete: () => { onComplete && onComplete(); resolve(); } });
  });
}
function updateTweens(dt) {
  for (let i = activeTweens.length - 1; i >= 0; i--) {
    const tw = activeTweens[i];
    tw.t += dt;
    const p = Math.min(1, tw.t / tw.duration);
    tw.onUpdate(p);
    if (p >= 1) {
      activeTweens.splice(i, 1);
      tw.onComplete();
    }
  }
}
function wait(seconds) {
  return tween(seconds, () => {});
}
function easeInOutQuad(p) {
  return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
}

// ---------- Game flow ----------
let gameState = null;
let totalWins = 0;
let uiLocked = true;

const turnBanner = document.getElementById("turnBanner");
const diceValueEl = document.getElementById("diceValue");
const rollBtn = document.getElementById("rollBtn");
const startPanel = document.getElementById("startPanel");
const winPanel = document.getElementById("winPanel");
const winTitle = document.getElementById("winTitle");
const winSubtitle = document.getElementById("winSubtitle");
const startBtn = document.getElementById("startBtn");
const playAgainBtn = document.getElementById("playAgainBtn");

function updateHud() {
  if (!gameState) return;
  turnBanner.textContent = gameState.currentTurn === "player" ? "Your turn" : "Opponent's turn";
  rollBtn.disabled = uiLocked || gameState.currentTurn !== "player" || !!gameState.winner;
}

async function animateDiceRoll(value) {
  playDiceSound();
  const spins = 2 + Math.floor(Math.random() * 2);
  const startQ = diceMesh.quaternion.clone();
  const randomAxis = new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize();
  const overshoot = new THREE.Quaternion().setFromAxisAngle(randomAxis, spins * Math.PI * 2);
  const targetEuler = DICE_UP_ROTATION[value];
  const targetQ = new THREE.Quaternion().setFromEuler(targetEuler).premultiply(overshoot);
  await tween(0.65, (p) => {
    diceMesh.quaternion.slerpQuaternions(startQ, targetQ, easeInOutQuad(p));
    diceMesh.position.y = 1 + Math.sin(p * Math.PI) * 0.4;
  });
  diceValueEl.textContent = String(value);
}

async function animateTokenPath(who, path) {
  const mesh = tokenMesh[who];
  for (const cell of path) {
    const target = tokenTargetPos(cell, who);
    const start = mesh.position.clone();
    await tween(0.22, (p) => {
      mesh.position.lerpVectors(start, target, p);
      mesh.position.y = 0.25 + Math.sin(p * Math.PI) * 0.18;
    });
  }
}

async function animateLadderClimb(who, fromCell, toCell) {
  playLadderSound();
  const mesh = tokenMesh[who];
  const start = tokenTargetPos(fromCell, who);
  const end = tokenTargetPos(toCell, who);
  await tween(0.7, (p) => {
    const eased = easeInOutQuad(p);
    mesh.position.lerpVectors(start, end, eased);
    mesh.position.y = 0.25 + eased * (end.y - start.y === 0 ? 1.2 : 0) + Math.abs(Math.sin(p * Math.PI * 4)) * 0.15;
  });
}

async function animateSnakeBite(who, headCell, tailCell) {
  const headMesh = snakeHeadMeshes.get(headCell);
  const curve = snakeCurves.get(headCell);

  // Lunge + camera shake
  playSnakeSound();
  const originalScale = headMesh.scale.clone();
  await tween(0.18, (p) => {
    const s = 1 + Math.sin(p * Math.PI) * 0.9;
    headMesh.scale.set(s, s, s);
  });
  headMesh.scale.copy(originalScale);

  const camBase = camera.position.clone();
  await tween(0.3, (p) => {
    const shake = Math.sin(p * 60) * (1 - p) * 0.08;
    camera.position.set(camBase.x + shake, camBase.y, camBase.z);
  });
  camera.position.copy(camBase);

  // Slide down along the snake's body
  const mesh = tokenMesh[who];
  await tween(0.8, (p) => {
    const point = curve.getPointAt(easeInOutQuad(p));
    mesh.position.set(point.x, point.y + 0.1, point.z);
    const s = 1 - p * 0.35;
    mesh.scale.set(s, s, s);
  });
  mesh.scale.set(1, 1, 1);
  mesh.position.copy(tokenTargetPos(tailCell, who));
}

async function takeTurn(forcedDiceValue) {
  uiLocked = true;
  updateHud();
  const who = gameState.currentTurn;
  const diceValue = forcedDiceValue || GameLogic.rollDice();
  await animateDiceRoll(diceValue);
  const result = GameLogic.applyRoll(gameState, diceValue);
  gameState = result.state;

  if (result.moved) {
    await animateTokenPath(who, result.path);
    if (result.special && result.special.type === "ladder") {
      await animateLadderClimb(who, result.special.from, result.special.to);
    } else if (result.special && result.special.type === "snake") {
      await animateSnakeBite(who, result.special.from, result.special.to);
    }
  } else {
    await wait(0.4);
  }

  if (gameState.winner) {
    await onGameWon(gameState.winner);
    return;
  }

  uiLocked = false;
  updateHud();

  if (gameState.currentTurn === "ai") {
    await wait(0.5);
    takeTurn();
  }
}

async function onGameWon(winner) {
  playWinSound();
  spawnConfetti();
  if (winner === "player") {
    totalWins += 1;
    saveGame({ totalWins });
    reportScore(totalWins);
  }
  winTitle.textContent = winner === "player" ? "YOU WIN!" : "OPPONENT WINS";
  winSubtitle.textContent = "Total wins: " + totalWins;
  winPanel.classList.toggle("celebrate", winner === "player");
  winPanel.classList.remove("hidden");
}

function startNewGame() {
  gameState = GameLogic.createInitialState();
  tokenMesh.player.position.copy(OFFBOARD_POS.player);
  tokenMesh.ai.position.copy(OFFBOARD_POS.ai);
  tokenMesh.player.scale.set(1, 1, 1);
  tokenMesh.ai.scale.set(1, 1, 1);
  diceValueEl.textContent = "";
  winPanel.classList.add("hidden");
  uiLocked = false;
  updateHud();
}

rollBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  if (uiLocked || !gameState || gameState.currentTurn !== "player" || gameState.winner) return;
  takeTurn();
});
startBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  startAmbientMusic();
  startPanel.classList.add("hidden");
  startNewGame();
});
playAgainBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  startNewGame();
});

if (inPlayables) {
  ytgame.system.onPause(() => {
    paused = true;
  });
  ytgame.system.onResume(() => {
    paused = false;
    lastTime = 0;
  });
}

// ---------- Main loop ----------
let lastTime = 0;
let paused = false;
let firstFrameSent = false;

function frame(t) {
  if (!DEBUG) requestAnimationFrame(frame);
  if (!lastTime) lastTime = t;
  let dt = (t - lastTime) / 1000;
  lastTime = t;
  if (dt < 0) dt = 0;
  if (dt > 0.1) dt = 0.1;

  if (!paused) {
    updateTweens(dt);
    updateConfetti(dt);
  }

  renderer.render(scene, camera);

  if (!firstFrameSent) {
    firstFrameSent = true;
    if (inPlayables) ytgame.game.firstFrameReady();
  }
}

if (DEBUG) {
  window.__ccTick = frame;
  window.__ccState = () => gameState;
  window.__ccStart = startNewGame;
  window.__ccTakeTurn = takeTurn;
  window.__ccDebugInfo = () => ({
    activeTweenCount: activeTweens.length,
    lastTime,
    paused,
    uiLocked,
    diceQuat: diceMesh.quaternion.toArray(),
    playerPos: tokenMesh.player.position.toArray(),
  });
  window.__ccApplyRoll = (dice) => {
    const result = GameLogic.applyRoll(gameState, dice);
    gameState = result.state;
    return result;
  };
}

loadSave()
  .then((data) => {
    totalWins = (data && data.totalWins) || 0;
  })
  .catch(() => {
    logError();
  })
  .finally(() => {
    if (!DEBUG) requestAnimationFrame(frame);
    if (inPlayables) ytgame.game.gameReady();
  });
