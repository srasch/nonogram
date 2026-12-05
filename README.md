# Nonogram

Ein kleines Nonogram-Spiel für den Browser (später auch fürs iPhone).

## Spielen

Auf der Startseite wählst du eine Schwierigkeit (Leicht = 5×5 und 10×10, Mittel = 15×15, Schwer = 20×20 und 25×25). Dann startet ein
zufälliges Rätsel, das du noch nicht gelöst hast (ein angefangenes zuerst). Gelöste Rätsel landen in der **Sammlung**.

`index.html` per Doppelklick im Browser öffnen. Kein Server und keine Installation nötig.

- Linke Maustaste füllt ein Feld, rechte Maustaste markiert es mit ✕.
- Gedrückt halten und ziehen bemalt eine ganze Reihe oder Spalte.
- Jeder Zug wird sofort geprüft. Ein Fehler (falsch gefüllt oder falsch markiert) kostet ein Leben,
  das Feld wird dann richtig aufgedeckt und rot umrandet. Man hat 3 Leben, bei 0 beginnt das Rätsel von vorne.
- Ist eine Reihe oder Spalte fertig gefüllt, werden die übrigen Felder automatisch ausgekreuzt.
- **💡 Tipp** deckt ein Feld auf, das sich gerade logisch ergibt. Man startet mit 3 Tipps. Nach jedem gelösten Rätsel
  gibt es mit 20 % Chance einen Tipp geschenkt, pro weiterem Rätsel ohne Geschenk 20 % mehr (spätestens nach 5 sicher).
- **Eigene Bilder:** Auf der Startseite „Neues Bild malen“. Der Editor prüft live, ob das Bild eindeutig und ohne Raten
  lösbar ist (unklare Felder orange) und keine leere Zeile/Spalte hat. Eigene Bilder werden im Browser gespeichert;
  „Als Text kopieren“ liefert das Format für `puzzles/einzel.txt`.
- Auf dem Touchscreen oben zwischen „Füllen“ und „Markieren“ umschalten.
- 150 Einzelrätsel (je 50 pro Stufe) von 5×5 bis 25×25 (Breite und Höhe immer Vielfache von 5), dazu 7 Großbilder aus mehreren Blöcken:
  Man löst Block für Block, und in der Übersicht entsteht nach und nach das ganze Bild.
- Mit den Knöpfen − und + lässt sich das Spielfeld verkleinern und vergrößern, auf dem Handy auch mit zwei Fingern (Pinch).
- **Als App aufs iPhone:** Seite in Safari öffnen (sie muss über http(s) erreichbar sein, z. B. GitHub Pages),
  Teilen → „Zum Home-Bildschirm“. Danach läuft das Spiel auch offline (`manifest.webmanifest`, `sw.js`, `icons/`).
  Nach einem Update holt sich die App die neuen Dateien im Hintergrund; sie sind ab dem nächsten Start aktiv.
- Der Fortschritt (inklusive Leben und Zeit) wird im Browser gespeichert.
- **📅 Tagesrätsel** (Startseite): jeden Tag ein festes Rätsel, für alle gleich (Mo/Di 10×10, Mi–Fr 15×15, Sa/So 20×20 oder 25×25).
  Eigene Serie „Tage in Folge“; gelöst landet das Bild auch in der Sammlung.
- **📊 Statistik** (Startseite): gelöste Rätsel, davon ohne Fehler, Tage in Folge, Spielzeit, Bestzeiten je Größe
  und die letzten 14 Tage. Die Uhr läuft oben im Rätsel und pausiert, wenn das Fenster im Hintergrund ist.

## Entwickeln

Der Code ist TypeScript in `src/`. Die übersetzten Dateien liegen in `js/` und werden mit eingecheckt,
damit das Spiel ohne Build läuft.

```
npm install -g typescript
tsc -p .          # einmal übersetzen
tsc -p . --watch  # bei jeder Änderung automatisch übersetzen
```

- `puzzles/einzel.txt`, `puzzles/grossbilder.txt` – die Rätselbilder (`#` = gefüllt, `.` = leer)
- `puzzles/farben.txt` – Farben für das bunte Bild nach dem Lösen (Verlauf oben/unten und Hintergrund)
- `tools/build-puzzles.js` – prüft alle Rätsel und erzeugt daraus `src/puzzles.ts`:
  `node tools/build-puzzles.js`. Jedes Rätsel und jeder Block eines Großbilds muss eindeutig und ohne Raten
  lösbar sein und darf keine komplett leere Zeile oder Spalte haben. Breite und Höhe müssen Vielfache von 5 sein
  (rechteckig ist erlaubt).
- `tools/nonotool.js fix <datei> [blockgröße]` – repariert ein Bild mit möglichst wenigen Pixeländerungen
- `src/game.ts` – Spiellogik, Darstellung, Rätselauswahl
- `style.css` – Aussehen (hell und dunkel)

## Plan

1. Spielbares Grundgerüst ✓
2. Löser (prüft Eindeutigkeit) und Editor für eigene Rätsel
3. Komfort: Rückgängig, Hinweise, Schwierigkeitsstufen, kinderfreundliche Ansicht
4. Als PWA installierbar machen, online stellen, aufs iPhone

## Bildquellen

Viele Motive sind aus den Symbolen von [Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache-Lizenz 2.0) abgeleitet: als Silhouette gerastert und von Hand ausgewählt.
