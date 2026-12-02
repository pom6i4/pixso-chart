// ─── Chart Types ───────────────────────────────────────────

export type ChartType = "bar" | "donut" | "line" | "area" | "radar" | "mixed" | "scatter";

export interface DataPoint {
    label: string;
    value: number;        // primary value (single-series)
    values?: number[];    // multi-series values (for stacked/grouped bar)
    color?: string;
}

export interface ChartSpec {
    type: ChartType;
    data: DataPoint[];
    palette: string[];
    width: number;
    height: number;
    title: string;
    showLabels: boolean;
    showValues: boolean;
    showLegend: boolean;
    showGrid: boolean;
    showCenterTotal: boolean;  // show center total text in donut chart
    showGridValues: boolean;   // show Y-axis value labels on grid
    showHorizontalGrid: boolean; // show horizontal grid lines
    showVerticalGrid: boolean;   // show vertical grid lines
    gridColor: string;        // grid line color (hex), default #888888
    gridLines: number;        // number of horizontal grid lines (2–20), default 5
    verticalGridLines: number; // number of vertical grid lines (2–20), default 5
    // Donut-specific
    donutThickness: number;   // 0–100, % of outer radius used for ring (100 = pie)
    segmentGap: number;       // degrees between segments
    segmentCornerRadius: number; // corner radius on segments (0–999)
    startAngle: number;       // degrees, starting position
    // Bar-specific
    barGap: number;           // gap between bars as % of chart width (0–100)
    barCornerRadius: number;  // bar corner radius in px (0–999)
    barWidthPercent: number;  // bar width as % of available slot (10–100)
    barMode: "single" | "stacked" | "grouped" | "stacked-grouped";  // bar chart sub-type
    floatingBar: boolean;                        // floating/range bar mode (#43)
    stackGroupSize: number;   // series per stacked group in stacked-grouped mode (default 2)
    seriesNames: string[];    // column headers for multi-series
    // Line/Area/Radar shared
    lineWidth: number;        // stroke width (1–128)
    pointSize: number;        // data point dot radius (0–128, 0=hidden)
    fillOpacity: number;      // area/radar fill opacity (0–100%)
    curveSmooth: boolean;     // smooth curves for line/area
    lineDash: "solid" | "dashed" | "dotted" | "dash-dot";  // line dash pattern (#44)
    stackedArea: boolean;  // stacked area mode (#38)
    areaGradient: boolean; // gradient fill for area (#45)
    steppedLine: "off" | "before" | "after" | "middle";  // stepped line mode (#36)
    gridLevels: number;       // radar grid rings (2–8)
    // Bar horizontal
    horizontalBar: boolean;   // horizontal bar mode (#35)
    // Stroke (all chart types)
    strokeColor: string;      // stroke/outline color (hex)
    strokeWidth: number;      // stroke/outline width (0–10, 0=no stroke)
    // Typography (all types)
    fontSize: number;         // base font size in px
    fontFamily: string;       // font family name
    fontWeight: string;       // font weight (400, 600, 700)
}

// ─── Messages (UI ↔ Plugin Sandbox) ────────────────────────

export interface GenerateMessage {
    kind: "generate";
    spec: ChartSpec;
}

export interface UpdateMessage {
    kind: "update";
    spec: ChartSpec;
    groupId: string;
}

export interface ResultMessage {
    kind: "result";
    success: boolean;
    elementCount: number;
    error?: string;
    groupId?: string;
}

export interface ChartSelectedMessage {
    kind: "chart-selected";
    spec: ChartSpec | null;
    groupId: string;
    x: number;
    y: number;
}

export interface ChartDeselectedMessage {
    kind: "chart-deselected";
}

export type PluginMessage = GenerateMessage | UpdateMessage;
export type UIMessage = ResultMessage | ChartSelectedMessage | ChartDeselectedMessage;

// ─── Palette ───────────────────────────────────────────────

export interface PaletteEntry {
    name: string;
    colors: string[];
}
