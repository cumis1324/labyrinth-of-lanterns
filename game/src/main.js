// main.js — boot, game loop, screen flow and screenshot staging.
// Fixed 1280x720 canvas scaled to fit the window. The timer only
// advances on the play screen, so pause truly freezes the run.
// ?shot=cover|title|gate|results stages deterministic real states
// (simulated BFS walks through the actual rules) for screenshots.

(function () {
"use strict";
const {
  createGame, startLevel, stepPlayer, queuePathTo, previewPathTo,
  patrolGuard, checkGuardCollision, exploredPercent, LEVELS,
  findPath, cellIndex,
  drawScene, boardGeometry, cellCenter, spawnBurst, updateParticles, makeFireflies,
  drawSidebar, drawOverlay, VIEW, attachInput,
} = window.Lanterns;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = VIEW.width;
canvas.height = VIEW.height;

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
window.addEventListener("resize", fitCanvas);
fitCanvas();

const game = createGame();
const particles = [];
const fireflies = makeFireflies();
let stepCooldown = 0;
let lastGateOpen = false;
let lastLitCount = 0;
let lastHasKey = false;

startLevel(game, 0);
game.screen = "title";

const actions = {
  heldDirection: () => null,
  onDirectionKey([dx, dy]) {
    if (game.screen !== "play") return;
    game.level.pathQueue = [];
    tryStep(dx, dy);
  },
  onPauseKey() {
    if (game.screen === "play") game.screen = "pause";
    else if (game.screen === "pause") game.screen = "play";
  },
  onConfirmKey() {
    if (game.screen === "title") beginRun();
    else if (game.screen === "levelDone") nextLevel();
    else if (game.screen === "gameDone") beginRun();
  },
  onHoverCell(cell) {
    if (cell) previewPathTo(game, cell);
    else game.level.hoverPath = [];
  },
  onClickCell(cell) { queuePathTo(game, cell); },
  onButton(id) {
    if (id === "start" || id === "playAgain") beginRun();
    else if (id === "nextLevel") nextLevel();
    else if (id === "pause") actions.onPauseKey();
    else if (id === "restart") startLevel(game, game.levelIndex);
    else if (id === "newMaze") {
      const seed = Math.floor(Math.random() * 1_000_000_000);
      startLevel(game, game.levelIndex, seed);
    }
  },
};
attachInput(canvas, game, actions);

function beginRun() {
  game.totalTime = 0; game.totalMoves = 0; game.totalStars = 0;
  startLevel(game, 0);
}
function nextLevel() {
  startLevel(game, Math.min(LEVELS.length - 1, game.levelIndex + 1));
}

function tryStep(dx, dy) {
  if (stepCooldown > 0) return false;
  const moved = stepPlayer(game, dx, dy);
  if (moved) stepCooldown = 0.15;
  return moved;
}

// Per-frame rules update (play screen only — pause freezes all).
function update(dt) {
  if (game.screen !== "play" || !game.level) return;
  const level = game.level;
  level.time += dt;
  stepCooldown = Math.max(0, stepCooldown - dt);

  const held = actions.heldDirection();
  if (held && stepCooldown === 0) {
    level.pathQueue = [];
    tryStep(held[0], held[1]);
  } else if (level.pathQueue.length > 0 && stepCooldown === 0) {
    const next = level.pathQueue[0];
    const dx = Math.sign(next.x - level.player.x);
    const dy = Math.sign(next.y - level.player.y);
    if (tryStep(dx, dy)) level.pathQueue.shift();
    else level.pathQueue = [];
  }

  for (const guard of level.guards) patrolGuard(guard, dt);
  checkGuardCollision(game);

  // Celebration bursts when objectives complete.
  const geo = boardGeometry(level.maze);
  const litCount = level.lanterns.filter((l) => l.lit).length;
  if (litCount > lastLitCount) {
    const lit = level.lanterns.filter((l) => l.lit).at(-1);
    const c = cellCenter(geo, lit.x, lit.y);
    spawnBurst(particles, c.px, c.py, "#ffb84d", 30);
  }
  if (level.hasKey && !lastHasKey) {
    const c = cellCenter(geo, level.key.x, level.key.y);
    spawnBurst(particles, c.px, c.py, "#ffd94d", 30);
  }
  if (level.gateOpen && !lastGateOpen) {
    const c = cellCenter(geo, level.exit.x, level.exit.y);
    spawnBurst(particles, c.px, c.py, "#2ee6c8", 70);
  }
  lastLitCount = litCount;
  lastHasKey = level.hasKey;
  lastGateOpen = level.gateOpen;
  updateParticles(particles, dt);
}

// Smooth visual positions chase the logical cells.
function smoothPositions(dt) {
  if (!game.level) return;
  const k = Math.min(1, dt * 13);
  const p = game.level.player;
  p.px += (p.x - p.px) * k;
  p.py += (p.y - p.py) * k;
  for (const guard of game.level.guards) {
    guard.px += (guard.x - guard.px) * Math.min(1, dt * 7);
    guard.py += (guard.y - guard.py) * Math.min(1, dt * 7);
  }
}

let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  update(dt);
  smoothPositions(dt);
  drawScene(ctx, game, timestamp / 1000, particles, fireflies);
  drawSidebar(ctx, game);
  drawOverlay(ctx, game);
  requestAnimationFrame(frame);
}

// ---- Screenshot staging (?shot=...) -------------------------------
// States are reached by really walking BFS routes through the game
// rules, so timer/moves/explored always agree with the board.
function simulateWalkTo(goal, secondsPerStep = 0.46) {
  const level = game.level;
  const blocked = level.gateOpen
    ? null
    : new Set([cellIndex(level.maze, level.exit.x, level.exit.y)]);
  const path = findPath(level.maze, level.player, goal, blocked) || [];
  for (const step of path) {
    const dx = Math.sign(step.x - level.player.x);
    const dy = Math.sign(step.y - level.player.y);
    level.time += secondsPerStep;
    if (!stepPlayer(game, dx, dy)) break;
    for (const guard of level.guards) patrolGuard(guard, secondsPerStep);
    if (game.screen !== "play") break;
  }
  syncVisualPositions();
}

function syncVisualPositions() {
  const level = game.level;
  level.player.px = level.player.x;
  level.player.py = level.player.y;
  for (const guard of level.guards) { guard.px = guard.x; guard.py = guard.y; }
  lastLitCount = level.lanterns.filter((l) => l.lit).length;
  lastHasKey = level.hasKey;
  lastGateOpen = level.gateOpen;
}

// Walk objectives nearest-first until the explored target is met.
function simulateExploration(targetPercent) {
  const level = game.level;
  const goals = [level.key, ...level.lanterns];
  let guard = 0;
  while (exploredPercent(level) < targetPercent && guard++ < 8) {
    const remaining = goals.filter(
      (g) => !(g === level.key ? level.hasKey : g.lit));
    if (remaining.length === 0) break;
    remaining.sort((a, b) =>
      Math.abs(a.x - level.player.x) + Math.abs(a.y - level.player.y) -
      (Math.abs(b.x - level.player.x) + Math.abs(b.y - level.player.y)));
    // Walk toward the goal but stop as soon as the target is hit.
    const goal = remaining[0];
    const blocked = level.gateOpen
      ? null
      : new Set([cellIndex(level.maze, level.exit.x, level.exit.y)]);
    const path = findPath(level.maze, level.player, goal, blocked) || [];
    for (const step of path) {
      if (exploredPercent(level) >= targetPercent) break;
      const dx = Math.sign(step.x - level.player.x);
      const dy = Math.sign(step.y - level.player.y);
      level.time += 0.46;
      if (!stepPlayer(game, dx, dy)) break;
      for (const g of level.guards) patrolGuard(g, 0.46);
    }
    syncVisualPositions();
  }
}

// Park the nearest sentinel on its real patrol route near the player
// so the cover shot shows the threat, still in a legal patrol state.
function stageGuardNearPlayer() {
  const level = game.level;
  let best = null;
  for (const guard of level.guards) {
    guard.route.forEach((cell, i) => {
      const d = Math.abs(cell.x - level.player.x) + Math.abs(cell.y - level.player.y);
      if (d >= 3 && d <= 6 && level.explored.has(cellIndex(level.maze, cell.x, cell.y))) {
        if (!best || d < best.d) best = { guard, i, d };
      }
    });
  }
  if (best) {
    best.guard.step = best.i;
    best.guard.x = best.guard.route[best.i].x;
    best.guard.y = best.guard.route[best.i].y;
    best.guard.px = best.guard.x;
    best.guard.py = best.guard.y;
  }
}

function stageShot(name) {
  if (name === "title" || name === "start") {
    startLevel(game, 0);
    game.screen = "title";
  } else if (name === "cover" || name === "play") {
    startLevel(game, 1); // Level 2, mid-action
    simulateExploration(52);
    stageGuardNearPlayer();
    game.screen = "play";
  } else if (name === "gate") {
    startLevel(game, 0);
    simulateWalkTo(game.level.key);
    for (const lantern of game.level.lanterns) simulateWalkTo(lantern);
    // Approach the open gate, stopping two cells short of entering.
    const level = game.level;
    const path = findPath(level.maze, level.player, level.exit) || [];
    const approach = path[Math.max(0, path.length - 3)];
    if (approach) simulateWalkTo(approach);
    const geo = boardGeometry(level.maze);
    const c = cellCenter(geo, level.exit.x, level.exit.y);
    spawnBurst(particles, c.px, c.py, "#2ee6c8", 80);
    spawnBurst(particles, c.px, c.py, "#ffb84d", 40);
    updateParticles(particles, 0.38); // mid-burst, still bright
    game.message = "Exit gate open — run for the gate!";
    game.messageUntil = level.time + 30;
    game.screen = "play";
  } else if (name === "results" || name === "end") {
    startLevel(game, 1);
    simulateWalkTo(game.level.key, 0.4);
    for (const lantern of game.level.lanterns) simulateWalkTo(lantern, 0.4);
    simulateWalkTo(game.level.exit, 0.4); // enters gate -> levelDone
  }
  syncVisualPositions();
}

const shot = new URLSearchParams(location.search).get("shot");
if (shot) stageShot(shot);
window.__lanterns = game; // handy for manual QA in devtools
requestAnimationFrame(frame);
})();
