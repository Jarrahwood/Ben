const DIFFICULTIES = {
  beginner: { cols: 9, rows: 9, mines: 10 },
  intermediate: { cols: 16, rows: 16, mines: 40 },
  expert: { cols: 30, rows: 16, mines: 99 },
};

const boardEl = document.getElementById("board");
const minesLeftEl = document.getElementById("mines-left");
const timerEl = document.getElementById("timer");
const resetBtn = document.getElementById("reset");
const faceEl = document.getElementById("face");
const flagModeBtn = document.getElementById("flag-mode");
const diffButtons = [...document.querySelectorAll(".diff")];

/** @type {{cols:number,rows:number,mines:number}} */
let config = { ...DIFFICULTIES.beginner };
/** @type {Array<{mine:boolean,open:boolean,flagged:boolean,adjacent:number}>} */
let cells = [];
let started = false;
let ended = false;
let flagMode = false;
let flags = 0;
let opened = 0;
let timerId = null;
let elapsed = 0;
let pressTimer = null;
let longPressed = false;

function index(x, y) {
  return y * config.cols + x;
}

function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < config.cols && y < config.rows;
}

function neighbors(x, y) {
  const out = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (inBounds(nx, ny)) out.push([nx, ny]);
    }
  }
  return out;
}

function setFace(state) {
  faceEl.classList.remove("is-pressed", "is-win", "is-lose");
  if (state) faceEl.classList.add(state);
}

function formatTime(n) {
  return String(Math.min(999, n)).padStart(3, "0");
}

function stopTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
}

function startTimer() {
  stopTimer();
  timerId = setInterval(() => {
    elapsed += 1;
    timerEl.textContent = formatTime(elapsed);
  }, 1000);
}

function updateHud() {
  minesLeftEl.textContent = String(Math.max(0, config.mines - flags));
  timerEl.textContent = formatTime(elapsed);
}

function createEmpty() {
  cells = Array.from({ length: config.cols * config.rows }, () => ({
    mine: false,
    open: false,
    flagged: false,
    adjacent: 0,
  }));
}

function placeMines(safeX, safeY) {
  const forbidden = new Set([index(safeX, safeY)]);
  for (const [nx, ny] of neighbors(safeX, safeY)) {
    forbidden.add(index(nx, ny));
  }

  const slots = [];
  for (let i = 0; i < cells.length; i += 1) {
    if (!forbidden.has(i)) slots.push(i);
  }

  for (let i = slots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }

  for (let i = 0; i < config.mines && i < slots.length; i += 1) {
    cells[slots[i]].mine = true;
  }

  for (let y = 0; y < config.rows; y += 1) {
    for (let x = 0; x < config.cols; x += 1) {
      const cell = cells[index(x, y)];
      if (cell.mine) continue;
      cell.adjacent = neighbors(x, y).reduce(
        (sum, [nx, ny]) => sum + (cells[index(nx, ny)].mine ? 1 : 0),
        0,
      );
    }
  }
}

