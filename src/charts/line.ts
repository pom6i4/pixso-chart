import type { ChartSpec } from "../types";
import type { ChartOp } from "./donut";
import { getColor } from "../data/palettes";
import { scale, polylinePath, smoothPath, steppedPath, wrapSVG } from "./utils";

/** Helper: build dash attribute string */
function dashAttrStr(mode: string, lw: number): string {
    if (mode === "dashed") return ` stroke-dasharray="${lw * 4} ${lw * 2}"`;
    if (mode === "dotted") return ` stroke-dasharray="${lw} ${lw * 2}"`;
    if (mode === "dash-dot") return ` stroke-dasharray="${lw * 4} ${lw * 2} ${lw} ${lw * 2}"`;
    return "";
}

/**
 * Build a line chart as Penpot operations.
 * Supports single-series (dp.value) and multi-series (dp.values).
 */
export function buildLineChart(spec: ChartSpec): ChartOp[] {
    const ops: ChartOp[] = [];
    const { data, palette, width, height, title, showLabels, showValues, showGrid } = spec;
    if (data.length < 2) return ops;

    // Detect multi-series
    const isMulti = data.some(dp => dp.values && dp.values.length > 1);
    const seriesCount = isMulti ? Math.max(...data.map(dp => dp.values?.length ?? 1)) : 1;
    const seriesNames = spec.seriesNames ?? [];

    const padding = (!showLabels && !showValues && !title) ? 8 : 24;
    const titleHeight = title ? 40 : 0;
    const labelHeight = showLabels ? 28 : 0;
    const legendHeight = (spec.showLegend && isMulti && seriesCount > 1) ? 28 : 0;
    const showGridValues = spec.showGridValues !== false;
    const axisWidth = showGridValues ? 40 : 4;

    const chartX = padding + axisWidth;
    const chartY = titleHeight + padding;
    const chartW = width - padding * 2 - axisWidth;
    const chartH = height - titleHeight - padding * 2 - labelHeight - legendHeight;

    // Min/max across all series
    let maxVal: number, minVal: number;
    if (isMulti) {
        const allVals = data.flatMap(dp => dp.values ?? [dp.value]);
        maxVal = Math.max(...allVals);
        minVal = Math.min(0, ...allVals);
    } else {
        maxVal = Math.max(...data.map(d => d.value));
        minVal = Math.min(0, ...data.map(d => d.value));
    }

    const baseFontSize = spec.fontSize ?? 12;
    const userFontWeight = spec.fontWeight ?? "600";
    const strokeCol = spec.strokeColor || "";
    const strokeW = spec.strokeWidth ?? 0;
    const lineW = spec.lineWidth ?? 2.5;
    const dashMode = spec.lineDash ?? "solid";
    const dashAttr = dashAttrStr(dashMode, lineW);
    const stepped = spec.steppedLine ?? "off";

    // Title
    if (title) {
        ops.push({
            kind: "create_text",
            text: title,
            x: padding,
            y: 8,
            width: width - padding * 2,
            height: 32,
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
                    ops.push({
                        kind: "create_text",
                        text: String(val),
                        x: padding, y: y - 7,
                        width: axisWidth - 6, height: 14,
                        fontSize: 10, color: "#999999",
                        align: "right",
                        name: `Y-axis: ${val}`,
                        group: "Grid",
                    });
                }
                if (i > 0) {
                    ops.push({
                        kind: "create_rect",
                        x: chartX, y,
                        width: chartW, height: 1,
                        fill: gridColor,
                        name: `HGrid ${i}`,
                        group: "Grid",
                    });
                }
            }
        }
        if (showV) {
            for (let i = 0; i <= vLines; i++) {
                const x = chartX + (i / vLines) * chartW;
                if (i > 0 && i < vLines) {
                    ops.push({
                        kind: "create_rect",
                        x, y: chartY,
                        width: 1, height: chartH,
                        fill: gridColor,
                        name: `VGrid ${i}`,
                        group: "Grid",
                    });
                }
            }
        }
    }

    // Always draw baselines at zero (bottom + left of chart)
    ops.push({ kind: "create_rect", x: chartX, y: chartY + chartH, width: chartW, height: 1, fill: spec.gridColor || "#888888", name: "Baseline H", group: "Grid" });
    ops.push({ kind: "create_rect", x: chartX, y: chartY, width: 1, height: chartH, fill: spec.gridColor || "#888888", name: "Baseline V", group: "Grid" });

    // ─── Render series ────────────────────────────
    for (let s = 0; s < seriesCount; s++) {
        const color = getColor(palette, s);
        const sName = seriesNames[s] || (seriesCount > 1 ? `S${s + 1}` : "");

        // Points for this series
        const points = data.map((dp, i) => ({
            x: chartX + (i / (data.length - 1)) * chartW,
            y: chartY + chartH - scale(
                isMulti ? (dp.values?.[s] ?? 0) : dp.value,
                minVal, maxVal, 0, chartH
            ),
        }));

        // Path — stepped, smooth, or linear
        let pathD: string;
        if (stepped !== "off") {
            pathD = steppedPath(points, stepped);
        } else {
            pathD = spec.curveSmooth ? smoothPath(points) : polylinePath(points);
        }

        // Outline
        let outlineEl = "";
        if (strokeW > 0 && strokeCol) {
            outlineEl = `<path d="${pathD}" fill="none" stroke="${strokeCol}" stroke-width="${lineW + strokeW * 2}" stroke-linecap="round" stroke-linejoin="round" />`;
        }

        const lineSvg = wrapSVG(
            width, height,
            outlineEl +
            `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="${lineW}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`
        );
        ops.push({
            kind: "create_shape_svg",
            svg: lineSvg,
            x: 0, y: 0, width, height,
            name: sName ? `Line: ${sName}` : "Line",
            group: "Data",
        });

        // Data point dots
        const dotR = spec.pointSize ?? 4;
        if (dotR > 0) {
            points.forEach((pt, i) => {
                const dotSvg = wrapSVG(
                    dotR * 3, dotR * 3,
                    `<circle cx="${dotR * 1.5}" cy="${dotR * 1.5}" r="${dotR}" fill="${color}" stroke="white" stroke-width="2" />`
                );
                ops.push({
                    kind: "create_shape_svg",
                    svg: dotSvg,
                    x: pt.x - dotR * 1.5,
                    y: pt.y - dotR * 1.5,
                    width: dotR * 3,
                    height: dotR * 3,
                    name: `Point: ${data[i].label}${sName ? ` / ${sName}` : ""}`,
                    group: "Data",
                });
            });
        }

        // Values (only for first series in multi to avoid clutter)
        if (showValues && s === 0) {
            points.forEach((pt, i) => {
                // Alternate above/below to reduce overlap
                const prevPt = i > 0 ? points[i - 1] : null;
                const tooClose = prevPt && Math.abs(pt.x - prevPt.x) < 36 && Math.abs(pt.y - prevPt.y) < 20;
                const above = !tooClose || i % 2 === 0;
                ops.push({
                    kind: "create_text",
                    text: String(isMulti ? (data[i].values?.[s] ?? 0) : data[i].value),
                    x: pt.x - 18,
                    y: above ? pt.y - 20 : pt.y + 10,
                    width: 36,
                    height: 14,
                    fontSize: 10,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    align: "center",
                    name: `Value: ${data[i].label}`,
                    group: "Values",
                });
            });
        }
    }

    // Labels (once, not per series)
    if (showLabels) {
        const spacing = data.length > 1 ? chartW / (data.length - 1) : chartW;
        const labelW = Math.max(24, Math.min(48, spacing));
        data.forEach((dp, i) => {
            const x = chartX + (i / (data.length - 1)) * chartW;
            ops.push({
                kind: "create_text",
                text: dp.label,
                x: x - labelW / 2,
                y: chartY + chartH + 6,
                width: labelW,
                height: 20,
                fontSize: Math.min(10, spacing > 30 ? 10 : 8),
                color: "#777777",
                align: "center",
                name: `Label: ${dp.label}`,
                group: "Labels",
            });
        });
    }

    // ─── Legend ────────────────────────────
    if (spec.showLegend && isMulti && seriesCount > 1) {
        const legendY = height - padding - legendHeight + 4;
        const legendItemW = 80;
        for (let s = 0; s < seriesCount; s++) {
            const lx = chartX + s * legendItemW;
            const color = getColor(palette, s);
            ops.push({
                kind: "create_rect",
                x: lx, y: legendY + 4, width: 10, height: 10,
                fill: color, cornerRadius: 2,
                name: `Legend dot: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
            ops.push({
                kind: "create_text",
                text: seriesNames[s] || `S${s + 1}`,
                x: lx + 14, y: legendY + 2,
                width: legendItemW - 18, height: 16,
                fontSize: 10, color: "#666666",
                name: `Legend: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
        }
    }

    return ops;
}
