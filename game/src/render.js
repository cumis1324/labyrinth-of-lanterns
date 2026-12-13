// render.js — canvas drawing for Labyrinth of Lanterns.
// Indigo night garden, sandstone walls, amber lantern glow, teal
// accents. Unexplored cells are dimmed (fog) but the maze stays
// readable; explored cells stay bright forever. All art is drawn
// procedurally — no images, no fonts, no network.

(function () {
"use strict";
const { MAZE_AREA, PALETTE, roundRect, cellIndex, WALL } = window.Lanterns;

// Geometry of the maze board inside MAZE_AREA for a given maze.
function boardGeometry(maze) {
  const cell = Math.min(MAZE_AREA.width / maze.width, MAZE_AREA.height / maze.height);
  return {
    cell,
    ox: MAZE_AREA.x + (MAZE_AREA.width - cell * maze.width) / 2,
    oy: MAZE_AREA.y + (MAZE_AREA.height - cell * maze.height) / 2,
  };
}
function cellCenter(geo, x, y) {
  return { px: geo.ox + (x + 0.5) * geo.cell, py: geo.oy + (y + 0.5) * geo.cell };
}
function cellAtPixel(geo, maze, px, py) {
  const x = Math.floor((px - geo.ox) / geo.cell);
  const y = Math.floor((py - geo.oy) / geo.cell);
  if (x < 0 || y < 0 || x >= maze.width || y >= maze.height) return null;
  return { x, y };
}

// Deterministic speckle so wall texture never shimmers between frames.
function speckle(seed) {
  let n = Math.sin(seed * 127.1) * 43758.5453;
  return n - Math.floor(n);
}

function drawScene(ctx, game, now, particles, fireflies) {
  const level = game.level;
  // Night backdrop with a soft radial lift behind the board.
  const bg = ctx.createRadialGradient(458, 360, 80, 458, 360, 720);
  bg.addColorStop(0, "#1d2547");
  bg.addColorStop(1, "#0d1126");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 916, 720);
  if (!level) return;
  const geo = boardGeometry(level.maze);
  drawFloor(ctx, level, geo);
  drawHoverPath(ctx, level, geo);
  drawObjectives(ctx, level, geo, now);
  drawWalls(ctx, level, geo);
  drawFog(ctx, level, geo);
  drawGuards(ctx, level, geo, now);
  drawPlayer(ctx, level, geo, now);
  drawParticles(ctx, particles);
  drawFireflies(ctx, fireflies, now);
  // Vignette to seat the board in the night.
  const vig = ctx.createRadialGradient(458, 360, 340, 458, 360, 760);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(4,6,18,0.55)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 916, 720);
}

