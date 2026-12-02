import type { ChartSpec } from "../types";
import type { ChartOp } from "./donut";
import { getColor } from "../data/palettes";
import { scale } from "./utils";

/**
 * Build a vertical bar chart as Penpot operations.
 * Supports three modes: single, stacked, grouped.
 */
export function buildBarChart(spec: ChartSpec): ChartOp[] {
    const ops: ChartOp[] = [];
    const { data, palette, width, height, title, showLabels, showValues, showGrid } = spec;
    if (data.length === 0) return ops;

    const barMode = spec.barMode ?? "single";
    const seriesCount = (barMode !== "single" && data[0]?.values) ? data[0].values.length : 1;

    const padding = (!showLabels && !showValues && !title) ? 8 : 24;
    const titleHeight = title ? 40 : 0;
    const labelHeight = showLabels ? 28 : 0;
    const legendHeight = (spec.showLegend && barMode !== "single" && seriesCount > 1) ? 28 : 0;
    const showGridValues = spec.showGridValues !== false;
    const axisWidth = showGridValues ? 40 : 4;

    const chartX = padding + axisWidth;
    const chartY = titleHeight + padding;
    const chartW = width - padding * 2 - axisWidth;
    const chartH = height - titleHeight - padding * 2 - labelHeight - legendHeight;

    // Calculate max/min value based on mode
    let maxVal: number;
    let minVal: number;
    if (barMode === "stacked" && seriesCount > 1) {
        maxVal = Math.max(...data.map((d) => d.values ? d.values.reduce((s, v) => s + v, 0) : d.value));
        minVal = 0;
    } else if (barMode === "grouped" && seriesCount > 1) {
        maxVal = Math.max(...data.flatMap((d) => d.values ?? [d.value]));
        minVal = Math.min(0, ...data.flatMap((d) => d.values ?? [d.value]));
    } else {
        maxVal = Math.max(...data.map((d) => d.value));
        minVal = Math.min(0, ...data.map((d) => d.value));
    }

    // Bar gap as percentage of chart width
    const gapPercent = spec.barGap ?? 0;
    const totalGapWidth = chartW * (gapPercent / 100);
    const gapPerSlot = data.length > 1 ? totalGapWidth / (data.length + 1) : totalGapWidth / 2;
    const slotWidth = data.length > 1
        ? (chartW - totalGapWidth) / data.length
        : chartW - totalGapWidth;

    // Bar width as percentage of slot width
    const barWidthPct = spec.barWidthPercent ?? 80;
    const fullBarWidth = Math.max(1, slotWidth * (barWidthPct / 100));
    const barInsetX = (slotWidth - fullBarWidth) / 2;

    const baseFontSize = spec.fontSize ?? 12;
    const userFontWeight = spec.fontWeight ?? "600";
    const strokeCol = spec.strokeColor || "";
    const strokeW = spec.strokeWidth ?? 0;
    const seriesNames = spec.seriesNames ?? [];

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

    // Grid lines (including negative axis)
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
                    ops.push({ kind: "create_text", text: String(val), x: padding, y: y - 7, width: axisWidth - 6, height: 14, fontSize: 10, color: "#999999", align: "right", name: `Y-axis: ${val}`, group: "Grid" });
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
        // Zero baseline when there are negative values
        if (minVal < 0) {
            const zeroY = chartY + chartH - scale(0, minVal, maxVal, 0, chartH);
            ops.push({
                kind: "create_rect",
                x: chartX, y: zeroY,
                width: chartW, height: 1.5,
                fill: "#AAAAAA",
                name: "Zero baseline",
                group: "Grid",
            });
        }
    }

    // Always draw baselines at zero (bottom + left of chart)
    {
        const baseY = chartY + chartH;
        ops.push({ kind: "create_rect", x: chartX, y: baseY, width: chartW, height: 1, fill: spec.gridColor || "#888888", name: "Baseline H", group: "Grid" });
        ops.push({ kind: "create_rect", x: chartX, y: chartY, width: 1, height: chartH, fill: spec.gridColor || "#888888", name: "Baseline V", group: "Grid" });
    }

    // ─── Render bars based on mode ─────────────────────────────

    if (spec.floatingBar && data[0]?.values?.length === 2) {
        // FLOATING: each bar spans from values[0] (low) to values[1] (high)
        const allVals = data.flatMap(dp => dp.values ?? [dp.value]);
        const fMax = Math.max(...allVals);
        const fMin = Math.min(0, ...allVals);

        data.forEach((dp, i) => {
            const [low, high] = dp.values ?? [0, dp.value];
            const color = dp.color || getColor(palette, i);
            const barX = chartX + gapPerSlot + i * (slotWidth + gapPerSlot) + barInsetX;
            const topY = chartY + chartH - scale(high, fMin, fMax, 0, chartH);
            const botY = chartY + chartH - scale(low, fMin, fMax, 0, chartH);
            const barH = Math.max(1, botY - topY);

            const barCornerPct = spec.barCornerRadius ?? 5;
            const maxBarCorner = Math.min(fullBarWidth, barH) / 2;
            const barCorner = Math.round(maxBarCorner * (barCornerPct / 100));

            ops.push({
                kind: "create_rect",
                x: barX,
                y: topY,
                width: fullBarWidth,
                height: barH,
                fill: color,
                cornerRadius: barCorner,
                strokeColor: strokeW > 0 ? strokeCol : undefined,
                strokeWidth: strokeW > 0 ? strokeW : undefined,
                name: `Bar: ${dp.label}`,
                group: "Bars",
            });

            if (showValues) {
                ops.push({
                    kind: "create_text",
                    text: `${high}`,
                    x: barX,
                    y: topY - 16,
                    width: fullBarWidth,
                    height: 14,
                    fontSize: 10,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    align: "center",
                    name: `High: ${dp.label}`,
                    group: "Values",
                });
                ops.push({
                    kind: "create_text",
                    text: `${low}`,
                    x: barX,
                    y: botY + 2,
                    width: fullBarWidth,
                    height: 14,
                    fontSize: 10,
                    fontWeight: userFontWeight,
                    color: "#999999",
                    align: "center",
                    name: `Low: ${dp.label}`,
                    group: "Values",
                });
            }

            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: barX - 4,
                    y: chartY + chartH + 6,
                    width: fullBarWidth + 8,
                    height: 20,
                    fontSize: 10,
                    color: "#777777",
                    align: "center",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });

    } else if (barMode === "stacked" && seriesCount > 1) {
        // STACKED: multiple series stacked within each category
        data.forEach((dp, catIdx) => {
            const values = dp.values ?? [dp.value];
            const totalVal = values.reduce((s, v) => s + v, 0);
            const barX = chartX + gapPerSlot + catIdx * (slotWidth + gapPerSlot) + barInsetX;

            let cumY = chartY + chartH; // start from baseline

            values.forEach((val, serIdx) => {
                const segH = scale(val, 0, maxVal, 0, chartH);
                const segY = cumY - segH;
                const color = getColor(palette, serIdx);

                // Per-corner radius: bottom segment → bottom corners, top → top corners, middle → flat
                const isBottom = serIdx === 0;
                const isTop = serIdx === values.length - 1;
                const barCornerPct = spec.barCornerRadius ?? 5;
                const maxBarCorner = Math.min(fullBarWidth, segH) / 2;
                const r = Math.round(maxBarCorner * (barCornerPct / 100));

                const rectOp: any = {
                    kind: "create_rect",
                    x: barX,
                    y: segY,
                    width: fullBarWidth,
                    height: segH,
                    fill: color,
                    cornerRadius: 0, // default flat
                    strokeColor: strokeW > 0 ? strokeCol : undefined,
                    strokeWidth: strokeW > 0 ? strokeW : undefined,
                    name: `Bar: ${dp.label} / ${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                    group: "Bars",
                };

                if (r > 0) {
                    if (isTop) {
                        rectOp.borderRadiusTopLeft = r;
                        rectOp.borderRadiusTopRight = r;
                        rectOp.borderRadiusBottomLeft = 0;
                        rectOp.borderRadiusBottomRight = 0;
                    }
                    if (isBottom) {
                        rectOp.borderRadiusBottomLeft = r;
                        rectOp.borderRadiusBottomRight = r;
                        if (!isTop) {
                            rectOp.borderRadiusTopLeft = 0;
                            rectOp.borderRadiusTopRight = 0;
                        }
                    }
                }

                ops.push(rectOp);

                cumY = segY;
            });

            // Total value on top
            if (showValues) {
                const totalH = scale(totalVal, 0, maxVal, 0, chartH);
                ops.push({
                    kind: "create_text",
                    text: String(totalVal),
                    x: barX,
                    y: chartY + chartH - totalH - 18,
                    width: fullBarWidth,
                    height: 16,
                    fontSize: 11,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    align: "center",
                    name: `Value: ${dp.label}`,
                    group: "Values",
                });
            }

            // Bottom label
            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: barX - 4,
                    y: chartY + chartH + 6,
                    width: fullBarWidth + 8,
                    height: 20,
                    fontSize: 10,
                    color: "#777777",
                    align: "center",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });

    } else if (barMode === "grouped" && seriesCount > 1) {
        // GROUPED: sub-bars side by side within each category
        const subBarGap = 2;
        const subBarWidth = Math.max(1, (fullBarWidth - subBarGap * (seriesCount - 1)) / seriesCount);
        const zeroYGrouped = chartY + chartH - scale(0, minVal, maxVal, 0, chartH);

        data.forEach((dp, catIdx) => {
            const values = dp.values ?? [dp.value];
            const barXStart = chartX + gapPerSlot + catIdx * (slotWidth + gapPerSlot) + barInsetX;

            values.forEach((val, serIdx) => {
                const subBarX = barXStart + serIdx * (subBarWidth + subBarGap);
                const valY = chartY + chartH - scale(val, minVal, maxVal, 0, chartH);
                const barTop = val >= 0 ? valY : zeroYGrouped;
                const barH = Math.abs(valY - zeroYGrouped);
                const color = getColor(palette, serIdx);

                const barCornerPct = spec.barCornerRadius ?? 5;
                const maxBarCorner = Math.min(subBarWidth, barH) / 2;
                const barCorner = Math.round(maxBarCorner * (barCornerPct / 100));

                ops.push({
                    kind: "create_rect",
                    x: subBarX,
                    y: barTop,
                    width: subBarWidth,
                    height: barH,
                    fill: color,
                    cornerRadius: barCorner,
                    strokeColor: strokeW > 0 ? strokeCol : undefined,
                    strokeWidth: strokeW > 0 ? strokeW : undefined,
                    name: `Bar: ${dp.label} / ${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                    group: "Bars",
                });

                // Individual value on top (or below for negatives)
                if (showValues) {
                    const labelYval = val >= 0 ? barTop - 16 : barTop + barH + 2;
                    ops.push({
                        kind: "create_text",
                        text: String(val),
                        x: subBarX - 2,
                        y: labelYval,
                        width: subBarWidth + 4,
                        height: 14,
                        fontSize: Math.min(9, subBarWidth > 20 ? 9 : 7),
                        fontWeight: userFontWeight,
                        color: "#555555",
                        align: "center",
                        name: `Value: ${dp.label}/${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                        group: "Values",
                    });
                }
            });

            // Bottom label (centered under the group)
            if (showLabels) {
                const barXStart2 = chartX + gapPerSlot + catIdx * (slotWidth + gapPerSlot) + barInsetX;
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: barXStart2 - 4,
                    y: chartY + chartH + 6,
                    width: fullBarWidth + 8,
                    height: 20,
                    fontSize: 10,
                    color: "#777777",
                    align: "center",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });

    } else if (barMode === "stacked-grouped" && seriesCount > 1) {
        // STACKED-GROUPED: series divided into groups of 2, groups side-by-side, stacked within
        const stackGroupSize = spec.stackGroupSize ?? 2; // series per stacked group
        const numStackGroups = Math.ceil(seriesCount / stackGroupSize);
        const subBarGap = 2;
        const subBarWidth = Math.max(1, (fullBarWidth - subBarGap * (numStackGroups - 1)) / numStackGroups);

        data.forEach((dp, catIdx) => {
            const values = dp.values ?? [dp.value];
            const barXStart = chartX + gapPerSlot + catIdx * (slotWidth + gapPerSlot) + barInsetX;

            for (let g = 0; g < numStackGroups; g++) {
                const groupX = barXStart + g * (subBarWidth + subBarGap);
                let cumY = chartY + chartH; // stack bottom

                // Stack series within this group
                const startSeries = g * stackGroupSize;
                const endSeries = Math.min(startSeries + stackGroupSize, seriesCount);
                let groupTotal = 0;

                for (let serIdx = startSeries; serIdx < endSeries; serIdx++) {
                    const val = values[serIdx] ?? 0;
                    if (val <= 0) continue;
                    groupTotal += val;
                    const segH = scale(val, 0, maxVal, 0, chartH);
                    const segY = cumY - segH;
                    const color = getColor(palette, serIdx);

                    const isBottom = serIdx === startSeries || cumY === chartY + chartH;
                    const isTop = serIdx === endSeries - 1 ||
                        (values.slice(serIdx + 1, endSeries).every(v => (v ?? 0) <= 0));

                    const barCornerPct = spec.barCornerRadius ?? 5;
                    const maxBarCorner = Math.min(subBarWidth, segH) / 2;
                    const r = Math.round(maxBarCorner * (barCornerPct / 100));

                    const rectOp: any = {
                        kind: "create_rect",
                        x: groupX,
                        y: segY,
                        width: subBarWidth,
                        height: segH,
                        fill: color,
                        cornerRadius: 0,
                        strokeColor: strokeW > 0 ? strokeCol : undefined,
                        strokeWidth: strokeW > 0 ? strokeW : undefined,
                        name: `Bar: ${dp.label} / ${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                        group: "Bars",
                    };

                    if (r > 0) {
                        if (isTop) {
                            rectOp.borderRadiusTopLeft = r;
                            rectOp.borderRadiusTopRight = r;
                            rectOp.borderRadiusBottomLeft = 0;
                            rectOp.borderRadiusBottomRight = 0;
                        }
                        if (isBottom) {
                            rectOp.borderRadiusBottomLeft = r;
                            rectOp.borderRadiusBottomRight = r;
                            if (!isTop) {
                                rectOp.borderRadiusTopLeft = 0;
                                rectOp.borderRadiusTopRight = 0;
                            }
                        }
                    }

                    ops.push(rectOp);
                    cumY = segY;
                }

                // Group total value on top
                if (showValues && groupTotal > 0) {
                    const totalH = scale(groupTotal, 0, maxVal, 0, chartH);
                    ops.push({
                        kind: "create_text",
                        text: String(groupTotal),
                        x: groupX - 2,
                        y: chartY + chartH - totalH - 16,
                        width: subBarWidth + 4,
                        height: 14,
                        fontSize: Math.min(9, subBarWidth > 20 ? 9 : 7),
                        fontWeight: userFontWeight,
                        color: "#555555",
                        align: "center",
                        name: `Value: ${dp.label}/G${g + 1}`,
                        group: "Values",
                    });
                }
            }

            // Bottom label
            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: barXStart - 4,
                    y: chartY + chartH + 6,
                    width: fullBarWidth + 8,
                    height: 20,
                    fontSize: 10,
                    color: "#777777",
                    align: "center",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });

    } else {
        // SINGLE: original single-series bar chart (with negative value support)
        const zeroY = chartY + chartH - scale(0, minVal, maxVal, 0, chartH);
        data.forEach((dp, i) => {
            const color = dp.color || getColor(palette, i);
            const valY = chartY + chartH - scale(dp.value, minVal, maxVal, 0, chartH);
            const barX = chartX + gapPerSlot + i * (slotWidth + gapPerSlot) + barInsetX;

            // For negative values, bar goes from zero line DOWN
            const barTop = dp.value >= 0 ? valY : zeroY;
            const barH = Math.abs(valY - zeroY);

            const barCornerPct = spec.barCornerRadius ?? 5;
            const maxBarCorner = Math.min(fullBarWidth, barH) / 2;
            const barCorner = Math.round(maxBarCorner * (barCornerPct / 100));

            ops.push({
                kind: "create_rect",
                x: barX,
                y: barTop,
                width: fullBarWidth,
                height: barH,
                fill: color,
                cornerRadius: barCorner,
                strokeColor: strokeW > 0 ? strokeCol : undefined,
                strokeWidth: strokeW > 0 ? strokeW : undefined,
                name: `Bar: ${dp.label}`,
                group: "Bars",
            });

            if (showValues) {
                // For negative values, show label below the bar
                const labelY = dp.value >= 0 ? barTop - 18 : barTop + barH + 4;
                ops.push({
                    kind: "create_text",
                    text: String(dp.value),
                    x: barX,
                    y: labelY,
                    width: fullBarWidth,
                    height: 16,
                    fontSize: 11,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    align: "center",
                    name: `Value: ${dp.label}`,
                    group: "Values",
                });
            }

            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: barX - 4,
                    y: chartY + chartH + 6,
                    width: fullBarWidth + 8,
                    height: 20,
                    fontSize: 10,
                    color: "#777777",
                    align: "center",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });
    }

    // ─── Legend for multi-series ────────────────────────────────
    if (spec.showLegend && barMode !== "single" && seriesCount > 1) {
        const legendY = height - padding - legendHeight + 4;
        const legendItemW = 80;
        const legendStartX = chartX;

        for (let s = 0; s < seriesCount; s++) {
            const lx = legendStartX + s * legendItemW;
            const color = getColor(palette, s);

            // Color dot
            ops.push({
                kind: "create_rect",
                x: lx,
                y: legendY + 4,
                width: 10,
                height: 10,
                fill: color,
                cornerRadius: 2,
                name: `Legend dot: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });

            // Label
            ops.push({
                kind: "create_text",
                text: seriesNames[s] || `S${s + 1}`,
                x: lx + 14,
                y: legendY + 2,
                width: legendItemW - 18,
                height: 16,
                fontSize: 10,
                color: "#666666",
                name: `Legend: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
        }
    }

    return ops;
}

/**
 * Build a horizontal bar chart. Axes are swapped:
 * - Labels on the left (Y-axis)
 * - Values on the bottom (X-axis)
 * - Bars grow left → right
 */
export function buildHorizontalBarChart(spec: ChartSpec): ChartOp[] {
    const ops: ChartOp[] = [];
    const { data, palette, width, height, title, showLabels, showValues, showGrid } = spec;
    if (data.length === 0) return ops;

    const barMode = spec.barMode ?? "single";
    const seriesCount = (barMode !== "single" && data[0]?.values) ? data[0].values.length : 1;
    const seriesNames = spec.seriesNames ?? [];

    const padding = 24;
    const titleHeight = title ? 40 : 0;
    const labelWidth = showLabels ? 70 : 0;  // left side for labels
    const legendHeight = (spec.showLegend && barMode !== "single" && seriesCount > 1) ? 28 : 0;
    const axisHeight = 24;  // bottom for X-axis values

    const chartX = padding + labelWidth;
    const chartY = titleHeight + padding;
    const chartW = width - padding * 2 - labelWidth;
    const chartH = height - titleHeight - padding * 2 - axisHeight - legendHeight;

    // Max value
    let maxVal: number;
    if (barMode === "stacked" && seriesCount > 1) {
        maxVal = Math.max(...data.map((d) => d.values ? d.values.reduce((s, v) => s + v, 0) : d.value));
    } else if (barMode === "grouped" && seriesCount > 1) {
        maxVal = Math.max(...data.flatMap((d) => d.values ?? [d.value]));
    } else {
        maxVal = Math.max(...data.map((d) => d.value));
    }

    // Slot = vertical space per category
    const gapPercent = spec.barGap ?? 0;
    const totalGapH = chartH * (gapPercent / 100);
    const gapPerSlot = data.length > 1 ? totalGapH / (data.length + 1) : totalGapH / 2;
    const slotH = data.length > 1
        ? (chartH - totalGapH) / data.length
        : chartH - totalGapH;
    const barWidthPct = spec.barWidthPercent ?? 80;
    const fullBarH = Math.max(1, slotH * (barWidthPct / 100));
    const barInsetY = (slotH - fullBarH) / 2;

    const baseFontSize = spec.fontSize ?? 12;
    const userFontWeight = spec.fontWeight ?? "600";
    const strokeCol = spec.strokeColor || "";
    const strokeW = spec.strokeWidth ?? 0;
    const barCornerPct = spec.barCornerRadius ?? 5;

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

    // Grid — vertical lines
    if (showGrid) {
        const gridColor = spec.gridColor || "#888888";
        const showGridValues = spec.showGridValues ?? true;
        const showH = spec.showHorizontalGrid ?? true;
        const showV = spec.showVerticalGrid ?? false;
        const hLines = spec.gridLines ?? 5;
        const vLines = spec.verticalGridLines ?? 5;
        // For horizontal bars: "vertical" grid = value axis (X), "horizontal" grid = category axis (Y)
        if (showV || showH) {
            // Value axis lines (vertical in horizontal bar mode)
            const valLines = showV ? vLines : (showH ? hLines : 0);
            for (let i = 0; i <= valLines; i++) {
                const x = chartX + (i / valLines) * chartW;
                const val = Math.round((maxVal * i) / valLines);
                if (showGridValues) {
                    ops.push({ kind: "create_text", text: String(val), x: x - 18, y: chartY + chartH + 4, width: 36, height: 14, fontSize: 10, color: "#999999", align: "center", name: `X-axis: ${val}`, group: "Grid" });
                }
                if (i > 0 || valLines <= 1) {
                    ops.push({ kind: "create_rect", x, y: chartY, width: 1, height: chartH, fill: gridColor, name: `VGrid ${i}`, group: "Grid" });
                }
            }
        }
        if (showH) {
            // Category axis lines (horizontal in horizontal bar mode)
            for (let i = 1; i < hLines; i++) {
                const y = chartY + (i / hLines) * chartH;
                ops.push({ kind: "create_rect", x: chartX, y, width: chartW, height: 1, fill: gridColor, name: `HGrid ${i}`, group: "Grid" });
            }
        }
    }

    // ─── Render horizontal bars ──────────────────────────
    if (barMode === "stacked" && seriesCount > 1) {
        data.forEach((dp, catIdx) => {
            const values = dp.values ?? [dp.value];
            const totalVal = values.reduce((s, v) => s + v, 0);
            const barY = chartY + gapPerSlot + catIdx * (slotH + gapPerSlot) + barInsetY;

            let cumX = chartX; // start from left edge

            values.forEach((val, serIdx) => {
                const segW = scale(val, 0, maxVal, 0, chartW);
                const color = getColor(palette, serIdx);

                const isLeft = serIdx === 0;
                const isRight = serIdx === values.length - 1;
                const maxR = Math.min(fullBarH, segW) / 2;
                const r = Math.round(maxR * (barCornerPct / 100));

                const rectOp: any = {
                    kind: "create_rect",
                    x: cumX,
                    y: barY,
                    width: segW,
                    height: fullBarH,
                    fill: color,
                    cornerRadius: 0,
                    strokeColor: strokeW > 0 ? strokeCol : undefined,
                    strokeWidth: strokeW > 0 ? strokeW : undefined,
                    name: `Bar: ${dp.label} / ${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                    group: "Bars",
                };

                if (r > 0) {
                    if (isRight) {
                        rectOp.borderRadiusTopRight = r;
                        rectOp.borderRadiusBottomRight = r;
                        rectOp.borderRadiusTopLeft = 0;
                        rectOp.borderRadiusBottomLeft = 0;
                    }
                    if (isLeft) {
                        rectOp.borderRadiusTopLeft = r;
                        rectOp.borderRadiusBottomLeft = r;
                        if (!isRight) {
                            rectOp.borderRadiusTopRight = 0;
                            rectOp.borderRadiusBottomRight = 0;
                        }
                    }
                }

                ops.push(rectOp);
                cumX += segW;
            });

            if (showValues) {
                ops.push({
                    kind: "create_text",
                    text: String(totalVal),
                    x: cumX + 4,
                    y: barY + fullBarH / 2 - 7,
                    width: 40,
                    height: 14,
                    fontSize: 11,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    name: `Value: ${dp.label}`,
                    group: "Values",
                });
            }

            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: padding,
                    y: barY + fullBarH / 2 - 7,
                    width: labelWidth - 6,
                    height: 14,
                    fontSize: 10,
                    color: "#777777",
                    align: "right",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });

    } else if (barMode === "grouped" && seriesCount > 1) {
        data.forEach((dp, catIdx) => {
            const values = dp.values ?? [dp.value];
            const subBarH = fullBarH / seriesCount;
            const barYStart = chartY + gapPerSlot + catIdx * (slotH + gapPerSlot) + barInsetY;

            values.forEach((val, serIdx) => {
                const barW = scale(val, 0, maxVal, 0, chartW);
                const subBarY = barYStart + serIdx * subBarH;
                const color = getColor(palette, serIdx);
                const maxR = Math.min(subBarH, barW) / 2;
                const r = Math.round(maxR * (barCornerPct / 100));

                ops.push({
                    kind: "create_rect",
                    x: chartX,
                    y: subBarY,
                    width: barW,
                    height: subBarH,
                    fill: color,
                    cornerRadius: r,
                    strokeColor: strokeW > 0 ? strokeCol : undefined,
                    strokeWidth: strokeW > 0 ? strokeW : undefined,
                    name: `Bar: ${dp.label} / ${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                    group: "Bars",
                });

                if (showValues) {
                    ops.push({
                        kind: "create_text",
                        text: String(val),
                        x: chartX + barW + 4,
                        y: subBarY + subBarH / 2 - 7,
                        width: 36,
                        height: 14,
                        fontSize: 9,
                        fontWeight: userFontWeight,
                        color: "#555555",
                        name: `Value: ${dp.label}/${seriesNames[serIdx] || `S${serIdx + 1}`}`,
                        group: "Values",
                    });
                }
            });

            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: padding,
                    y: barYStart + fullBarH / 2 - 7,
                    width: labelWidth - 6,
                    height: 14,
                    fontSize: 10,
                    color: "#777777",
                    align: "right",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });

    } else {
        // SINGLE horizontal bar
        data.forEach((dp, i) => {
            const color = dp.color || getColor(palette, i);
            const barW = scale(dp.value, 0, maxVal, 0, chartW);
            const barY = chartY + gapPerSlot + i * (slotH + gapPerSlot) + barInsetY;
            const maxR = Math.min(fullBarH, barW) / 2;
            const r = Math.round(maxR * (barCornerPct / 100));

            ops.push({
                kind: "create_rect",
                x: chartX,
                y: barY,
                width: barW,
                height: fullBarH,
                fill: color,
                cornerRadius: r,
                strokeColor: strokeW > 0 ? strokeCol : undefined,
                strokeWidth: strokeW > 0 ? strokeW : undefined,
                name: `Bar: ${dp.label}`,
                group: "Bars",
            });

            if (showValues) {
                ops.push({
                    kind: "create_text",
                    text: String(dp.value),
                    x: chartX + barW + 4,
                    y: barY + fullBarH / 2 - 7,
                    width: 40,
                    height: 14,
                    fontSize: 11,
                    fontWeight: userFontWeight,
                    color: "#555555",
                    name: `Value: ${dp.label}`,
                    group: "Values",
                });
            }

            if (showLabels) {
                ops.push({
                    kind: "create_text",
                    text: dp.label,
                    x: padding,
                    y: barY + fullBarH / 2 - 7,
                    width: labelWidth - 6,
                    height: 14,
                    fontSize: 10,
                    color: "#777777",
                    align: "right",
                    name: `Label: ${dp.label}`,
                    group: "Labels",
                });
            }
        });
    }

    // ─── Legend ────────────────────────────────
    if (spec.showLegend && barMode !== "single" && seriesCount > 1) {
        const legendY = height - padding - legendHeight + 4;
        const legendItemW = 80;
        const legendStartX = chartX;

        for (let s = 0; s < seriesCount; s++) {
            const lx = legendStartX + s * legendItemW;
            const color = getColor(palette, s);
            ops.push({
                kind: "create_rect",
                x: lx,
                y: legendY + 4,
                width: 10,
                height: 10,
                fill: color,
                cornerRadius: 2,
                name: `Legend dot: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
            ops.push({
                kind: "create_text",
                text: seriesNames[s] || `S${s + 1}`,
                x: lx + 14,
                y: legendY + 2,
                width: legendItemW - 18,
                height: 16,
                fontSize: 10,
                color: "#666666",
                name: `Legend: ${seriesNames[s] || `S${s + 1}`}`,
                group: "Legend",
            });
        }
    }

    return ops;
}
