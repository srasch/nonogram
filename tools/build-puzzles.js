// Liest puzzles/einzel.txt und puzzles/grossbilder.txt, prüft jedes Rätsel bzw. jeden Block
// (keine leeren Zeilen/Spalten, eindeutig, ohne Raten lösbar) und schreibt src/puzzles.ts.
//   node tools/build-puzzles.js
"use strict";
const fs = require("fs");
const path = require("path");
const { lineSolve, emptyLines } = require("./nonotool.js");

const root = path.join(__dirname, "..");

function read(file) {
  const text = fs.readFileSync(path.join(root, file), "utf8").replace(/\r/g, "");
  const lines = text.split("\n").filter((l) => !l.startsWith("#") || /^[#.]+$/.test(l.trim()));
  return lines.join("\n").split(/\n=+\n/).map((b) => b.trim().split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length > 1);
}

function slug(name) {
  return name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

let errors = 0;
function check(label, rows) {
  const grid = rows.map((r) => [...r].map((ch) => (ch === "#" ? 1 : 0)));
  if (!grid.every((r) => r.length === grid[0].length)) { console.log("FEHLER", label, "ungleiche Zeilenlängen"); errors++; return; }
  const empty = emptyLines(grid);
  const { unknown } = lineSolve(grid);
  if (empty.length || unknown !== 0) {
    errors++;
    console.log("FEHLER", label, empty.length ? "leer: " + empty.join(", ") : "", unknown ? "nicht eindeutig ohne Raten (" + unknown + " Felder offen)" : "");
  }
}

// Farben: "Name = oben unten hintergrund"
const colors = {};
for (const line of fs.readFileSync(path.join(root, "puzzles/farben.txt"), "utf8").replace(/\r/g, "").split("\n")) {
  const m = line.match(/^([^#=][^=]*?)\s*=\s*(#[0-9a-fA-F]{6})\s+(#[0-9a-fA-F]{6})\s+(#[0-9a-fA-F]{6})\s*$/);
  if (m) colors[m[1]] = [m[2], m[3], m[4]];
}
const AUTO = [["#ef5350", "#c62828", "#fff3e0"], ["#42a5f5", "#1565c0", "#fffde7"], ["#66bb6a", "#2e7d32", "#fff8e1"], ["#ffa726", "#e65100", "#e3f2fd"], ["#ab47bc", "#6a1b9a", "#f1f8e9"]];
let autoCount = 0;
function colorsFor(name) {
  if (colors[name]) return colors[name];
  autoCount++;
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AUTO[h % AUTO.length];
}

const singles = read("puzzles/einzel.txt").map(([name, ...rows]) => {
  check(name, rows);
  const h = rows.length, w = rows[0].length;
  if (w % 5 || h % 5) { console.log("FEHLER", name, `${w}x${h}: Breite und Höhe müssen Vielfache von 5 sein`); errors++; }
  return { id: slug(name), name, rows, colors: colorsFor(name) };
});

const mosaics = read("puzzles/grossbilder.txt").map(([head, ...rows]) => {
  const [name, bs] = head.split("|").map((s) => s.trim());
  const block = Number(bs);
  const h = rows.length, w = rows[0].length;
  if (!block || block % 5 || h % block || w % block) { console.log("FEHLER", name, "Blockgröße muss ein Vielfaches von 5 sein und das Bild genau in Blöcke teilen"); errors++; }
  for (let r = 0; r < h; r += block) for (let c = 0; c < w; c += block) {
    check(`${name} Block ${r / block + 1}/${c / block + 1}`, rows.slice(r, r + block).map((l) => l.slice(c, c + block)));
  }
  return { id: slug(name), name, block, rows, colors: colorsFor(name) };
});

const ids = [...singles, ...mosaics].map((p) => p.id);
const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dup.length) { console.log("FEHLER doppelte Namen:", dup.join(", ")); errors++; }

if (errors) { console.log(`\n${errors} Problem(e) gefunden, src/puzzles.ts wurde NICHT geschrieben.`); process.exit(1); }

const fmt = (p, extra = "") =>
  `  {\n    id: ${JSON.stringify(p.id)},\n    name: ${JSON.stringify(p.name)},\n${extra}    colors: ${JSON.stringify(p.colors)},\n    rows: [\n${p.rows.map((r) => `      "${r}",`).join("\n")}\n    ],\n  },`;

const out = `// AUTOMATISCH ERZEUGT von tools/build-puzzles.js aus puzzles/*.txt – nicht von Hand ändern.
// Alle Rätsel und Blöcke sind geprüft: keine leeren Zeilen/Spalten, eindeutig und ohne Raten lösbar.

interface PuzzleDef {
  id: string;
  name: string;
  rows: string[];
  colors?: string[]; // [oben, unten, Hintergrund] für das gelöste, bunte Bild
  colorTop?: number; // nur für Großbild-Blöcke: Lage im ganzen Bild (für den Farbverlauf)
  colorHeight?: number;
}

interface MosaicDef {
  id: string;
  name: string;
  block: number; // Kantenlänge eines Blocks
  rows: string[]; // das ganze Bild
  colors: string[];
}

const PUZZLES: PuzzleDef[] = [
${singles.map((p) => fmt(p)).join("\n")}
];

const MOSAICS: MosaicDef[] = [
${mosaics.map((p) => fmt(p, `    block: ${p.block},\n`)).join("\n")}
];
`;
fs.writeFileSync(path.join(root, "src/puzzles.ts"), out);
if (autoCount) console.log(`Hinweis: ${autoCount} Bild(er) ohne Eintrag in puzzles/farben.txt, Farbe automatisch gewählt.`);
const unknown = Object.keys(colors).filter((n) => !singles.some((p) => p.name === n) && !mosaics.some((m) => m.name === n));
if (unknown.length) console.log("Hinweis: Farben für unbekannte Namen:", unknown.join(", "));
console.log(`ok: ${singles.length} Einzelrätsel, ${mosaics.length} Großbilder -> src/puzzles.ts`);