function drawFloor(ctx, level, geo) {
  const { maze } = level;
  ctx.fillStyle = "#10162f";
  roundRect(ctx, geo.ox - 10, geo.oy - 10, geo.cell * maze.width + 20, geo.cell * maze.height + 20, 14);
  ctx.fill();
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? PALETTE.floor : PALETTE.floorAlt;
      ctx.fillRect(geo.ox + x * geo.cell, geo.oy + y * geo.cell, geo.cell, geo.cell);
      // Faint stone dots, fixed per cell.
      ctx.fillStyle = "rgba(170,179,214,0.13)";
      const s1 = speckle(x * 31 + y * 57), s2 = speckle(x * 17 + y * 91);
      ctx.beginPath();
      ctx.arc(geo.ox + (x + 0.25 + s1 * 0.5) * geo.cell,
              geo.oy + (y + 0.25 + s2 * 0.5) * geo.cell, Math.max(1.2, geo.cell * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Start pad marker.
  const s = cellCenter(geo, level.start.x, level.start.y);
  ctx.strokeStyle = "rgba(46,230,200,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s.px, s.py, geo.cell * 0.34, 0, Math.PI * 2);
  ctx.stroke();
}

function drawWalls(ctx, level, geo) {
  const { maze } = level;
  const thick = Math.max(5, geo.cell * 0.2);
  ctx.lineCap = "round";
  // Shadow pass first, then sandstone, then a lit top edge.
  for (const pass of [0, 1, 2]) {
    ctx.strokeStyle = pass === 0 ? "rgba(5,7,20,0.55)" : pass === 1 ? PALETTE.wall : "#efdcb2";
    ctx.lineWidth = pass === 2 ? thick * 0.45 : thick;
    ctx.beginPath();
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const walls = maze.cells[cellIndex(maze, x, y)];
        const x0 = geo.ox + x * geo.cell, y0 = geo.oy + y * geo.cell;
        const x1 = x0 + geo.cell, y1 = y0 + geo.cell;
        const off = pass === 0 ? 3 : pass === 2 ? -thick * 0.22 : 0;
        if (walls & WALL.N) { ctx.moveTo(x0, y0 + off); ctx.lineTo(x1, y0 + off); }
        if (walls & WALL.W) { ctx.moveTo(x0 + off, y0); ctx.lineTo(x0 + off, y1); }
        if (y === maze.height - 1 && (walls & WALL.S)) { ctx.moveTo(x0, y1 + off); ctx.lineTo(x1, y1 + off); }
        if (x === maze.width - 1 && (walls & WALL.E)) { ctx.moveTo(x1 + off, y0); ctx.lineTo(x1 + off, y1); }
      }
    }
    ctx.stroke();
  }
  // Speckled stone texture on wall joints.
  ctx.fillStyle = "rgba(120,92,52,0.5)";
  for (let y = 0; y <= maze.height; y++) {
    for (let x = 0; x <= maze.width; x++) {
      if (speckle(x * 13 + y * 29) < 0.45) continue;
      ctx.beginPath();
      ctx.arc(geo.ox + x * geo.cell, geo.oy + y * geo.cell, Math.max(1, geo.cell * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Fog: unexplored cells dimmed under indigo mist, explored stay lit.
function drawFog(ctx, level, geo) {
  const { maze } = level;
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      if (level.explored.has(cellIndex(maze, x, y))) continue;
      ctx.fillStyle = "rgba(13,17,42,0.62)";
      ctx.fillRect(geo.ox + x * geo.cell, geo.oy + y * geo.cell, geo.cell, geo.cell);
    }
  }
}

function drawHoverPath(ctx, level, geo) {
  if (!level.hoverPath || level.hoverPath.length === 0) return;
  ctx.fillStyle = "rgba(46,230,200,0.85)";
  for (const step of level.hoverPath) {
    const c = cellCenter(geo, step.x, step.y);
    ctx.beginPath();
    ctx.arc(c.px, c.py, Math.max(2.5, geo.cell * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }
}

function glow(ctx, px, py, radius, color) {
  const g = ctx.createRadialGradient(px, py, 0, px, py, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(255,184,77,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawObjectives(ctx, level, geo, now) {
  const cell = geo.cell;
  // Exit gate: stone arch, teal when open, barred red when locked.
  const e = cellCenter(geo, level.exit.x, level.exit.y);
  const pulse = 0.5 + 0.5 * Math.sin(now * 3);
  if (level.gateOpen) glow(ctx, e.px, e.py, cell * (1.5 + pulse * 0.4), "rgba(46,230,200,0.4)");
  ctx.fillStyle = level.gateOpen ? "#0e4a3f" : "#3a2030";
  roundRect(ctx, e.px - cell * 0.38, e.py - cell * 0.42, cell * 0.76, cell * 0.84, cell * 0.3);
  ctx.fill();
  ctx.strokeStyle = level.gateOpen ? PALETTE.teal : PALETTE.danger;
  ctx.lineWidth = Math.max(2.5, cell * 0.09);
  ctx.stroke();
  if (level.gateOpen) {
    ctx.fillStyle = PALETTE.teal;
    ctx.font = `700 ${Math.max(16, cell * 0.55)}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("➜", e.px, e.py + 1);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  } else {
    ctx.strokeStyle = "#c8cede";
    ctx.lineWidth = Math.max(2, cell * 0.07);
    for (const f of [-0.2, 0, 0.2]) {
      ctx.beginPath();
      ctx.moveTo(e.px + cell * f, e.py - cell * 0.36);
      ctx.lineTo(e.px + cell * f, e.py + cell * 0.36);
      ctx.stroke();
    }
    ctx.fillStyle = "#ffd94d";
    ctx.beginPath();
    ctx.arc(e.px, e.py, Math.max(3.5, cell * 0.13), 0, Math.PI * 2);
    ctx.fill();
  }

  // Brass key, bobbing with a sparkle.
  if (!level.hasKey) {
    const k = cellCenter(geo, level.key.x, level.key.y);
    const bob = Math.sin(now * 2.6) * cell * 0.06;
    glow(ctx, k.px, k.py + bob, cell * 0.95, "rgba(255,217,77,0.35)");
    ctx.font = `${Math.max(18, cell * 0.72)}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("🗝️", k.px, k.py + bob);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  }

  // Guardian lanterns: dark posts until lit, then warm beacons.
  for (const lantern of level.lanterns) {
    const c = cellCenter(geo, lantern.x, lantern.y);
    if (lantern.lit) {
      const flicker = 0.9 + 0.1 * Math.sin(now * 9 + lantern.x * 3);
      glow(ctx, c.px, c.py, cell * 1.35 * flicker, "rgba(255,184,77,0.42)");
    }
    ctx.strokeStyle = "#6b5636";
    ctx.lineWidth = Math.max(2.5, cell * 0.09);
    ctx.beginPath();
    ctx.moveTo(c.px, c.py + cell * 0.38);
    ctx.lineTo(c.px, c.py - cell * 0.12);
    ctx.stroke();
    ctx.fillStyle = lantern.lit ? PALETTE.amber : "#3c4266";
    ctx.strokeStyle = lantern.lit ? "#ffe9b8" : "#7982ad";
    ctx.lineWidth = 2;
    roundRect(ctx, c.px - cell * 0.17, c.py - cell * 0.42, cell * 0.34, cell * 0.36, 4);
    ctx.fill(); ctx.stroke();
    if (lantern.lit) {
      ctx.fillStyle = "#fff6da";
      ctx.beginPath();
      ctx.arc(c.px, c.py - cell * 0.24, cell * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawGuards(ctx, level, geo, now) {
  for (const guard of level.guards) {
    const px = geo.ox + (guard.px + 0.5) * geo.cell;
    const py = geo.oy + (guard.py + 0.5) * geo.cell;
    const r = geo.cell * 0.34;
    glow(ctx, px, py, geo.cell * 1.05, "rgba(255,93,115,0.28)");
    // Hooded sentinel: dark robe, red rim, single glowing eye.
    ctx.fillStyle = "#2a1430";
    ctx.strokeStyle = PALETTE.danger;
    ctx.lineWidth = Math.max(2, geo.cell * 0.07);
    ctx.beginPath();
    ctx.moveTo(px, py - r * 1.25);
    ctx.quadraticCurveTo(px + r, py - r * 0.4, px + r * 0.85, py + r * 1.15);
    ctx.lineTo(px - r * 0.85, py + r * 1.15);
    ctx.quadraticCurveTo(px - r, py - r * 0.4, px, py - r * 1.25);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    const blink = Math.sin(now * 1.7 + guard.x) > -0.92;
    if (blink) {
      ctx.fillStyle = "#ffdf6b";
      ctx.beginPath();
      ctx.arc(px, py - r * 0.35, Math.max(2.5, r * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlayer(ctx, level, geo, now) {
  const p = level.player;
  const px = geo.ox + (p.px + 0.5) * geo.cell;
  const py = geo.oy + (p.py + 0.5) * geo.cell;
  const cell = geo.cell;
  // Lantern light: big warm pool with a gentle flicker.
  const flicker = 0.94 + 0.06 * Math.sin(now * 11) + 0.03 * Math.sin(now * 23);
  glow(ctx, px, py, cell * 3.1 * flicker, "rgba(255,184,77,0.34)");
  glow(ctx, px, py, cell * 1.5 * flicker, "rgba(255,217,138,0.4)");
  // Shadow, cloak, hood, face, held lantern.
  ctx.fillStyle = "rgba(4,6,18,0.5)";
  ctx.beginPath();
  ctx.ellipse(px, py + cell * 0.36, cell * 0.3, cell * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  const bob = Math.sin(now * 6) * cell * 0.02;
  ctx.fillStyle = "#14655c";
  ctx.strokeStyle = PALETTE.teal;
  ctx.lineWidth = Math.max(2, cell * 0.06);
  ctx.beginPath();
  ctx.moveTo(px, py - cell * 0.44 + bob);
  ctx.quadraticCurveTo(px + cell * 0.34, py - cell * 0.1, px + cell * 0.3, py + cell * 0.38);
  ctx.lineTo(px - cell * 0.3, py + cell * 0.38);
  ctx.quadraticCurveTo(px - cell * 0.34, py - cell * 0.1, px, py - cell * 0.44 + bob);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffe3c2";
  ctx.beginPath();
  ctx.arc(px, py - cell * 0.18 + bob, cell * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#24304f";
  ctx.beginPath();
  ctx.arc(px - cell * 0.06, py - cell * 0.19 + bob, Math.max(1.6, cell * 0.035), 0, Math.PI * 2);
  ctx.arc(px + cell * 0.06, py - cell * 0.19 + bob, Math.max(1.6, cell * 0.035), 0, Math.PI * 2);
  ctx.fill();
  const lx = px + p.facing * cell * 0.42, ly = py + cell * 0.08 + bob;
  glow(ctx, lx, ly, cell * 0.8, "rgba(255,184,77,0.55)");
  ctx.fillStyle = PALETTE.amber;
  ctx.strokeStyle = "#ffe9b8";
  ctx.lineWidth = 2;
  roundRect(ctx, lx - cell * 0.11, ly - cell * 0.15, cell * 0.22, cell * 0.3, 4);
  ctx.fill(); ctx.stroke();
}

function drawParticles(ctx, particles) {
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFireflies(ctx, fireflies, now) {
  for (const f of fireflies) {
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(now * f.speed + f.phase));
    ctx.globalAlpha = twinkle * 0.8;
    ctx.fillStyle = "#ffe98a";
    ctx.beginPath();
    ctx.arc(f.x + Math.sin(now * 0.4 + f.phase) * 14,
            f.y + Math.cos(now * 0.33 + f.phase * 2) * 10, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Burst of sparks (gate opening, lantern lit, key grabbed).
function spawnBurst(particles, px, py, color, count = 42) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 40 + Math.random() * 150;
    particles.push({
      x: px, y: py, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40,
      r: 2 + Math.random() * 3.5, life: 1, color,
    });
  }
}
function updateParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += 130 * dt; pt.life -= dt * 0.75;
    if (pt.life <= 0) particles.splice(i, 1);
  }
}
function makeFireflies(count = 26) {
  return Array.from({ length: count }, () => ({
    x: 40 + Math.random() * 840, y: 40 + Math.random() * 640,
    phase: Math.random() * Math.PI * 2, speed: 0.7 + Math.random() * 1.4,
  }));
}

window.Lanterns = Object.assign(window.Lanterns || {}, {
  boardGeometry, cellCenter, cellAtPixel, drawScene,
  spawnBurst, updateParticles, makeFireflies,
});
})();
