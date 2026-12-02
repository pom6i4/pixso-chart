import type { DataPoint, ChartType } from "../types";

const LABELS_GENERAL = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
const LABELS_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SERIES_NAMES = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10"];

export interface RandomDataResult {
    data: DataPoint[];
    seriesNames?: string[];
}

export function generateRandomData(type: ChartType, count?: number, multiSeries?: boolean, seriesCount?: number): RandomDataResult {
    const n = count ?? (type === "radar" ? 6 : type === "donut" ? 5 : 7);

    if (type === "line" || type === "area") {
        const labels = LABELS_GENERAL.slice(0, n);
        if (multiSeries) {
            const sc = seriesCount ?? 3;
            const names = SERIES_NAMES.slice(0, sc);
            const data = labels.map((label) => {
                const values = Array.from({ length: sc }, () =>
                    Math.round(10 + Math.random() * 80)
                );
                return { label, value: values[0], values };
            });
            return { data, seriesNames: names };
        }
        // Single series — trending
        let value = 20 + Math.random() * 30;
        const data = labels.map((label) => {
            value += (Math.random() - 0.4) * 15;
            value = Math.max(5, value);
            return { label, value: Math.round(value) };
        });
        return { data };
    }

    if (type === "donut") {
        const labels = LABELS_GENERAL.slice(0, n);
        const data = labels.map((label) => ({
            label,
            value: Math.round(10 + Math.random() * 40),
        }));
        return { data };
    }

    if (type === "radar") {
        const labels = LABELS_GENERAL.slice(0, n);
        if (multiSeries) {
            const sc = seriesCount ?? 3;
            const names = SERIES_NAMES.slice(0, sc);
            const data = labels.map((label) => {
                const values = Array.from({ length: sc }, () =>
                    Math.round(20 + Math.random() * 80)
                );
                return { label, value: values[0], values };
            });
            return { data, seriesNames: names };
        }
        const data = labels.map((label) => ({
            label,
            value: Math.round(20 + Math.random() * 80),
        }));
        return { data };
    }

    if (type === "mixed") {
        // Mixed: always multi-series (series 0 = bars, series 1+ = lines)
        const labels = LABELS_GENERAL.slice(0, n);
        const sc = seriesCount ?? 2;
        const names = SERIES_NAMES.slice(0, sc);
        const data = labels.map((label) => {
            const barVal = Math.round(20 + Math.random() * 60);
            const values = [barVal, ...Array.from({ length: sc - 1 }, () =>
                Math.round(20 + Math.random() * 60)
            )];
            return { label, value: values[0], values };
        });
        return { data, seriesNames: names.slice(0, sc) };
    }

    // bar (default)
    const labels = LABELS_GENERAL.slice(0, n);

    if (multiSeries) {
        // Multi-series for stacked/grouped bar
        const sc = seriesCount ?? 3;
        const names = SERIES_NAMES.slice(0, sc);
        const data = labels.map((label) => {
            const values = Array.from({ length: sc }, () =>
                Math.round(10 + Math.random() * 50)
            );
            return {
                label,
                value: values.reduce((s, v) => s + v, 0),
                values,
            };
        });
        return { data, seriesNames: names };
    }

    const data = labels.map((label) => ({
        label,
        value: Math.round(10 + Math.random() * 90),
    }));
    return { data };
}
