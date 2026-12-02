import type { ChartSpec } from "../types";
import type { ChartOp } from "./donut";
import { getColor } from "../data/palettes";
import { scale, polylinePath, smoothPath, wrapSVG } from "./utils";

/** Helper: build dash attribute string */
function dashAttrStr(mode: string, lw: number): string {
    if (mode === "dashed") return ` stroke-dasharray="${lw * 4} ${lw * 2}"`;
    if (mode === "dotted") return ` stroke-dasharray="${lw} ${lw * 2}"`;
    if (mode === "dash-dot") return ` stroke-dasharray="${lw * 4} ${lw * 2} ${lw} ${lw * 2}"`;
    return "";
}

/**
 * Build an area chart (filled line).
 * Supports single-series and multi-series (#37).
 */
export function buildAreaChart(spec: ChartSpec): ChartOp[] {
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

    // Min/max across all series (or stacked sums)
    const stacked = spec.stackedArea ?? false;
    let maxVal: number, minVal: number;
    if (isMulti && stacked) {
        // For stacked: max is the cumulative sum per data point
        const stackedSums = data.map(dp => (dp.values ?? [dp.value]).reduce((s, v) => s + v, 0));
        maxVal = Math.max(...stackedSums);
        minVal = 0;
    } else if (isMulti) {
        const allVals = data.flatMap(dp => dp.values ?? [dp.value]);
        maxVal = Math.max(...allVals);
        minVal = Math.min(0, ...allVals);
    } else {
        maxVal = Math.max(...data.map(d => d.value));
        minVal = Math.min(0, ...data.map(d => d.value));
    }

    const baseFontSize = spec.fontSize ?? 12;
    const userFontWeight = spec.fontWeight ?? "600";
    const lineW = spec.lineWidth ?? 2.5;
    const strokeCol = spec.strokeColor || "";
    const strokeW = spec.strokeWidth ?? 0;
    const dashMode = spec.lineDash ?? "solid";
    const dashAttr = dashAttrStr(dashMode, lineW);
    const opacity = (spec.fillOpacity ?? 20) / 100;
    const baseline = chartY + chartH;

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

    // ─── Pre-compute cumulative stacks if stacked ────
    // cumulativeAtIndex[i] = array of cumulative Y values per data point at each series level
    const cumYs: number[][] = data.map(() => [0]); // baseline starts at 0
    if (isMulti && stacked) {
        for (let s = 0; s < seriesCount; s++) {
            data.forEach((dp, i) => {
                const prev = cumYs[i][s];
                cumYs[i].push(prev + (dp.values?.[s] ?? 0));
            });
        }
    }

    // ─── Render series (back to front for proper layering) ────
    for (let s = seriesCount - 1; s >= 0; s--) {
        const color = getColor(palette, s);
        const sName = seriesNames[s] || (seriesCount > 1 ? `S${s + 1}` : "");

        let points: Array<{x: number; y: number}>;
        let bottomPoints: Array<{x: number; y: number}> | null = null;

        if (isMulti && stacked) {
            // Stacked: top = cumulative sum up to series s+1
            points = data.map((dp, i) => ({
                x: chartX + (i / (data.length - 1)) * chartW,
                y: chartY + chartH - scale(cumYs[i][s + 1], minVal, maxVal, 0, chartH),
            }));
            // Bottom = cumulative sum up to series s (previous series' top)
            bottomPoints = data.map((dp, i) => ({
                x: chartX + (i / (data.length - 1)) * chartW,
                y: chartY + chartH - scale(cumYs[i][s], minVal, maxVal, 0, chartH),
            }));
        } else {
            points = data.map((dp, i) => ({
                x: chartX + (i / (data.length - 1)) * chartW,
                y: chartY + chartH - scale(
                    isMulti ? (dp.values?.[s] ?? 0) : dp.value,
                    minVal, maxVal, 0, chartH
                ),
            }));
        }

        // Line path — smooth or linear
        const linePath = spec.curveSmooth ? smoothPath(points) : polylinePath(points);

        // Area fill path
        let areaPath: string;
        if (isMulti && stacked && bottomPoints) {
            // Stacked: fill between top line and bottom line (reversed)
            const topPart = points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(" ");
            const bottomReversed = [...bottomPoints].reverse();
            const bottomPart = bottomReversed.map(p => `L ${p.x} ${p.y}`).join(" ");
            areaPath = `${topPart} ${bottomPart} Z`;
        } else if (spec.curveSmooth) {
            areaPath = linePath +
                ` L ${points[points.length - 1].x} ${baseline}` +
                ` L ${points[0].x} ${baseline} Z`;
        } else {
            areaPath = [
                `M ${points[0].x} ${baseline}`,
                ...points.map((p) => `L ${p.x} ${p.y}`),
                `L ${points[points.length - 1].x} ${baseline}`,
                "Z",
            ].join(" ");
        }

        // Outline
        let outlineEl = "";
        if (strokeW > 0 && strokeCol) {
            outlineEl = `<path d="${linePath}" fill="none" stroke="${strokeCol}" stroke-width="${lineW + strokeW * 2}" stroke-linecap="round" stroke-linejoin="round" />`;
        }

        // Gradient fill (#45)
        const useGradient = spec.areaGradient ?? false;
        const gradId = `grad-${s}`;
        let defsEl = "";
        let fillRef = `${color}`;
        let fillOpacityAttr = ` fill-opacity="${opacity}"`;

        if (useGradient) {
            defsEl = `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">` +
                `<stop offset="0%" stop-color="${color}" stop-opacity="${opacity}" />` +
                `<stop offset="100%" stop-color="${color}" stop-opacity="0" />` +
                `</linearGradient></defs>`;
            fillRef = `url(#${gradId})`;
            fillOpacityAttr = "";
        }

        const areaSvg = wrapSVG(
            width, height,
            defsEl +
            `<path d="${areaPath}" fill="${fillRef}"${fillOpacityAttr} />` +
            outlineEl +
            `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="${lineW}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`
        );
        ops.push({
            kind: "create_shape_svg",
            svg: areaSvg,
            x: 0, y: 0, width, height,
            name: sName ? `Area: ${sName}` : "Area",
            group: "Data",
        });
    }

    // Values + Labels (once)
    const primaryPoints = data.map((dp, i) => ({
        x: chartX + (i / (data.length - 1)) * chartW,
        y: chartY + chartH - scale(
            isMulti ? (dp.values?.[0] ?? 0) : dp.value,
            minVal, maxVal, 0, chartH
        ),
    }));

    primaryPoints.forEach((pt, i) => {
        if (showValues) {
            // Alternate above/below to reduce overlap
            const prevPt = i > 0 ? primaryPoints[i - 1] : null;
            const tooClose = prevPt && Math.abs(pt.x - prevPt.x) < 36 && Math.abs(pt.y - prevPt.y) < 20;
            const above = !tooClose || i % 2 === 0;
            ops.push({
                kind: "create_text",
                text: String(isMulti ? (data[i].values?.[0] ?? 0) : data[i].value),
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
        }
        if (showLabels) {
            const spacing = data.length > 1 ? chartW / (data.length - 1) : chartW;
            const labelW = Math.max(24, Math.min(48, spacing));
            ops.push({
                kind: "create_text",
                text: data[i].label,
                x: pt.x - labelW / 2,
                y: chartY + chartH + 6,
                width: labelW,
                height: 20,
                fontSize: Math.min(10, spacing > 30 ? 10 : 8),
                color: "#777777",
                align: "center",
                name: `Label: ${data[i].label}`,
                group: "Labels",
            });
        }
    });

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
