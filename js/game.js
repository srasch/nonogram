"use strict";
// Nonogram – Spiellogik und Darstellung.
// Wird mit `tsc` nach js/ übersetzt. Keine Module, damit index.html auch
// per Doppelklick (file://) ohne Webserver läuft.
// ---------- Hilfsfunktionen ----------
function cluesOf(line) {
    const result = [];
    let run = 0;
    for (const filled of line) {
        if (filled) {
            run++;
        }
        else if (run > 0) {
            result.push(run);
            run = 0;
        }
    }
    if (run > 0)
        result.push(run);
    return result;
}
function buildPuzzle(def) {
    const height = def.rows.length;
    const width = def.rows[0].length;
    const solution = [];
    for (const row of def.rows) {
        for (const ch of row)
            solution.push(ch === "#");
    }
    const rowClues = [];
    for (let r = 0; r < height; r++) {
        rowClues.push(cluesOf(solution.slice(r * width, (r + 1) * width)));
    }
    const colClues = [];
    for (let c = 0; c < width; c++) {
        const col = [];
        for (let r = 0; r < height; r++)
            col.push(solution[r * width + c]);
        colClues.push(cluesOf(col));
    }
    return { def, width, height, solution, rowClues, colClues };
}
// localStorage kann fehlen oder werfen (privates Fenster) – dann einfach ohne Speichern.
const storage = {
    get(key) {
        try {
            return window.localStorage.getItem(key);
        }
        catch {
            return null;
        }
    },
    set(key, value) {
        try {
            window.localStorage.setItem(key, value);
        }
        catch {
            /* ignorieren */
        }
    },
    remove(key) {
        try {
            window.localStorage.removeItem(key);
        }
        catch {
            /* ignorieren */
        }
    },
};
function isSolved(id) {
    return storage.get("nonogram.solved." + id) === "1";
}
function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className)
        e.className = className;
    if (text !== undefined)
        e.textContent = text;
    return e;
}
// ---------- Tipps ----------
// Globales Tipp-Guthaben. Nach jedem gelösten Rätsel gibt es mit einer gewissen Chance einen Tipp geschenkt:
// 20 % nach dem ersten Rätsel ohne Geschenk, 40 % nach dem zweiten … spätestens nach 5 Rätseln sicher.
const START_HINTS = 3;
const HINT_CHANCE_STEP = 0.2;
function hintBalance() {
    const v = storage.get("nonogram.hints");
    return v === null ? START_HINTS : Math.max(0, Number(v) || 0);
}
function setHintBalance(n) {
    storage.set("nonogram.hints", String(n));
}
/** Nach einem gelösten Rätsel: würfelt, ob es einen Tipp geschenkt gibt. */
function maybeGiftHint() {
    const streak = (Number(storage.get("nonogram.hintStreak")) || 0) + 1;
    if (Math.random() < Math.min(1, streak * HINT_CHANCE_STEP)) {
        setHintBalance(hintBalance() + 1);
        storage.set("nonogram.hintStreak", "0");
        return true;
    }
    storage.set("nonogram.hintStreak", String(streak));
    return false;
}
/**
 * Zeilenlöser: line enthält -1 (unbekannt), 0 (leer) oder 1 (gefüllt).
 * Liefert die Linie mit allen Feldern, die sich aus dem Hinweis sicher ergeben, oder null bei Widerspruch.
 */
function solveLine(line, clue) {
    const n = line.length;
    const k = clue.length;
    const fits = (s, len) => {
        if (s + len > n)
            return false;
        for (let t = s; t < s + len; t++)
            if (line[t] === 0)
                return false;
        return s + len === n || line[s + len] !== 1;
    };
    const F = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
    F[0][0] = 1;
    for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= k; j++) {
            if (!F[i][j])
                continue;
            if (i < n && line[i] !== 1)
                F[i + 1][j] = 1;
            if (j < k && fits(i, clue[j])) {
                const e = i + clue[j];
                F[e === n ? n : e + 1][j + 1] = 1;
            }
        }
    }
    if (!F[n][k])
        return null;
    const B = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
    B[n][k] = 1;
    for (let i = n - 1; i >= 0; i--) {
        for (let j = k; j >= 0; j--) {
            if (line[i] !== 1 && B[i + 1][j])
                B[i][j] = 1;
            if (j < k && fits(i, clue[j])) {
                const e = i + clue[j];
                if (e === n ? B[n][j + 1] : B[e + 1][j + 1])
                    B[i][j] = 1;
            }
        }
    }
    const can0 = new Uint8Array(n);
    const diff = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) {
        for (let j = 0; j <= k; j++) {
            if (line[i] !== 1 && F[i][j] && B[i + 1][j])
                can0[i] = 1;
            if (j < k && F[i][j] && fits(i, clue[j])) {
                const e = i + clue[j];
                if (e === n ? B[n][j + 1] : B[e + 1][j + 1]) {
                    diff[i]++;
                    diff[e]--;
                    if (e < n)
                        can0[e] = 1;
                }
            }
        }
    }
    const out = [];
    let run = 0;
    for (let i = 0; i < n; i++) {
        run += diff[i];
        const can1 = run > 0;
        if (!can0[i] && !can1)
            return null;
        out.push(can1 && can0[i] ? -1 : can1 ? 1 : 0);
    }
    return out;
}
/** Prüft ein Bild: leere Zeilen/Spalten und Felder, die sich ohne Raten nicht ergeben. */
function analyzePicture(rows) {
    const h = rows.length;
    const w = rows[0].length;
    const sol = rows.join("").split("").map((c) => c === "#");
    const empty = [];
    for (let r = 0; r < h; r++)
        if (!rows[r].includes("#"))
            empty.push(`Zeile ${r + 1}`);
    for (let c = 0; c < w; c++)
        if (!rows.some((row) => row[c] === "#"))
            empty.push(`Spalte ${c + 1}`);
    const rowClues = rows.map((r) => cluesOf(r.split("").map((c) => c === "#")));
    const colClues = [];
    for (let c = 0; c < w; c++)
        colClues.push(cluesOf(rows.map((r) => r[c] === "#")));
    const g = new Array(w * h).fill(-1);
    let changed = true;
    while (changed) {
        changed = false;
        for (let r = 0; r < h; r++) {
            const idx = Array.from({ length: w }, (_, c) => r * w + c);
            const res = solveLine(idx.map((i) => g[i]), rowClues[r]);
            res?.forEach((v, j) => {
                if (v !== g[idx[j]]) {
                    g[idx[j]] = v;
                    changed = true;
                }
            });
        }
        for (let c = 0; c < w; c++) {
            const idx = Array.from({ length: h }, (_, r) => r * w + c);
            const res = solveLine(idx.map((i) => g[i]), colClues[c]);
            res?.forEach((v, j) => {
                if (v !== g[idx[j]]) {
                    g[idx[j]] = v;
                    changed = true;
                }
            });
        }
    }
    const unclear = new Set();
    g.forEach((v, i) => {
        if (v === -1 || (v === 1) !== sol[i])
            unclear.add(i);
    });
    return { empty, unclear };
}
function loadCustom() {
    try {
        const list = JSON.parse(storage.get("nonogram.custom") ?? "[]");
        return Array.isArray(list) ? list : [];
    }
    catch {
        return [];
    }
}
function saveCustom(list) {
    storage.set("nonogram.custom", JSON.stringify(list));
}
// ---------- Farben ----------
function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgb(c) {
    return `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(",")})`;
}
/**
 * Farbe jedes Felds im gelösten, bunten Bild: gefüllte Felder als Verlauf von oben nach unten,
 * Randfelder etwas dunkler, leere Felder in der Hintergrundfarbe.
 */
