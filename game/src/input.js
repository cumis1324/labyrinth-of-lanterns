// input.js — keyboard (WASD/arrows, Esc/P pause) and mouse
// (hover = dotted path preview, click cell = BFS walk there,
// click HUD buttons). Translates raw events into game callbacks;
// all rules stay in game-state.js.

(function () {
"use strict";
const { buttonAt, boardGeometry, cellAtPixel } = window.Lanterns;

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

function attachInput(canvas, game, actions) {
  const held = new Set();
  actions.heldDirection = () => {
    // Most recently pressed direction wins.
    let dir = null;
    for (const code of held) dir = KEY_DIRS[code];
    return dir;
  };

  window.addEventListener("keydown", (event) => {
    if (KEY_DIRS[event.code]) {
      held.add(event.code);
      actions.onDirectionKey(KEY_DIRS[event.code]);
      event.preventDefault();
    } else if (event.code === "Escape" || event.code === "KeyP") {
      actions.onPauseKey();
    } else if (event.code === "Enter" || event.code === "Space") {
      actions.onConfirmKey();
      event.preventDefault();
    }
  });
  window.addEventListener("keyup", (event) => held.delete(event.code));
  window.addEventListener("blur", () => held.clear());

  // Canvas is scaled to fit the window; map pixels back to 1280x720.
  function toGameCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      px: ((event.clientX - rect.left) / rect.width) * 1280,
      py: ((event.clientY - rect.top) / rect.height) * 720,
    };
  }

  canvas.addEventListener("mousemove", (event) => {
    if (!game.level || game.screen !== "play") return;
    const { px, py } = toGameCoords(event);
    const cell = cellAtPixel(boardGeometry(game.level.maze), game.level.maze, px, py);
    actions.onHoverCell(cell);
    canvas.style.cursor = buttonAt(px, py) || cell ? "pointer" : "default";
  });

  canvas.addEventListener("click", (event) => {
    const { px, py } = toGameCoords(event);
    const button = buttonAt(px, py);
    if (button) { actions.onButton(button.id); return; }
    if (!game.level || game.screen !== "play") return;
    const cell = cellAtPixel(boardGeometry(game.level.maze), game.level.maze, px, py);
    if (cell) actions.onClickCell(cell);
  });
}

window.Lanterns = Object.assign(window.Lanterns || {}, { attachInput });
})();
