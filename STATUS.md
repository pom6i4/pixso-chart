# Status — Pixso Chart

## Current Version

- **Version**: `1.0.0`
- **Status**: Active — Ready for Pixso Plugin Center submission
- **Typecheck**: Passing (`tsc --noEmit`, 0 errors)
- **Package**: `dist/pixso-chart-v1.0.0.zip` (~29.5 KB self-contained)
- **Live QA**: Verified in Pixso Dark & Light themes across Donut, Smart Update, Grouped Bar, Smooth Gradient Area, and Radar

## Completed Milestones

- Complete port of all 7 chart types (`Donut/Pie`, `Bar`, `Line`, `Area`, `Radar`, `Mixed`, `Scatter`) to Pixso Plugin API
- Native Pixso Inspector UI with `themeColors: true` Light & Dark support
- Smart Update in place via `pixso-chart-spec` pluginData + `selectionchange` listener
- Dual Vite build (`ui.html` + `code.js`) and `.zip` packaging (`npm run pack`)
- Matte Clay 3D icon (`128×128`, `400×400`), cover (`1280×720`), and 4 live QA screenshots

## Roadmap / Backlog

- Upload `dist/pixso-chart-v1.0.0.zip` to Pixso Plugin Center upon release approval
- Optional live preview thumbnail inside plugin panel
- Number formatting options (currency, percentage, compact suffixes)
