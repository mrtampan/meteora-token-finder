#!/usr/bin/env node
import "dotenv/config";
import { config, listPresets, setActivePreset } from "./config.js";
import { getTopCandidates } from "./tools/screening.js";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (const arg of argv) {
    if (arg.startsWith("--")) {
      const [k, v] = arg.slice(2).split("=");
      flags[k] = v ?? true;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printPools(title, pools) {
  console.log(`\n=== ${title} (${pools.length}) ===`);
  if (pools.length === 0) {
    console.log("No pools matched.");
    return;
  }
  for (const [i, p] of pools.entries()) {
    const pvpPart = p.is_pvp ? " [PVP]" : "";
    console.log(
      `${i + 1}. ${p.name}${pvpPart} | pool=${p.pool}\n` +
        `   TVL=$${p.tvl} (active=$${p.active_tvl}) | Vol=$${p.volume_window} | Fee/aTVL=${p.fee_active_tvl_ratio} | Org=${p.organic_score} | Holders=${p.holders} | Bin=${p.bin_step}\n` +
        `   Mint: ${p.base?.mint}`
    );
  }
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = (positional[0] || "top").toLowerCase();
  const presetName = positional[1] || (typeof flags.preset === "string" ? flags.preset : undefined);
  const limit = flags.limit ? Number(flags.limit) : undefined;

  switch (cmd) {
    case "top": {
      const res = await getTopCandidates({ limit, presetName });
      printPools(`TopCandidate [preset=${res.preset}, ${res.timeframe}/${res.category}]`, res.candidates);
      break;
    }
    case "presets": {
      const presets = listPresets();
      console.log(`\nAvailable presets (active: ${config.activePreset}):`);
      for (const p of presets) {
        console.log(
          `${p.active ? "*" : " "} ${p.name} — ${p.timeframe}/${p.category}, TVL $${p.minTvl}-${p.maxTvl ?? "∞"}${p.description ? ` (${p.description})` : ""}`
        );
      }
      break;
    }
    case "use": {
      if (!presetName) {
        console.error("Usage: node cli.js use <presetName>");
        process.exit(1);
      }
      const updated = setActivePreset(presetName);
      console.log(`Active preset set to "${updated.name}"`);
      break;
    }
    default:
      console.log(
        "Usage:\n" +
          "  node cli.js top [preset] [--limit=10]\n" +
          "  node cli.js presets\n" +
          "  node cli.js use <preset>"
      );
  }
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
