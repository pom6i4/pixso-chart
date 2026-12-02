import type { DataPoint } from "../types";

// ─── Parse Result ─────────────────────────────────────────

export interface ParseResult {
    data: DataPoint[];
    seriesNames?: string[];   // column headers for multi-series
}

/**
 * Parse CSV/TSV text into DataPoint[].
 * - 2 columns: label, value (single-series — backward-compatible)
 * - 3+ columns: label, val1, val2, ... (multi-series)
 * Auto-detects delimiter (tab > semicolon > comma).
 */
export function parseCSV(text: string): ParseResult {
    const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
    if (lines.length === 0) return { data: [] };

    // Auto-detect delimiter
    const firstLine = lines[0];
    let delimiter = ",";
    if (firstLine.includes("\t")) delimiter = "\t";
    else if (firstLine.includes(";")) delimiter = ";";

    // Split first line to detect columns
    const firstCols = firstLine.split(delimiter).map((c) => c.trim());
    const colCount = firstCols.length;

    // Check if first line is a header (non-numeric columns after the first)
    const hasHeader = colCount >= 2 && isNaN(Number(firstCols[1]));
    const dataLines = hasHeader ? lines.slice(1) : lines;

    // Extract series names from header (for multi-series)
    let seriesNames: string[] | undefined;
    if (hasHeader && colCount >= 3) {
        seriesNames = firstCols.slice(1);
    }

    const result: DataPoint[] = [];
    for (const line of dataLines) {
        const cols = line.split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ""));
        if (cols.length < 2) continue;
        const label = cols[0];

        if (colCount >= 3) {
            // Multi-series: parse all value columns
            const values = cols.slice(1).map(Number).filter((v) => !isNaN(v));
            if (label && values.length > 0) {
                const total = values.reduce((s, v) => s + v, 0);
                result.push({ label, value: total, values });
            }
        } else {
            // Single-series (backward-compatible)
            const value = Number(cols[1]);
            if (label && !isNaN(value)) {
                result.push({ label, value });
            }
        }
    }

    return { data: result, seriesNames };
}

/**
 * Parse JSON array into DataPoint[].
 * Supports: [{label, value}], [{name, count}], [[label, value]], etc.
 */
export function parseJSON(text: string): ParseResult {
    try {
        const data = JSON.parse(text);
        if (!Array.isArray(data)) return { data: [] };

        const points = data
            .map((item: unknown) => {
                if (Array.isArray(item) && item.length >= 2) {
                    if (item.length >= 3) {
                        // Multi-series: [label, val1, val2, ...]
                        const values = item.slice(1).map(Number).filter((v: number) => !isNaN(v));
                        return { label: String(item[0]), value: values.reduce((s: number, v: number) => s + v, 0), values };
                    }
                    return { label: String(item[0]), value: Number(item[1]) };
                }
                if (typeof item === "object" && item !== null) {
                    const obj = item as Record<string, unknown>;
                    const label = String(obj.label ?? obj.name ?? obj.category ?? obj.key ?? "");
                    // Check for values array
                    if (Array.isArray(obj.values)) {
                        const values = (obj.values as unknown[]).map(Number).filter((v) => !isNaN(v));
                        return { label, value: values.reduce((s, v) => s + v, 0), values };
                    }
                    const value = Number(obj.value ?? obj.count ?? obj.amount ?? obj.total ?? 0);
                    if (label && !isNaN(value)) return { label, value };
                }
                return null;
            })
            .filter((d): d is DataPoint => d !== null);

        return { data: points };
    } catch {
        return { data: [] };
    }
}

/**
 * Auto-detect format and parse.
 */
export function parseData(text: string): ParseResult {
    const trimmed = text.trim();
    if (trimmed.startsWith("[")) {
        const result = parseJSON(trimmed);
        if (result.data.length > 0) return result;
    }
    return parseCSV(trimmed);
}
