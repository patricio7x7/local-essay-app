# Local Essay

Offline writing app. Compose, drag-reorder, keep manual rewrite versions, notes, and references.

## Launch (macOS Terminal)

The app lives in iCloud Drive:

`/Users/pswizzle/Library/Mobile Documents/com~apple~CloudDocs/Apps -> Personal Builds/Local Essay App`

Quote the path. Spaces and `->` will break `cd` otherwise.

```
cd "/Users/pswizzle/Library/Mobile Documents/com~apple~CloudDocs/Apps -> Personal Builds/Local Essay App"
python3 start.py
```

If `start.py` is in a `local-essay` subfolder:

```
cd "/Users/pswizzle/Library/Mobile Documents/com~apple~CloudDocs/Apps -> Personal Builds/Local Essay App/local-essay"
python3 start.py
```

That opens http://127.0.0.1:8765/. Leave the window open. Stop with Ctrl+C.

If `python3` isn’t found:

```
brew install python
python3 start.py
```

Folios autosave next to the app (`data/folios/`) so they sync with this iCloud folder. If a file shows a cloud icon in Finder, open it once so macOS downloads it before you run.

## Folio vs Publish

JSON is the working folio. It keeps rewrite versions, notes, and references.

- Autosave writes `data/folios/<title>.folio.json`
- **Open** lists those files, or use **Open file…** to pick a `.folio.json` from anywhere
- **New** starts a blank folio
- **Save folio** downloads the JSON as a backup

**Publish** is a clean export of the current wording only: `.md`, `.txt`, `.rtf`, or `.html`. Notes and unused rewrite versions are not in Publish. To continue work later, open the folio JSON, not the published markdown.

## Appearance

Header: **Dark/Light**, font (Mono, Serif, Sans, Serif + mono), size S/M/L. Those stick in this browser.

The format bar over the draft sets the current paragraph to body, H1–H4, bullets, or numbered list. Rewrite versions still work on those blocks.

## Filenames

Autosave uses the full title, slug-cased: `Social is a Skill` becomes `social-is-a-skill.folio.json`. Renaming the title renames the file (the old short name is removed).

## Keyboard

- **Arrow Up / Down** move between sentences
- **Shift + Arrow Up / Down** extend the selection
- **Shift + click** select a range of sentences
- **Cmd + click** (Mac) toggle one sentence in the selection
- **Backspace / Delete** with a multi-selection removes those blocks
- **Cmd + A** once selects the current paragraph; again selects the whole essay

## Slash commands

Type `/` at the start of a sentence:

- `/p` or `/paragraph` → body text
- `/h1` `/h2` `/h3` `/h4` → headings
- `/bullet` → bulleted list
- `/number` → numbered list
- `/section` → new section (focuses name in Outline)

**Tab** expands a short prefix (`/p` → `/paragraph`). **Enter** applies the highlighted command. **↑/↓** move in the menu. **Esc** closes it.

All draft text stays full ink color; only the empty “Start writing…” placeholder is light.

## Paragraph vs sentence

- **Enter** adds another sentence in the same block (keeps H1/bullet/etc.).
- **Shift+Enter** starts a new paragraph and resets to **P**. Empty heading/list + Enter also drops back to **P**.
- Any plain click clears a multi-select highlight.

## Sections

In **Outline**, hover a section and click **Delete**. The last remaining section is cleared instead of removed. Backspace at the start of a block merges upward into the previous sentence/paragraph and keeps the cursor there.

## Look & marks

Header controls: fonts (Mono, Serif, Sans, Serif+mono, Rounded, Slab, Book), size, **page color** combos (Paper, Ink, Dusk, Forest, Sand, Rose), and light/dark.

Format bar **Mark** swatches highlight the selected sentence(s) in yellow/green/blue/pink (✕ clears).

Notes can attach to the whole essay, the current section, or the current paragraph (click a sentence first). Click a linked note to jump there.

## Alignment

Format bar **L / C / R / J** aligns the selected sentence (line) left, center, right, or justified. Multi-select applies to every selected line. In Rewrite, **Enter** adds a version (Shift+Enter for a newline in the box).
