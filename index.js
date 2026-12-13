import "dotenv/config";
import cron from "node-cron";
import {
  config,
  listPresets,
  reloadConfig,
} from "./config.js";
import { log } from "./logger.js";
import { getTopCandidates } from "./tools/screening.js";
import {
  hasBotToken,
  isEnabled as telegramEnabled,
  sendHTML,
  sendMessage,
  startPolling,
  stopPolling,
} from "./telegram.js";
import {
  formatCycleSummaryHtml,
  formatTopCandidatesHtml,
} from "./formatter.js";

let _cronTask = null;
let _paused = false;
let _screeningBusy = false;
let _lastRunAt = null;
let _lastSummary = null;

async function runScreeningCycle({ source = "cron", presetName } = {}) {
  if (_screeningBusy) {
    log("screening", `Skipping ${source} cycle — screening already in progress`);
    return null;
  }

  _screeningBusy = true;
  try {
    reloadConfig();
    const targetPresets = presetName
      ? [presetName]
      : listPresets().map((p) => p.name);
    log(
      "screening",
      `Running screening cycle (${source}) with ${targetPresets.length} preset(s): ${targetPresets.join(", ")}...`
    );

    const results = [];
    for (const targetPreset of targetPresets) {
      try {
        const topResult = await getTopCandidates({ presetName: targetPreset });

        log(
          "screening",
          `[${targetPreset}] Screened ${topResult.total_screened} pools -> TopCandidate: ${topResult.candidates.length}`
        );

        results.push({
          preset: targetPreset,
          topCount: topResult.candidates.length,
          totalScreened: topResult.total_screened,
        });

        const hasResults = topResult.candidates.length > 0;
        if (telegramEnabled() && (hasResults || config.notifyOnEmpty)) {
          await sendHTML(formatCycleSummaryHtml(topResult));
        }
      } catch (err) {
        log("screening_error", `[${targetPreset}] Screening failed: ${err.message}`);
        results.push({ preset: targetPreset, error: err.message });
        if (telegramEnabled() && source === "manual") {
          await sendMessage(`[${targetPreset}] Screening failed: ${err.message}`);
        }
      }
    }

    _lastRunAt = new Date().toISOString();
    _lastSummary = { presets: results };

    return { results };
  } finally {
    _screeningBusy = false;
  }
}

function formatPresetsText(presets) {
  const lines = presets.map(
    (p) =>
      `${p.active ? "✅" : "•"} <b>${p.name}</b> (${p.timeframe}/${p.category}, TVL $${p.minTvl}-${p.maxTvl ?? "∞"})${p.description ? `\n   <i>${p.description}</i>` : ""}`
  );
  return `<b>Presets</b> — all are screened every cycle (✅ = default for /top: <code>${config.activePreset}</code>)\n\n${lines.join("\n")}`;
}

async function handleTelegramUpdate(update) {
  const text = String(update.message?.text || "").trim();
  if (!text.startsWith("/")) return;

  const [rawCmd, ...args] = text.split(/\s+/);
  const cmd = rawCmd.split("@")[0].toLowerCase();
  const arg0 = args[0] || undefined;

  switch (cmd) {
    case "/start":
    case "/help":
      await sendHTML(
        [
          "<b>Meteora Token Finder</b>",
          "",
          "/top [preset] — Run TopCandidate screening",
          "/presets — List presets (read-only)",
          "/status — Scheduler & per-preset status",
          "/pause — Pause 10-minute auto-screening",
          "/resume — Resume 10-minute auto-screening",
        ].join("\n")
      );
      break;

    case "/top":
    case "/screen": {
      try {
        const res = await getTopCandidates({ presetName: arg0 });
        await sendHTML(formatTopCandidatesHtml(res));
      } catch (err) {
        await sendMessage(`Error: ${err.message}`);
      }
      break;
    }

    case "/presets": {
      await sendHTML(formatPresetsText(listPresets()));
      break;
    }

    case "/status": {
      const last = _lastSummary
        ? [
            _lastRunAt,
            ..._lastSummary.presets.map(
              (s) =>
                `• <code>${s.preset}</code>: ${
                  s.error
                    ? `error — ${s.error}`
                    : `${s.topCount} top (screened ${s.totalScreened})`
                }`
            ),
          ].join("\n")
        : "never";
      await sendHTML(
        [
          `<b>Status</b>`,
          `Active preset: <code>${config.activePreset}</code>`,
          `Interval: every ${config.schedule.screeningIntervalMin}m (${_paused ? "paused" : "running"})`,
          `Last run: ${last}`,
        ].join("\n")
      );
      break;
    }

    case "/pause":
      _paused = true;
      await sendMessage("⏸️ Auto-screening paused.");
      break;

    case "/resume":
      _paused = false;
      await sendMessage("▶️ Auto-screening resumed.");
      break;

    default:
      await sendMessage("Unknown command. Use /help to see available commands.");
  }
}

function startScheduler() {
  const intervalMin = Math.max(1, Math.min(59, Number(config.schedule.screeningIntervalMin || 10)));
  const expr = `*/${intervalMin} * * * *`;

  _cronTask = cron.schedule(expr, () => {
    if (_paused) return;
    runScreeningCycle({ source: "cron" });
  });

  log("cron", `Screening scheduler started — running every ${intervalMin} minutes (${expr}), active preset: "${config.activePreset}"`);
}

async function main() {
  log("startup", `Meteora Token Finder starting (preset="${config.activePreset}", interval=${config.schedule.screeningIntervalMin}m)`);

  if (hasBotToken()) {
    startPolling(handleTelegramUpdate);
  } else {
    log("telegram", "TELEGRAM_BOT_TOKEN not set — running in console-only mode");
  }

  startScheduler();

  // Run initial screening immediately on startup
  await runScreeningCycle({ source: "startup" });
}

function shutdown(signal) {
  log("shutdown", `Received ${signal}, stopping...`);
  if (_cronTask) _cronTask.stop();
  stopPolling();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

main().catch((err) => {
  log("fatal", err.stack || err.message);
  process.exit(1);
});
