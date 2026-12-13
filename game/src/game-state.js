// game-state.js — rules and mutable state for Labyrinth of Lanterns.
// Pure logic (no DOM): the Node test suite requires this file directly.
// Collect the brass key and light 3 guardian lanterns to open the
// exit gate. A patrolling sentinel sends you back to the start
// with a +5 second penalty. Timer and moves count the whole run.
(function () {
  "use strict";
  const gen = typeof require !== "undefined" ? require("./maze-generator.js") : window.Lanterns;
  const pf = typeof require !== "undefined" ? require("./pathfinding.js") : window.Lanterns;
  const { generateMaze, cellIndex, hasWall, WALL } = gen;
  const { bfsDistances, findPath, farthestCell } = pf;

  const LEVELS = [
    { name: "Level 1 · Ember Court", width: 15, height: 11, seed: 12012026, guards: 1 },
    { name: "Level 2 · Moonlit Hedges", width: 21, height: 15, seed: 13012026, guards: 2 },
    { name: "Level 3 · The Deep Labyrinth", width: 27, height: 19, seed: 14012026, guards: 3 },
  ];
  const LANTERNS_PER_LEVEL = 3;
  const GUARD_PENALTY_SECONDS = 5;
  const FOG_RADIUS = 2.7; // cells revealed around the lantern

  // mm:ss.t with correct rollover (59.97s -> "01:00.0").
  function formatTime(seconds) {
    const tenths = Math.round(Math.max(0, seconds) * 10);
    const minutes = Math.floor(tenths / 600);
    const secs = Math.floor((tenths % 600) / 10);
    const tenth = tenths % 10;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(minutes)}:${pad(secs)}.${tenth}`;
  }

  function createGame() {
    return {
      screen: "title", // title | play | pause | levelDone | gameDone
      levelIndex: 0,
      totalTime: 0, totalMoves: 0, totalStars: 0,
      message: "", messageUntil: 0,
      level: null,
    };
  }

  // Build one level: maze, start, exit, key, lanterns, guards, fog.
  function startLevel(game, levelIndex, seedOverride = null) {
    const cfg = LEVELS[levelIndex];
    const maze = generateMaze(cfg.width, cfg.height, seedOverride ?? cfg.seed);
    const start = { x: 0, y: cfg.height - 1 };
    const exit = farthestCell(maze, start).cell;
    const dist = bfsDistances(maze, start);
    const taken = new Set([cellIndex(maze, start.x, start.y), cellIndex(maze, exit.x, exit.y)]);

    const key = pickSpreadCell(maze, dist, taken, 0.45, 0.75);
    const lanterns = [];
    for (let i = 0; i < LANTERNS_PER_LEVEL; i++) {
      lanterns.push({ ...pickSpreadCell(maze, dist, taken, 0.25 + i * 0.22, 0.55 + i * 0.22), lit: false });
    }
    const guards = [];
    for (let i = 0; i < cfg.guards; i++) guards.push(makeGuard(maze, dist, i, cfg.guards));

    const solution = findPath(maze, start, exit) || [];
    game.levelIndex = levelIndex;
    game.level = {
      cfg, maze, start, exit, key, lanterns, guards,
      player: { x: start.x, y: start.y, px: start.x, py: start.y, facing: 1 },
      hasKey: false, gateOpen: false,
      time: 0, moves: 0, penalties: 0,
      explored: new Set(), pathQueue: [], hoverPath: [],
      parMoves: Math.max(40, Math.round(solution.length * 2.4)),
      parTime: Math.max(45, Math.round(solution.length * 1.15)),
      result: null, invulnerableUntil: 0, gateOpenedAt: -1,
    };
    revealFog(game.level);
    game.screen = "play";
    return game.level;
  }

  // Pick a cell whose BFS distance sits in a band of the maze depth,
  // preferring cells far from already-taken objectives.
  function pickSpreadCell(maze, dist, taken, loFrac, hiFrac) {
    const maxDist = Math.max(...dist);
    let best = null, bestScore = -Infinity;
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const idx = cellIndex(maze, x, y);
        if (taken.has(idx) || dist[idx] < 0) continue;
        const frac = dist[idx] / maxDist;
        if (frac < loFrac || frac > hiFrac) continue;
        let nearestTaken = Infinity;
        for (const t of taken) {
          const tx = t % maze.width, ty = Math.floor(t / maze.width);
          nearestTaken = Math.min(nearestTaken, Math.abs(tx - x) + Math.abs(ty - y));
        }
        const score = nearestTaken * 10 - Math.abs(frac - (loFrac + hiFrac) / 2) * 20;
        if (score > bestScore) { bestScore = score; best = { x, y }; }
      }
    }
    if (!best) best = { x: maze.width - 1, y: 0 };
    taken.add(cellIndex(maze, best.x, best.y));
    return best;
  }

  // A sentinel patrolling a BFS route between two distant cells.
  function makeGuard(maze, distFromStart, slot, total) {
    const maxDist = Math.max(...distFromStart);
    const lo = maxDist * (0.3 + (0.45 * slot) / Math.max(1, total));
    let a = { x: maze.width - 1, y: maze.height - 1 };
    outer:
    for (let y = 0; y < maze.height; y++)
      for (let x = 0; x < maze.width; x++)
        if (distFromStart[cellIndex(maze, x, y)] >= lo) { a = { x, y }; break outer; }
    const far = farthestCell(maze, a).cell;
    const route = [a, ...(findPath(maze, a, far) || [])];
    return { route, step: 0, dir: 1, x: a.x, y: a.y, px: a.x, py: a.y, timer: slot * 0.35 };
  }

  // Advance one guard along its patrol route (ping-pong).
  function patrolGuard(guard, dt, secondsPerCell = 0.42) {
    guard.timer += dt;
    while (guard.timer >= secondsPerCell) {
      guard.timer -= secondsPerCell;
      let next = guard.step + guard.dir;
      if (next >= guard.route.length || next < 0) {
        guard.dir *= -1;
        next = guard.step + guard.dir;
      }
      guard.step = Math.max(0, Math.min(guard.route.length - 1, next));
      guard.x = guard.route[guard.step].x;
      guard.y = guard.route[guard.step].y;
    }
  }

  // Fog of war: every cell within lantern radius is revealed forever,
  // so Explored % only ever rises during a run.
  function revealFog(level) {
    const { maze, player } = level;
    const r = Math.ceil(FOG_RADIUS);
    for (let y = player.y - r; y <= player.y + r; y++) {
      for (let x = player.x - r; x <= player.x + r; x++) {
        if (x < 0 || y < 0 || x >= maze.width || y >= maze.height) continue;
        const d = Math.hypot(x - player.x, y - player.y);
        if (d <= FOG_RADIUS) level.explored.add(cellIndex(maze, x, y));
      }
    }
  }

  function exploredPercent(level) {
    return Math.round((level.explored.size / (level.maze.width * level.maze.height)) * 100);
  }

  function gateStatusText(level) {
    return level.gateOpen ? "Exit gate open" : "Exit gate locked";
  }

  function blockedCells(level) {
    // The locked gate cell cannot be entered or pathed through.
    if (level.gateOpen) return null;
    return new Set([cellIndex(level.maze, level.exit.x, level.exit.y)]);
  }

  // Try to step the player one cell. Returns true when the step happened.
  // Counts exactly +1 move, reveals fog, collects objectives.
  function stepPlayer(game, dx, dy) {
    const level = game.level;
    if (!level || game.screen !== "play") return false;
    const { maze, player } = level;
    const wallBit = dx === 1 ? WALL.E : dx === -1 ? WALL.W : dy === 1 ? WALL.S : WALL.N;
    if (hasWall(maze, player.x, player.y, wallBit)) return false;
    const nx = player.x + dx, ny = player.y + dy;
    if (!level.gateOpen && nx === level.exit.x && ny === level.exit.y) {
      setMessage(game, "Exit gate locked — key + 3 lanterns first");
      return false;
    }
    player.x = nx; player.y = ny;
    if (dx !== 0) player.facing = dx;
    level.moves += 1;
    revealFog(level);
    collectObjectives(game);
    if (level.gateOpen && nx === level.exit.x && ny === level.exit.y) {
      finishLevel(game);
    }
    return true;
  }

  function collectObjectives(game) {
    const level = game.level, p = level.player;
    if (!level.hasKey && p.x === level.key.x && p.y === level.key.y) {
      level.hasKey = true;
      setMessage(game, "Brass key collected");
    }
    for (const lantern of level.lanterns) {
      if (!lantern.lit && p.x === lantern.x && p.y === lantern.y) {
        lantern.lit = true;
        const lit = level.lanterns.filter((l) => l.lit).length;
        setMessage(game, `Guardian lantern lit (${lit}/3)`);
      }
    }
    const allLit = level.lanterns.every((l) => l.lit);
    if (!level.gateOpen && level.hasKey && allLit) {
      level.gateOpen = true;
      level.gateOpenedAt = level.time;
      setMessage(game, "Exit gate open — run for the gate!");
    }
  }

  // Queue a BFS walk to a clicked cell (mouse control).
  function queuePathTo(game, goal) {
    const level = game.level;
    const path = findPath(level.maze, level.player, goal, blockedCells(level));
    if (!path) return false;
    level.pathQueue = path;
    return true;
  }

  function previewPathTo(game, goal) {
    const level = game.level;
    level.hoverPath = findPath(level.maze, level.player, goal, blockedCells(level)) || [];
    return level.hoverPath;
  }

  // Sentinel caught the player: back to start, +5s, brief grace period.
  function guardCatch(game) {
    const level = game.level;
    level.player.x = level.start.x; level.player.y = level.start.y;
    level.player.px = level.start.x; level.player.py = level.start.y;
    level.pathQueue = [];
    level.time += GUARD_PENALTY_SECONDS;
    level.penalties += 1;
    level.invulnerableUntil = level.time + 2;
    revealFog(level);
    setMessage(game, `Sentinel caught you! +${GUARD_PENALTY_SECONDS}s penalty`);
  }

  function checkGuardCollision(game) {
    const level = game.level;
    if (level.time < level.invulnerableUntil) return false;
    for (const guard of level.guards) {
      if (guard.x === level.player.x && guard.y === level.player.y) {
        guardCatch(game);
        return true;
      }
    }
    return false;
  }

  // 1-3 stars from time + moves against par, plus the next-star goal.
  function scoreRun(level) {
    const timeRatio = level.time / level.parTime;
    const moveRatio = level.moves / level.parMoves;
    const combined = (timeRatio + moveRatio) / 2;
    const stars = combined <= 1 ? 3 : combined <= 1.6 ? 2 : 1;
    const nextGoal = stars === 3
      ? "Perfect run — no brighter lantern exists"
      : stars === 2
        ? `3 stars: finish within ${formatTime(level.parTime)} and ${level.parMoves} moves`
        : `2 stars: finish within ${formatTime(level.parTime * 1.6)} and ${Math.round(level.parMoves * 1.6)} moves`;
    return { stars, nextGoal };
  }

  function finishLevel(game) {
    const level = game.level;
    level.result = {
      time: level.time, moves: level.moves,
      explored: exploredPercent(level), ...scoreRun(level),
    };
    game.totalTime += level.time;
    game.totalMoves += level.moves;
    game.totalStars += level.result.stars;
    game.screen = game.levelIndex >= LEVELS.length - 1 ? "gameDone" : "levelDone";
  }

  function setMessage(game, text) {
    game.message = text;
    game.messageUntil = (game.level ? game.level.time : 0) + 3.2;
  }

  const api = {
    LEVELS, LANTERNS_PER_LEVEL, GUARD_PENALTY_SECONDS, FOG_RADIUS,
    formatTime, createGame, startLevel, patrolGuard, revealFog,
    exploredPercent, gateStatusText, stepPlayer, queuePathTo,
    previewPathTo, guardCatch, checkGuardCollision, scoreRun, setMessage,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.Lanterns = Object.assign(window.Lanterns || {}, api);
})();
