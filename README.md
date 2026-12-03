# Pixso Chart

> Create editable native charts directly on your Pixso canvas — Donut/Pie, Bar, Line, Area, Radar, Mixed, and Scatter — from manual data, random samples, or CSV/JSON paste.

<p align="center">
  <img src="assets/cover-16x9.png" alt="Pixso Chart Cover" width="760" />
</p>

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0-2563eb)](CHANGELOG.md)
[![Pixso](https://img.shields.io/badge/Pixso-Plugin%20API%201.0-1877ff)](manifest.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6)](tsconfig.json)
[![Bundle](https://img.shields.io/badge/zip%20bundle-29.5%20KB-16a34a)](package.json)

## Features

- **7 chart types** — Donut/Pie, Bar (Single, Stacked, Grouped, Stacked+Grouped, Horizontal, Floating), Line (Smooth, Stepped, Dashed), Area (Smooth, Stacked, Gradient Fill), Radar, Mixed (Bar + Line), and Scatter
- **100% native editable Pixso layers** — generates real Pixso rectangles, text nodes, and vector paths grouped cleanly in painter's order (`Bounds`, `Grid`, `Bars`/`Data`/`Segments`, `Center`, `Values`, `Labels`, `Legend`, `Title`)
- **Smart Update in place** — select any existing `Chart: ...` group on canvas to load its serialized spec automatically and update it in place while preserving position, rotation, opacity, blend mode, effects, export settings, custom group name, hidden sub-groups, custom text edits, and canvas resize refits
- **Native Pixso Inspector UI** — inherits Pixso's injected `--color-*` CSS variables (`themeColors: true`) with luminance-based Light/Dark theme sync (`#ffffff/#1877ff` Light, `#262626/#3b82f6` Dark)
- **Flexible data input** — inline data table, multi-series columns (`+ Series` / `− Series`), random sample generator, and CSV/TSV/JSON paste with preview table
- **Palettes & Typography** — 8 built-in palettes (Default, Pastel, Vivid, Ocean, Sunset, Monochrome, Corporate, Neon), custom color swatches with local presets, and live Pixso font catalog (`listAvailableFontsAsync`) with safe fallback
- **100% client-side** — zero external network requests, single self-contained ~29.5 KB `.zip` package

## Screenshots

| Donut (Dark Theme) | Grouped Bar (Dark Theme) |
|:---:|:---:|
| ![Donut Dark](assets/screenshots/01-donut-dark.png) | ![Grouped Bar Dark](assets/screenshots/02-bar-dark.png) |

| Smooth Line (Dark Theme) | Radar Chart (Dark Theme) |
|:---:|:---:|
| ![Smooth Line Dark](assets/screenshots/03-line-dark.png) | ![Radar Dark](assets/screenshots/04-radar-dark.png) |

| Smooth Gradient Area (Light Theme) |
|:---:|
| ![Smooth Area Light](assets/screenshots/05-area-light.png) |

## Installation

### Build & Pack Plugin Archive

```bash
git clone https://github.com/pom6i4/pixso-chart.git
cd pixso-chart
npm install
npm run typecheck
npm run pack
```

This produces a self-contained Pixso plugin archive at `dist/pixso-chart-v1.0.0.zip` containing:

- `manifest.json`
- `code.js` (QuickJS sandbox IIFE)
- `ui.html` (single-file inlined UI bundle)

### Upload to Pixso Plugin Center / Local Development

1. **Pixso Enterprise Plugin Center**: upload `dist/pixso-chart-v1.0.0.zip` along with `assets/icon-128.png` (`128 × 128`) and `assets/cover-16x9.png` (`1280 × 720`).
2. **Pixso Desktop / Dev Plugin**: import `dist/manifest.json` via **Plugins → Development → Import plugin from manifest**.

## Quick Start

1. Open **Pixso Chart** from the Plugins menu
2. Choose a chart type (`Donut`, `Bar`, `Line`, `Area`, `Radar`, `Mixed`, `Scatter`)
3. Edit values directly in the table, click **Random**, or paste CSV/TSV/JSON via **Paste CSV**
4. Customize shape, display toggles, palette, stroke, grid, and typography in the collapsible inspector sections
5. Set dimensions (`W × H`) and click **Create Chart**

### Smart Update in Place

1. Select any `Chart: ...` group on canvas — Pixso Chart automatically loads its settings and switches the CTA to **Update Chart**
2. Edit data or styling and click **Update Chart**
3. Click empty canvas to deselect and switch back to **Create Chart**

## Data Import Formats

| Format | Example |
|---|---|
| **CSV (2 columns)** | `Alpha, 34` (comma, tab, or semicolon separated) |
| **CSV (multi-series)** | `Label, Q1, Q2, Q3` (auto-detects multi-series) |
| **JSON** | `[{"label":"A","value":10},{"label":"B","value":20}]` |
| **Direct table paste** | Paste spreadsheet cells directly into the data table |

## Output Layer Structure

```text
Chart: Revenue by Quarter
├── Title
├── Legend
├── Labels
├── Values
├── Bars / Data / Segments
├── Grid
└── Bounds
```

## Architecture & Docs

- [Architecture Overview](doc/architecture.md)
- [Status & Roadmap](STATUS.md)
- [Changelog](CHANGELOG.md)

## Tech Stack

- TypeScript 5.8 (strict mode)
- Vite 6 + `vite-plugin-singlefile` (dual build: single-file `ui.html` + QuickJS IIFE `code.js`)
- Pixso Plugin API `1.0.0`

## Author

**Roman Kuligin** — [GitHub](https://github.com/pom6i4)

## License

[MIT](LICENSE)
