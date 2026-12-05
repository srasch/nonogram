// Prüf- und Reparaturwerkzeug für Rätselbilder (Node, ohne Abhängigkeiten).
//   node tools/nonotool.js check <datei.txt> [blockgröße]
//   node tools/nonotool.js fix   <datei.txt> [blockgröße]   -> schreibt <datei>.fixed.txt
// Dateiformat: Blöcke getrennt durch eine Zeile "=", erste Zeile Name, dann Zeilen aus '#' und '.'.
// Geprüft wird: keine leere Zeile/Spalte, eindeutig und allein mit Zeilenlogik lösbar (kein Raten).
"use strict";
const fs = require("fs");

function clues(line) {
  const r = []; let c = 0;
  for (const x of line) { if (x) c++; else if (c) { r.push(c); c = 0; } }
  if (c) r.push(c);
  return r;
}

// DP-Zeilenlöser. line: Int8Array mit -1 (unbekannt), 0, 1. Gibt neue Zeile zurück oder null bei Widerspruch.
function solveLine(line, cl) {
  const n = line.length, k = cl.length;
  // F[i][j]: Zellen [0,i) passen zu den ersten j Blöcken (jeder Block inkl. folgender Lücke, außer am Ende)
  const F = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
  F[0][0] = 1;
  const fits = (s, L) => { if (s + L > n) return false; for (let t = s; t < s + L; t++) if (line[t] === 0) return false; return s + L === n || line[s + L] !== 1; };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) {
    if (!F[i][j]) continue;
    if (i < n && line[i] !== 1) F[i + 1][j] = 1;
    if (j < k && fits(i, cl[j])) { const e = i + cl[j]; F[e === n ? n : e + 1][j + 1] = 1; }
  }
  if (!F[n][k]) return null;
  // B[i][j]: Zellen [i,n) passen zu Blöcken j..k-1
  const B = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
  B[n][k] = 1;
  for (let i = n - 1; i >= 0; i--) for (let j = k; j >= 0; j--) {
    if (line[i] !== 1 && B[i + 1][j]) B[i][j] = 1;
    if (j < k && fits(i, cl[j])) { const e = i + cl[j]; if (e === n ? B[n][j + 1] : B[e + 1][j + 1]) B[i][j] = 1; }
  }
  const can0 = new Uint8Array(n), diff = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) for (let j = 0; j <= k; j++) {
    if (line[i] !== 1 && F[i][j] && B[i + 1][j]) can0[i] = 1;
    if (j < k && F[i][j] && fits(i, cl[j])) { const e = i + cl[j]; if (e === n ? B[n][j + 1] : B[e + 1][j + 1]) { diff[i]++; diff[e]--; if (e < n) can0[e] = 1; } }
  }
  const out = new Int8Array(n); let run = 0;
  for (let i = 0; i < n; i++) {
    run += diff[i]; const can1 = run > 0;
    if (!can0[i] && !can1) return null;
    out[i] = can1 && can0[i] ? -1 : can1 ? 1 : 0;
  }
  return out;
}

// Liefert Anzahl unbekannter Zellen nach reiner Zeilenlogik (0 = eindeutig, ohne Raten lösbar), -1 bei Widerspruch.
function lineSolve(grid) {
  const H = grid.length, W = grid[0].length;
  const rows = grid.map(clues), cols = [...Array(W)].map((_, c) => clues(grid.map((r) => r[c])));
  const g = [...Array(H)].map(() => new Int8Array(W).fill(-1));
  const dirtyR = new Uint8Array(H).fill(1), dirtyC = new Uint8Array(W).fill(1);
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < H; r++) if (dirtyR[r]) {
      dirtyR[r] = 0; const nl = solveLine(g[r], rows[r]); if (!nl) return { unknown: -1, g };
      for (let c = 0; c < W; c++) if (nl[c] !== g[r][c]) { g[r][c] = nl[c]; dirtyC[c] = 1; changed = true; }
    }
    for (let c = 0; c < W; c++) if (dirtyC[c]) {
      dirtyC[c] = 0; const col = Int8Array.from(g, (x) => x[c]); const nl = solveLine(col, cols[c]); if (!nl) return { unknown: -1, g };
      for (let r = 0; r < H; r++) if (nl[r] !== g[r][c]) { g[r][c] = nl[r]; dirtyR[r] = 1; changed = true; }
    }
  }
  let unknown = 0; for (const row of g) for (const v of row) if (v === -1) unknown++;
  return { unknown, g };
}

function emptyLines(grid) {
  const H = grid.length, W = grid[0].length, res = [];
  for (let r = 0; r < H; r++) if (!grid[r].some((x) => x)) res.push("Zeile " + (r + 1));
  for (let c = 0; c < W; c++) if (!grid.some((row) => row[c])) res.push("Spalte " + (c + 1));
  return res;
}

function sub(grid, r0, c0, h, w) { return grid.slice(r0, r0 + h).map((r) => r.slice(c0, c0 + w)); }

function blocksOf(grid, bs) {
  const out = [];
  for (let r = 0; r < grid.length; r += bs) for (let c = 0; c < grid[0].length; c += bs) out.push({ r, c, g: sub(grid, r, c, bs, bs) });
  return out;
}

