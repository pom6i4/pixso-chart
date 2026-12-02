/**
 * main.ts — UI controller for Pixso Chart.
 *
 * Bridges the native Pixso inspector UI iframe <-> Pixso QuickJS sandbox
 * via parent.postMessage({ pluginMessage }, "*") and synchronizes Dark/Light
 * themes dynamically from Pixso's injected --color-* CSS variables.
 */

import "./ui.css";
import type { ChartSpec, ChartType, DataPoint, PaletteEntry } from "./types";
import { PALETTES } from "./data/palettes";
import { generateRandomData } from "./data/random";
import { parseData } from "./data/parser";
import type { ParseResult } from "./data/parser";

// ─── Native Pixso Theme Sync ───────────────────

function parseColorLuminance(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  let r: number, g: number, b: number;
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      r = parseInt(h[0] + h[0], 16);
      g = parseInt(h[1] + h[1], 16);
      b = parseInt(h[2] + h[2], 16);
    } else {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    }
  } else {
    const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
    if (!rgbMatch) return null;
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
  }
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function syncPixsoTheme(): void {
  const styles = getComputedStyle(document.documentElement);
  const popoverBg = styles.getPropertyValue("--color-bg-popover").trim();
  const canvasBg = styles.getPropertyValue("--color-bg-canvas").trim();

  let isDark: boolean | null = null;
  const lum = parseColorLuminance(popoverBg) ?? parseColorLuminance(canvasBg);
  if (lum !== null) {
    isDark = lum < 0.45;
  }

  if (isDark === null) {
    isDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  }

  document.documentElement.dataset.theme = isDark ? "dark" : "light";
}

syncPixsoTheme();
try {
  new MutationObserver(syncPixsoTheme).observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
  });
} catch {
  // Ignore if MutationObserver unavailable
}

function postToPlugin(pluginMessage: unknown): void {
  parent.postMessage({ pluginMessage }, "*");
}

// ─── State ─────────────────────────────────────

let currentType: ChartType = "donut";
let currentData: DataPoint[] = generateRandomData("donut").data;
let currentSeriesNames: string[] = [];
let currentPalette = PALETTES[0].name;
let currentColors: string[] = [...PALETTES[0].colors];
let isCustom = false;
let editGroupId: string | null = null;
let pendingCsvData: DataPoint[] = [];
let pendingCsvSeriesNames: string[] = [];

// ─── User presets (localStorage) ───────────────

const PRESET_KEY = "pixso-chart-presets";
function loadPresets(): PaletteEntry[] {
  try {
    return JSON.parse(localStorage.getItem(PRESET_KEY) || "[]");
  } catch {
    return [];
  }
}
function savePresets(presets: PaletteEntry[]) {
  try {
    localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors
  }
}

// ─── DOM helpers ───────────────────────────────

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const $$ = (sel: string) => document.querySelectorAll(sel);

function updateSeriesButtons(type: ChartType, barMode?: string) {
  const addBtn = document.getElementById("btn-add-series");
  const rmBtn = document.getElementById("btn-remove-series");
  const groupSizeField = document.getElementById("field-stackgroupsize");
  let show = false;
  let label = "Series";

  const mode =
    type === "bar"
      ? barMode ?? ($("opt-barmode") as HTMLSelectElement)?.value ?? "single"
      : "single";

  if (
    type === "line" ||
    type === "area" ||
    type === "radar" ||
    type === "mixed" ||
    type === "scatter"
  ) {
    show = true;
  } else if (type === "bar") {
    show = mode !== "single";
    if (mode === "stacked") label = "Stack";
  }

  if (addBtn) {
    addBtn.style.display = show ? "" : "none";
    addBtn.textContent = `+ ${label}`;
  }
  if (rmBtn) {
    rmBtn.style.display = show ? "" : "none";
    rmBtn.textContent = `− ${label}`;
  }
  if (groupSizeField) {
    groupSizeField.style.display =
      type === "bar" && mode === "stacked-grouped" ? "" : "none";
  }
}

