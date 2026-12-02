import type { PaletteEntry } from "../types";

export const PALETTES: PaletteEntry[] = [
    {
        name: "Default",
        colors: ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"],
    },
    {
        name: "Pastel",
        colors: ["#A8DADC", "#F4A261", "#E76F51", "#264653", "#2A9D8F", "#E9C46A", "#D4A5A5", "#9DC5BB", "#C8B6FF", "#FFD6A5"],
    },
    {
        name: "Vivid",
        colors: ["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4", "#FFEAA7", "#DDA0DD", "#98D8C8", "#F7DC6F", "#A29BFE", "#FD79A8"],
    },
    {
        name: "Ocean",
        colors: ["#0077B6", "#00B4D8", "#90E0EF", "#CAF0F8", "#023E8A", "#0096C7", "#48CAE4", "#ADE8F4", "#03045E", "#0077B6"],
    },
    {
        name: "Sunset",
        colors: ["#F94144", "#F3722C", "#F8961E", "#F9844A", "#F9C74F", "#90BE6D", "#43AA8B", "#577590", "#277DA1", "#4D194D"],
    },
    {
        name: "Monochrome",
        colors: ["#2D3436", "#636E72", "#B2BEC3", "#DFE6E9", "#4A4A4A", "#7F8C8D", "#95A5A6", "#BDC3C7", "#ECF0F1", "#34495E"],
    },
    {
        name: "Corporate",
        colors: ["#1B4F72", "#2E86C1", "#85C1E9", "#D4E6F1", "#1A5276", "#5DADE2", "#AED6F1", "#EBF5FB", "#154360", "#1F618D"],
    },
    {
        name: "Neon",
        colors: ["#FF00FF", "#00FFFF", "#FFFF00", "#FF1493", "#00FF7F", "#FF4500", "#7B68EE", "#00FA9A", "#FF6347", "#40E0D0"],
    },
];

export function getPalette(name: string): string[] {
    const p = PALETTES.find((p) => p.name === name);
    return p ? p.colors : PALETTES[0].colors;
}

export function getColor(palette: string[], index: number): string {
    return palette[index % palette.length];
}