// Großbild-Blöcke bekommen ihre Farben aus dem ganzen Bild, damit Verlauf und Ränder über Blockgrenzen passen.
const blockColors = new Map();
function cellColors(def) {
    const fromMosaic = blockColors.get(def.id);
    if (fromMosaic)
        return fromMosaic;
    const [top, bottom, bg] = (def.colors ?? ["#5c6bc0", "#283593", "#e8eaf6"]).map(hexRgb);
    const h = def.rows.length;
    const w = def.rows[0].length;
    const offset = def.colorTop ?? 0;
    const total = def.colorHeight ?? h;
    const on = (x, y) => y >= 0 && y < h && x >= 0 && x < w && def.rows[y][x] === "#";
    const out = [];
    for (let y = 0; y < h; y++) {
        const t = total > 1 ? (offset + y) / (total - 1) : 0;
        const base = top.map((v, i) => v + (bottom[i] - v) * t);
        for (let x = 0; x < w; x++) {
            if (!on(x, y)) {
                out.push(rgb(bg));
                continue;
            }
            const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
            out.push(rgb(edge ? base.map((v) => v * 0.82) : base));
        }
    }
    return out;
}
// ---------- Spiel ----------
const MAX_LIVES = 3;
// Kindermodus: große Felder, keine Leben (Fehler werden nur gezeigt), freundlichere Texte.
function kidsMode() {
    return storage.get("nonogram.kids") === "1";
}
// Zoom-Faktor fürs Spielfeld, für alle Rätsel gemeinsam gemerkt.
let zoom = Number(storage.get("nonogram.zoom")) || 1;
function loadStats() {
    const empty = { solved: 0, perfect: 0, totalTime: 0, best: {}, days: {}, streak: 0, bestStreak: 0, lastDay: "" };
    try {
        return { ...empty, ...JSON.parse(storage.get("nonogram.stats") ?? "{}") };
    }
    catch {
        return empty;
    }
}
function dayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function formatTime(ms) {
    const sec = Math.floor(ms / 1000);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const ss = String(sec % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
/** Trägt ein gelöstes Rätsel ein. Liefert true, wenn es eine neue Bestzeit für diese Größe ist. */
function recordSolve(size, time, mistakes) {
    const st = loadStats();
    st.solved++;
    if (mistakes === 0)
        st.perfect++;
    st.totalTime += time;
    const today = dayKey();
    st.days[today] = (st.days[today] ?? 0) + 1;
    if (st.lastDay !== today) {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        st.streak = st.lastDay === dayKey(y) ? st.streak + 1 : 1;
        st.lastDay = today;
    }
    st.bestStreak = Math.max(st.bestStreak, st.streak);
    const record = !(size in st.best) || time < st.best[size];
    if (record)
        st.best[size] = time;
    storage.set("nonogram.stats", JSON.stringify(st));
    return record;
}
/** Aktuelle Serie: zählt nur, wenn heute oder gestern zuletzt gelöst wurde. */
function currentStreak(st) {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    return st.lastDay === dayKey() || st.lastDay === dayKey(y) ? st.streak : 0;
}
let activeGame = null;
window.addEventListener("pagehide", () => activeGame?.leave());
class Game {
    constructor(puzzle, root, onBack, options = {}) {
        this.puzzle = puzzle;
        this.root = root;
        this.onBack = onBack;
        this.options = options;
        this.errors = new Set();
        this.lives = MAX_LIVES;
        this.cellEls = [];
        this.rowClueEls = [];
        this.colClueEls = [];
        this.livesEl = null;
        this.tool = "fill";
        this.solved = false;
        this.gameOver = false;
        this.hintBtn = null;
        // Zeitmessung: läuft, solange das Rätsel offen und das Fenster sichtbar ist
        this.elapsed = 0;
        this.runningSince = 0;
        this.timerEl = null;
        this.newRecord = false;
        this.giftedHint = false;
        // Zieh-Zustand
        this.dragging = false;
        this.dragValue = 1 /* Cell.Filled */;
        this.dragStart = -1;
        this.dragAxis = null;
        // ----- Eingabe -----
        // Hervorhebung von Zeile und Spalte unter der Maus
        this.hlRow = -1;
        this.hlCol = -1;
        this.visHooked = false;
        // Ein vorheriges Spiel sichert zuerst seine Zeit, bevor wir Fortschritt laden.
        activeGame?.leave();
        activeGame = this;
        this.cells = new Array(puzzle.width * puzzle.height).fill(0 /* Cell.Empty */);
        this.loadProgress();
        this.solved = this.isComplete();
        this.render();
    }
    get size() {
        return this.puzzle.width * this.puzzle.height;
    }
    get storageKey() {
        // Kurzer Fingerabdruck des Bilds: Ändert sich ein Rätsel, passt alter Spielstand nicht mehr und wird ignoriert.
        let h = 0;
        for (const ch of this.puzzle.def.rows.join(""))
            h = (h * 31 + (ch === "#" ? 1 : 2)) >>> 0;
        return "nonogram.progress." + this.puzzle.def.id + "." + h.toString(36);
    }
    loadProgress() {
        const raw = storage.get(this.storageKey);
        if (!raw)
            return;
        try {
            const s = JSON.parse(raw);
            if (typeof s.cells !== "string" || s.cells.length !== this.size)
                return;
            this.cells = Array.from(s.cells, (ch) => Number(ch) || 0 /* Cell.Empty */);
            this.errors = new Set((s.errors ?? []).filter((i) => i >= 0 && i < this.size));
            this.lives = Math.max(1, Math.min(MAX_LIVES, Number(s.lives) || MAX_LIVES));
            this.elapsed = Number(s.time) || 0;
        }
        catch {
            /* altes oder kaputtes Format – frisch beginnen */
        }
    }
    saveProgress() {
        const s = { cells: this.cells.join(""), errors: [...this.errors], lives: this.lives, time: this.currentTime() };
        storage.set(this.storageKey, JSON.stringify(s));
    }
    // ----- Aufbau -----
    render() {
        const { width, height, rowClues, colClues } = this.puzzle;
        this.root.innerHTML = "";
        // Kopfzeile
        const header = el("div", "game-header");
        const back = el("button", "btn", this.options.backLabel ?? "← Start");
        back.addEventListener("click", () => {
            this.leave();
            this.onBack();
        });
        const title = el("h2", "game-title", this.options.title ?? `${width}×${height}`);
        this.livesEl = el("div", "lives");
        this.livesEl.setAttribute("aria-label", "Leben");
        this.timerEl = el("span", "timer");
        header.append(back, title, this.timerEl, this.livesEl);
        // Werkzeuge
        const tools = el("div", "tools");
        const fillBtn = el("button", "btn tool", "■ Füllen");
        const crossBtn = el("button", "btn tool", "✕ Markieren");
        const resetBtn = el("button", "btn", "Neu starten");
        const hintBtn = el("button", "btn hint-btn");
        hintBtn.title = "Deckt ein Feld auf, das sich gerade logisch ergibt";
        hintBtn.addEventListener("click", () => this.useHint());
        this.hintBtn = hintBtn;
        const setTool = (t) => {
            this.tool = t;
            fillBtn.classList.toggle("active", t === "fill");
            crossBtn.classList.toggle("active", t === "cross");
        };
        fillBtn.addEventListener("click", () => setTool("fill"));
        crossBtn.addEventListener("click", () => setTool("cross"));
        resetBtn.addEventListener("click", () => this.reset());
        setTool(this.tool);
        const zoomOut = el("button", "btn zoom", "−");
        const zoomIn = el("button", "btn zoom", "+");
        zoomOut.title = "Verkleinern";
        zoomIn.title = "Vergrößern";
        const setZoom = (factor) => this.setZoom(factor);
        zoomOut.addEventListener("click", () => setZoom(zoom / 1.2));
        zoomIn.addEventListener("click", () => setZoom(zoom * 1.2));
        const zoomGroup = el("div", "zoom-group");
        zoomGroup.append(zoomOut, zoomIn);
        tools.append(fillBtn, crossBtn, hintBtn, resetBtn, zoomGroup);
        // Spielfeld: CSS-Grid mit (Breite + 1) Spalten und (Höhe + 1) Zeilen
        const board = el("div", "board");
        board.style.setProperty("--cols", String(width));
        board.style.setProperty("--rows", String(height));
        board.style.setProperty("--cell", this.cellSize() + "px");
        board.append(el("div", "corner"));
        this.colClueEls = [];
        for (let c = 0; c < width; c++) {
            const clue = el("div", "clue col-clue");
            for (const n of colClues[c].length ? colClues[c] : [0])
                clue.append(el("span", "", String(n)));
            if (c % 5 === 4 && c !== width - 1)
                clue.classList.add("sep-right");
            board.append(clue);
            this.colClueEls.push(clue);
        }
        this.rowClueEls = [];
        this.cellEls = [];
        for (let r = 0; r < height; r++) {
            const clue = el("div", "clue row-clue");
            for (const n of rowClues[r].length ? rowClues[r] : [0])
                clue.append(el("span", "", String(n)));
            if (r % 5 === 4 && r !== height - 1)
                clue.classList.add("sep-bottom");
            board.append(clue);
            this.rowClueEls.push(clue);
            for (let c = 0; c < width; c++) {
                const cell = el("div", "cell");
                cell.dataset.index = String(r * width + c);
                if (c % 5 === 4 && c !== width - 1)
                    cell.classList.add("sep-right");
                if (r % 5 === 4 && r !== height - 1)
                    cell.classList.add("sep-bottom");
                board.append(cell);
                this.cellEls.push(cell);
            }
        }
        this.attachInput(board);
        const hint = el("p", "hint", (matchMedia("(pointer: coarse)").matches
            ? "Tippen setzt je nach Knopf oben „Füllen“ oder „✕“. Ziehen bemalt mehrere Felder, mit zwei Fingern zoomen und verschieben. "
            : "Linke Maustaste füllt, rechte Maustaste markiert mit ✕. Ziehen bemalt mehrere Felder. ") +
            (kidsMode() ? "Fehler sind nicht schlimm, das Feld wird dann einfach richtig gezeigt. " : "Jeder Fehler kostet ein Leben. ") +
            "Fertige Reihen werden automatisch ausgekreuzt.");
        const status = el("div", "status");
        status.id = "status";
        this.root.append(header, tools, el("div", "board-wrap"), status, hint);
        this.root.querySelector(".board-wrap").append(board);
        // Leere Hinweise (0) und bereits fertige Linien gleich auskreuzen.
        this.autoCrossAll();
        for (let i = 0; i < this.size; i++)
            this.paintCell(i);
        this.updateClues();
        this.updateStatus();
        if (this.solved)
            this.colorize(false);
        if (this.timerEl)
            this.timerEl.textContent = "⏱ " + formatTime(this.elapsed);
        this.startTimer();
    }
    cellSize() {
        const { width, height } = this.puzzle;
        const maxClueCols = Math.max(...this.puzzle.rowClues.map((c) => c.length), 1);
        const maxClueRows = Math.max(...this.puzzle.colClues.map((c) => c.length), 1);
        // Platz für Hinweise grob mit 0,8 Zellen pro Zahl schätzen.
        const availW = Math.min(window.innerWidth - 32, 900);
        const availH = window.innerHeight - 220;
        const byW = availW / (width + maxClueCols * 0.8);
        const byH = availH / (height + maxClueRows * 0.8);
        const kids = kidsMode();
        const base = Math.max(kids ? 30 : 18, Math.min(kids ? 64 : 48, Math.min(byW, byH) * (kids ? 1.15 : 1)));
        return Math.round(base * zoom);
    }
    setHighlight(row, col) {
        if (row === this.hlRow && col === this.hlCol)
            return;
        const w = this.puzzle.width;
        const toggle = (r, c, on) => {
            if (r >= 0) {
                this.rowClueEls[r]?.classList.toggle("hl", on);
                for (let x = 0; x < w; x++)
                    this.cellEls[r * w + x].classList.toggle("hl", on);
            }
            if (c >= 0) {
                this.colClueEls[c]?.classList.toggle("hl", on);
                for (let y = 0; y < this.puzzle.height; y++)
                    this.cellEls[y * w + c].classList.toggle("hl", on);
            }
        };
        toggle(this.hlRow, this.hlCol, false);
        this.hlRow = row;
        this.hlCol = col;
        toggle(row, col, true);
    }
    attachInput(board) {
        // Nur mit Maus (auf dem Touchscreen gibt es kein „Darüberfahren“).
        board.addEventListener("pointermove", (e) => {
            if (e.pointerType !== "mouse" || this.solved)
                return;
            const index = this.indexFromEvent(e);
            if (index < 0)
                return this.setHighlight(-1, -1);
            this.setHighlight(Math.floor(index / this.puzzle.width), index % this.puzzle.width);
        });
        board.addEventListener("pointerleave", () => this.setHighlight(-1, -1));
        board.addEventListener("contextmenu", (e) => e.preventDefault());
        // Touch: zwei Finger = zoomen und verschieben, ein Finger = malen.
        // Der erste Fingerdruck wird kurz zurückgehalten, damit beim Zoomen kein Feld gesetzt wird.
        const touches = new Map();
        let pending;
        let pinch = null;
        const wrap = () => board.parentElement;
        const commitPending = () => {
            if (pending === undefined)
                return;
            clearTimeout(pending);
            pending = undefined;
            this.dragging = true;
            this.applyTo(this.dragStart);
        };
        const midAndDist = () => {
            const [a, b] = [...touches.values()];
            return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
        };
        const startPinch = () => {
            if (pending !== undefined) {
                clearTimeout(pending);
                pending = undefined;
            }
            if (this.dragging) {
                this.dragging = false;
                this.saveProgress();
            }
            const m = midAndDist();
            const r = board.getBoundingClientRect();
            pinch = { dist: m.dist, zoom, cell: this.cellSize(), cx: m.x, cy: m.y, boardX: m.x - r.left, boardY: m.y - r.top };
        };
        const movePinch = () => {
            if (!pinch)
                return;
            const m = midAndDist();
            this.setZoom(pinch.zoom * (m.dist / pinch.dist), false);
            // Der Punkt unter den Fingern soll unter den Fingern bleiben.
            const scale = this.cellSize() / pinch.cell;
            const r = board.getBoundingClientRect();
            const dx = r.left + pinch.boardX * scale - m.x;
            const dy = r.top + pinch.boardY * scale - m.y;
            wrap().scrollLeft += dx;
            window.scrollBy(0, dy);
        };
        // iOS: eigene Seiten-Zoom-Geste über dem Spielfeld unterdrücken
        board.addEventListener("gesturestart", (e) => e.preventDefault());
        board.addEventListener("pointerdown", (e) => {
            if (e.pointerType === "touch") {
                touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (touches.size === 2) {
                    e.preventDefault();
                    board.setPointerCapture(e.pointerId);
                    startPinch();
                    return;
                }
                if (touches.size > 2)
                    return;
            }
            const index = this.indexFromEvent(e);
            if (index < 0 || this.solved || this.gameOver)
                return;
            e.preventDefault();
            board.setPointerCapture(e.pointerId);
            const useCross = e.button === 2 || this.tool === "cross";
            this.dragValue = useCross ? 2 /* Cell.Cross */ : 1 /* Cell.Filled */;
            this.dragStart = index;
            this.dragAxis = null;
            if (e.pointerType === "touch") {
                pending = window.setTimeout(commitPending, 120);
                return;
            }
            this.dragging = true;
            this.applyTo(index);
        });
        board.addEventListener("pointermove", (e) => {
            if (touches.has(e.pointerId)) {
                touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (pinch)
                    return movePinch();
            }
            if (pending !== undefined) {
                const i = this.indexFromEvent(e);
                if (i >= 0 && i !== this.dragStart)
                    commitPending();
            }
            if (!this.dragging)
                return;
            const index = this.indexFromEvent(e);
            if (index < 0)
                return;
            const w = this.puzzle.width;
            const r0 = Math.floor(this.dragStart / w);
            const c0 = this.dragStart % w;
            let r = Math.floor(index / w);
            let c = index % w;
            if (this.dragAxis === null && index !== this.dragStart) {
                this.dragAxis = r === r0 ? "row" : c === c0 ? "col" : Math.abs(c - c0) >= Math.abs(r - r0) ? "row" : "col";
            }
            // Ziehen bleibt auf einer Linie, damit man nicht versehentlich daneben malt.
            if (this.dragAxis === "row")
                r = r0;
            if (this.dragAxis === "col")
                c = c0;
            this.applyTo(r * w + c);
        });
        const end = (e) => {
            if (touches.delete(e.pointerId) && pinch) {
                if (touches.size < 2) {
                    pinch = null;
                    storage.set("nonogram.zoom", String(zoom));
                }
                return;
            }
            if (pending !== undefined && e.type === "pointerup")
                commitPending();
            if (pending !== undefined) {
                clearTimeout(pending);
                pending = undefined;
            }
            if (!this.dragging)
                return;
            this.dragging = false;
            this.saveProgress();
        };
        board.addEventListener("pointerup", end);
        board.addEventListener("pointercancel", end);
    }
    indexFromEvent(e) {
        // Bei Pointer-Capture ist e.target immer das Board – daher über die Position suchen.
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const idx = hit?.dataset?.index;
        return idx === undefined ? -1 : Number(idx);
    }
    currentTime() {
        return this.elapsed + (this.runningSince ? performance.now() - this.runningSince : 0);
    }
    setZoom(factor, persist = true) {
        zoom = Math.max(0.5, Math.min(3, Math.round(factor * 100) / 100));
        if (persist)
            storage.set("nonogram.zoom", String(zoom));
        this.root.querySelector(".board")?.style.setProperty("--cell", this.cellSize() + "px");
    }
    /** Spielfeld wird verlassen: laufende Zeit sichern. */
    leave() {
        if (!this.runningSince)
            return;
        this.stopTimer();
        this.saveProgress();
    }
    /** Die Uhr läuft erst, sobald auf dem Spielfeld etwas gesetzt wurde. */
    startTimer() {
        if (this.solved || this.gameOver || this.runningSince)
            return;
        if (!this.cells.some((c) => c !== 0 /* Cell.Empty */))
            return;
        this.runningSince = performance.now();
        const board = this.root.querySelector(".board");
        const tick = () => {
            if (!board?.isConnected) {
                // Spielfeld verlassen: Zeit sichern und Uhr stoppen
                this.stopTimer();
                this.saveProgress();
                document.removeEventListener("visibilitychange", onVis);
                return;
            }
            if (this.timerEl)
                this.timerEl.textContent = "⏱ " + formatTime(this.currentTime());
            if (this.runningSince)
                setTimeout(tick, 500);
        };
        const onVis = () => {
            if (document.hidden)
                this.stopTimer();
            else if (board?.isConnected)
                this.startTimer();
        };
        if (!this.visHooked) {
            document.addEventListener("visibilitychange", onVis);
            this.visHooked = true;
        }
        tick();
    }
    stopTimer() {
        if (!this.runningSince)
            return;
        this.elapsed += performance.now() - this.runningSince;
        this.runningSince = 0;
        if (this.timerEl)
            this.timerEl.textContent = "⏱ " + formatTime(this.elapsed);
    }
    setCell(index, value) {
        this.cells[index] = value;
        this.paintCell(index);
    }
    updateHintButton() {
        if (this.hintBtn) {
            const n = hintBalance();
            this.hintBtn.textContent = `💡 Tipp (${n})`;
            this.hintBtn.disabled = n === 0 || this.solved || this.gameOver;
        }
    }
    /** Sucht ein Feld, das sich aus dem aktuellen Stand logisch ergibt – bevorzugt ein zu füllendes. */
    findHintCell() {
        const { width: w, height: h } = this.puzzle;
        const known = (i) => (this.cells[i] === 1 /* Cell.Filled */ ? 1 : this.cells[i] === 2 /* Cell.Cross */ ? 0 : -1);
        const fills = [];
        const crosses = [];
        const scan = (idx, clue) => {
            const res = solveLine(idx.map(known), clue);
            if (!res)
                return;
            res.forEach((v, j) => {
                if (v !== -1 && this.cells[idx[j]] === 0 /* Cell.Empty */)
                    (v === 1 ? fills : crosses).push(idx[j]);
            });
        };
        for (let r = 0; r < h; r++)
            scan(this.lineIndices("row", r), this.puzzle.rowClues[r]);
        for (let c = 0; c < w; c++)
            scan(this.lineIndices("col", c), this.puzzle.colClues[c]);
        let pool = fills.length ? fills : crosses;
        if (!pool.length)
            pool = this.cells.map((v, i) => (v === 0 /* Cell.Empty */ && this.puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
        return pool.length ? pool[Math.floor(Math.random() * pool.length)] : -1;
    }
    /** Löst ein Feld auf und zieht einen Tipp vom Guthaben ab. */
    useHint() {
        if (this.solved || this.gameOver || this.dragging || hintBalance() === 0)
            return;
        const index = this.findHintCell();
        if (index < 0)
            return;
        setHintBalance(hintBalance() - 1);
        this.setCell(index, this.puzzle.solution[index] ? 1 /* Cell.Filled */ : 2 /* Cell.Cross */);
        const cell = this.cellEls[index];
        cell.classList.remove("hinted");
        void cell.offsetWidth;
        cell.classList.add("hinted");
        this.afterChange(index);
        this.saveProgress();
        this.updateHintButton();
    }
    /** Ein Feld setzen. Jeder Zug wird sofort geprüft; ein Fehler kostet ein Leben. */
    applyTo(index) {
        if (!this.dragging || this.cells[index] !== 0 /* Cell.Empty */)
            return;
        const shouldBeFilled = this.puzzle.solution[index];
        const correct = (this.dragValue === 1 /* Cell.Filled */) === shouldBeFilled;
        // Bei einem Fehler wird das Feld richtig aufgedeckt und rot markiert.
        if (!correct) {
            this.errors.add(index);
        }
        this.setCell(index, shouldBeFilled ? 1 /* Cell.Filled */ : 2 /* Cell.Cross */);
        this.afterChange(index);
        if (!correct) {
            this.dragging = false; // nach einem Fehler nicht weitermalen
            this.loseLife(index);
        }
    }
    afterChange(index) {
        this.startTimer(); // erster Zug startet die Uhr
        const w = this.puzzle.width;
        this.autoCrossLine("row", Math.floor(index / w));
        this.autoCrossLine("col", index % w);
        this.updateClues(); // Auto-Kreuze betreffen auch andere Linien
        if (!this.solved && this.isComplete()) {
            this.solved = true;
            this.setHighlight(-1, -1);
            storage.set("nonogram.solved." + this.puzzle.def.id, "1");
            this.giftedHint = maybeGiftHint();
            this.stopTimer();
            this.newRecord = recordSolve(`${this.puzzle.width}×${this.puzzle.height}`, this.elapsed, this.errors.size);
            this.options.onSolved?.();
            // Restliche Felder auskreuzen, damit das Bild klar zu sehen ist.
            for (let i = 0; i < this.size; i++) {
                if (this.cells[i] === 0 /* Cell.Empty */)
                    this.setCell(i, 2 /* Cell.Cross */);
            }
            this.saveProgress();
            this.updateHintButton();
            this.updateStatus();
            this.colorize(true);
        }
    }
    /** Färbt das gelöste Bild ein, auf Wunsch als Welle von links oben nach rechts unten. */
    colorize(animated) {
        const board = this.root.querySelector(".board");
        if (!board)
            return;
        const colors = cellColors(this.puzzle.def);
        const w = this.puzzle.width;
        const step = Math.max(12, Math.round(700 / (w + this.puzzle.height)));
        this.cellEls.forEach((cell, i) => {
            cell.style.setProperty("--c", colors[i]);
            const d = animated ? (Math.floor(i / w) + (i % w)) * step : 0;
            cell.style.setProperty("--d", d + "ms");
        });
        board.classList.toggle("animate", animated);
        // erst im nächsten Frame umschalten, damit der Übergang sichtbar ist
        requestAnimationFrame(() => board.classList.add("colored"));
    }
    lineIndices(axis, n) {
        const { width, height } = this.puzzle;
        const result = [];
        if (axis === "row")
            for (let c = 0; c < width; c++)
                result.push(n * width + c);
        else
            for (let r = 0; r < height; r++)
                result.push(r * width + n);
        return result;
    }
    /** Sind alle Felder einer Linie gefüllt, die gefüllt sein müssen, werden die übrigen ausgekreuzt. */
    autoCrossLine(axis, n) {
        const idx = this.lineIndices(axis, n);
        const complete = idx.every((i) => !this.puzzle.solution[i] || this.cells[i] === 1 /* Cell.Filled */);
        if (!complete)
            return;
        for (const i of idx) {
            if (this.cells[i] === 0 /* Cell.Empty */)
                this.setCell(i, 2 /* Cell.Cross */);
        }
        if (axis === "row")
            this.rowClueEls[n]?.classList.add("done");
        else
            this.colClueEls[n]?.classList.add("done");
    }
    autoCrossAll() {
        for (let r = 0; r < this.puzzle.height; r++)
            this.autoCrossLine("row", r);
        for (let c = 0; c < this.puzzle.width; c++)
            this.autoCrossLine("col", c);
    }
    loseLife(index) {
        if (kidsMode()) {
            // Im Kindermodus kostet ein Fehler nichts – das Feld wird nur richtig aufgedeckt.
            const c = this.cellEls[index];
            c.classList.remove("shake");
            void c.offsetWidth;
            c.classList.add("shake");
            this.saveProgress();
            return;
        }
        this.lives--;
        this.updateLives(true);
        const cell = this.cellEls[index];
        cell.classList.remove("shake");
        void cell.offsetWidth; // Animation neu starten
        cell.classList.add("shake");
        if (this.lives <= 0) {
            this.gameOver = true;
            this.stopTimer();
            storage.remove(this.storageKey);
            this.updateStatus();
        }
        else {
            this.saveProgress();
        }
    }
    paintCell(index) {
        const e = this.cellEls[index];
        const v = this.cells[index];
        e.classList.toggle("filled", v === 1 /* Cell.Filled */);
        e.classList.toggle("cross", v === 2 /* Cell.Cross */);
        e.classList.toggle("error", this.errors.has(index));
    }
    // ----- Hinweise und Status -----
    updateCluesFor(index) {
        const w = this.puzzle.width;
        const r = Math.floor(index / w);
        const c = index % w;
        this.updateLineClue("row", r);
        this.updateLineClue("col", c);
    }
    /** Graut die ganze Linie aus, wenn sie fertig ist, sonst einzelne Zahlen, die vom Rand her sicher erkannt sind. */
    updateLineClue(axis, n) {
        const idx = this.lineIndices(axis, n);
        const clue = axis === "row" ? this.puzzle.rowClues[n] : this.puzzle.colClues[n];
        const elClue = axis === "row" ? this.rowClueEls[n] : this.colClueEls[n];
        const lineDone = idx.every((i) => !this.puzzle.solution[i] || this.cells[i] === 1 /* Cell.Filled */);
        elClue.classList.toggle("done", lineDone);
        const done = new Array(clue.length).fill(lineDone);
        if (!lineDone) {
            const values = idx.map((i) => this.cells[i]);
            for (const j of this.blocksFromEdge(values, clue))
                done[j] = true;
            const reversed = this.blocksFromEdge([...values].reverse(), [...clue].reverse());
            for (const j of reversed)
                done[clue.length - 1 - j] = true;
        }
        const spans = elClue.children;
        for (let j = 0; j < clue.length; j++)
            spans[j]?.classList.toggle("done", done[j]);
    }
    /**
     * Läuft vom Anfang der Linie, solange die Felder bearbeitet sind (gefüllt oder ✕),
     * und liefert die Nummern der Blöcke, die dabei vollständig erkannt wurden.
     */
    blocksFromEdge(values, clue) {
        const result = [];
        let j = 0;
        let i = 0;
        while (i < values.length && j < clue.length) {
            if (values[i] === 2 /* Cell.Cross */) {
                i++;
            }
            else if (values[i] === 1 /* Cell.Filled */) {
                let run = 0;
                while (i < values.length && values[i] === 1 /* Cell.Filled */) {
                    run++;
                    i++;
                }
                if (run !== clue[j])
                    break;
                result.push(j++);
            }
            else {
                break; // leeres Feld: ab hier ist vom Rand aus nichts mehr sicher
            }
        }
        return result;
    }
    updateClues() {
        for (let r = 0; r < this.puzzle.height; r++)
            this.updateCluesFor(r * this.puzzle.width);
        for (let c = 0; c < this.puzzle.width; c++)
            this.updateCluesFor(c);
    }
    isComplete() {
        return this.puzzle.solution.every((filled, i) => !filled || this.cells[i] === 1 /* Cell.Filled */);
    }
    updateLives(lost = false) {
        if (!this.livesEl)
            return;
        this.livesEl.innerHTML = "";
        if (kidsMode()) {
            this.livesEl.append(el("span", "kids-badge", "🧒 Kindermodus"));
            return;
        }
        for (let i = 0; i < MAX_LIVES; i++) {
            const heart = el("span", i < this.lives ? "heart" : "heart lost", i < this.lives ? "♥" : "♡");
            if (lost && i === this.lives)
                heart.classList.add("pop");
            this.livesEl.append(heart);
        }
    }
    updateStatus() {
        const status = this.root.querySelector("#status");
        const board = this.root.querySelector(".board");
        if (!status || !board)
            return;
        this.updateLives();
        this.updateHintButton();
        board.classList.toggle("solved", this.solved);
        board.classList.toggle("over", this.gameOver);
        status.innerHTML = "";
        status.className = "status";
        status.classList.toggle("lost", this.gameOver && !this.solved);
        if (this.solved) {
            status.append(el("span", "", this.options.solvedText ?? `${kidsMode() ? "🌟 Super gemacht!" : "🎉 Geschafft!"} Es ist: ${this.puzzle.def.name}`));
            status.append(el("span", "time-chip", `⏱ ${formatTime(this.elapsed)}${this.newRecord ? " · neue Bestzeit!" : ""}`));
            if (this.giftedHint)
                status.append(el("span", "gift", `🎁 +1 Tipp geschenkt (jetzt ${hintBalance()})`));
            if (this.options.nextLabel && this.options.onNext) {
                const next = el("button", "btn active", this.options.nextLabel);
                next.addEventListener("click", () => this.options.onNext());
                status.append(next);
            }
            if (this.options.backLabel) {
                const back = el("button", "btn" + (this.options.nextLabel ? "" : " active"), this.options.backLabel);
                back.addEventListener("click", () => this.onBack());
                status.append(back);
            }
        }
        else if (this.gameOver) {
            status.append(el("span", "", "💔 Keine Leben mehr. "));
            const again = el("button", "btn active", "Nochmal versuchen");
            again.addEventListener("click", () => this.reset());
            status.append(again);
        }
    }
    reset() {
        this.cells.fill(0 /* Cell.Empty */);
        this.errors.clear();
        this.lives = MAX_LIVES;
        this.solved = false;
        this.gameOver = false;
        this.elapsed = 0;
        this.runningSince = 0;
        this.root.querySelector(".board")?.classList.remove("colored", "animate");
        storage.remove(this.storageKey);
        this.autoCrossAll();
        for (let i = 0; i < this.size; i++)
            this.paintCell(i);
        this.updateClues();
        this.updateStatus();
        if (this.timerEl)
            this.timerEl.textContent = "⏱ 0:00";
        this.startTimer();
    }
}
const LEVELS = [
    { name: "Leicht", hint: "5×5 und 10×10", maxArea: 100 },
    { name: "Mittel", hint: "15×15", maxArea: 225 },
    { name: "Schwer", hint: "20×20 und 25×25", maxArea: Infinity },
];
function levelOf(def) {
    const area = def.rows.length * def.rows[0].length;
    return LEVELS.findIndex((l) => area <= l.maxArea);
}
function puzzlesOfLevel(level) {
    return PUZZLES.filter((p) => levelOf(p) === level);
}
function hasProgress(id) {
    try {
        const prefix = "nonogram.progress." + id + ".";
        for (let i = 0; i < window.localStorage.length; i++) {
            if (window.localStorage.key(i)?.startsWith(prefix))
                return true;
        }
    }
    catch {
        /* ohne Speicher gibt es keine angefangenen Rätsel */
    }
    return false;
}
function loadDaily() {
    try {
        const d = JSON.parse(storage.get("nonogram.daily") ?? "");
        if (d && Array.isArray(d.done))
            return d;
    }
    catch { }
    return { done: [] };
}
function hashString(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
function dailyDef(date) {
    const key = dayKey(date);
    const wd = date.getDay(); // 0 = Sonntag
    const area = (p) => p.rows.length * p.rows[0].length;
    const pool = wd === 1 || wd === 2 ? PUZZLES.filter((p) => area(p) === 100)
        : wd >= 3 && wd <= 5 ? PUZZLES.filter((p) => area(p) === 225)
            : PUZZLES.filter((p) => area(p) >= 400);
    const base = pool[hashString("nonogram-" + key) % pool.length];
    return { ...base, id: "daily-" + key };
}
function dailyStreak(st) {
    const done = new Set(st.done);
    const d = new Date();
    if (!done.has(dayKey(d)))
        d.setDate(d.getDate() - 1); // heute noch offen: Serie zählt bis gestern
    let n = 0;
    while (done.has(dayKey(d))) {
        n++;
        d.setDate(d.getDate() - 1);
    }
    return n;
}
function startDaily(root) {
    const today = new Date();
    const def = dailyDef(today);
    const baseId = def.id;
    const realId = PUZZLES.find((p) => p.rows === def.rows)?.id;
    new Game(buildPuzzle(def), root, () => showMenu(root), {
        backLabel: "← Start",
        title: `📅 Tagesrätsel ${today.getDate()}.${today.getMonth() + 1}. · ${def.rows[0].length}×${def.rows.length}`,
        onSolved: () => {
            const st = loadDaily();
            const key = baseId.slice(6);
            if (!st.done.includes(key))
                st.done.push(key);
            storage.set("nonogram.daily", JSON.stringify(st));
            if (realId)
                storage.set("nonogram.solved." + realId, "1"); // landet auch in der Sammlung
        },
    });
}
function startLevel(root, level) {
    const open = puzzlesOfLevel(level).filter((p) => !isSolved(p.id));
    if (open.length === 0) {
        showMenu(root, `Alle Rätsel der Stufe „${LEVELS[level].name}“ sind gelöst! 🎉`);
        return;
    }
    const started = open.filter((p) => hasProgress(p.id));
    const pool = started.length ? started : open;
    const def = pool[Math.floor(Math.random() * pool.length)];
    const remaining = open.length - 1;
    new Game(buildPuzzle(def), root, () => showMenu(root), {
        backLabel: "← Start",
        title: `${LEVELS[level].name} · ${def.rows[0].length}×${def.rows.length}`,
        nextLabel: remaining > 0 ? "Nächstes Rätsel" : undefined,
        onNext: () => startLevel(root, level),
    });
}
function showMenu(root, notice) {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    root.append(el("h1", "app-title", "Nonogram"));
    root.append(el("p", "subtitle", "Wähle eine Schwierigkeit. Du bekommst ein zufälliges Rätsel, das du noch nicht gelöst hast."));
    if (notice)
        root.append(el("p", "notice", notice));
    const kidsBtn = el("button", "btn kids-toggle" + (kidsMode() ? " active" : ""), kidsMode() ? "🧒 Kindermodus: an" : "🧒 Kindermodus: aus");
    kidsBtn.title = "Große Felder, keine Leben – Fehler werden nur gezeigt";
    kidsBtn.addEventListener("click", () => {
        storage.set("nonogram.kids", kidsMode() ? "0" : "1");
        showMenu(root);
    });
    root.append(kidsBtn);
    root.append(el("p", "hint-balance", `💡 Tipp-Guthaben: ${hintBalance()}. Nach gelösten Rätseln gibt es ab und zu einen Tipp geschenkt.`));
    {
        const today = new Date();
        const def = dailyDef(today);
        const dst = loadDaily();
        const doneToday = dst.done.includes(dayKey(today));
        const streak = dailyStreak(dst);
        const card = el("button", "daily-card" + (doneToday ? " done" : ""));
        card.append(el("div", "daily-title", `📅 Tagesrätsel · ${today.getDate()}.${today.getMonth() + 1}.`));
        card.append(el("div", "daily-info", doneToday
            ? "✓ Heute gelöst. Morgen gibt es ein neues."
            : `${def.rows[0].length}×${def.rows.length} · für alle gleich${hasProgress(def.id) ? " · angefangen" : ""}`));
        if (streak > 0)
            card.append(el("div", "daily-streak", `🔥 ${streak} ${streak === 1 ? "Tag" : "Tage"} in Folge`));
        if (doneToday)
            card.disabled = true;
        else
            card.addEventListener("click", () => startDaily(root));
        root.append(card);
    }
    const levels = el("div", "level-list");
    LEVELS.forEach((level, i) => {
        const all = puzzlesOfLevel(i);
        const solved = all.filter((p) => isSolved(p.id)).length;
        const btn = el("button", "level-card level-" + i);
        btn.append(el("div", "level-name", level.name));
        btn.append(el("div", "level-hint", level.hint));
        const bar = el("div", "level-bar");
        const fill = el("div", "level-fill");
        fill.style.width = `${all.length ? (solved / all.length) * 100 : 0}%`;
        bar.append(fill);
        btn.append(bar);
        btn.append(el("div", "level-count", solved === all.length ? "Alle gelöst" : `${solved} von ${all.length} gelöst`));
        btn.addEventListener("click", () => startLevel(root, i));
        levels.append(btn);
    });
    root.append(levels);
    root.append(el("h2", "section-title", "Großbilder"));
    root.append(el("p", "subtitle", "Ein großes Bild aus mehreren Blöcken. Löse Block für Block, bis das ganze Bild zu sehen ist."));
    const mlist = el("div", "puzzle-list");
    for (const m of MOSAICS) {
        const info = mosaicInfo(m);
        const done = info.blocks.filter((b) => isSolved(b.def.id)).length;
        const complete = done === info.blocks.length;
        const card = el("button", "puzzle-card" + (complete ? " solved" : ""));
        card.append(mosaicPreview(info));
        card.append(el("div", "puzzle-name", complete ? m.name : "???"));
        card.append(el("div", "puzzle-size", `${info.width}×${info.height} · ${done}/${info.blocks.length} Blöcke`));
        card.addEventListener("click", () => showMosaic(root, m));
        mlist.append(card);
    }
    root.append(mlist);
    root.append(el("h2", "section-title", "Eigene Bilder"));
    root.append(el("p", "subtitle", "Male eigene Rätsel, zum Beispiel für die Kinder. Was es zeigt, bleibt beim Spielen verborgen."));
    const clist = el("div", "puzzle-list");
    const newCard = el("button", "puzzle-card new-card");
    newCard.append(el("div", "plus", "＋"), el("div", "puzzle-name", "Neues Bild malen"));
    newCard.addEventListener("click", () => showEditor(root));
    clist.append(newCard);
    for (const pic of loadCustom()) {
        const solved = isSolved(pic.id);
        const card = el("div", "puzzle-card custom-card" + (solved ? " solved" : ""));
        const w = pic.rows[0].length;
        const h = pic.rows.length;
        card.append(solved ? colorPreview(pic) : preview(w, h, () => false));
        card.append(el("div", "puzzle-name", solved ? pic.name : "???"));
        card.append(el("div", "puzzle-size", `${w}×${h}`));
        const row = el("div", "card-actions");
        const play = el("button", "btn", solved ? "✓ Gelöst" : "Spielen");
        play.disabled = solved;
        play.addEventListener("click", () => new Game(buildPuzzle(pic), root, () => showMenu(root), { backLabel: "← Start", title: `Eigenes Bild · ${w}×${h}` }));
        const edit = el("button", "btn", "✏️");
        edit.title = "Bearbeiten";
        edit.addEventListener("click", () => showEditor(root, pic));
        const del = el("button", "btn", "🗑");
        del.title = "Löschen";
        del.addEventListener("click", () => {
            if (del.dataset.confirm) {
                saveCustom(loadCustom().filter((p) => p.id !== pic.id));
                showMenu(root);
            }
            else {
                del.dataset.confirm = "1";
                del.textContent = "Wirklich?";
            }
        });
        row.append(play, edit, del);
        card.append(row);
        clist.append(card);
    }
    root.append(clist);
    const bottom = el("div", "tools");
    const collection = el("button", "btn collection-btn", "🖼️ Sammlung ansehen");
    collection.addEventListener("click", () => showCollection(root));
    const statsBtn = el("button", "btn collection-btn", "📊 Statistik");
    statsBtn.addEventListener("click", () => showStats(root));
    bottom.append(collection, statsBtn);
    root.append(bottom);
}
/** Kleine Vorschau; on(i) entscheidet, ob Feld i dunkel ist. */
function preview(width, height, on, color) {
    const box = el("div", "preview");
    box.style.setProperty("--cols", String(width));
    box.style.aspectRatio = `${width} / ${height}`;
    for (let i = 0; i < width * height; i++) {
        const p = el("div", on(i) ? "p on" : "p");
        const c = color?.(i);
        if (c)
            p.style.background = c;
        box.append(p);
    }
    return box;
}
/** Bunte Vorschau eines gelösten Bilds, ohne Gitterlinien. */
function colorPreview(def) {
    const colors = cellColors(def);
    const pic = preview(def.rows[0].length, def.rows.length, () => false, (i) => colors[i]);
    pic.classList.add("plain");
    return pic;
}
// ---------- Statistik-Seite ----------
function showStats(root) {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const st = loadStats();
    const header = el("div", "game-header");
    const back = el("button", "btn", "← Start");
    back.addEventListener("click", () => showMenu(root));
    header.append(back, el("h2", "game-title", "Statistik"));
    root.append(header);
    const tiles = el("div", "stat-tiles");
    const tile = (value, label) => {
        const t = el("div", "stat-tile");
        t.append(el("div", "stat-value", value), el("div", "stat-label", label));
        tiles.append(t);
    };
    tile(String(st.solved), "Rätsel gelöst");
    tile(String(st.perfect), "davon ohne Fehler");
    tile(`${currentStreak(st)} 🔥`, "Tage in Folge");
    tile(String(st.bestStreak), "längste Serie");
    tile(formatTime(st.totalTime), "Spielzeit gesamt");
    tile(st.solved ? formatTime(st.totalTime / st.solved) : "–", "Ø pro Rätsel");
    root.append(tiles);
    // Bestzeiten je Größe
    root.append(el("h2", "section-title", "Bestzeiten"));
    const sizes = Object.keys(st.best).sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b));
    if (!sizes.length)
        root.append(el("p", "subtitle", "Noch keine. Löse ein Rätsel!"));
    else {
        const list = el("div", "best-list");
        for (const s of sizes) {
            const row = el("div", "best-row");
            row.append(el("span", "", s), el("strong", "", formatTime(st.best[s])));
            list.append(row);
        }
        root.append(list);
    }
    // Letzte 14 Tage als kleine Balken
    root.append(el("h2", "section-title", "Letzte 14 Tage"));
    const chart = el("div", "day-chart");
    const counts = [];
    for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        counts.push({ label: String(d.getDate()), n: st.days[dayKey(d)] ?? 0 });
    }
    const max = Math.max(1, ...counts.map((c) => c.n));
    for (const c of counts) {
        const col = el("div", "day-col");
        col.title = `${c.n} gelöst`;
        const bar = el("div", "day-bar" + (c.n ? "" : " zero"));
        bar.style.height = `${Math.max(4, (c.n / max) * 100)}%`;
        col.append(el("div", "day-n", c.n ? String(c.n) : ""), bar, el("div", "day-label", c.label));
        chart.append(col);
    }
    root.append(chart);
}
// ---------- Sammlung ----------
function showCollection(root) {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const header = el("div", "game-header");
    const back = el("button", "btn", "← Start");
    back.addEventListener("click", () => showMenu(root));
    const total = PUZZLES.length + MOSAICS.length;
    const solvedPuzzles = PUZZLES.filter((p) => isSolved(p.id));
    const solvedMosaics = MOSAICS.filter((m) => mosaicInfo(m).blocks.every((b) => isSolved(b.def.id)));
    header.append(back, el("h2", "game-title", `Sammlung · ${solvedPuzzles.length + solvedMosaics.length} von ${total}`));
    root.append(header);
    if (solvedPuzzles.length + solvedMosaics.length + loadCustom().filter((p) => isSolved(p.id)).length === 0) {
        root.append(el("p", "subtitle", "Noch leer. Jedes gelöste Rätsel landet hier als Bild."));
        return;
    }
    const addSection = (title, items) => {
        if (!items.length)
            return;
        root.append(el("h2", "section-title", title));
        const list = el("div", "collection");
        for (const item of items) {
            const card = el("div", "collection-card");
            card.append(colorPreview(item), el("div", "puzzle-name", item.name));
            list.append(card);
        }
        root.append(list);
    };
    LEVELS.forEach((level, i) => addSection(level.name, solvedPuzzles.filter((p) => levelOf(p) === i)));
    addSection("Eigene Bilder", loadCustom().filter((p) => isSolved(p.id)));
    addSection("Großbilder", solvedMosaics.map((m) => ({ id: m.id, name: m.name, rows: m.rows, colors: m.colors })));
}
function mosaicInfo(def) {
    const height = def.rows.length;
    const width = def.rows[0].length;
    const blocksX = width / def.block;
    const blocksY = height / def.block;
    const blocks = [];
    for (let row = 0; row < blocksY; row++) {
        for (let col = 0; col < blocksX; col++) {
            const rows = def.rows
                .slice(row * def.block, (row + 1) * def.block)
                .map((l) => l.slice(col * def.block, (col + 1) * def.block));
            blocks.push({ row, col, def: {
                    id: `${def.id}.${row}.${col}`,
                    name: `${def.name} ${row + 1}/${col + 1}`,
                    rows,
                    colors: def.colors,
                    colorTop: row * def.block,
                    colorHeight: height,
                },
            });
        }
    }
    const full = cellColors({ id: def.id, name: def.name, rows: def.rows, colors: def.colors });
    for (const b of blocks) {
        const c = [];
        for (let y = 0; y < def.block; y++) {
            for (let x = 0; x < def.block; x++)
                c.push(full[(b.row * def.block + y) * width + b.col * def.block + x]);
        }
        blockColors.set(b.def.id, c);
    }
    return { def, width, height, blocksX, blocksY, blocks };
}
/** Ist das Feld (x, y) des Großbilds dunkel und sein Block schon gelöst? */
function mosaicPixel(info, x, y) {
    const b = info.def.block;
    const block = info.blocks[Math.floor(y / b) * info.blocksX + Math.floor(x / b)];
    return isSolved(block.def.id) && info.def.rows[y][x] === "#";
}
function mosaicPreview(info) {
    const colors = cellColors({ id: info.def.id, name: info.def.name, rows: info.def.rows, colors: info.def.colors });
    const b = info.def.block;
    const solvedAt = (i) => {
        const x = i % info.width;
        const y = Math.floor(i / info.width);
        return isSolved(info.blocks[Math.floor(y / b) * info.blocksX + Math.floor(x / b)].def.id);
    };
    return preview(info.width, info.height, (i) => mosaicPixel(info, i % info.width, Math.floor(i / info.width)), (i) => (solvedAt(i) ? colors[i] : null));
}
function showMosaic(root, def) {
    const info = mosaicInfo(def);
    root.innerHTML = "";
    window.scrollTo(0, 0);
    const header = el("div", "game-header");
    const back = el("button", "btn", "← Start");
    back.addEventListener("click", () => showMenu(root));
    const done = info.blocks.filter((b) => isSolved(b.def.id)).length;
    const complete = done === info.blocks.length;
    header.append(back, el("h2", "game-title", `${info.width}×${info.height} · ${done} von ${info.blocks.length} Blöcken`));
    root.append(header);
    root.append(el("p", "subtitle", complete ? `🎉 Das ganze Bild ist fertig: ${def.name}!` : "Wähle einen Block. Gelöste Blöcke erscheinen hier im großen Bild."));
    // Übersicht: ein Feld pro Block, gelöste Blöcke zeigen ihr Bild.
    const overview = el("div", "mosaic");
    overview.style.setProperty("--bx", String(info.blocksX));
    overview.style.aspectRatio = `${info.width} / ${info.height}`;
    for (const block of info.blocks) {
        const solved = isSolved(block.def.id);
        const tile = el(solved ? "div" : "button", "mosaic-tile" + (solved ? " solved" : ""));
        tile.setAttribute("aria-label", `Block ${block.row + 1}/${block.col + 1}`);
        if (solved) {
            tile.append(colorPreview(block.def));
        }
        else {
            tile.append(el("span", "tile-label", String(block.row * info.blocksX + block.col + 1)));
        }
        if (!solved)
            tile.addEventListener("click", () => {
                const puzzle = buildPuzzle(block.def);
                const last = info.blocks.filter((b) => !isSolved(b.def.id)).length === 1;
                new Game(puzzle, root, () => showMosaic(root, def), {
                    backLabel: "← Übersicht",
                    title: `Block ${block.row * info.blocksX + block.col + 1} von ${info.blocks.length}`,
                    solvedText: last ? `🎉 Alle Blöcke gelöst! Das Bild ist: ${def.name}` : "🎉 Block geschafft!",
                });
            });
        overview.append(tile);
    }
    root.append(overview);
}
// ---------- Editor ----------
const EDITOR_SIZES = [5, 10, 15, 20, 25];
function showEditor(root, existing) {
    root.innerHTML = "";
    window.scrollTo(0, 0);
    let w = existing ? existing.rows[0].length : 10;
    let h = existing ? existing.rows.length : 10;
    let grid = existing ? existing.rows.join("").split("").map((c) => c === "#") : new Array(w * h).fill(false);
    let colors = existing ? [...existing.colors] : ["#42a5f5", "#1565c0", "#fffde7"];
    const header = el("div", "game-header");
    const back = el("button", "btn", "← Start");
    back.addEventListener("click", () => showMenu(root));
    header.append(back, el("h2", "game-title", existing ? "Bild bearbeiten" : "Eigenes Bild malen"));
    root.append(header);
    root.append(el("p", "subtitle", "Male dein Bild: klicken oder ziehen. Das Bild lässt sich speichern, sobald es eindeutig und ohne Raten lösbar ist und keine leere Zeile oder Spalte hat."));
    // Einstellungen
    const form = el("div", "editor-form");
    const nameInput = el("input", "text-input");
    nameInput.placeholder = "Name, z. B. Rennauto";
    nameInput.maxLength = 30;
    nameInput.value = existing?.name ?? "";
    const sizeSelect = (value) => {
        const sel = el("select", "text-input");
        for (const n of EDITOR_SIZES) {
            const o = el("option", "", String(n));
            o.value = String(n);
            if (n === value)
                o.selected = true;
            sel.append(o);
        }
        return sel;
    };
    const wSel = sizeSelect(w);
    const hSel = sizeSelect(h);
    const colorInputs = colors.map((c, i) => {
        const inp = el("input", "color-input");
        inp.type = "color";
        inp.value = c;
        inp.title = ["Farbe oben", "Farbe unten", "Hintergrund"][i];
        inp.addEventListener("input", () => {
            colors[i] = inp.value;
            drawPreview();
        });
        return inp;
    });
    const label = (text, ...items) => {
        const l = el("label", "field");
        l.append(el("span", "", text), ...items);
        return l;
    };
    const sizeBox = el("span", "size-box");
    sizeBox.append(wSel, el("span", "", "×"), hSel);
    const colorBox = el("span", "size-box");
    colorBox.append(...colorInputs);
    form.append(label("Name", nameInput), label("Größe", sizeBox), label("Farben (oben, unten, Hintergrund)", colorBox));
    root.append(form);
    const work = el("div", "editor-work");
    const boardWrap = el("div", "board-wrap");
    const board = el("div", "editor-grid");
    boardWrap.append(board);
    const side = el("div", "editor-side");
    const previewBox = el("div", "editor-preview");
    const check = el("div", "editor-check");
    side.append(el("div", "level-hint", "So sieht es gelöst aus:"), previewBox, check);
    work.append(boardWrap, side);
    root.append(work);
    const actions = el("div", "tools");
    const saveBtn = el("button", "btn active", "💾 Speichern");
    const clearBtn = el("button", "btn", "Leeren");
    const copyBtn = el("button", "btn", "Als Text kopieren");
    actions.append(saveBtn, clearBtn, copyBtn);
    root.append(actions);
    let cellEls = [];
    const rows = () => Array.from({ length: h }, (_, r) => grid.slice(r * w, (r + 1) * w).map((v) => (v ? "#" : ".")).join(""));
    const build = () => {
        board.innerHTML = "";
        board.style.setProperty("--cols", String(w));
        const size = Math.max(14, Math.min(32, Math.floor(Math.min(window.innerWidth - 40, 560) / w)));
        board.style.setProperty("--cell", size + "px");
        cellEls = [];
        for (let i = 0; i < w * h; i++) {
            const c = el("div", "cell");
            c.dataset.index = String(i);
            const x = i % w;
            const y = Math.floor(i / w);
            if (x % 5 === 4 && x !== w - 1)
                c.classList.add("sep-right");
            if (y % 5 === 4 && y !== h - 1)
                c.classList.add("sep-bottom");
            board.append(c);
            cellEls.push(c);
        }
        refresh();
    };
    const drawPreview = () => {
        previewBox.innerHTML = "";
        previewBox.append(colorPreview({ id: "editor", name: "", rows: rows(), colors }));
    };
    let valid = false;
    const refresh = () => {
        const { empty, unclear } = analyzePicture(rows());
        cellEls.forEach((c, i) => {
            c.classList.toggle("filled", grid[i]);
            c.classList.toggle("unclear", unclear.has(i));
        });
        check.innerHTML = "";
        const any = grid.some((v) => v);
        if (!any)
            check.append(el("p", "", "Noch leer."));
        if (empty.length)
            check.append(el("p", "bad", `Leer: ${empty.slice(0, 6).join(", ")}${empty.length > 6 ? " …" : ""}`));
        if (any && unclear.size) {
            check.append(el("p", "bad", `${unclear.size} Felder (orange) lassen sich nicht ohne Raten bestimmen. Ändere ein paar Felder in der Nähe.`));
        }
        valid = any && !empty.length && !unclear.size;
        if (valid)
            check.append(el("p", "good", "✓ Eindeutig und ohne Raten lösbar."));
        saveBtn.disabled = !valid || !nameInput.value.trim();
        drawPreview();
    };
    // Malen per Klick/Ziehen
    let painting = null;
    const indexAt = (e) => {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        return hit?.dataset?.index === undefined || !board.contains(hit) ? -1 : Number(hit.dataset.index);
    };
    board.addEventListener("pointerdown", (e) => {
        const i = indexAt(e);
        if (i < 0)
            return;
        e.preventDefault();
        board.setPointerCapture(e.pointerId);
        painting = !grid[i];
        grid[i] = painting;
        refresh();
    });
    board.addEventListener("pointermove", (e) => {
        if (painting === null)
            return;
        const i = indexAt(e);
        if (i < 0 || grid[i] === painting)
            return;
        grid[i] = painting;
        refresh();
    });
    const stop = () => (painting = null);
    board.addEventListener("pointerup", stop);
    board.addEventListener("pointercancel", stop);
    board.addEventListener("contextmenu", (e) => e.preventDefault());
    const resize = () => {
        const nw = Number(wSel.value);
        const nh = Number(hSel.value);
        const next = new Array(nw * nh).fill(false);
        for (let y = 0; y < Math.min(h, nh); y++)
            for (let x = 0; x < Math.min(w, nw); x++)
                next[y * nw + x] = grid[y * w + x];
        w = nw;
        h = nh;
        grid = next;
        build();
    };
    wSel.addEventListener("change", resize);
    hSel.addEventListener("change", resize);
    nameInput.addEventListener("input", () => (saveBtn.disabled = !valid || !nameInput.value.trim()));
    clearBtn.addEventListener("click", () => {
        grid = new Array(w * h).fill(false);
        refresh();
    });
    copyBtn.addEventListener("click", async () => {
        const name = nameInput.value.trim() || "Ohne Namen";
        const text = `${name}\n${rows().join("\n")}\n`;
        try {
            await navigator.clipboard.writeText(text);
            copyBtn.textContent = "✓ Kopiert";
        }
        catch {
            copyBtn.textContent = "Kopieren nicht möglich";
        }
        setTimeout(() => (copyBtn.textContent = "Als Text kopieren"), 1500);
    });
    saveBtn.addEventListener("click", () => {
        if (!valid)
            return;
        const list = loadCustom();
        const pic = {
            id: existing?.id ?? "eigen-" + Date.now().toString(36),
            name: nameInput.value.trim(),
            rows: rows(),
            colors,
        };
        const pos = list.findIndex((p) => p.id === pic.id);
        if (pos >= 0) {
            list[pos] = pic;
            // geändertes Bild muss neu gelöst werden
            storage.remove("nonogram.solved." + pic.id);
        }
        else {
            list.push(pic);
        }
        saveCustom(list);
        showMenu(root, `„${pic.name}“ wurde gespeichert.`);
    });
    build();
}
document.addEventListener("DOMContentLoaded", () => {
    showMenu(document.getElementById("app"));
});