function parse(file) {
  return fs.readFileSync(file, "utf8").replace(/\r/g, "").split(/\n=+\n?/).map((b) => b.trim().split("\n")).filter((b) => b.length > 1)
    .map((b) => ({ name: b[0], grid: b.slice(1).map((l) => [...l.trim()].map((ch) => (ch === "#" || ch === "~" ? 1 : 0))) }));
}
const toText = (p) => p.name + "\n" + p.grid.map((r) => r.map((x) => (x ? "#" : ".")).join("")).join("\n");

function report(grid) {
  const e = emptyLines(grid), u = lineSolve(grid).unknown;
  return { ok: e.length === 0 && u === 0, empty: e, unknown: u };
}

// Repariert ein (Teil-)Bild in-place durch möglichst wenige Einzel-Pixel-Änderungen.
function repair(grid, label) {
  const H = grid.length, W = grid[0].length; let flips = 0;
  // 1) leere Linien: ein Pixel ergänzen (bevorzugt neben vorhandenen Pixeln)
  for (let guard = 0; guard < 50; guard++) {
    const er = [...Array(H).keys()].filter((r) => !grid[r].some((x) => x));
    const ec = [...Array(W).keys()].filter((c) => !grid.some((row) => row[c]));
    if (!er.length && !ec.length) break;
    if (er.length && ec.length) { grid[er[0]][ec[0]] = 1; flips++; continue; }
    if (er.length) { const r = er[0]; const c = bestNeighbourCol(grid, r); grid[r][c] = 1; flips++; continue; }
    const c = ec[0]; const r = bestNeighbourRow(grid, c); grid[r][c] = 1; flips++;
  }
  // 2) Mehrdeutigkeit: gierig das Pixel umschalten, das die meisten Unbekannten auflöst
  let cur = lineSolve(grid);
  for (let guard = 0; cur.unknown !== 0 && guard < 40; guard++) {
    const cand = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (cur.g[r][c] === -1) cand.push([r, c]);
    let best = null;
    for (const [r, c] of cand) {
      grid[r][c] ^= 1;
      if (emptyLines(grid).length === 0) {
        const res = lineSolve(grid);
        // Einzelne, freistehende Pixel sehen unschön aus: solche Änderungen bestrafen.
        const penalty = isolated(grid, r, c) ? 3 : 0;
        if (res.unknown >= 0 && (!best || res.unknown + penalty < best.score)) best = { r, c, u: res.unknown, score: res.unknown + penalty, res };
      }
      grid[r][c] ^= 1;
      if (best && best.u === 0) break;
    }
    if (!best) break;
    grid[best.r][best.c] ^= 1; flips++; cur = best.res;
  }
  if (flips) console.log(`  ${label}: ${flips} Pixel geändert, ${cur.unknown === 0 ? "jetzt ok" : "NOCH OFFEN (" + cur.unknown + ")"}`);
  return cur.unknown === 0;
}
function isolated(grid, r, c) {
  // true, wenn Feld (r,c) gefüllt ist, aber kein Nachbar (auch diagonal) gefüllt ist,
  // oder wenn es leer ist und alle Nachbarn gefüllt sind (Loch).
  let n = 0, cnt = 0;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const v = grid[r + dr]?.[c + dc]; if (v === undefined) continue; cnt++; n += v;
  }
  return grid[r][c] ? n === 0 : n === cnt;
}
function bestNeighbourCol(grid, r) {
  const W = grid[0].length; let best = Math.floor(W / 2), score = -1;
  for (let c = 0; c < W; c++) { const s = (grid[r - 1]?.[c] || 0) + (grid[r + 1]?.[c] || 0); if (s > score) { score = s; best = c; } }
  return best;
}
function bestNeighbourRow(grid, c) {
  const H = grid.length; let best = Math.floor(H / 2), score = -1;
  for (let r = 0; r < H; r++) { const s = (grid[r][c - 1] || 0) + (grid[r][c + 1] || 0); if (s > score) { score = s; best = r; } }
  return best;
}

if (require.main === module) {
  const [, , cmd, file, bsArg] = process.argv;
  const bs = bsArg ? Number(bsArg) : 0;
  const puzzles = parse(file);
  let allOk = true;
  for (const p of puzzles) {
    const H = p.grid.length, W = p.grid[0].length;
    if (!p.grid.every((r) => r.length === W)) { console.log(p.name, "FEHLER: ungleiche Zeilenlängen"); allOk = false; continue; }
    const parts = bs ? blocksOf(p.grid, bs) : [{ r: 0, c: 0, g: p.grid }];
    if (cmd === "fix") {
      for (const part of parts) {
        repair(part.g, `${p.name} Block ${part.r / (bs || 1)},${part.c / (bs || 1)}`);
        for (let r = 0; r < part.g.length; r++) for (let c = 0; c < part.g[0].length; c++) p.grid[part.r + r][part.c + c] = part.g[r][c];
      }
    }
    for (const part of parts) {
      const rep = report(part.g);
      const label = bs ? `${p.name} [${part.r / bs},${part.c / bs}]` : p.name;
      console.log(`${rep.ok ? "ok " : "NEIN"} ${label} ${part.g[0].length}x${part.g.length}` + (rep.empty.length ? ` leer: ${rep.empty.join(", ")}` : "") + (rep.unknown ? ` unklar: ${rep.unknown}` : ""));
      if (!rep.ok) allOk = false;
    }
  }
  if (cmd === "fix") fs.writeFileSync(file.replace(/\.txt$/, "") + ".fixed.txt", puzzles.map(toText).join("\n=\n") + "\n");
  process.exitCode = allOk ? 0 : 1;
}
module.exports = { clues, solveLine, lineSolve, emptyLines, parse, repair };