function init() {
  // Chart type buttons
  $$(".chart-type-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = (btn as HTMLElement).dataset.type as ChartType;
      if (type) selectType(type);
    });
  });

  // Palette select — built-in + user presets
  rebuildPaletteSelect();
  const paletteSel = $("palette-select") as HTMLSelectElement;
  paletteSel.addEventListener("change", () => {
    const name = paletteSel.value;
    currentPalette = name;
    const builtin = PALETTES.find((p) => p.name === name);
    const preset = loadPresets().find((p) => p.name === name);
    const found = builtin || preset;
    if (found) {
      currentColors = [...found.colors];
      isCustom = false;
    }
    renderPalettePreview();
    updateDeleteBtn();
  });

  // Save preset
  $("btn-save-palette").addEventListener("click", () => {
    const nameInput = $("preset-name") as HTMLInputElement;
    const name = nameInput.value.trim();
    if (!name) return;
    const presets = loadPresets();
    const existing = presets.findIndex((p) => p.name === name);
    if (existing >= 0) {
      presets[existing].colors = [...currentColors];
    } else {
      presets.push({ name, colors: [...currentColors] });
    }
    savePresets(presets);
    currentPalette = name;
    isCustom = false;
    rebuildPaletteSelect();
    ($("palette-select") as HTMLSelectElement).value = name;
    nameInput.value = "";
    $("palette-save-row").style.display = "none";
    updateDeleteBtn();
  });

  // Delete preset
  $("btn-delete-palette").addEventListener("click", () => {
    const presets = loadPresets();
    const idx = presets.findIndex((p) => p.name === currentPalette);
    if (idx >= 0) {
      presets.splice(idx, 1);
      savePresets(presets);
      currentPalette = PALETTES[0].name;
      currentColors = [...PALETTES[0].colors];
      isCustom = false;
      rebuildPaletteSelect();
      ($("palette-select") as HTMLSelectElement).value = currentPalette;
      renderPalettePreview();
      updateDeleteBtn();
    }
  });

  // Random data button
  $("btn-random").addEventListener("click", () => {
    const barMode = ($("opt-barmode") as HTMLSelectElement)?.value || "single";
    const isBarMulti = currentType === "bar" && barMode !== "single";
    const sc = Math.max(1, currentData[0]?.values?.length ?? 1);
    const isFloating =
      currentType === "bar" &&
      (document.getElementById("opt-floating-bar") as HTMLInputElement)?.checked;
    const isLineAreaMulti =
      (currentType === "line" ||
        currentType === "area" ||
        currentType === "radar" ||
        currentType === "mixed" ||
        currentType === "scatter") &&
      document.getElementById("btn-add-series")?.style.display !== "none";
    const result = generateRandomData(
      currentType,
      undefined,
      isBarMulti || isLineAreaMulti,
      sc
    );

    if (isFloating) {
      result.data = result.data.map((dp) => {
        const low = Math.round(Math.random() * 30);
        const high = low + Math.round(10 + Math.random() * 50);
        return { ...dp, value: high, values: [low, high] };
      });
    }

    currentData = result.data;
    currentSeriesNames = result.seriesNames ?? [];
    renderDataTable();
  });

  // Bar mode change
  const barModeEl = document.getElementById("opt-barmode");
  if (barModeEl) {
    barModeEl.addEventListener("change", () => {
      updateSeriesButtons(currentType);
    });
  }

  // CSV / JSON paste toggle
  $("btn-paste").addEventListener("click", () => {
    const area = $("paste-area") as HTMLTextAreaElement;
    const parseBtn = $("btn-parse");
    const isHidden = area.style.display === "none";
    area.style.display = isHidden ? "block" : "none";
    parseBtn.style.display = isHidden ? "block" : "none";
    if (isHidden) area.focus();
  });

  $("btn-parse").addEventListener("click", () => doParse());

  const pasteArea = $("paste-area") as HTMLTextAreaElement;
  pasteArea.addEventListener("paste", () => {
    setTimeout(() => doParse(), 50);
  });

  function doParse() {
    const area = $("paste-area") as HTMLTextAreaElement;
    const parsed = parseData(area.value);
    if (parsed.data.length > 0) {
      pendingCsvData = parsed.data;
      pendingCsvSeriesNames = parsed.seriesNames ?? [];
      renderCsvPreview(parsed);
      area.style.display = "none";
      $("btn-parse").style.display = "none";
    }
  }

  $("csv-apply").addEventListener("click", () => {
    if (pendingCsvData.length > 0) {
      currentData = pendingCsvData;
      currentSeriesNames = pendingCsvSeriesNames;
      renderDataTable();
      pendingCsvData = [];
      pendingCsvSeriesNames = [];
    }
    $("csv-preview").style.display = "none";
    ($("paste-area") as HTMLTextAreaElement).value = "";
  });

  $("csv-cancel").addEventListener("click", () => {
    $("csv-preview").style.display = "none";
    pendingCsvData = [];
    pendingCsvSeriesNames = [];
    ($("paste-area") as HTMLTextAreaElement).value = "";
  });

  // Add row
  $("btn-add-row").addEventListener("click", () => {
    const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const nextLabel =
      currentData.length < ALPHA.length
        ? ALPHA[currentData.length]
        : `${currentData.length + 1}`;
    const isMulti = currentData.some((dp) => dp.values && dp.values.length > 1);
    if (isMulti) {
      const sc = currentData[0]?.values?.length ?? 1;
      const values = Array.from({ length: sc }, () =>
        Math.round(Math.random() * 50 + 10)
      );
      currentData.push({
        label: nextLabel,
        value: values.reduce((s, v) => s + v, 0),
        values,
      });
    } else {
      currentData.push({
        label: nextLabel,
        value: Math.round(Math.random() * 50 + 10),
      });
    }
    renderDataTable();
  });

  // + Series
  $("btn-add-series").addEventListener("click", () => {
    const existingCount = Math.max(
      currentSeriesNames.length,
      currentData[0]?.values?.length ?? 1
    );
    while (currentSeriesNames.length < existingCount) {
      currentSeriesNames.push(`S${currentSeriesNames.length + 1}`);
    }
    currentSeriesNames.push(`S${existingCount + 1}`);
    currentData.forEach((dp) => {
      if (!dp.values) dp.values = [dp.value];
      dp.values.push(Math.round(Math.random() * 50 + 10));
      dp.value = dp.values.reduce((s, v) => s + v, 0);
    });
    renderDataTable();
  });

  // − Series
  $("btn-remove-series").addEventListener("click", () => {
    const sc = currentData[0]?.values?.length ?? 1;
    if (sc <= 1) return;
    currentSeriesNames.pop();
    currentData.forEach((dp) => {
      if (dp.values && dp.values.length > 1) {
        dp.values.pop();
        dp.value = dp.values.reduce((s, v) => s + v, 0);
      }
    });
    renderDataTable();
  });

  // Create / Update CTA
  $("btn-generate").addEventListener("click", generate);

  // Live slider value labels
  const sliders: Array<[string, string, string]> = [
    ["opt-thickness", "val-thickness", "%"],
    ["opt-segcorner", "val-segcorner", "%"],
    ["opt-angle", "val-angle", "°"],
    ["opt-fontsize", "val-fontsize", "px"],
    ["opt-barwidth", "val-barwidth", "%"],
    ["opt-bargap", "val-bargap", "%"],
    ["opt-barcorner", "val-barcorner", "%"],
    ["opt-stackgroupsize", "val-stackgroupsize", ""],
    ["opt-linewidth-line", "val-linewidth-line", "px"],
    ["opt-linewidth-area", "val-linewidth-area", "px"],
    ["opt-linewidth-radar", "val-linewidth-radar", "px"],
    ["opt-pointsize-line", "val-pointsize-line", "px"],
    ["opt-pointsize-radar", "val-pointsize-radar", "px"],
    ["opt-fillopacity-area", "val-fillopacity-area", "%"],
    ["opt-fillopacity-radar", "val-fillopacity-radar", "%"],
    ["opt-gridlevels", "val-gridlevels", ""],
    ["opt-hgridlines", "val-hgridlines", ""],
    ["opt-vgridlines", "val-vgridlines", ""],
    ["opt-strokewidth", "val-strokewidth", "px"],
    ["opt-linewidth-mixed", "val-linewidth-mixed", "px"],
    ["opt-pointsize-mixed", "val-pointsize-mixed", "px"],
    ["opt-pointsize-scatter", "val-pointsize-scatter", "px"],
  ];
  for (const [sliderId, labelId, suffix] of sliders) {
    const slider = document.getElementById(sliderId) as HTMLInputElement;
    const label = document.getElementById(labelId);
    if (slider && label) {
      slider.addEventListener("input", () => {
        label.textContent = `${slider.value}${suffix}`;
      });
    }
  }

  // Listen for messages from Pixso QuickJS sandbox
  window.addEventListener("message", (event) => {
    const msg = event.data?.pluginMessage ?? event.data;
    if (!msg || typeof msg !== "object") return;

    if (msg.kind === "result") {
      const status = $("status");
      if (msg.success) {
        status.textContent = `Created ${msg.elementCount} elements`;
        status.className = "status success";
        if (msg.groupId) {
          editGroupId = msg.groupId;
          const btn = $("btn-generate");
          btn.textContent = "Update Chart";
          btn.classList.add("btn-update");
          setTimeout(() => {
            const chartName =
              ($("chart-title") as HTMLInputElement).value || currentType;
            status.textContent = `Editing: ${chartName}`;
            status.className = "status editing";
          }, 1800);
        } else {
          setTimeout(() => {
            status.textContent = "";
            status.className = "status";
          }, 3500);
        }
      } else {
        status.textContent = `Error: ${msg.error || "Unknown error"}`;
        status.className = "status error";
        setTimeout(() => {
          status.textContent = "";
          status.className = "status";
        }, 4500);
      }
    }

    if (msg.kind === "fonts" && Array.isArray(msg.fonts)) {
      populateFontSelect(msg.fonts);
    }

    if (msg.kind === "chart-selected") {
      editGroupId = msg.groupId;
      if (msg.spec) {
        populateUIFromSpec(msg.spec);
      }
      const btn = $("btn-generate");
      btn.textContent = "Update Chart";
      btn.classList.add("btn-update");
      const status = $("status");
      const chartName = msg.spec?.title || msg.spec?.type || "chart";
      status.textContent = `Editing: ${chartName}`;
      status.className = "status editing";
    }

    if (msg.kind === "chart-deselected") {
      editGroupId = null;
      const btn = $("btn-generate");
      btn.textContent = "Create Chart";
      btn.classList.remove("btn-update");
      const status = $("status");
      if (status.classList.contains("editing")) {
        status.textContent = "";
        status.className = "status";
      }
    }
  });

  // Initial render
  renderDataTable();
  renderPalettePreview();
  selectType("donut");

  // Signal sandbox that UI is ready for font catalog + current selection
  postToPlugin({ kind: "ui-ready" });
}

