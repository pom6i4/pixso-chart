import type { ChartSpec } from "../types";
import type { ChartOp } from "./donut";
import { getColor } from "../data/palettes";
import { scale, polylinePath, smoothPath, wrapSVG } from "./utils";

/**
 * Build a mixed chart (Bar + Line combination) (#42).
 * Series 0 = Bars, Series 1+ = Line overlays.
 * Requires multi-series data (dp.values).
 */
export function buildMixedChart(spec: ChartSpec): ChartOp[] {
    const ops: ChartOp[] = [];
    const { data, palette, width, height, title, showLabels, showValues, showGrid } = spec;
    if (data.length === 0) return ops;

    const seriesCount = Math.max(...data.map(dp => dp.values?.length ?? 1));
    const seriesNames = spec.seriesNames ?? [];

    const padding = (!showLabels && !showValues && !title) ? 8 : 24;
    const titleHeight = title ? 40 : 0;
    const labelHeight = showLabels ? 28 : 0;
    const legendHeight = (spec.showLegend && seriesCount > 1) ? 28 : 0;
    const showGridValues = spec.showGridValues !== false;
    const axisWidth = showGridValues ? 40 : 4;

    const chartX = padding + axisWidth;
    const chartY = titleHeight + padding;
    const chartW = width - padding * 2 - axisWidth;
    const chartH = height - titleHeight - padding * 2 - labelHeight - legendHeight;

    // Min/max across ALL series (bars + lines share scale)
    const allVals = data.flatMap(dp => dp.values ?? [dp.value]);
    const maxVal = Math.max(...allVals);
    const minVal = Math.min(0, ...allVals);

    const baseFontSize = spec.fontSize ?? 12;
    const userFontWeight = spec.fontWeight ?? "600";
    const strokeCol = spec.strokeColor || "";
    const strokeW = spec.strokeWidth ?? 0;
    const lineW = spec.lineWidth ?? 2.5;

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
    }

    // Always draw baselines at zero (bottom + left of chart)
    ops.push({ kind: "create_rect", x: chartX, y: chartY + chartH, width: chartW, height: 1, fill: spec.gridColor || "#888888", name: "Baseline H", group: "Grid" });
    ops.push({ kind: "create_rect", x: chartX, y: chartY, width: 1, height: chartH, fill: spec.gridColor || "#888888", name: "Baseline V", group: "Grid" });

    // ─── Series 0: Bars ────────────────────────
    const barColor = getColor(palette, 0);
    const barGapPct = spec.barGap ?? 0;
    const totalGap = chartW * (barGapPct / 100);
    const gapPerSlot = data.length > 1 ? totalGap / (data.length + 1) : totalGap / 2;
    const slotW = data.length > 1 ? (chartW - totalGap) / data.length : chartW - totalGap;
    const barPct = spec.barWidthPercent ?? 80;
    const fullBarW = Math.max(1, slotW * (barPct / 100));
    const barInset = (slotW - fullBarW) / 2;
    const zeroY = chartY + chartH - scale(0, minVal, maxVal, 0, chartH);
    const barCornerPct = spec.barCornerRadius ?? 5;

    data.forEach((dp, i) => {
        const val = dp.values?.[0] ?? dp.value;
        const valY = chartY + chartH - scale(val, minVal, maxVal, 0, chartH);
        const barX = chartX + gapPerSlot + i * (slotW + gapPerSlot) + barInset;
        const barTop = val >= 0 ? valY : zeroY;
        const barH = Math.abs(valY - zeroY);
        const maxCorner = Math.min(fullBarW, barH) / 2;
        const corner = Math.round(maxCorner * (barCornerPct / 100));

        ops.push({
            kind: "create_rect",
            x: barX,
            y: barTop,
            width: fullBarW,
            height: barH,
            fill: barColor,
            cornerRadius: corner,
            strokeColor: strokeW > 0 ? strokeCol : undefined,
            strokeWidth: strokeW > 0 ? strokeW : undefined,
            name: `Bar: ${dp.label}`,
            group: "Data",
        });

        // Bar value label
        if (showValues) {
            const labelY = val >= 0 ? barTop - 16 : barTop + barH + 2;
            ops.push({
                kind: "create_text",
                text: String(val),
                x: barX,
                y: labelY,
                width: fullBarW,
                height: 14,
                fontSize: 10,
                fontWeight: userFontWeight,
                color: "#555555",
                align: "center",
                name: `Value: ${dp.label}`,
                group: "Values",
            });
        }
    });

    // ─── Series 1+: Lines ────────────────────────
    for (let s = 1; s < seriesCount; s++) {
        const color = getColor(palette, s);
        const sName = seriesNames[s] || `S${s + 1}`;

        const points = data.map((dp, i) => ({
            x: chartX + gapPerSlot + i * (slotW + gapPerSlot) + barInset + fullBarW / 2,
            y: chartY + chartH - scale(dp.values?.[s] ?? 0, minVal, maxVal, 0, chartH),
        }));

        const pathD = spec.curveSmooth ? smoothPath(points) : polylinePath(points);

        // Dash
        const dashMode = spec.lineDash ?? "solid";
        let dashAttr = "";
        if (dashMode === "dashed") dashAttr = ` stroke-dasharray="${lineW * 4} ${lineW * 2}"`;
        else if (dashMode === "dotted") dashAttr = ` stroke-dasharray="${lineW} ${lineW * 2}"`;
        else if (dashMode === "dash-dot") dashAttr = ` stroke-dasharray="${lineW * 4} ${lineW * 2} ${lineW} ${lineW * 2}"`;

        const lineSvg = wrapSVG(
            width, height,
            `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="${lineW}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`
        );
        ops.push({
            kind: "create_shape_svg",
            svg: lineSvg,
            x: 0, y: 0, width, height,
            name: `Line: ${sName}`,
            group: "Data",
        });

        // Dots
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
                    name: `Point: ${data[i].label} / ${sName}`,
                    group: "Data",
                });
            });
        }

        // Line values (only first line series to avoid clutter)
        if (showValues && s === 1) {
            points.forEach((pt, i) => {
                const prevPt = i > 0 ? points[i - 1] : null;
                const tooClose = prevPt && Math.abs(pt.x - prevPt.x) < 36 && Math.abs(pt.y - prevPt.y) < 20;
                const above = !tooClose || i % 2 === 0;
                ops.push({
                    kind: "create_text",
                    text: String(data[i].values?.[s] ?? 0),
                    x: pt.x - 18,
                    y: above ? pt.y - 20 : pt.y + 10,
                    width: 36,
                    height: 14,
                    fontSize: 10,
                    fontWeight: userFontWeight,
                    color: getColor(palette, s),
                    align: "center",
                    name: `Value: ${data[i].label} / ${sName}`,
                    group: "Values",
                });
            });
        }
    }

    // ─── Labels ────────────────────────
    if (showLabels) {
        const labelW = Math.max(24, fullBarW + 8);
        const labelFontSize = Math.min(10, fullBarW > 30 ? 10 : 8);
        data.forEach((dp, i) => {
            const barX = chartX + gapPerSlot + i * (slotW + gapPerSlot) + barInset;
            ops.push({
                kind: "create_text",
                text: dp.label,
                x: barX + fullBarW / 2 - labelW / 2,
                y: chartY + chartH + 6,
                width: labelW,
                height: 20,
                fontSize: labelFontSize,
                color: "#777777",
                align: "center",
                name: `Label: ${dp.label}`,
                group: "Labels",
            });
        });
    }

    // ─── Legend ────────────────────────
    if (spec.showLegend && seriesCount > 1) {
        const legendY = height - padding - legendHeight + 4;
        const legendItemW = 80;
        for (let s = 0; s < seriesCount; s++) {
            const lx = chartX + s * legendItemW;
            const color = getColor(palette, s);
            const shape = s === 0 ? "■" : "—";
            ops.push({
                kind: "create_rect",
                x: lx, y: legendY + 4, width: 10, height: 10,
                fill: color, cornerRadius: s === 0 ? 2 : 5,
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
