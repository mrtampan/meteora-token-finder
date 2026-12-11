import fs from "fs";
import { REPO_ROOT, repoPath } from "./repo-root.js";
import {
  getScreeningDefaultsForTimeframe,
  normalizeTimeframe,
  scaleScreeningToTimeframe,
  TIMEFRAME_SCREENING_SCALES,
} from "./screening-scales.js";

export {
  REPO_ROOT,
  repoPath,
  getScreeningDefaultsForTimeframe,
  normalizeTimeframe,
  scaleScreeningToTimeframe,
  TIMEFRAME_SCREENING_SCALES,
};

const PRESET_PATH = repoPath("preset.json");
const PRESET_EXAMPLE_PATH = repoPath("preset.example.json");

const DEFAULT_PRESET_VALUES = {
  description: "Default 5m trending DLMM screening",
  timeframe: "5m",
  category: "trending",
  excludeHighSupplyConcentration: true,
  minTvl: 10_000,
  maxTvl: 150_000,
  minVolume: 500,
  minOrganic: 60,
  minQuoteOrganic: 60,
  minHolders: 500,
  minMcap: 150_000,
  maxMcap: 10_000_000,
  minBinStep: 80,
  maxBinStep: 125,
  minFeeActiveTvlRatio: 0.05,
  avoidPvpSymbols: true,
  blockPvpSymbols: false,
  allowedLaunchpads: [],
  blockedLaunchpads: [],
  minTokenAgeHours: null,
  maxTokenAgeHours: null,
  topCandidateLimit: 10,
  opportunityPollEnabled: true,
  opportunityMinScore: 40,
  opportunityLimit: 10,
  degenTargetLiquidity: 20_000,
  degenTargetLpCount: 40,
  degenTargetVolRatio: 20,
  degenTargetFeeRatio: 0.2,
};

function readPresetFileRaw() {
  const target = fs.existsSync(PRESET_PATH)
    ? PRESET_PATH
    : fs.existsSync(PRESET_EXAMPLE_PATH)
      ? PRESET_EXAMPLE_PATH
      : null;

  if (!target) {
    return {
      activePreset: "default",
      telegramChatId: "",
      screeningIntervalMin: 10,
      notifyOnEmpty: false,
      presets: { default: { ...DEFAULT_PRESET_VALUES } },
    };
  }

  const parsed = JSON.parse(fs.readFileSync(target, "utf8"));
  // Support both multi-preset format ({ presets: { ... } }) and flat legacy object
  if (parsed && typeof parsed.presets === "object" && parsed.presets !== null) {
    return parsed;
  }
  return {
    activePreset: "default",
    telegramChatId: parsed?.telegramChatId || "",
    screeningIntervalMin: parsed?.screeningIntervalMin ?? 10,
    notifyOnEmpty: parsed?.notifyOnEmpty ?? false,
    presets: { default: { ...DEFAULT_PRESET_VALUES, ...parsed } },
  };
}

function writePresetFileRaw(data) {
  fs.writeFileSync(PRESET_PATH, JSON.stringify(data, null, 2) + "\n");
}