function selectType(type: ChartType, skipDataRegen = false) {
  currentType = type;
  $$(".chart-type-btn").forEach((btn) => {
    (btn as HTMLElement).classList.toggle(
      "active",
      (btn as HTMLElement).dataset.type === type
    );
  });
  if (!skipDataRegen) {
    const result = generateRandomData(type);
    currentData = result.data;
    currentSeriesNames = result.seriesNames ?? [];
    renderDataTable();
  }
  updateDesignControls(type);
}

function updateDesignControls(type: ChartType) {
  document.querySelectorAll(".design-ctrl").forEach((el) => {
    const charts = (el as HTMLElement).dataset.charts || "";
    const visible = charts.split(",").includes(type);
    (el as HTMLElement).style.display = visible ? "" : "none";
  });

  document.querySelectorAll(".display-toggle").forEach((el) => {
    const charts = (el as HTMLElement).dataset.charts || "";
    (el as HTMLElement).style.display = charts.split(",").includes(type)
      ? ""
      : "none";
  });

  document.querySelectorAll(".design-ctrl").forEach((el) => {
    const d = el as HTMLDetailsElement;
    const charts = d.dataset.charts || "";
    if (charts.split(",").includes(type)) {
      const headerTxt =
        d.querySelector(".accordion-header")?.textContent?.toLowerCase() || "";
      const isTypeSpecific = [
        "donut",
        "bar",
        "line",
        "area",
        "radar",
        "mixed",
        "scatter",
      ].includes(headerTxt);
      if (isTypeSpecific) {
        d.open = headerTxt === type;
      }
    }
  });

  updateSeriesButtons(type);
}

