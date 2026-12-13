// test-logic.mjs — Node proof suite for Labyrinth of Lanterns.
// Run: node test-logic.mjs   (exit 0 = all green)
// Covers: solvability 100 seeds x 3 sizes, BFS validity, zero wall
// crossings, timer rollover, wall/floor contrast, gate rules,
// explored monotonicity, guard penalty, star scoring.

import mazeGen from "./game/src/maze-generator.js";
import pathfinding from "./game/src/pathfinding.js";
import gameState from "./game/src/game-state.js";

const { generateMaze, hasWall, DIRS } = mazeGen;
const { findPath, bfsDistances } = pathfinding;
const {
  createGame, startLevel, stepPlayer, formatTime, exploredPercent,
  guardCatch, scoreRun, LEVELS, GUARD_PENALTY_SECONDS,
} = gameState;

let failures = 0;
function check(name, condition, detail = "") {
  if (condition) console.log(`  ok  ${name}${detail ? " — " + detail : ""}`);
  else { failures++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

// 1) Every generated maze is solvable: 100 seeds x 3 level sizes.
for (const cfg of LEVELS) {
  let solvable = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const maze = generateMaze(cfg.width, cfg.height, seed * 7919);
    const start = { x: 0, y: cfg.height - 1 };
    const dist = bfsDistances(maze, start);
    if (dist.every((d) => d >= 0)) solvable++;
  }
  check(`solvable ${cfg.width}x${cfg.height}`, solvable === 100, `${solvable}/100 seeds fully connected`);
}

// 2) BFS paths are valid: adjacent steps, never through a wall.
{
  let validPaths = 0, wallCrossings = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const maze = generateMaze(21, 15, seed * 104729);
    const start = { x: 0, y: 14 }, goal = { x: 20, y: 0 };
    const path = findPath(maze, start, goal);
    if (!path) continue;
    let prev = start, ok = true;
    for (const step of path) {
      const dx = step.x - prev.x, dy = step.y - prev.y;
      if (Math.abs(dx) + Math.abs(dy) !== 1) ok = false;
      const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
      if (!dir || hasWall(maze, prev.x, prev.y, dir.wall)) { ok = false; wallCrossings++; }
      prev = step;
    }
    if (ok && prev.x === goal.x && prev.y === goal.y) validPaths++;
  }
  check("BFS paths valid", validPaths === 100, `${validPaths}/100`);
  check("zero wall crossings", wallCrossings === 0, `${wallCrossings} crossings`);
}

// 3) Random legal walks never cross a wall and count moves exactly.
{
  const game = createGame();
  startLevel(game, 1);
  let rngState = 42;
  const rand = () => (rngState = (rngState * 1103515245 + 12345) % 2147483648) / 2147483648;
  let crossings = 0, expectedMoves = 0, lastExplored = exploredPercent(game.level);
  let monotone = true;
  for (let i = 0; i < 2000; i++) {
    const dir = DIRS[Math.floor(rand() * 4)];
    const before = { ...game.level.player };
    const moved = stepPlayer(game, dir.dx, dir.dy);
    if (moved) {
      expectedMoves++;
      if (hasWall(game.level.maze, before.x, before.y, dir.wall)) crossings++;
    }
    const pct = exploredPercent(game.level);
    if (pct < lastExplored) monotone = false;
    lastExplored = pct;
    if (game.screen !== "play") break;
  }
  check("2000 random steps: 0 wall crossings", crossings === 0);
  check("moves counter exact", game.level.moves === expectedMoves,
    `moves=${game.level.moves} expected=${expectedMoves}`);
  check("explored % monotone non-decreasing", monotone, `final ${lastExplored}%`);
}

// 4) Timer format + rollover.
check("formatTime 0", formatTime(0) === "00:00.0", formatTime(0));
check("formatTime 59.97 rollover", formatTime(59.97) === "01:00.0", formatTime(59.97));
check("formatTime 83.44", formatTime(83.44) === "01:23.4", formatTime(83.44));
check("formatTime 600", formatTime(600) === "10:00.0", formatTime(600));

// 5) Wall vs floor contrast >= 4.5:1 (WCAG relative luminance).
function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
{
  const wall = luminance("#d9c08f"), floor = luminance("#232a4a");
  const ratio = (Math.max(wall, floor) + 0.05) / (Math.min(wall, floor) + 0.05);
  check("wall/floor contrast >= 4.5:1", ratio >= 4.5, `${ratio.toFixed(2)}:1`);
}

// 6) Gate stays locked until key + 3 lanterns; then level completes.
{
  const game = createGame();
  const level = startLevel(game, 0);
  const walkTo = (goal) => {
    const blocked = level.gateOpen
      ? null
      : new Set([level.exit.y * level.maze.width + level.exit.x]);
    const path = findPath(level.maze, level.player, goal, blocked) || [];
    for (const step of path) {
      stepPlayer(game, Math.sign(step.x - level.player.x), Math.sign(step.y - level.player.y));
    }
  };
  check("gate locked at start", level.gateOpen === false);
  walkTo(level.key);
  check("key collected, gate still locked", level.hasKey && !level.gateOpen);
  for (const lantern of level.lanterns) walkTo(lantern);
  check("gate opens after key + 3 lanterns", level.gateOpen === true);
  walkTo(level.exit);
  check("entering open gate finishes level", game.screen === "levelDone",
    `screen=${game.screen} stars=${level.result?.stars}`);
  check("result carries time/moves/explored",
    level.result.moves > 0 && level.result.explored > 0);
}

// 7) Guard catch: respawn at start + exact time penalty.
{
  const game = createGame();
  const level = startLevel(game, 0);
  level.player.x = 5; level.player.y = 5; level.time = 30;
  guardCatch(game);
  check("guard catch respawns at start",
    level.player.x === level.start.x && level.player.y === level.start.y);
  check("guard penalty exact", level.time === 30 + GUARD_PENALTY_SECONDS,
    `time=${level.time}`);
}

// 8) Star scoring bands + next-star requirement text.
{
  const game = createGame();
  const level = startLevel(game, 0);
  level.time = level.parTime * 0.8; level.moves = Math.round(level.parMoves * 0.8);
  check("fast run = 3 stars", scoreRun(level).stars === 3);
  level.time = level.parTime * 1.4; level.moves = Math.round(level.parMoves * 1.4);
  const two = scoreRun(level);
  check("mid run = 2 stars + next goal", two.stars === 2 && two.nextGoal.includes("3 stars"));
  level.time = level.parTime * 3; level.moves = level.parMoves * 3;
  check("slow run = 1 star", scoreRun(level).stars === 1);
}

// 9) Fixed level seeds are deterministic (fair, repeatable runs).
{
  const a = generateMaze(21, 15, LEVELS[1].seed);
  const b = generateMaze(21, 15, LEVELS[1].seed);
  check("same seed = same maze", JSON.stringify(a.cells) === JSON.stringify(b.cells));
}

console.log(failures === 0 ? "\nALL TESTS PASSED" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
