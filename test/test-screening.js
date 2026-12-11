/**
 * Smoke test for Meteora Pool Discovery screening (TopCandidate).
 * Run: node test/test-screening.js
 */
import { getTopCandidates } from "../tools/screening.js";
import { listPresets } from "../config.js";

async function main() {
  console.log("=== Testing Meteora Token Finder ===");
  console.log("Presets:", listPresets().map((p) => `${p.name}${p.active ? " (active)" : ""}`).join(", "));

  console.log("\nTesting getTopCandidates...");
  const top = await getTopCandidates({ limit: 5 });
  console.log(`Preset: ${top.preset} | Screened: ${top.total_screened} | TopCandidates: ${top.candidates.length}`);
  if (top.candidates[0]) {
    const c = top.candidates[0];
    console.log(`   #1: ${c.name} | TVL=$${c.tvl} | Vol=$${c.volume_window} | Fee/aTVL=${c.fee_active_tvl_ratio}`);
  }

  console.log("\n=== Screening test passed ===");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