function renderCsvPreview(parsed: ParseResult) {
  const preview = $("csv-preview");
  const thead = $("csv-preview-thead") as HTMLTableSectionElement;
  const tbody = $("csv-preview-tbody") as HTMLTableSectionElement;
  const count = $("csv-preview-count");

  thead.innerHTML = "";
  tbody.innerHTML = "";

  const isMulti = parsed.data.some((dp) => dp.values && dp.values.length > 1);
  const seriesCount = isMulti
    ? Math.max(...parsed.data.map((dp) => dp.values?.length ?? 1))
    : 1;

  const hr = document.createElement("tr");
  hr.innerHTML = `<th>Label</th>`;
  if (isMulti) {
    for (let s = 0; s < seriesCount; s++) {
      hr.innerHTML += `<th>${parsed.seriesNames?.[s] || `S${s + 1}`}</th>`;
    }
  } else {
    hr.innerHTML += `<th>Value</th>`;
  }
  thead.appendChild(hr);

  parsed.data.forEach((dp) => {
    const tr = document.createElement("tr");
    let cells = `<td>${dp.label}</td>`;
    if (isMulti && dp.values) {
      for (let s = 0; s < seriesCount; s++) {
        cells += `<td>${dp.values[s] ?? 0}</td>`;
      }
    } else {
      cells += `<td>${dp.value}</td>`;
    }
    tr.innerHTML = cells;
    tbody.appendChild(tr);
  });

  count.textContent = `${parsed.data.length} rows`;
  preview.style.display = "block";
}

