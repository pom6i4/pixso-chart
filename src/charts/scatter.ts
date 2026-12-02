import type { ChartSpec } from "../types";
import type { ChartOp } from "./donut";
import { getColor } from "../data/palettes";
import { scale, wrapSVG } from "./utils";

/**
 * Build a scatter chart (#41).
 * Each data point is a dot at (x-position, y-value).
 * Multi-series: dp.values = [v1, v2, ...] → multiple dot series.
 */
export function buildScatterChart(spec: ChartSpec): ChartOp[] {
    const ops: ChartOp[] = [];
    const { data, palette, width, height, title, showLabels, showValues, showGrid } = spec;
    if (data.length === 0) return ops;

    const isMulti = data.some(dp => dp.values && dp.values.length > 1);
    const seriesCount = isMulti ? Math.max(...data.map(dp => dp.values?.length ?? 1)) : 1;
    const seriesNames = spec.seriesNames ?? [];

    const padding = (!showLabels && !showValues && !title) ? 8 : 24;
    const titleHeight = title ? 40 : 0;
    const labelHeight = showLabels ? 28 : 0;
    const legendHeight = seriesCount > 1 ? 28 : 0;
    const showGridValues = spec.showGridValues !== false;
    const axisWidth = showGridValues ? 40 : 4;

    const chartX = padding + axisWidth;
    const chartY = titleHeight + padding;
    const chartW = width - padding * 2 - axisWidth;
    const chartH = height - titleHeight - padding * 2 - labelHeight - legendHeight;

    // Compute Y range across all series
    const allVals = isMulti
        ? data.flatMap(dp => dp.values ?? [dp.value])
        : data.map(dp => dp.value);
    const maxVal = Math.max(...allVals);
    const minVal = Math.min(0, ...allVals);

    const baseFontSize = spec.fontSize ?? 12;
    const userFontWeight = spec.fontWeight ?? "600";
    const dotR = spec.pointSize ?? 5;

    // Title
    if (title) {
        ops.push({
            kind: "create_text",
            text: title,
            x: padding, y: 8,
            width: width - padding * 2, height: 32,
            fontSize: baseFontSize + 6,
            fontWeight: userFontWeight,
            color: "#333333",
            name: "Title",
            group: "Title",
        });
    }

    // Grid
    if (showGrid) {
        const gridColor = spec.gridColor || "#888888";
        const showGridValues = spec.showGridValues ?? true;
        const showH = spec.showHorizontalGrid ?? true;
        const showV = spec.showVerticalGrid ?? false;
        const hLines = spec.gridLines ?? 5;
        const vLines = spec.verticalGridLines ?? 5;
        if (showH) {
            for (let i = 0; i <= hLines; i++) {
                const y = chartY + chartH - (i / hLines) * chartH;
                const val = Math.round(minVal + ((maxVal - minVal) * i) / hLines);
                if (showGridValues) {
                    ops.push({ kind: "create_text", text: String(val), x: padding, y: y - 7, width: axisWidth - 6, height: 14, fontSize: 10, color: "#999999", align: "right" as const, name: `Y-axis: ${val}`, group: "Grid" });
                }
                if (i > 0) {
                    ops.push({ kind: "create_rect", x: chartX, y, width: chartW, height: 1, fill: gridColor, name: `HGrid ${i}`, group: "Grid" });
                }
            }
        }
        if (showV) {
            for (let i = 1; i < vLines; i++) {
                const x = chartX + (i / vLines) * chartW;
                ops.push({ kind: "create_rect", x, y: chartY, width: 1, height: chartH, fill: gridColor, name: `VGrid ${i}`, group: "Grid" });
            }
        }
    }

    // Always draw baselines at zero (bottom + left of chart)
    ops.push({ kind: "create_rect", x: chartX, y: chartY + chartH, width: chartW, height: 1, fill: spec.gridColor || "#888888", name: "Baseline H", group: "Grid" });
    ops.push({ kind: "create_rect", x: chartX, y: chartY, width: 1, height: chartH, fill: spec.gridColor || "#888888", name: "Baseline V", group: "Grid" });

    // ─── Dots ────────────────────────────
    for (let s = 0; s < seriesCount; s++) {
        const color = getColor(palette, s);
        const sName = seriesNames[s] || (seriesCount > 1 ? `S${s + 1}` : "");

        data.forEach((dp, i) => {
            const val = isMulti ? (dp.values?.[s] ?? 0) : dp.value;
            const x = chartX + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
            const y = chartY + chartH - scale(val, minVal, maxVal, 0, chartH);

            // Dot
            const dotSvg = wrapSVG(
                dotR * 3, dotR * 3,
                `<circle cx="${dotR * 1.5}" cy="${dotR * 1.5}" r="${dotR}" fill="${color}" stroke="white" stroke-width="2" opacity="0.85" />`
            );
            ops.push({
                kind: "create_shape_svg",
                svg: dotSvg,
                x: x - dotR * 1.5,
                y: y - dotR * 1.5,
                width: dotR * 3,
                height: dotR * 3,
                name: `Point: ${dp.label}${sName ? ` / ${sName}` : ""}`,
                group: "Data",
            });

            // Value label (first series only for readability)
            if (showValues && s === 0) {
                const prevX = i > 0 ? chartX + ((i - 1) / (data.length - 1)) * chartW : null;
                const tooClose = prevX !== null && Math.abs(x - prevX) < 36;
                const above = !tooClose || i % 2 === 0;
                ops.push({
                    kind: "create_text",
                    text: String(val),
                    x: x - 18,
                    y: above ? y - 20 : y + 12,
                    width: 36, height: 14,
                    fontSize: 10,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    align: "center" as const,
                    name: `Value: ${dp.label}`,
                    group: "Values",
                });
            }
        });
    }

    // ─── X-axis labels ────────────────────────
    if (showLabels) {
        const spacing = data.length > 1 ? chartW / (data.length - 1) : chartW;
        const labelW = Math.max(24, Math.min(48, spacing));
        data.forEach((dp, i) => {
            const x = chartX + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
            ops.push({
                kind: "create_text",
                text: dp.label,
                x: x - labelW / 2,
                y: chartY + chartH + 6,
                width: labelW, height: 20,
                fontSize: Math.min(10, spacing > 30 ? 10 : 8),
                color: "#777777",
                align: "center" as const,
                name: `Label: ${dp.label}`,
                group: "Labels",
            });
        });
    }

    // ─── Legend ────────────────────────────
    if (isMulti && seriesCount > 1) {
        const legendY = height - padding - legendHeight + 4;
        const legendItemW = 80;
        for (let s = 0; s < seriesCount; s++) {
            const lx = chartX + s * legendItemW;
            const color = getColor(palette, s);
            const dotSvg = wrapSVG(
                12, 12,
                `<circle cx="6" cy="6" r="5" fill="${color}" />`
            );
            ops.push({
                kind: "create_shape_svg",
                svg: dotSvg,
                x: lx, y: legendY + 2,
                width: 12, height: 12,
                name: `Legend dot: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
            ops.push({
                kind: "create_text",
                text: seriesNames[s] || `S${s + 1}`,
                x: lx + 16, y: legendY + 2,
                width: legendItemW - 20, height: 16,
                fontSize: 10, color: "#666666",
                name: `Legend: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
        }
    }

    return ops;
}
