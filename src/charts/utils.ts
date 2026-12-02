// ─── SVG & Geometry Utilities ──────────────────────────────

/** Polar → Cartesian */
export function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** SVG arc path for a sector (pie slice) — no corner rounding */
export function arcPath(
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    startAngle: number,
    endAngle: number
): string {
    const sweep = endAngle - startAngle;
    const largeArc = sweep > 180 ? 1 : 0;

    const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
    const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);

    if (innerR <= 0) {
        // Pie slice (no hole)
        return [
            `M ${cx} ${cy}`,
            `L ${outerStart.x} ${outerStart.y}`,
            `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
            "Z",
        ].join(" ");
    }

    // Donut arc
    const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
    const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);

    return [
        `M ${outerStart.x} ${outerStart.y}`,
        `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
        `L ${innerEnd.x} ${innerEnd.y}`,
        `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
        "Z",
    ].join(" ");
}

/**
 * SVG arc path for a donut segment WITH rounded corners.
 * Uses correct polar geometry: each corner is rounded by an inscribed circle
 * of radius r that is tangent to the circular arc and the radial line.
 *
 * Key formulas (for outer corners where rounding circle center is at radius outerR-r):
 *   Angular offset:       δ = arcsin(r / (outerR - r))
 *   Radial tangent point: R_t = sqrt((outerR - r)² - r²)
 *
 * This ensures the rounding stays strictly inside the original segment shape.
 */
export function arcPathRounded(
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    startAngle: number,
    endAngle: number,
    cornerRadius: number
): string {
    if (cornerRadius <= 0 || innerR <= 0) {
        return arcPath(cx, cy, outerR, innerR, startAngle, endAngle);
    }

    const sweep = endAngle - startAngle;
    const sweepRad = (sweep * Math.PI) / 180;

    // Maximum corner radius: limited by half the radial thickness,
    // and half the arc length at the smaller (inner) radius
    const radialThickness = outerR - innerR;
    const innerArcLen = innerR * sweepRad;
    const outerArcLen = outerR * sweepRad;
    const maxR = Math.min(
        radialThickness / 2,
        outerArcLen / 2,
        innerArcLen / 2
    );
    const r = Math.min(cornerRadius, maxR);

    if (r < 0.5) {
        return arcPath(cx, cy, outerR, innerR, startAngle, endAngle);
    }

    // --- Outer corners: rounding circle center at radius (outerR - r) ---
    const outerCenterR = outerR - r;
    // Angular offset: the angle from the radial line to the center of rounding circle
    // sin(δ) = r / outerCenterR  →  δ = arcsin(r / outerCenterR)
    const outerDeltaRad = Math.asin(Math.min(r / outerCenterR, 1));
    const outerDeltaDeg = outerDeltaRad * (180 / Math.PI);
    // Tangent point on radial line: foot of perpendicular from center to radial
    // R_tangent = outerCenterR * cos(δ) = sqrt(outerCenterR² - r²)
    const outerRadialR = Math.sqrt(outerCenterR * outerCenterR - r * r);

    // --- Inner corners: rounding circle center at radius (innerR + r) ---
    const innerCenterR = innerR + r;
    const innerDeltaRad = Math.asin(Math.min(r / innerCenterR, 1));
    const innerDeltaDeg = innerDeltaRad * (180 / Math.PI);
    const innerRadialR = Math.sqrt(innerCenterR * innerCenterR - r * r);

    // --- Tangent points on the arcs (where rounding arcs meet the main arcs) ---
    // Outer arc tangent points (at radius outerR, inset angularly by δ_outer)
    const oS = polarToCartesian(cx, cy, outerR, startAngle + outerDeltaDeg);
    const oE = polarToCartesian(cx, cy, outerR, endAngle - outerDeltaDeg);

    // Inner arc tangent points (at radius innerR, inset angularly by δ_inner)
    const iS = polarToCartesian(cx, cy, innerR, startAngle + innerDeltaDeg);
    const iE = polarToCartesian(cx, cy, innerR, endAngle - innerDeltaDeg);

    // --- Tangent points on the radial lines (at correct radius, ON the radial line) ---
    // Start radial line
    const rStartOuter = polarToCartesian(cx, cy, outerRadialR, startAngle);
    const rStartInner = polarToCartesian(cx, cy, innerRadialR, startAngle);
    // End radial line
    const rEndOuter = polarToCartesian(cx, cy, outerRadialR, endAngle);
    const rEndInner = polarToCartesian(cx, cy, innerRadialR, endAngle);

    // --- Main arc sweep angles (reduced by rounding at both ends) ---
    const mainOuterSweep = sweep - outerDeltaDeg * 2;
    const largeArcOuter = mainOuterSweep > 180 ? 1 : 0;
    const mainInnerSweep = sweep - innerDeltaDeg * 2;
    const largeArcInner = mainInnerSweep > 180 ? 1 : 0;

    // --- Build path: traverse outer arc CW, then radial, inner arc CCW, radial ---
    return [
        // Start at outer-start tangent (on outer arc, past the corner)
        `M ${oS.x} ${oS.y}`,
        // Main outer arc (clockwise, reduced sweep)
        `A ${outerR} ${outerR} 0 ${largeArcOuter} 1 ${oE.x} ${oE.y}`,
        // Corner: outer-end → end-radial-outer (rounding arc, CW)
        `A ${r} ${r} 0 0 1 ${rEndOuter.x} ${rEndOuter.y}`,
        // End radial line: from outer tangent to inner tangent
        `L ${rEndInner.x} ${rEndInner.y}`,
        // Corner: end-radial-inner → inner-end (rounding arc, CW)
        `A ${r} ${r} 0 0 1 ${iE.x} ${iE.y}`,
        // Main inner arc (counter-clockwise, reduced sweep)
        `A ${innerR} ${innerR} 0 ${largeArcInner} 0 ${iS.x} ${iS.y}`,
        // Corner: inner-start → start-radial-inner (rounding arc, CW)
        `A ${r} ${r} 0 0 1 ${rStartInner.x} ${rStartInner.y}`,
        // Start radial line: from inner tangent to outer tangent
        `L ${rStartOuter.x} ${rStartOuter.y}`,
        // Corner: start-radial-outer → outer-start (rounding arc, CW)
        `A ${r} ${r} 0 0 1 ${oS.x} ${oS.y}`,
        "Z",
    ].join(" ");
}


/** Full SVG donut/pie segment as a standalone SVG string */
export function segmentSVG(
    size: number,
    outerR: number,
    innerR: number,
    startAngle: number,
    endAngle: number,
    color: string
): string {
    const cx = size / 2;
    const cy = size / 2;
    const d = arcPath(cx, cy, outerR, innerR, startAngle, endAngle);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><path d="${d}" fill="${color}" /></svg>`;
}

/** Scale a value into a pixel range */
export function scale(
    value: number,
    minVal: number,
    maxVal: number,
    minPx: number,
    maxPx: number
): number {
    if (maxVal === minVal) return (minPx + maxPx) / 2;
    return minPx + ((value - minVal) / (maxVal - minVal)) * (maxPx - minPx);
}

/** SVG polyline path from points */
export function polylinePath(points: { x: number; y: number }[]): string {
    if (points.length === 0) return "";
    return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

/**
 * SVG stepped path from points.
 * mode: "before" = step goes to new Y first, then X (step-before)
 *       "after"  = step goes to new X first, then Y (step-after)
 *       "middle" = step at midpoint between X values
 */
export function steppedPath(points: { x: number; y: number }[], mode: "before" | "after" | "middle"): string {
    if (points.length === 0) return "";
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        if (mode === "before") {
            // Step up/down first, then move right
            d += ` L ${prev.x} ${curr.y} L ${curr.x} ${curr.y}`;
        } else if (mode === "after") {
            // Move right first, then step up/down
            d += ` L ${curr.x} ${prev.y} L ${curr.x} ${curr.y}`;
        } else {
            // Middle: step at midpoint
            const midX = (prev.x + curr.x) / 2;
            d += ` L ${midX} ${prev.y} L ${midX} ${curr.y} L ${curr.x} ${curr.y}`;
        }
    }
    return d;
}

/**
 * Monotone cubic interpolation (Fritsch–Carlson method).
 * Guarantees no overshoot — the curve stays within the Y-range of adjacent points.
 * This is the same algorithm used by D3.js curveMonotoneX.
 */
export function smoothPath(points: { x: number; y: number }[]): string {
    const n = points.length;
    if (n < 2) return "";
    if (n === 2) return polylinePath(points);

    // 1. Compute slopes (deltas) and secants
    const dx: number[] = [];
    const dy: number[] = [];
    const m: number[] = [];  // slopes at each point

    for (let i = 0; i < n - 1; i++) {
        dx.push(points[i + 1].x - points[i].x);
        dy.push(points[i + 1].y - points[i].y);
    }

    // Secants
    const secants: number[] = [];
    for (let i = 0; i < n - 1; i++) {
        secants.push(dx[i] === 0 ? 0 : dy[i] / dx[i]);
    }

    // 2. Initial tangents: average of adjacent secants (or one-sided at endpoints)
    m.push(secants[0]);
    for (let i = 1; i < n - 1; i++) {
        if (secants[i - 1] * secants[i] <= 0) {
            // Different signs or zero — set tangent to 0 (prevents overshoot)
            m.push(0);
        } else {
            m.push((secants[i - 1] + secants[i]) / 2);
        }
    }
    m.push(secants[n - 2]);

    // 3. Fritsch–Carlson: ensure monotonicity by clamping tangents
    for (let i = 0; i < n - 1; i++) {
        if (Math.abs(secants[i]) < 1e-10) {
            m[i] = 0;
            m[i + 1] = 0;
        } else {
            const alpha = m[i] / secants[i];
            const beta = m[i + 1] / secants[i];
            // Constrain to a circle of radius 3
            const s = alpha * alpha + beta * beta;
            if (s > 9) {
                const t = 3 / Math.sqrt(s);
                m[i] = t * alpha * secants[i];
                m[i + 1] = t * beta * secants[i];
            }
        }
    }

    // 4. Build SVG cubic bezier path
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < n - 1; i++) {
        const seg = dx[i] / 3;
        const cp1x = points[i].x + seg;
        const cp1y = points[i].y + m[i] * seg;
        const cp2x = points[i + 1].x - seg;
        const cp2y = points[i + 1].y - m[i + 1] * seg;
        d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${points[i + 1].x} ${points[i + 1].y}`;
    }

    return d;
}

/** SVG closed polygon path from points */
export function polygonPath(points: { x: number; y: number }[]): string {
    if (points.length === 0) return "";
    return polylinePath(points) + " Z";
}

/** Generate a full SVG string wrapping inner content */
export function wrapSVG(width: number, height: number, content: string): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
}

/** Hex color to Penpot fill format */
export function hexToFill(hex: string): string {
    return hex.replace("#", "").toUpperCase();
}
