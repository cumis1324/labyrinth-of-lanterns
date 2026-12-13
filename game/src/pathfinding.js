// pathfinding.js — breadth-first search over the maze grid.
// Used for mouse click-to-walk, hover path preview, objective
// placement, guard patrol routes and solvability proofs in tests.
(function () {
  "use strict";
  const deps = typeof require !== "undefined" ? require("./maze-generator.js") : window.Lanterns;
  const { cellIndex, openNeighbours } = deps;

  // BFS distance field from a start cell. Unreachable cells stay -1.
  // `blocked` is an optional Set of cell indexes treated as walls
  // (e.g. the locked exit gate).
  function bfsDistances(maze, start, blocked = null) {
    const dist = new Array(maze.width * maze.height).fill(-1);
    const queue = [start];
    dist[cellIndex(maze, start.x, start.y)] = 0;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const d = dist[cellIndex(maze, cur.x, cur.y)];
      for (const next of openNeighbours(maze, cur.x, cur.y)) {
        const idx = cellIndex(maze, next.x, next.y);
        if (dist[idx] !== -1) continue;
        if (blocked && blocked.has(idx)) continue;
        dist[idx] = d + 1;
        queue.push(next);
      }
    }
    return dist;
  }

  // Shortest valid path from start to goal, excluding start,
  // including goal. Returns [] when already there, null if unreachable.
  function findPath(maze, start, goal, blocked = null) {
    if (start.x === goal.x && start.y === goal.y) return [];
    const prev = new Map();
    const seen = new Set([cellIndex(maze, start.x, start.y)]);
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const next of openNeighbours(maze, cur.x, cur.y)) {
        const idx = cellIndex(maze, next.x, next.y);
        if (seen.has(idx)) continue;
        if (blocked && blocked.has(idx)) continue;
        seen.add(idx);
        prev.set(idx, cur);
        if (next.x === goal.x && next.y === goal.y) {
          const path = [];
          let node = next;
          while (!(node.x === start.x && node.y === start.y)) {
            path.unshift({ x: node.x, y: node.y });
            node = prev.get(cellIndex(maze, node.x, node.y));
          }
          return path;
        }
        queue.push(next);
      }
    }
    return null;
  }

  // True when a wall-free route exists between two cells.
  function isReachable(maze, start, goal) {
    return findPath(maze, start, goal) !== null;
  }

  // Farthest reachable cell from start (used to place the exit gate).
  function farthestCell(maze, start) {
    const dist = bfsDistances(maze, start);
    let best = start, bestDist = 0;
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const d = dist[cellIndex(maze, x, y)];
        if (d > bestDist) { bestDist = d; best = { x, y }; }
      }
    }
    return { cell: best, distance: bestDist };
  }

  const api = { bfsDistances, findPath, isReachable, farthestCell };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.Lanterns = Object.assign(window.Lanterns || {}, api);
})();
