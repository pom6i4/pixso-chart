# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [1.0.0] - 2026-12-03

### Added
- Initial release of **Pixso Chart** with 7 native editable chart types: Donut/Pie, Bar (Single, Stacked, Grouped, Stacked+Grouped, Horizontal, Floating), Line (Smooth, Stepped, Dash), Area (Smooth, Stacked, Gradient Fill), Radar, Mixed, and Scatter
- Native Pixso QuickJS sandbox renderer (`src/plugin.ts`) creating editable Pixso rectangles, text layers, and SVG vector groups in painter's order with invisible `Bounds` enforcement
- Full **Smart Update in place** via `setPluginData("pixso-chart-spec")` and `pixso.on("selectionchange")`, preserving position, canvas resize refit, rotation, opacity, blend mode, effects, export settings, custom group name, hidden sub-groups, custom text edits, and layout-aware text offsets
- Native Pixso Inspector UI (`themeColors: true`, `--color-bg-popover` / `--color-bg-input` / `--color-border-input` / `--color-bg-brand-normal` tokens, luminance-based Light/Dark theme sync)
- Dynamic Pixso font catalog loader (`listAvailableFontsAsync`) with cached `loadFontAsync` and `Inter` (`Semi Bold` / `Regular`) safe fallback
- Data table with manual editing, multi-series controls (`+ Series` / `− Series`), random generator, CSV/TSV/JSON paste with preview table, and 8 built-in + custom `localStorage` palettes
- Dual Vite build pipeline (`dist/ui.html` singlefile + `dist/code.js` QuickJS IIFE) and `.zip` packager (`npm run pack` → `dist/pixso-chart-v1.0.0.zip`)
- Matte Clay 3D plugin assets (`assets/icon-128.png`, `assets/icon-400.png`, `assets/cover-16x9.png`) and verified live QA screenshots (`assets/screenshots/`)
