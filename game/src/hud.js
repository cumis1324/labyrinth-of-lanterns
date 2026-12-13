// hud.js — sidebar HUD, minimap, buttons and overlay screens.
// Everything is drawn on the same 1280x720 canvas; the maze gets
// the left 916px, the HUD panel the right 364px. Fonts >= 16px.

(function () {
"use strict";
const { formatTime, exploredPercent, gateStatusText, LEVELS, cellIndex, WALL } = window.Lanterns;

const VIEW = { width: 1280, height: 720 };
const MAZE_AREA = { x: 24, y: 24, width: 868, height: 672 };
const PANEL = { x: 916, y: 0, width: 364, height: 720 };

const PALETTE = {
  night: "#141a33", panel: "#1b2242", panelEdge: "#39406e",
  floor: "#232a4a", floorAlt: "#283158", wall: "#d9c08f", wallDark: "#a8895a",
  amber: "#ffb84d", amberSoft: "#ffd98a", teal: "#2ee6c8",
  text: "#f4ecd8", muted: "#aab3d6", danger: "#ff5d73", good: "#7be495",
};

// Clickable buttons, rebuilt each frame by drawSidebar/drawOverlay.
const buttons = [];
function addButton(id, x, y, w, h, label) {
  buttons.push({ id, x, y, w, h, label });
  return { x, y, w, h };
}
function buttonAt(px, py) {
  return buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null;
}

function drawButton(ctx, rect, label, primary = false) {
  ctx.fillStyle = primary ? "#8a5a1d" : "#262e57";
  ctx.strokeStyle = primary ? PALETTE.amber : PALETTE.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = primary ? "#fff3d6" : PALETTE.text;
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
  ctx.textAlign = "left";
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSidebar(ctx, game) {
  const level = game.level;
  buttons.length = 0;
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(PANEL.x, 0, 2, VIEW.height);
  const x = PANEL.x + 24;
  let y = 34;

  ctx.fillStyle = PALETTE.amberSoft;
  ctx.font = "700 24px Georgia, serif";
  ctx.fillText("Labyrinth of Lanterns", x, y); y += 26;
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText(level ? level.cfg.name : "", x, y); y += 30;

  if (!level) return;
  // Timer + moves: the timed, counted run, always visible.
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 32px ui-monospace, monospace";
  ctx.fillText(`Time ${formatTime(level.time)}`, x, y); y += 36;
  ctx.font = "700 23px ui-monospace, monospace";
  ctx.fillText(`Moves ${level.moves}`, x, y);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText(`par ${formatTime(level.parTime)} · ${level.parMoves}`, x + 150, y);
  y += 28;

  // Explored progress bar (map fills in as you walk).
  const pct = exploredPercent(level);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillText(`Explored ${pct}%`, x, y); y += 10;
  ctx.fillStyle = "#11162e";
  roundRect(ctx, x, y, 316, 15, 8); ctx.fill();
  ctx.fillStyle = PALETTE.teal;
  if (pct > 0) { roundRect(ctx, x, y, Math.max(15, (316 * pct) / 100), 15, 8); ctx.fill(); }
  y += 33;

  // Objectives checklist.
  const lit = level.lanterns.filter((l) => l.lit).length;
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillStyle = level.hasKey ? PALETTE.good : PALETTE.amberSoft;
  ctx.fillText(`${level.hasKey ? "✓" : "○"} Brass key`, x, y); y += 26;
  ctx.fillStyle = lit === 3 ? PALETTE.good : PALETTE.amberSoft;
  ctx.fillText(`${lit === 3 ? "✓" : "○"} Guardian lanterns ${lit}/3`, x, y); y += 26;
  ctx.fillStyle = level.gateOpen ? PALETTE.good : PALETTE.danger;
  ctx.font = "700 19px system-ui, sans-serif";
  ctx.fillText(level.gateOpen ? "➜ Exit gate open" : "🔒 Exit gate locked", x, y);
  y += 20;

  y = drawMinimap(ctx, game, x, y);
  y += 12;

  // Legend so every icon is readable at a glance.
  ctx.font = "16px system-ui, sans-serif";
  const legend = [
    [PALETTE.amber, "● you + lantern"],
    ["#ffd94d", "🗝 brass key"],
    [PALETTE.amberSoft, "✦ guardian lantern"],
    [PALETTE.teal, "▦ exit gate"],
    [PALETTE.danger, "◆ sentinel (avoid!)"],
  ];
  for (const [color, label] of legend) {
    ctx.fillStyle = color;
    ctx.fillText(label, x, y); y += 21;
  }
  y += 4;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText("WASD / arrows · click = walk · Esc = pause", x, y); y += 28;

  const pauseLabel = game.screen === "pause" ? "▶ Resume" : "⏸ Pause";
  drawButton(ctx, addButton("pause", x, y, 148, 40, pauseLabel), pauseLabel);
  drawButton(ctx, addButton("newMaze", x + 164, y, 152, 40, "⟳ New maze"), "⟳ New maze");
  y += 50;
  drawButton(ctx, addButton("restart", x, y, 316, 40, "Restart level"), "Restart level");
}

// Minimap: only explored cells are bright — the map fills as you go.
function drawMinimap(ctx, game, x, y) {
  const level = game.level, maze = level.maze;
  const w = 316, cell = Math.min(w / maze.width, 150 / maze.height);
  const mapW = cell * maze.width, mapH = cell * maze.height;
  ctx.fillStyle = "#0d1126";
  roundRect(ctx, x - 6, y - 6, mapW + 12, mapH + 12, 10); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 1.5; ctx.stroke();
  for (let cy = 0; cy < maze.height; cy++) {
    for (let cx = 0; cx < maze.width; cx++) {
      const seen = level.explored.has(cellIndex(maze, cx, cy));
      ctx.fillStyle = seen ? "#3d4a85" : "#161c38";
      ctx.fillRect(x + cx * cell, y + cy * cell, cell, cell);
      if (!seen) continue;
      ctx.strokeStyle = "#cdb27e"; ctx.lineWidth = Math.max(1, cell * 0.18);
      const walls = maze.cells[cellIndex(maze, cx, cy)];
      ctx.beginPath();
      if (walls & WALL.N) { ctx.moveTo(x + cx * cell, y + cy * cell); ctx.lineTo(x + (cx + 1) * cell, y + cy * cell); }
      if (walls & WALL.S) { ctx.moveTo(x + cx * cell, y + (cy + 1) * cell); ctx.lineTo(x + (cx + 1) * cell, y + (cy + 1) * cell); }
      if (walls & WALL.W) { ctx.moveTo(x + cx * cell, y + cy * cell); ctx.lineTo(x + cx * cell, y + (cy + 1) * cell); }
      if (walls & WALL.E) { ctx.moveTo(x + (cx + 1) * cell, y + cy * cell); ctx.lineTo(x + (cx + 1) * cell, y + (cy + 1) * cell); }
      ctx.stroke();
    }
  }
  const dot = (cellPos, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + (cellPos.x + 0.5) * cell, y + (cellPos.y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (level.explored.has(cellIndex(maze, level.exit.x, level.exit.y)))
    dot(level.exit, level.gateOpen ? PALETTE.good : PALETTE.teal, Math.max(3, cell * 0.34));
  for (const g of level.guards)
    if (level.explored.has(cellIndex(maze, g.x, g.y))) dot(g, PALETTE.danger, Math.max(2.5, cell * 0.28));
  dot(level.player, PALETTE.amber, Math.max(3.5, cell * 0.38));
  ctx.strokeStyle = "#fff3d6"; ctx.lineWidth = 1.5; ctx.stroke();
  return y + mapH + 12;
}

function overlayPanel(ctx, title, lines) {
  ctx.fillStyle = "rgba(10, 13, 30, 0.72)";
  ctx.fillRect(0, 0, MAZE_AREA.x + MAZE_AREA.width + 24, VIEW.height);
  const w = 560, h = 120 + lines.length * 34 + 84;
  const x = (916 - w) / 2, y = (VIEW.height - h) / 2;
  ctx.fillStyle = "rgba(27, 34, 66, 0.97)";
  ctx.strokeStyle = PALETTE.amber; ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 18); ctx.fill(); ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.font = "700 40px Georgia, serif";
  ctx.fillText(title, x + w / 2, y + 64);
  lines.forEach((line, i) => {
    if (line.includes("★")) {
      ctx.font = "36px system-ui, sans-serif";
      ctx.fillStyle = PALETTE.amber;
    } else {
      ctx.font = "19px system-ui, sans-serif";
      ctx.fillStyle = PALETTE.text;
    }
    ctx.fillText(line, x + w / 2, y + 112 + i * 34);
  });
  ctx.textAlign = "left";
  return { x, y, w, h };
}

function drawOverlay(ctx, game) {
  const level = game.level;
  if (game.screen === "title") {
    const p = overlayPanel(ctx, "🏮 Labyrinth of Lanterns", [
      "Carry your lantern through the night maze.",
      "Find the brass key, light 3 guardian lanterns,",
      "then escape through the exit gate.",
      "WASD / arrows to walk · click a cell to pathfind",
      "Avoid the red sentinels — caught means +5s.",
      "3 levels · timed · every move counted",
    ]);
    drawButton(ctx, addButton("start", p.x + p.w / 2 - 130, p.y + p.h - 72, 260, 50, "▶ Start Level 1"), "▶ Start Level 1", true);
  } else if (game.screen === "pause") {
    const p = overlayPanel(ctx, "Paused", [
      `Time ${formatTime(level.time)} · Moves ${level.moves} · Explored ${exploredPercent(level)}%`,
      gateStatusText(level),
    ]);
    drawButton(ctx, addButton("pause", p.x + p.w / 2 - 110, p.y + p.h - 72, 220, 50, "▶ Resume"), "▶ Resume", true);
  } else if (game.screen === "levelDone" || game.screen === "gameDone") {
    const r = level.result;
    const done = game.screen === "gameDone";
    const stars = "★".repeat(r.stars) + "☆".repeat(3 - r.stars);
    const p = overlayPanel(ctx, done ? "🏆 You escaped the labyrinth!" : "Level complete!", [
      stars,
      `Time ${formatTime(r.time)} · Moves ${r.moves} · Explored ${r.explored}%`,
      r.nextGoal,
      done
        ? `Total ${formatTime(game.totalTime)} · ${game.totalMoves} moves · ${game.totalStars}/${LEVELS.length * 3} stars`
        : `Next: ${LEVELS[game.levelIndex + 1].name}`,
    ]);
    const label = done ? "⟳ Play again" : "▶ Next level";
    drawButton(ctx, addButton(done ? "playAgain" : "nextLevel", p.x + p.w / 2 - 120, p.y + p.h - 72, 240, 50, label), label, true);
  }
  // Transient toast message (key collected, gate opened, caught...).
  if (game.message && level && level.time <= game.messageUntil && game.screen === "play") {
    ctx.font = "600 20px system-ui, sans-serif";
    const w = ctx.measureText(game.message).width + 44;
    const x = (916 - w) / 2, y = 26;
    ctx.fillStyle = "rgba(13, 17, 38, 0.88)";
    ctx.strokeStyle = PALETTE.amber; ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, 42, 21); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(game.message, x + w / 2, y + 22);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  }
}

window.Lanterns = Object.assign(window.Lanterns || {}, {
  VIEW, MAZE_AREA, PANEL, PALETTE, buttons, buttonAt, roundRect, drawSidebar, drawOverlay,
});
})();