function buildPresetSections(presetValues = {}) {
  const p = { ...DEFAULT_PRESET_VALUES, ...presetValues };
  return {
    description: p.description || "",
    screening: {
      excludeHighSupplyConcentration: p.excludeHighSupplyConcentration ?? true,
      minFeeActiveTvlRatio: Number(p.minFeeActiveTvlRatio ?? 0.05),
      minTvl: Number(p.minTvl ?? 10_000),
      maxTvl: p.maxTvl === null || p.maxTvl === undefined ? null : Number(p.maxTvl),
      minVolume: Number(p.minVolume ?? 500),
      minOrganic: Number(p.minOrganic ?? 60),
      minQuoteOrganic: Number(p.minQuoteOrganic ?? 60),
      minHolders: Number(p.minHolders ?? 500),
      minMcap: Number(p.minMcap ?? 150_000),
      maxMcap: Number(p.maxMcap ?? 10_000_000),
      minBinStep: Number(p.minBinStep ?? 80),
      maxBinStep: Number(p.maxBinStep ?? 125),
      timeframe: normalizeTimeframe(p.timeframe ?? "5m"),
      category: p.category ?? "trending",
      avoidPvpSymbols: p.avoidPvpSymbols ?? true,
      blockPvpSymbols: p.blockPvpSymbols ?? false,
      allowedLaunchpads: Array.isArray(p.allowedLaunchpads) ? p.allowedLaunchpads : [],
      blockedLaunchpads: Array.isArray(p.blockedLaunchpads) ? p.blockedLaunchpads : [],
      minTokenAgeHours: p.minTokenAgeHours == null ? null : Number(p.minTokenAgeHours),
      maxTokenAgeHours: p.maxTokenAgeHours == null ? null : Number(p.maxTokenAgeHours),
      topCandidateLimit: Number(p.topCandidateLimit ?? 10),
    },
    opportunity: {
      enabled: p.opportunityPollEnabled ?? true,
      limit: Number(p.opportunityLimit ?? p.opportunityPollLimit ?? 10),
      minScore: Number(p.opportunityMinScore ?? 40),
      targetVolRatio: Number(p.degenTargetVolRatio ?? 20),
      targetLpCount: Number(p.degenTargetLpCount ?? 40),
      targetFeeRatio: Number(p.degenTargetFeeRatio ?? 0.2),
      targetLiquidity: Number(p.degenTargetLiquidity ?? 20_000),
    },
  };
}

export const config = {
  activePreset: "default",
  telegramChatId: "",
  notifyOnEmpty: false,
  schedule: {
    screeningIntervalMin: 10,
  },
  screening: {},
  opportunity: {},
};

export function reloadConfig() {
  const raw = readPresetFileRaw();
  const presetNames = Object.keys(raw.presets || {});
  const activeName =
    raw.activePreset && raw.presets?.[raw.activePreset]
      ? raw.activePreset
      : presetNames[0] || "default";

  const activeData = raw.presets?.[activeName] || DEFAULT_PRESET_VALUES;
  const sections = buildPresetSections(activeData);

  config.activePreset = activeName;
  config.telegramChatId = raw.telegramChatId ? String(raw.telegramChatId).trim() : "";
  config.notifyOnEmpty = Boolean(raw.notifyOnEmpty ?? false);
  config.schedule.screeningIntervalMin = Math.max(1, Number(raw.screeningIntervalMin ?? 10));
  config.screening = sections.screening;
  config.opportunity = sections.opportunity;

  if (config.telegramChatId) {
    process.env.TELEGRAM_CHAT_ID ||= config.telegramChatId;
  }

  return config;
}

/**
 * Resolve screening + opportunity config for a named preset (or activePreset if omitted).
 */
export function getPresetConfig(presetName) {
  const raw = readPresetFileRaw();
  const targetName = presetName || raw.activePreset || config.activePreset;
  const presetValues = raw.presets?.[targetName];
  if (!presetValues) {
    throw new Error(`Preset "${targetName}" not found in preset.json`);
  }
  return {
    name: targetName,
    ...buildPresetSections(presetValues),
  };
}

export function listPresets() {
  const raw = readPresetFileRaw();
  const active = raw.activePreset || config.activePreset;
  return Object.entries(raw.presets || {}).map(([name, values]) => ({
    name,
    active: name === active,
    description: values?.description || "",
    timeframe: values?.timeframe || "5m",
    category: values?.category || "trending",
    minTvl: values?.minTvl ?? DEFAULT_PRESET_VALUES.minTvl,
    maxTvl: values?.maxTvl ?? DEFAULT_PRESET_VALUES.maxTvl,
    opportunityMinScore: values?.opportunityMinScore ?? DEFAULT_PRESET_VALUES.opportunityMinScore,
  }));
}

export function setActivePreset(presetName) {
  const raw = readPresetFileRaw();
  if (!raw.presets?.[presetName]) {
    const available = Object.keys(raw.presets || {}).join(", ");
    throw new Error(`Preset "${presetName}" not found. Available: ${available}`);
  }
  raw.activePreset = presetName;
  writePresetFileRaw(raw);
  reloadConfig();
  return getPresetConfig(presetName);
}

export function saveTelegramChatId(chatId) {
  const raw = readPresetFileRaw();
  raw.telegramChatId = String(chatId || "").trim();
  writePresetFileRaw(raw);
  reloadConfig();
}

// Initialize on module load
reloadConfig();