function renderDataTable() {
  const tbody = $("data-tbody") as HTMLTableSectionElement;
  const thead = document.getElementById(
    "data-thead"
  ) as HTMLTableSectionElement;
  tbody.innerHTML = "";

  const isMulti = currentData.some((dp) => dp.values && dp.values.length > 1);
  const seriesCount = isMulti
    ? Math.max(...currentData.map((dp) => dp.values?.length ?? 1))
    : 1;

  if (thead) {
    thead.innerHTML = "";
    const hr = document.createElement("tr");
    hr.innerHTML = `<th></th><th>Label</th>`;
    if (isMulti) {
      for (let s = 0; s < seriesCount; s++) {
        hr.innerHTML += `<th>${currentSeriesNames[s] || `S${s + 1}`}</th>`;
      }
    } else {
      hr.innerHTML += `<th>Value</th>`;
    }
    hr.innerHTML += `<th></th>`;
    thead.appendChild(hr);
  }

  currentData.forEach((dp, i) => {
    const color = currentColors[i % currentColors.length];
    const tr = document.createElement("tr");
    let valueCells = "";
    if (isMulti && dp.values) {
      for (let s = 0; s < seriesCount; s++) {
        valueCells += `<td><input class="data-series-val" data-i="${i}" data-s="${s}" type="number" value="${dp.values[s] ?? 0}" /></td>`;
      }
    } else {
      valueCells = `<td><input class="data-value" data-i="${i}" type="number" value="${dp.value}" /></td>`;
    }
    tr.innerHTML = `
      <td class="dot-cell"><span class="data-color-dot" data-i="${i}" style="background:${color}"></span></td>
      <td><input class="data-label" data-i="${i}" value="${dp.label}" /></td>
      ${valueCells}
      <td><button class="btn-del-row" data-i="${i}" type="button">×</button></td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll(".data-label").forEach((input) => {
    input.addEventListener("change", (e) => {
      const idx = Number((e.target as HTMLElement).dataset.i);
      currentData[idx].label = (e.target as HTMLInputElement).value;
    });
  });

  tbody.querySelectorAll(".data-value").forEach((input) => {
    input.addEventListener("change", (e) => {
      const idx = Number((e.target as HTMLElement).dataset.i);
      currentData[idx].value = Number((e.target as HTMLInputElement).value) || 0;
    });
  });

  tbody.querySelectorAll(".data-series-val").forEach((input) => {
    input.addEventListener("change", (e) => {
      const el = e.target as HTMLInputElement;
      const idx = Number(el.dataset.i);
      const serIdx = Number(el.dataset.s);
      if (!currentData[idx].values) currentData[idx].values = [];
      currentData[idx].values![serIdx] = Number(el.value) || 0;
      currentData[idx].value = currentData[idx].values!.reduce(
        (s, v) => s + v,
        0
      );
    });
  });

  tbody.querySelectorAll(".btn-del-row").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number((e.target as HTMLElement).dataset.i);
      currentData.splice(idx, 1);
      renderDataTable();
    });
  });

  tbody.onpaste = (e: ClipboardEvent) => {
    const text = e.clipboardData?.getData("text");
    if (text && (text.includes("\t") || text.includes(",") || text.includes(";"))) {
      e.preventDefault();
      const parsed = parseData(text);
      if (parsed.data.length > 0) {
        pendingCsvData = parsed.data;
        pendingCsvSeriesNames = parsed.seriesNames ?? [];
        renderCsvPreview(parsed);
      }
    }
  };

  const badge = $("data-count");
  badge.textContent = `${currentData.length} items`;
  badge.style.display = currentData.length > 0 ? "" : "none";
}

function updateDataDots() {
  document.querySelectorAll(".data-color-dot").forEach((dot) => {
    const i = Number((dot as HTMLElement).dataset.i);
    (dot as HTMLElement).style.background =
      currentColors[i % currentColors.length];
  });
}

function rebuildPaletteSelect() {
  const paletteSel = $("palette-select") as HTMLSelectElement;
  const prevVal = paletteSel.value;
  paletteSel.innerHTML = "";
  for (const p of PALETTES) {
    const opt = document.createElement("option");
    opt.value = p.name;
    opt.textContent = p.name;
    paletteSel.appendChild(opt);
  }
  const presets = loadPresets();
  if (presets.length > 0) {
    const sep = document.createElement("option");
    sep.disabled = true;
    sep.textContent = "── User Presets ──";
    paletteSel.appendChild(sep);
    for (const p of presets) {
      const opt = document.createElement("option");
      opt.value = p.name;
      opt.textContent = `★ ${p.name}`;
      paletteSel.appendChild(opt);
    }
  }
  if (prevVal) paletteSel.value = prevVal;
}

function updateDeleteBtn() {
  const isPreset = loadPresets().some((p) => p.name === currentPalette);
  ($("btn-delete-palette") as HTMLElement).style.display = isPreset
    ? "inline-flex"
    : "none";
}

function renderPalettePreview() {
  const preview = $("palette-preview");
  preview.innerHTML = "";
  currentColors.slice(0, 10).forEach((color, i) => {
    const wrap = document.createElement("div");
    wrap.className = "swatch-wrap";
    const dot = document.createElement("span");
    dot.className = "swatch";
    dot.style.background = color;
    const input = document.createElement("input");
    input.type = "color";
    input.className = "swatch-input";
    input.value = color;
    input.addEventListener("input", () => {
      currentColors[i] = input.value;
      dot.style.background = input.value;
      if (!isCustom) {
        isCustom = true;
        $("palette-save-row").style.display = "flex";
      }
      updateDataDots();
    });
    wrap.appendChild(dot);
    wrap.appendChild(input);
    preview.appendChild(wrap);
  });
  updateDeleteBtn();
  updateDataDots();
}

// ─── Font handling ─────────────────────────────

interface FontCatalogItem {
  family: string;
  weights: string[];
}

let fontList: FontCatalogItem[] = [];

function populateFontSelect(fonts: FontCatalogItem[]) {
  if (!fonts.length) return;
  fontList = fonts;
  const sel = $("opt-fontfamily") as HTMLSelectElement;
  const prev = sel.value;
  sel.innerHTML = "";

  const sorted = [...fonts].sort((a, b) => a.family.localeCompare(b.family));
  for (const f of sorted) {
    const opt = document.createElement("option");
    opt.value = f.family;
    opt.textContent = f.family;
    sel.appendChild(opt);
  }

  if (prev && sorted.some((f) => f.family === prev)) {
    sel.value = prev;
  } else {
    const defaultFont =
      sorted.find((f) => f.family.toLowerCase() === "inter") ||
      sorted.find((f) => f.family.toLowerCase() === "roboto") ||
      sorted[0];
    if (defaultFont) sel.value = defaultFont.family;
  }

  sel.onchange = () => updateWeightOptions(sel.value);
  updateWeightOptions(sel.value);
}

function updateWeightOptions(family: string) {
  const font = fontList.find((f) => f.family === family);
  const weightSel = $("opt-fontweight") as HTMLSelectElement;
  const prevWeight = weightSel.value;
  weightSel.innerHTML = "";

  const weightNames: Record<string, string> = {
    "100": "Thin",
    "200": "Extra Light",
    "300": "Light",
    "400": "Regular",
    "500": "Medium",
    "600": "Semi-Bold",
    "700": "Bold",
    "800": "Extra Bold",
    "900": "Black",
  };

  const weights = font && font.weights.length > 0 ? font.weights : ["400", "600", "700"];
  for (const w of weights) {
    const opt = document.createElement("option");
    opt.value = w;
    opt.textContent = `${weightNames[w] || w} (${w})`;
    weightSel.appendChild(opt);
  }

  if ([...weightSel.options].some((o) => o.value === prevWeight)) {
    weightSel.value = prevWeight;
  } else if ([...weightSel.options].some((o) => o.value === "600")) {
    weightSel.value = "600";
  } else if ([...weightSel.options].some((o) => o.value === "400")) {
    weightSel.value = "400";
  }
}

// ─── Populate UI from selected chart spec ──────

function populateUIFromSpec(spec: ChartSpec) {
  if (spec.type) selectType(spec.type, true);

  if (spec.data?.length) {
    currentData = spec.data.map((d) => ({
      label: d.label,
      value: d.value,
      values: d.values ? [...d.values] : undefined,
      color: d.color,
    }));
    if (spec.seriesNames?.length) currentSeriesNames = [...spec.seriesNames];
    renderDataTable();
  }

  if (spec.palette?.length) {
    currentColors = [...spec.palette];
    const match = PALETTES.find(
      (p) =>
        JSON.stringify(p.colors.slice(0, spec.palette.length)) ===
        JSON.stringify(spec.palette)
    );
    if (match) {
      currentPalette = match.name;
      isCustom = false;
    } else {
      currentPalette = "Custom";
      isCustom = true;
    }
    renderPalettePreview();
    const paletteSel = $("palette-select") as HTMLSelectElement;
    if ([...paletteSel.options].some((o) => o.value === currentPalette)) {
      paletteSel.value = currentPalette;
    }
  }

  ($("chart-title") as HTMLInputElement).value = spec.title || "";
  ($("opt-labels") as HTMLInputElement).checked = spec.showLabels ?? true;
  ($("opt-values") as HTMLInputElement).checked = spec.showValues ?? true;
  ($("opt-legend") as HTMLInputElement).checked = spec.showLegend ?? true;
  ($("opt-grid") as HTMLInputElement).checked = spec.showGrid ?? true;
  ($("opt-centertotal") as HTMLInputElement).checked =
    spec.showCenterTotal ?? true;
  ($("opt-gridvalues") as HTMLInputElement).checked =
    spec.showGridValues ?? true;

  // Donut
  const thicknessSlider = $("opt-thickness") as HTMLInputElement;
  thicknessSlider.value = String(spec.donutThickness ?? 45);
  $("val-thickness").textContent = `${thicknessSlider.value}%`;

  const segCornerSlider = $("opt-segcorner") as HTMLInputElement;
  segCornerSlider.value = String(spec.segmentCornerRadius ?? 0);
  $("val-segcorner").textContent = `${segCornerSlider.value}%`;

  const angleSlider = $("opt-angle") as HTMLInputElement;
  angleSlider.value = String(spec.startAngle ?? 0);
  $("val-angle").textContent = `${angleSlider.value}°`;

  // Bar
  const barModeSel = $("opt-barmode") as HTMLSelectElement;
  if (barModeSel) barModeSel.value = spec.barMode ?? "single";
  updateSeriesButtons(spec.type, spec.barMode);

  const barWidthSlider = $("opt-barwidth") as HTMLInputElement;
  barWidthSlider.value = String(spec.barWidthPercent ?? 80);
  $("val-barwidth").textContent = `${barWidthSlider.value}%`;

  const barCornerSlider = $("opt-barcorner") as HTMLInputElement;
  barCornerSlider.value = String(spec.barCornerRadius ?? 5);
  $("val-barcorner").textContent = `${barCornerSlider.value}%`;

  const barGapSlider = $("opt-bargap") as HTMLInputElement;
  barGapSlider.value = String(spec.barGap ?? 0);
  $("val-bargap").textContent = `${barGapSlider.value}%`;

  const stackGroupSlider = $("opt-stackgroupsize") as HTMLInputElement;
  stackGroupSlider.value = String(spec.stackGroupSize ?? 2);
  $("val-stackgroupsize").textContent = stackGroupSlider.value;

  for (const suffix of ["line", "area", "radar", "mixed"]) {
    const lw = document.getElementById(
      `opt-linewidth-${suffix}`
    ) as HTMLInputElement;
    if (lw) lw.value = String(spec.lineWidth ?? 2.5);
    const lwVal = document.getElementById(`val-linewidth-${suffix}`);
    if (lwVal) lwVal.textContent = `${spec.lineWidth ?? 2.5}px`;
  }
  for (const suffix of ["line", "radar", "mixed", "scatter"]) {
    const ps = document.getElementById(
      `opt-pointsize-${suffix}`
    ) as HTMLInputElement;
    if (ps) ps.value = String(spec.pointSize ?? 4);
    const psVal = document.getElementById(`val-pointsize-${suffix}`);
    if (psVal) psVal.textContent = `${spec.pointSize ?? 4}px`;
  }
  for (const suffix of ["area", "radar"]) {
    const fo = document.getElementById(
      `opt-fillopacity-${suffix}`
    ) as HTMLInputElement;
    if (fo) fo.value = String(spec.fillOpacity ?? 25);
    const foVal = document.getElementById(`val-fillopacity-${suffix}`);
    if (foVal) foVal.textContent = `${spec.fillOpacity ?? 25}%`;
  }

  const gridLevelsSlider = $("opt-gridlevels") as HTMLInputElement;
  gridLevelsSlider.value = String(spec.gridLevels ?? 3);
  $("val-gridlevels").textContent = gridLevelsSlider.value;

  const smoothLine = document.getElementById(
    "opt-smooth-line"
  ) as HTMLInputElement;
  const smoothArea = document.getElementById(
    "opt-smooth-area"
  ) as HTMLInputElement;
  if (smoothLine) smoothLine.checked = spec.curveSmooth ?? false;
  if (smoothArea) smoothArea.checked = spec.curveSmooth ?? false;

  const steppedSel = document.getElementById(
    "opt-stepped-line"
  ) as HTMLSelectElement;
  if (steppedSel) steppedSel.value = spec.steppedLine ?? "off";

  const dashLine = document.getElementById("opt-dash-line") as HTMLSelectElement;
  const dashArea = document.getElementById("opt-dash-area") as HTMLSelectElement;
  if (dashLine) dashLine.value = spec.lineDash ?? "solid";
  if (dashArea) dashArea.value = spec.lineDash ?? "solid";

  const stackedCb = document.getElementById(
    "opt-stacked-area"
  ) as HTMLInputElement;
  if (stackedCb) stackedCb.checked = spec.stackedArea ?? false;

  const gradientCb = document.getElementById(
    "opt-gradient-area"
  ) as HTMLInputElement;
  if (gradientCb) gradientCb.checked = spec.areaGradient ?? false;

  const horizontalCb = document.getElementById(
    "opt-horizontal"
  ) as HTMLInputElement;
  if (horizontalCb) horizontalCb.checked = spec.horizontalBar ?? false;

  const floatingCb = document.getElementById(
    "opt-floating-bar"
  ) as HTMLInputElement;
  if (floatingCb) floatingCb.checked = spec.floatingBar ?? false;

  const hGridCb = document.getElementById("opt-hgrid") as HTMLInputElement;
  if (hGridCb) hGridCb.checked = spec.showHorizontalGrid ?? true;
  const hGridSlider = $("opt-hgridlines") as HTMLInputElement;
  hGridSlider.value = String(spec.gridLines ?? 5);
  $("val-hgridlines").textContent = hGridSlider.value;

  const vGridCb = document.getElementById("opt-vgrid") as HTMLInputElement;
  if (vGridCb) vGridCb.checked = spec.showVerticalGrid ?? false;
  const vGridSlider = $("opt-vgridlines") as HTMLInputElement;
  vGridSlider.value = String(spec.verticalGridLines ?? 5);
  $("val-vgridlines").textContent = vGridSlider.value;

  ($("opt-gridcolor") as HTMLInputElement).value = spec.gridColor || "#888888";

  const strokeWidthSlider = $("opt-strokewidth") as HTMLInputElement;
  strokeWidthSlider.value = String(spec.strokeWidth ?? 0);
  $("val-strokewidth").textContent = `${strokeWidthSlider.value}px`;
  ($("opt-strokecolor") as HTMLInputElement).value =
    spec.strokeColor || "#000000";

  const fontSizeSlider = $("opt-fontsize") as HTMLInputElement;
  fontSizeSlider.value = String(spec.fontSize ?? 12);
  $("val-fontsize").textContent = `${fontSizeSlider.value}px`;

  if (spec.fontFamily) {
    const fontSel = $("opt-fontfamily") as HTMLSelectElement;
    if ([...fontSel.options].some((o) => o.value === spec.fontFamily)) {
      fontSel.value = spec.fontFamily;
      updateWeightOptions(spec.fontFamily);
    }
  }
  if (spec.fontWeight) {
    const weightSel = $("opt-fontweight") as HTMLSelectElement;
    if ([...weightSel.options].some((o) => o.value === spec.fontWeight)) {
      weightSel.value = spec.fontWeight;
    }
  }

  ($("chart-width") as HTMLInputElement).value = String(spec.width || 600);
  ($("chart-height") as HTMLInputElement).value = String(spec.height || 400);
}

// ─── Generate / Update ─────────────────────────

function generate() {
  if (currentData.length === 0) return;

  const titleInput = $("chart-title") as HTMLInputElement;
  const widthInput = $("chart-width") as HTMLInputElement;
  const heightInput = $("chart-height") as HTMLInputElement;

  const spec: ChartSpec = {
    type: currentType,
    data: currentData,
    palette: [...currentColors],
    width: Number(widthInput.value) || 600,
    height: Number(heightInput.value) || 400,
    title: titleInput.value,
    showLabels: ($("opt-labels") as HTMLInputElement).checked,
    showValues: ($("opt-values") as HTMLInputElement).checked,
    showLegend: ($("opt-legend") as HTMLInputElement).checked,
    showGrid: ($("opt-grid") as HTMLInputElement).checked,
    showCenterTotal: ($("opt-centertotal") as HTMLInputElement).checked,
    showGridValues: ($("opt-gridvalues") as HTMLInputElement).checked,
    showHorizontalGrid:
      (document.getElementById("opt-hgrid") as HTMLInputElement)?.checked ??
      true,
    showVerticalGrid:
      (document.getElementById("opt-vgrid") as HTMLInputElement)?.checked ??
      false,
    gridColor: ($("opt-gridcolor") as HTMLInputElement).value || "#888888",
    gridLines: Number(($("opt-hgridlines") as HTMLInputElement).value) || 5,
    verticalGridLines:
      Number(($("opt-vgridlines") as HTMLInputElement).value) || 5,
    donutThickness:
      Number(($("opt-thickness") as HTMLInputElement).value) || 45,
    segmentCornerRadius:
      Number(($("opt-segcorner") as HTMLInputElement).value) || 0,
    startAngle: Number(($("opt-angle") as HTMLInputElement).value) || 0,
    barCornerRadius: Number(
      ($("opt-barcorner") as HTMLInputElement).value ?? 5
    ),
    barWidthPercent:
      Number(($("opt-barwidth") as HTMLInputElement).value) || 80,
    barMode: (($("opt-barmode") as HTMLSelectElement)?.value || "single") as
      | "single"
      | "stacked"
      | "grouped"
      | "stacked-grouped",
    seriesNames: [...currentSeriesNames],
    barGap: Number(($("opt-bargap") as HTMLInputElement).value) || 0,
    stackGroupSize:
      Number(($("opt-stackgroupsize") as HTMLInputElement).value) || 2,
    segmentGap: 0,
    lineWidth: Number(
      (
        document.getElementById(
          `opt-linewidth-${currentType}`
        ) as HTMLInputElement
      )?.value ?? 2.5
    ),
    pointSize: Number(
      (
        document.getElementById(
          `opt-pointsize-${currentType}`
        ) as HTMLInputElement
      )?.value ?? 4
    ),
    fillOpacity: Number(
      (
        document.getElementById(
          `opt-fillopacity-${currentType}`
        ) as HTMLInputElement
      )?.value ?? 25
    ),
    curveSmooth:
      (
        document.getElementById(
          `opt-smooth-${currentType}`
        ) as HTMLInputElement
      )?.checked ?? false,
    lineDash: ((
      document.getElementById(
        `opt-dash-${currentType}`
      ) as HTMLSelectElement
    )?.value || "solid") as "solid" | "dashed" | "dotted" | "dash-dot",
    stackedArea:
      (document.getElementById("opt-stacked-area") as HTMLInputElement)
        ?.checked ?? false,
    areaGradient:
      (document.getElementById("opt-gradient-area") as HTMLInputElement)
        ?.checked ?? false,
    steppedLine: ((
      document.getElementById("opt-stepped-line") as HTMLSelectElement
    )?.value || "off") as "off" | "before" | "after" | "middle",
    gridLevels: Number(($("opt-gridlevels") as HTMLInputElement).value) || 3,
    horizontalBar:
      (document.getElementById("opt-horizontal") as HTMLInputElement)
        ?.checked ?? false,
    floatingBar:
      (document.getElementById("opt-floating-bar") as HTMLInputElement)
        ?.checked ?? false,
    strokeColor: ($("opt-strokecolor") as HTMLInputElement).value || "#000000",
    strokeWidth: Number(($("opt-strokewidth") as HTMLInputElement).value) || 0,
    fontSize: Number(($("opt-fontsize") as HTMLInputElement).value) || 12,
    fontFamily: ($("opt-fontfamily") as HTMLSelectElement).value || "Inter",
    fontWeight: ($("opt-fontweight") as HTMLSelectElement).value || "600",
  };

  const status = $("status");
  status.textContent = editGroupId ? "Updating..." : "Generating...";
  status.className = "status";

  if (editGroupId) {
    postToPlugin({ kind: "update", spec, groupId: editGroupId });
  } else {
    postToPlugin({ kind: "generate", spec });
  }
}

// Boot
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
