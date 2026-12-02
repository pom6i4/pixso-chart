# Architecture — Pixso Chart

## Runtime Model

Pixso Chart runs inside Pixso's standard dual-context plugin architecture (`api: "1.0.0"`):

1. **UI iframe (`ui.html` + `src/main.ts` + `src/ui.css`)** — bundled into a single self-contained `dist/ui.html` via `vite-plugin-singlefile`. Renders the native Pixso inspector UI (`themeColors: true`), handles manual/CSV/JSON data input and palette presets, and communicates via `parent.postMessage({ pluginMessage }, "*")`.
2. **QuickJS Sandbox (`src/plugin.ts` + `src/charts/*` + `src/data/*`)** — bundled into a single non-minified ES2020 IIFE `dist/code.js` (`BUILD_TARGET=plugin`). Receives `ChartSpec`, builds pure `ChartOp[]` geometry operations, and executes them against the Pixso Plugin API.

## Rendering Pipeline & Painter's Order

All 7 chart generators (`donut.ts`, `bar.ts`, `line.ts`, `area.ts`, `radar.ts`, `mixed.ts`, `scatter.ts`) emit platform-agnostic `ChartOp[]` primitives:

- `create_shape_svg` → `pixso.createNodeFromSvg(svg)` with transparent wrapper fills and `clipsContent = false`
- `create_rect` → `pixso.createRectangle()` with uniform or per-corner radii (`topLeftRadius`, etc.) and optional center stroke
- `create_text` → `pixso.createText()` with cached `pixso.loadFontAsync()` (`Inter` / `Roboto` / `Arial` fallback) and `textAlignHorizontal` + `textAutoResize`

Nodes are grouped in **Pixso painter's order** (index `0` = bottom, last = top):

`Bounds` → `Grid` → `Data` / `Bars` / `Segments` → `Center` → `Values` → `Labels` → `Legend` → `Title`

wrapped inside a top-level group named `Chart: <title>`.

## Theme Synchronization

`pixso.showUI(__html__, { width: 368, height: 740, themeColors: true })` injects Pixso's `--color-*` CSS variables into the iframe. `src/ui.css` binds directly to `--color-bg-popover`, `--color-bg-input`, `--color-bg-hover`, `--color-border-input`, `--color-text-primary`, `--color-text-secondary`, and `--color-bg-brand-normal`, while `syncPixsoTheme()` computes luminance from `--color-bg-popover` / `--color-bg-canvas` and sets `data-theme="dark" | "light"`.

## Smart Update Lifecycle

1. Created chart groups persist their serialized `ChartSpec` via `group.setPluginData("pixso-chart-spec", JSON.stringify(spec))`.
2. `pixso.on("selectionchange")` (and initial `ui-ready`) inspects the active selection; if a chart group is selected, its spec is sent to the UI (`chart-selected`) and the CTA switches to **Update Chart**.
3. On `update`, `plugin.ts` snapshots transform/visual metadata (position, >2% canvas resize refit, rotation, numeric opacity, blendMode, effects, custom group name, exportSettings, hidden sub-groups, and recursive `TEXT` overrides), rebuilds the chart, and restores text `(dx, dy)` positions only when layout-affecting parameters remain unchanged.
