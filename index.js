import "dotenv/config";
import cron from "node-cron";
import {
  config,
  listPresets,
  reloadConfig,
  setActivePreset,
} from "./config.js";
import { log } from "./logger.js";
import { getOpportunityPools, getTopCandidates } from "./tools/screening.js";
import {
  answerCallbackQuery,
  editMessageWithButtons,
  hasBotToken,
  isEnabled as telegramEnabled,
  sendHTML,
  sendMessage,
  sendMessageWithButtons,
  startPolling,
  stopPolling,
} from "./telegram.js";
import {
  formatCycleSummaryHtml,
  formatOpportunityPoolsHtml,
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
    const targetPreset = presetName || config.activePreset;
    log("screening", `Running screening cycle (${source}) with preset "${targetPreset}"...`);

    const topResult = await getTopCandidates({ presetName: targetPreset });
    const oppResult = await getOpportunityPools({ presetName: targetPreset });

    _lastRunAt = new Date().toISOString();
    _lastSummary = {
      preset: targetPreset,
      topCount: topResult.candidates.length,
      oppCount: oppResult.opportunities.length,
      totalScreened: topResult.total_screened,
    };

    log(
      "screening",
      `[${targetPreset}] Screened ${topResult.total_screened} pools -> TopCandidate: ${topResult.candidates.length}, OpportunityPool: ${oppResult.opportunities.length}`
    );

    const hasResults = topResult.candidates.length > 0 || oppResult.opportunities.length > 0;
    if (telegramEnabled() && (hasResults || config.notifyOnEmpty)) {
      await sendHTML(formatCycleSummaryHtml(topResult, oppResult));
    }

    return { topResult, oppResult };
  } catch (err) {
    log("screening_error", `Screening cycle failed: ${err.message}`);
    if (telegramEnabled() && source === "manual") {
      await sendMessage(`Screening failed: ${err.message}`);
    }
    return null;
  } finally {
    _screeningBusy = false;
  }
}

function buildPresetsKeyboard() {
  const presets = listPresets();
  const rows = presets.map((p) => [
    {
      text: `${p.active ? "✅ " : ""}${p.name} (${p.timeframe}/${p.category})`,
      callback_data: `preset:${p.name}`,
    },
  ]);
  return { presets, rows };
}

function formatPresetsText(presets) {
  const lines = presets.map(
    (p) =>
      `${p.active ? "✅" : "•"} <b>${p.name}</b> (${p.timeframe}/${p.category}, TVL $${p.minTvl}-${p.maxTvl ?? "∞"}, minDegen ${p.opportunityMinScore})${p.description ? `\n   <i>${p.description}</i>` : ""}`
  );
  return `<b>Presets</b> (active: <code>${config.activePreset}</code>)\n\n${lines.join("\n")}`;
}

async function handleTelegramUpdate(update) {
  if (update.type === "callback") {
    const { callback, message } = update;
    const data = String(callback.data || "");
    if (data.startsWith("preset:")) {
      const name = data.slice("preset:".length);
      try {
        setActivePreset(name);
        await answerCallbackQuery(callback.id, `Switched to preset: ${name}`);
        const { presets, rows } = buildPresetsKeyboard();
        await editMessageWithButtons(formatPresetsText(presets), message.message_id, rows);
      } catch (err) {
        await answerCallbackQuery(callback.id, err.message);
      }
    }
    return;
  }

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
          "/opp [preset] — Run OpportunityPool screening (Degen Score)",
          "/presets — List & switch presets",
          "/preset &lt;name&gt; — Switch active preset",
          "/status — Scheduler & active preset status",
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

    case "/opp":
    case "/opportunity": {
      try {
        const res = await getOpportunityPools({ presetName: arg0 });
        await sendHTML(formatOpportunityPoolsHtml(res));
      } catch (err) {
        await sendMessage(`Error: ${err.message}`);
      }
      break;
    }

    case "/presets": {
      const { presets, rows } = buildPresetsKeyboard();
      await sendMessageWithButtons(formatPresetsText(presets), rows);
      break;
    }

    case "/preset": {
      if (!arg0) {
        const { presets, rows } = buildPresetsKeyboard();
        await sendMessageWithButtons(formatPresetsText(presets), rows);
        break;
      }
      try {
        const updated = setActivePreset(arg0);
        await sendHTML(`✅ Active preset switched to <code>${updated.name}</code> (${updated.screening.timeframe}/${updated.screening.category})`);
      } catch (err) {
        await sendMessage(`Error: ${err.message}`);
      }
      break;
    }

    case "/status": {
      const last = _lastSummary
        ? `${_lastRunAt} (${_lastSummary.preset}: ${_lastSummary.topCount} top, ${_lastSummary.oppCount} opp)`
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
