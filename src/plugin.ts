/**
 * plugin.ts — Pixso QuickJS sandbox executor for Pixso Chart.
 *
 * Receives ChartSpec specs from the native Pixso inspector UI, builds
 * platform-agnostic ChartOp[] geometry, creates native editable Pixso shapes
 * in painter's order, and supports Smart Update in place via pluginData.
 */

import type { ChartSpec, PluginMessage } from "./types";
import type { ChartOp } from "./charts/donut";
import { buildDonutChart } from "./charts/donut";
import { buildBarChart, buildHorizontalBarChart } from "./charts/bar";
import { buildLineChart } from "./charts/line";
import { buildAreaChart } from "./charts/area";
import { buildRadarChart } from "./charts/radar";
import { buildMixedChart } from "./charts/mixed";
import { buildScatterChart } from "./charts/scatter";

const PLUGIN_DATA_SPEC = "pixso-chart-spec";
const PLUGIN_DATA_VER = "pixso-chart-version";
const CURRENT_VERSION = "1.0.0";

// Open native Pixso inspector UI with live Pixso theme variables
pixso.showUI(__html__, {
  width: 368,
  height: 740,
  themeColors: true,
});

// ─── Color & Font Helpers ──────────────────────

function hexToRgb01(hex?: string): { r: number; g: number; b: number } {
  const clean = (hex || "#000000").trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return { r: 0, g: 0, b: 0 };
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

function solidPaint(hex: string, opacity = 1) {
  return {
    type: "SOLID" as const,
    color: hexToRgb01(hex),
    opacity,
  };
}

function rgb01ToHex(c?: { r: number; g: number; b: number }): string | undefined {
  if (!c) return undefined;
  const to2 = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${to2(c.r)}${to2(c.g)}${to2(c.b)}`;
}

const fontCache = new Map<string, { family: string; style: string }>();

function candidateStylesForWeight(weight?: string): string[] {
  const n = parseInt(weight || "400", 10) || 400;
  if (n >= 800) return ["Extra Bold", "ExtraBold", "Black", "Bold", "Semi Bold", "SemiBold", "Regular"];
  if (n >= 700) return ["Bold", "Semi Bold", "SemiBold", "Medium", "Regular"];
  if (n >= 600) return ["Semi Bold", "SemiBold", "Bold", "Medium", "Regular"];
  if (n >= 500) return ["Medium", "Semi Bold", "SemiBold", "Regular"];
  if (n <= 300) return ["Light", "Thin", "Regular"];
  return ["Regular", "Normal"];
}

function styleToWeight(style: string): string {
  const s = style.toLowerCase();
  if (s.includes("black") || s.includes("heavy")) return "900";
  if (s.includes("extrabold") || s.includes("extra bold")) return "800";
  if (s.includes("semibold") || s.includes("semi bold") || s.includes("demibold")) return "600";
  if (s.includes("bold")) return "700";
  if (s.includes("medium")) return "500";
  if (s.includes("extralight") || s.includes("extra light")) return "200";
  if (s.includes("light")) return "300";
  if (s.includes("thin")) return "100";
  return "400";
}

async function resolvePixsoFont(
  requestedFamily?: string,
  requestedWeight?: string
): Promise<{ family: string; style: string }> {
  const family = (requestedFamily || "Inter").trim() || "Inter";
  const weight = requestedWeight || "400";
  const key = `${family}|${weight}`;
  const cached = fontCache.get(key);
  if (cached) return cached;

  const styles = candidateStylesForWeight(weight);
  const familiesToTry = [family];
  if (family.toLowerCase() !== "inter") familiesToTry.push("Inter");
  familiesToTry.push("Roboto", "Arial");

  for (const fam of familiesToTry) {
    for (const style of styles) {
      try {
        await pixso.loadFontAsync({ family: fam, style });
        const res = { family: fam, style };
        fontCache.set(key, res);
        return res;
      } catch {
        // Try next style/family
      }
    }
  }

  const fallback = { family: "Inter", style: "Regular" };
  try {
    await pixso.loadFontAsync(fallback);
  } catch {
    // Ignore
  }
  fontCache.set(key, fallback);
  return fallback;
}

async function sendFontsCatalog() {
  try {
    if (typeof pixso.listAvailableFontsAsync !== "function") return;
    const rawFonts: Array<{ fontName: { family: string; style: string } }> =
      await pixso.listAvailableFontsAsync();
    const byFamily = new Map<string, Set<string>>();
    for (const entry of rawFonts) {
      const fam = entry?.fontName?.family;
      const sty = entry?.fontName?.style || "Regular";
      if (!fam || fam.startsWith(".")) continue;
      if (/italic|oblique/i.test(sty)) continue;
      if (!byFamily.has(fam)) byFamily.set(fam, new Set());
      byFamily.get(fam)!.add(styleToWeight(sty));
    }
    const preferred = [
      "Inter",
      "Roboto",
      "Open Sans",
      "Noto Sans",
      "Montserrat",
      "Source Sans Pro",
      "Work Sans",
      "Poppins",
      "Lato",
      "Plus Jakarta Sans",
      "IBM Plex Sans",
      "Arial",
      "Helvetica Neue",
    ];
    const fonts = [...byFamily.entries()]
      .map(([family, ws]) => ({
        family,
        weights: [...ws].sort((a, b) => Number(a) - Number(b)),
      }))
      .sort((a, b) => {
        const ai = preferred.indexOf(a.family);
        const bi = preferred.indexOf(b.family);
        if (ai >= 0 && bi >= 0) return ai - bi;
        if (ai >= 0) return -1;
        if (bi >= 0) return 1;
        return a.family.localeCompare(b.family);
      })
      .slice(0, 120);

    if (fonts.length > 0) {
      pixso.ui.postMessage({ kind: "fonts", fonts });
    }
  } catch (err) {
    console.warn("[pixso-chart] Could not load font catalog:", err);
  }
}

// ─── Selection Sync ────────────────────────────

function syncSelectionToUI() {
  try {
    const sel: any[] = pixso.currentPage?.selection || [];
    if (sel.length === 1) {
      const node = sel[0];
      let specJson = "";
      try {
        specJson = node.getPluginData?.(PLUGIN_DATA_SPEC) || "";
      } catch {
        specJson = "";
      }
      if (specJson || node.name?.startsWith("Chart: ")) {
        let spec: ChartSpec | null = null;
        try {
          if (specJson) spec = JSON.parse(specJson);
        } catch (e) {
          console.warn("[pixso-chart] Bad pluginData:", e);
        }
        pixso.ui.postMessage({
          kind: "chart-selected",
          spec,
          groupId: node.id,
          x: node.x,
          y: node.y,
        });
        return;
      }
    }
    pixso.ui.postMessage({ kind: "chart-deselected" });
  } catch {
    // Ignore transient selection errors
  }
}

pixso.on("selectionchange", syncSelectionToUI);

// ─── Chart Builder Dispatch ────────────────────

function buildFromSpec(spec: ChartSpec): ChartOp[] {
  switch (spec.type) {
    case "donut":
      return buildDonutChart(spec);
    case "bar":
      return spec.horizontalBar
        ? buildHorizontalBarChart(spec)
        : buildBarChart(spec);
    case "line":
      return buildLineChart(spec);
    case "area":
      return buildAreaChart(spec);
    case "radar":
      return buildRadarChart(spec);
    case "mixed":
      return buildMixedChart(spec);
    case "scatter":
      return buildScatterChart(spec);
    default:
      return buildDonutChart(spec);
  }
}

// ─── Message Handler ───────────────────────────

interface TextOverride {
  dx: number;
  dy: number;
  text?: string;
  fontName?: { family: string; style: string };
  fontSize?: number;
  fillColor?: string;
}

pixso.ui.onmessage = async (message: PluginMessage | { kind: "ui-ready" }) => {
  if (!message || typeof message !== "object") return;

  if (message.kind === "ui-ready") {
    void sendFontsCatalog();
    syncSelectionToUI();
    return;
  }

  if (message.kind === "generate" || message.kind === "update") {
    try {
      const spec = message.spec;
      let overrideX: number | undefined;
      let overrideY: number | undefined;

      let oldRotation: number | undefined;
      let oldOpacity: number | undefined;
      let oldBlendMode: string | undefined;
      let oldEffects: any[] | undefined;
      let oldGroupName: string | undefined;
      let oldExportSettings: any[] | undefined;
      const hiddenSubGroups = new Set<string>();
      const textOverrides = new Map<string, TextOverride>();
      let oldDataCount = -1;
      let oldSpecData: any = null;

      if (message.kind === "update" && message.groupId) {
        const oldGroup = pixso.getNodeById(message.groupId);
        if (oldGroup) {
          overrideX = oldGroup.x;
          overrideY = oldGroup.y;

          try {
            if (typeof oldGroup.rotation === "number" && oldGroup.rotation !== 0) {
              oldRotation = oldGroup.rotation;
            }
          } catch {}

          try {
            if (
              typeof oldGroup.opacity === "number" &&
              oldGroup.opacity >= 0 &&
              oldGroup.opacity < 1
            ) {
              oldOpacity = oldGroup.opacity;
            }
          } catch {}

          try {
            if (
              oldGroup.blendMode &&
              oldGroup.blendMode !== "PASS_THROUGH" &&
              oldGroup.blendMode !== "NORMAL"
            ) {
              oldBlendMode = oldGroup.blendMode;
            }
          } catch {}

          try {
            if (Array.isArray(oldGroup.effects) && oldGroup.effects.length > 0) {
              oldEffects = oldGroup.effects.map((e: any) => ({ ...e }));
            }
          } catch {}

          try {
            const defaultName = `Chart: ${spec.type}`;
            if (oldGroup.name && oldGroup.name !== defaultName) {
              oldGroupName = oldGroup.name;
            }
          } catch {}

          try {
            if (
              Array.isArray(oldGroup.exportSettings) &&
              oldGroup.exportSettings.length > 0
            ) {
              oldExportSettings = oldGroup.exportSettings.map((e: any) => ({ ...e }));
            }
          } catch {}

          try {
            const rawOld = oldGroup.getPluginData?.(PLUGIN_DATA_SPEC) || "{}";
            const parsedOld = JSON.parse(rawOld);
            if (parsedOld.data?.length) oldDataCount = parsedOld.data.length;
            oldSpecData = parsedOld;
          } catch {}

          // Canvas Resize → Refit (>2% difference from saved spec size)
          try {
            const savedW = oldSpecData?.width || spec.width;
            const savedH = oldSpecData?.height || spec.height;
            if (oldGroup.width && oldGroup.height && savedW && savedH) {
              const sx = oldGroup.width / savedW;
              const sy = oldGroup.height / savedH;
              if (Math.abs(sx - 1) > 0.02 || Math.abs(sy - 1) > 0.02) {
                spec.width = Math.round(oldGroup.width);
                spec.height = Math.round(oldGroup.height);
              }
            }
          } catch {}

          // Capture hidden sub-groups and text overrides
          try {
            const groupX = oldGroup.x || 0;
            const groupY = oldGroup.y || 0;

            const captureTexts = (parent: any, prefix: string) => {
              const kids: any[] = Array.isArray(parent.children) ? parent.children : [];
              for (const child of kids) {
                if (child.visible === false && child.name) {
                  hiddenSubGroups.add(child.name);
                }
                if (child.type === "TEXT" && child.name) {
                  const key = prefix ? `${prefix}/${child.name}` : child.name;
                  const ov: TextOverride = {
                    dx: (child.x || 0) - groupX,
                    dy: (child.y || 0) - groupY,
                  };
                  try {
                    if (typeof child.characters === "string" && child.characters) {
                      ov.text = child.characters;
                    }
                  } catch {}
                  try {
                    if (child.fontName && typeof child.fontName === "object" && child.fontName.family) {
                      ov.fontName = {
                        family: child.fontName.family,
                        style: child.fontName.style || "Regular",
                      };
                    }
                    if (typeof child.fontSize === "number") {
                      ov.fontSize = child.fontSize;
                    }
                    const f0 = Array.isArray(child.fills) ? child.fills[0] : null;
                    if (f0?.type === "SOLID" && f0.color) {
                      ov.fillColor = rgb01ToHex(f0.color);
                    }
                  } catch {}
                  textOverrides.set(key, ov);
                }
                if (Array.isArray(child.children)) {
                  captureTexts(child, child.name || prefix);
                }
              }
            };
            captureTexts(oldGroup, "");
          } catch {}

          try {
            oldGroup.remove();
          } catch (e) {
            console.warn("[pixso-chart] Could not remove old group:", e);
          }
        }
      }

      const ops = buildFromSpec(spec);
      const isUpdate = message.kind === "update";
      const result = await executeOps(
        ops,
        spec.width,
        spec.height,
        spec.title || spec.type,
        spec.fontFamily,
        spec.fontWeight,
        overrideX,
        overrideY,
        isUpdate
      );

      if (result.group) {
        result.group.setPluginData(PLUGIN_DATA_SPEC, JSON.stringify(spec));
        result.group.setPluginData(PLUGIN_DATA_VER, CURRENT_VERSION);

        if (oldRotation !== undefined) {
          try {
            result.group.rotation = oldRotation;
          } catch {}
        }
        if (oldOpacity !== undefined) {
          try {
            result.group.opacity = oldOpacity;
          } catch {}
        }
        if (oldBlendMode) {
          try {
            result.group.blendMode = oldBlendMode;
          } catch {}
        }
        if (oldEffects) {
          try {
            result.group.effects = oldEffects;
          } catch {}
        }
        if (oldGroupName) {
          try {
            result.group.name = oldGroupName;
          } catch {}
        }
        if (oldExportSettings) {
          try {
            result.group.exportSettings = oldExportSettings;
          } catch {}
        }

        // Restore hidden sub-groups & manual text edits (positions only if layout unchanged)
        if (isUpdate) {
          try {
            const newGroupX = result.group.x || 0;
            const newGroupY = result.group.y || 0;
            const layoutUnchanged = Boolean(
              oldSpecData &&
                oldSpecData.type === spec.type &&
                oldSpecData.width === spec.width &&
                oldSpecData.height === spec.height &&
                Boolean(oldSpecData.title) === Boolean(spec.title) &&
                Boolean(oldSpecData.showLegend) === Boolean(spec.showLegend) &&
                Boolean(oldSpecData.showLabels) === Boolean(spec.showLabels) &&
                Boolean(oldSpecData.showGridValues) === Boolean(spec.showGridValues) &&
                oldSpecData.barMode === spec.barMode &&
                Boolean(oldSpecData.horizontalBar) === Boolean(spec.horizontalBar) &&
                oldSpecData.donutThickness === spec.donutThickness &&
                oldSpecData.startAngle === spec.startAngle
            );

            const restoreTexts = async (parent: any, prefix: string) => {
              const kids: any[] = Array.isArray(parent.children) ? parent.children : [];
              for (const child of kids) {
                if (child.name && hiddenSubGroups.has(child.name)) {
                  child.visible = false;
                }
                if (
                  child.type === "TEXT" &&
                  child.name &&
                  oldDataCount === spec.data.length
                ) {
                  const key = prefix ? `${prefix}/${child.name}` : child.name;
                  const saved = textOverrides.get(key);
                  if (saved) {
                    if (layoutUnchanged) {
                      child.x = newGroupX + saved.dx;
                      child.y = newGroupY + saved.dy;
                    }
                    if (saved.fontName) {
                      try {
                        await pixso.loadFontAsync(saved.fontName);
                        child.fontName = saved.fontName;
                      } catch {}
                    }
                    if (saved.text) {
                      try {
                        const autoText = child.characters || "";
                        let expectedOldText = autoText;
                        if (oldSpecData) {
                          const name = child.name || "";
                          const labelMatch = name.match(/^Label: (.+)$/);
                          const valueMatch = name.match(/^Value: (.+)$/);
                          if (labelMatch) {
                            const oldDp = oldSpecData.data?.find(
                              (d: any) => d.label === labelMatch[1]
                            );
                            if (oldDp) expectedOldText = oldDp.label;
                          } else if (valueMatch) {
                            const dpName = valueMatch[1].split("/")[0];
                            const oldDp = oldSpecData.data?.find(
                              (d: any) => d.label === dpName
                            );
                            if (oldDp) expectedOldText = String(oldDp.value);
                          } else if (name === "Title") {
                            expectedOldText = oldSpecData.title || "";
                          }
                        }
                        if (saved.text !== expectedOldText && saved.text !== autoText) {
                          child.characters = saved.text;
                        }
                      } catch {}
                    }
                    if (typeof saved.fontSize === "number") {
                      try {
                        child.fontSize = saved.fontSize;
                      } catch {}
                    }
                    if (saved.fillColor) {
                      try {
                        child.fills = [solidPaint(saved.fillColor, 1)];
                      } catch {}
                    }
                  }
                }
                if (Array.isArray(child.children)) {
                  await restoreTexts(child, child.name || prefix);
                }
              }
            };
            await restoreTexts(result.group, "");
          } catch {}
        }

        // Keep new/updated chart selected
        try {
          pixso.currentPage.selection = [result.group];
        } catch {}
      }

      pixso.ui.postMessage({
        kind: "result",
        success: true,
        elementCount: result.count,
        groupId: result.group?.id,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error("[pixso-chart] Generation error:", msg);
      pixso.ui.postMessage({
        kind: "result",
        success: false,
        elementCount: 0,
        error: msg,
      });
    }
  }
};

// ─── Execute ChartOps on Pixso Canvas ──────────

async function executeOps(
  ops: ChartOp[],
  chartW: number,
  chartH: number,
  chartName: string,
  fontFamily?: string,
  specFontWeight?: string,
  overrideX?: number,
  overrideY?: number,
  isUpdate?: boolean
): Promise<{ count: number; group: any }> {
  const page = pixso.currentPage;
  if (!page) return { count: 0, group: null };

  // Center new chart in current viewport (or preserve position on update)
  let offsetX = 0;
  let offsetY = 0;
  if (overrideX !== undefined && overrideY !== undefined) {
    offsetX = overrideX;
    offsetY = overrideY;
  } else {
    try {
      const vc = pixso.viewport.center;
      offsetX = Math.round(vc.x - chartW / 2);
      offsetY = Math.round(vc.y - chartH / 2);
    } catch {
      offsetX = 0;
      offsetY = 0;
    }
  }

  const groupBuckets = new Map<string, any[]>();
  const ungrouped: any[] = [];

  // Invisible bounding rect at bottom of group to enforce exact chart W × H
  let boundingRect: any = null;
  try {
    boundingRect = pixso.createRectangle();
    boundingRect.name = "Bounds";
    boundingRect.x = offsetX;
    boundingRect.y = offsetY;
    boundingRect.resize(Math.max(1, chartW), Math.max(1, chartH));
    boundingRect.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 0 }];
    boundingRect.opacity = 0;
    page.appendChild(boundingRect);
  } catch {}

  for (const op of ops) {
    try {
      let node: any = null;
      switch (op.kind) {
        case "create_shape_svg": {
          node = pixso.createNodeFromSvg(op.svg);
          if (node) {
            node.name = op.name;
            node.x = offsetX + op.x;
            node.y = offsetY + op.y;
            try {
              node.fills = [];
            } catch {}
            try {
              node.clipsContent = false;
            } catch {}
            page.appendChild(node);
          }
          break;
        }

        case "create_text": {
          const weight = op.fontWeight || specFontWeight || "400";
          const resolvedFont = await resolvePixsoFont(fontFamily, weight);
          node = pixso.createText();
          if (node) {
            node.name = op.name;
            node.fontName = resolvedFont;
            node.characters = op.text;
            node.fontSize = op.fontSize || 12;
            node.fills = [solidPaint(op.color || "#333333", 1)];

            if (op.align === "center") {
              node.textAlignHorizontal = "CENTER";
              node.textAutoResize = "HEIGHT";
              node.resize(Math.max(12, op.width), Math.max(12, op.height));
            } else if (op.align === "right") {
              node.textAlignHorizontal = "RIGHT";
              node.textAutoResize = "HEIGHT";
              node.resize(Math.max(12, op.width), Math.max(12, op.height));
            } else {
              node.textAlignHorizontal = "LEFT";
              node.textAutoResize = "WIDTH_AND_HEIGHT";
            }

            node.x = offsetX + op.x;
            node.y = offsetY + op.y;
            page.appendChild(node);
          }
          break;
        }

        case "create_rect": {
          node = pixso.createRectangle();
          if (node) {
            node.name = op.name;
            node.x = offsetX + op.x;
            node.y = offsetY + op.y;
            node.resize(Math.max(0.5, op.width), Math.max(0.5, op.height));
            node.fills = [solidPaint(op.fill, 1)];

            if (
              op.borderRadiusTopLeft != null ||
              op.borderRadiusTopRight != null ||
              op.borderRadiusBottomLeft != null ||
              op.borderRadiusBottomRight != null
            ) {
              node.topLeftRadius = op.borderRadiusTopLeft ?? 0;
              node.topRightRadius = op.borderRadiusTopRight ?? 0;
              node.bottomLeftRadius = op.borderRadiusBottomLeft ?? 0;
              node.bottomRightRadius = op.borderRadiusBottomRight ?? 0;
            } else if (op.cornerRadius != null && op.cornerRadius > 0) {
              node.cornerRadius = op.cornerRadius;
            }

            if (op.strokeColor && op.strokeWidth && op.strokeWidth > 0) {
              node.strokes = [solidPaint(op.strokeColor, 1)];
              node.strokeWeight = op.strokeWidth;
              try {
                node.strokeAlign = "CENTER";
              } catch {}
            }

            page.appendChild(node);
          }
          break;
        }
      }

      if (node) {
        const groupName = (op as any).group;
        if (groupName) {
          if (!groupBuckets.has(groupName)) groupBuckets.set(groupName, []);
          groupBuckets.get(groupName)!.push(node);
        } else {
          ungrouped.push(node);
        }
      }
    } catch (opErr) {
      console.warn("[pixso-chart] Op failed:", op.kind, opErr);
    }
  }

  // Pixso painter's order: index 0 = BOTTOM, last = TOP
  const allNodes: any[] = [];
  if (boundingRect) allNodes.push(boundingRect);

  const groupOrder = [
    "Grid",
    "Data",
    "Bars",
    "Segments",
    "Center",
    "Values",
    "Labels",
    "Legend",
    "Title",
  ];
  const orderedKeys = groupOrder.filter((k) => groupBuckets.has(k));
  for (const k of groupBuckets.keys()) {
    if (!orderedKeys.includes(k)) orderedKeys.push(k);
  }

  for (const key of orderedKeys) {
    const shapes = groupBuckets.get(key)!;
    if (shapes.length === 0) continue;
    if (shapes.length > 1) {
      try {
        const subGroup = pixso.group(shapes, page);
        subGroup.name = key;
        allNodes.push(subGroup);
      } catch {
        allNodes.push(...shapes);
      }
    } else {
      allNodes.push(shapes[0]);
    }
  }

  allNodes.push(...ungrouped);

  let mainGroup: any = null;
  if (allNodes.length > 0) {
    try {
      mainGroup = pixso.group(allNodes, page);
      mainGroup.name = `Chart: ${chartName}`;
    } catch (err) {
      console.warn("[pixso-chart] Main group failed:", err);
      mainGroup = allNodes[0];
    }
  }

  if (!isUpdate && mainGroup) {
    try {
      pixso.viewport.scrollAndZoomIntoView([mainGroup]);
    } catch {}
  }

  const total =
    [...groupBuckets.values()].reduce((s, a) => s + a.length, 0) +
    ungrouped.length +
    (boundingRect ? 1 : 0);

  return { count: total, group: mainGroup };
}