function renderBoard() {
  boardEl.style.gridTemplateColumns = `repeat(${config.cols}, var(--cell))`;
  boardEl.dataset.cols = String(config.cols);
  boardEl.replaceChildren();

  for (let y = 0; y < config.rows; y += 1) {
    for (let x = 0; x < config.cols; x += 1) {
      const i = index(x, y);
      const cell = cells[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell";
      btn.role = "gridcell";
      btn.dataset.x = String(x);
      btn.dataset.y = String(y);
      btn.setAttribute("aria-label", `Row ${y + 1}, column ${x + 1}`);

      if (cell.open) {
        btn.classList.add("is-open");
        btn.disabled = true;
        if (cell.mine) {
          btn.classList.add("is-mine");
          if (cell.exploded) btn.classList.add("is-exploded");
        } else if (cell.adjacent > 0) {
          btn.dataset.n = String(cell.adjacent);
          btn.textContent = String(cell.adjacent);
        }
      } else if (cell.flagged) {
        btn.classList.add("is-flagged");
        btn.setAttribute("aria-label", `Flagged, row ${y + 1}, column ${x + 1}`);
      }

      boardEl.appendChild(btn);
    }
  }
}

function revealFlood(startX, startY) {
  const stack = [[startX, startY]];
  const seen = new Set();

  while (stack.length) {
    const [x, y] = stack.pop();
    const key = index(x, y);
    if (seen.has(key)) continue;
    seen.add(key);

    const cell = cells[key];
    if (cell.open || cell.flagged || cell.mine) continue;

    cell.open = true;
    opened += 1;

    if (cell.adjacent === 0) {
      for (const [nx, ny] of neighbors(x, y)) {
        stack.push([nx, ny]);
      }
    }
  }
}

function checkWin() {
  const safe = config.cols * config.rows - config.mines;
  if (opened >= safe) {
    ended = true;
    stopTimer();
    setFace("is-win");
    boardEl.classList.add("is-won");
    for (const cell of cells) {
      if (cell.mine && !cell.flagged) {
        cell.flagged = true;
        flags += 1;
      }
    }
    updateHud();
    renderBoard();
  }
}

function lose(x, y) {
  ended = true;
  stopTimer();
  setFace("is-lose");
  cells[index(x, y)].exploded = true;
  for (const cell of cells) {
    if (cell.mine) cell.open = true;
  }
  renderBoard();
}

function openCell(x, y) {
  if (ended) return;
  const cell = cells[index(x, y)];
  if (cell.open || cell.flagged) return;

  if (!started) {
    started = true;
    placeMines(x, y);
    startTimer();
  }

  if (cell.mine) {
    cell.open = true;
    lose(x, y);
    return;
  }

  revealFlood(x, y);
  renderBoard();
  checkWin();
}

function toggleFlag(x, y) {
  if (ended) return;
  const cell = cells[index(x, y)];
  if (cell.open) return;

  cell.flagged = !cell.flagged;
  flags += cell.flagged ? 1 : -1;
  updateHud();
  renderBoard();
}

function chord(x, y) {
  if (ended) return;
  const cell = cells[index(x, y)];
  if (!cell.open || cell.adjacent === 0) return;

  const around = neighbors(x, y);
  const flaggedCount = around.reduce(
    (sum, [nx, ny]) => sum + (cells[index(nx, ny)].flagged ? 1 : 0),
    0,
  );
  if (flaggedCount !== cell.adjacent) return;

  for (const [nx, ny] of around) {
    const n = cells[index(nx, ny)];
    if (!n.open && !n.flagged) openCell(nx, ny);
  }
}

function resetGame(next = config) {
  config = { ...next };
  started = false;
  ended = false;
  flags = 0;
  opened = 0;
  elapsed = 0;
  stopTimer();
  setFace(null);
  boardEl.classList.remove("is-won");
  createEmpty();
  updateHud();
  renderBoard();
}

function bindCellEvents() {
  boardEl.addEventListener("pointerdown", (event) => {
    const btn = event.target.closest(".cell");
    if (!btn || ended) return;
    setFace("is-pressed");
    longPressed = false;

    if (event.pointerType === "touch" || event.pointerType === "pen") {
      const x = Number(btn.dataset.x);
      const y = Number(btn.dataset.y);
      pressTimer = window.setTimeout(() => {
        longPressed = true;
        toggleFlag(x, y);
        setFace(null);
      }, 420);
    }
  });

  const clearPress = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
    if (!ended) setFace(null);
  };

  boardEl.addEventListener("pointerup", clearPress);
  boardEl.addEventListener("pointercancel", clearPress);
  boardEl.addEventListener("pointerleave", clearPress);

  boardEl.addEventListener("click", (event) => {
    const btn = event.target.closest(".cell");
    if (!btn || ended || longPressed) {
      longPressed = false;
      return;
    }
    const x = Number(btn.dataset.x);
    const y = Number(btn.dataset.y);
    if (flagMode) toggleFlag(x, y);
    else openCell(x, y);
  });

  boardEl.addEventListener("contextmenu", (event) => {
    const btn = event.target.closest(".cell");
    if (!btn) return;
    event.preventDefault();
    toggleFlag(Number(btn.dataset.x), Number(btn.dataset.y));
  });

  boardEl.addEventListener("dblclick", (event) => {
    const btn = event.target.closest(".cell");
    if (!btn || ended) return;
    chord(Number(btn.dataset.x), Number(btn.dataset.y));
  });
}

resetBtn.addEventListener("click", () => resetGame());

flagModeBtn.addEventListener("click", () => {
  flagMode = !flagMode;
  flagModeBtn.setAttribute("aria-pressed", flagMode ? "true" : "false");
  flagModeBtn.textContent = flagMode ? "Marking" : "Mark";
});

diffButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const key = button.dataset.diff;
    if (!DIFFICULTIES[key]) return;
    diffButtons.forEach((b) => b.classList.toggle("is-active", b === button));
    resetGame(DIFFICULTIES[key]);
  });
});

bindCellEvents();
resetGame();
