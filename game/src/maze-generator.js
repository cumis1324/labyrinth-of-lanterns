// maze-generator.js — seeded procedural maze generation.
// A maze is a grid of cells; each cell stores a wall bitmask
// (1=N, 2=E, 4=S, 8=W). Recursive backtracker carves a spanning
// tree, then a few extra walls are braided away to create loops,
// which makes guard-dodging and mouse pathing more interesting.
// Classic script (not an ES module) so the game runs from file://;
// the same file is require()-able by the Node test suite.
(function () {
  "use strict";
  const WALL = { N: 1, E: 2, S: 4, W: 8 };
  const DIRS = [
    { dx: 0, dy: -1, wall: WALL.N, opposite: WALL.S, name: "north" },
    { dx: 1, dy: 0, wall: WALL.E, opposite: WALL.W, name: "east" },
    { dx: 0, dy: 1, wall: WALL.S, opposite: WALL.N, name: "south" },
    { dx: -1, dy: 0, wall: WALL.W, opposite: WALL.E, name: "west" },
  ];

  // Small deterministic PRNG so a seed always yields the same maze.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function nextRandom() {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cellIndex(maze, x, y) { return y * maze.width + x; }
  function inBounds(maze, x, y) {
    return x >= 0 && y >= 0 && x < maze.width && y < maze.height;
  }
  function hasWall(maze, x, y, wallBit) {
    return (maze.cells[cellIndex(maze, x, y)] & wallBit) !== 0;
  }

  // Generate a solvable maze of width x height cells from a seed.
  function generateMaze(width, height, seed) {
    const rand = mulberry32(seed);
    const cells = new Array(width * height).fill(15); // all walls up
    const visited = new Array(width * height).fill(false);
    const maze = { width, height, cells, seed };
    const stack = [{ x: 0, y: height - 1 }];
    visited[cellIndex(maze, 0, height - 1)] = true;

    while (stack.length > 0) {
      const cur = stack[stack.length - 1];
      const options = DIRS.filter((d) => {
        const nx = cur.x + d.dx, ny = cur.y + d.dy;
        return inBounds(maze, nx, ny) && !visited[cellIndex(maze, nx, ny)];
      });
      if (options.length === 0) { stack.pop(); continue; }
      const dir = options[Math.floor(rand() * options.length)];
      const nx = cur.x + dir.dx, ny = cur.y + dir.dy;
      cells[cellIndex(maze, cur.x, cur.y)] &= ~dir.wall;
      cells[cellIndex(maze, nx, ny)] &= ~dir.opposite;
      visited[cellIndex(maze, nx, ny)] = true;
      stack.push({ x: nx, y: ny });
    }

    braidLoops(maze, rand, Math.round(width * height * 0.07));
    return maze;
  }

  // Knock down a few interior walls so the maze has escape loops.
  function braidLoops(maze, rand, count) {
    let removed = 0, guard = 0;
    while (removed < count && guard++ < count * 40) {
      const x = Math.floor(rand() * maze.width);
      const y = Math.floor(rand() * maze.height);
      const dir = DIRS[Math.floor(rand() * DIRS.length)];
      const nx = x + dir.dx, ny = y + dir.dy;
      if (!inBounds(maze, nx, ny)) continue;
      if (!hasWall(maze, x, y, dir.wall)) continue;
      maze.cells[cellIndex(maze, x, y)] &= ~dir.wall;
      maze.cells[cellIndex(maze, nx, ny)] &= ~dir.opposite;
      removed++;
    }
  }

  // Open neighbours of a cell (no wall between), as {x, y} list.
  function openNeighbours(maze, x, y) {
    const out = [];
    for (const dir of DIRS) {
      const nx = x + dir.dx, ny = y + dir.dy;
      if (inBounds(maze, nx, ny) && !hasWall(maze, x, y, dir.wall)) {
        out.push({ x: nx, y: ny });
      }
    }
    return out;
  }

  const api = { WALL, DIRS, mulberry32, cellIndex, inBounds, hasWall, generateMaze, openNeighbours };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.Lanterns = Object.assign(window.Lanterns || {}, api);
})();
