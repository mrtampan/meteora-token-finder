function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtUsd(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "?";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

function fmtNum(value, decimals = 2) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(decimals) : "?";
}

export function formatTopCandidatesHtml(result, maxItems = 10) {
  const candidates = (result?.candidates || []).slice(0, maxItems);
  const header = `<b>Top Candidates</b> [<code>${escapeHtml(result.preset)}</code> | ${escapeHtml(result.timeframe)}/${escapeHtml(result.category)}]`;

  if (candidates.length === 0) {
    const examples = (result?.filtered_examples || [])
      .slice(0, 3)
      .map((e) => `• ${escapeHtml(e.name)}: ${escapeHtml(e.reason)}`)
      .join("\n");
    return `${header}\nNo candidates passed filters (screened ${result?.total_screened ?? 0}).${examples ? `\n\n<b>Filtered examples:</b>\n${examples}` : ""}`;
  }

  const lines = candidates.map((p, idx) => {
    const pvpTag = p.is_pvp ? " ⚠️PVP" : "";
    const url = `https://app.meteora.ag/dlmm/${p.pool}`;
    return (
      `${idx + 1}. <a href="${url}">${escapeHtml(p.name)}</a>${pvpTag}\n` +
      `   TVL ${fmtUsd(p.tvl)} (act ${fmtUsd(p.active_tvl)}) | Vol ${fmtUsd(p.volume_window)} | Fee/aTVL ${fmtNum(p.fee_active_tvl_ratio, 3)}\n` +
      `   MCap ${fmtUsd(p.mcap)} | Holders ${p.holders ?? "?"} | Org ${p.organic_score ?? "?"} | Bin ${p.bin_step ?? "?"}\n` +
      `   Mint: <code>${escapeHtml(p.base?.mint || "?")}</code>`
    );
  });

  return `${header} (${candidates.length}/${result.total_screened ?? 0})\n\n${lines.join("\n\n")}`;
}

export function formatCycleSummaryHtml(topResult) {
  return formatTopCandidatesHtml(topResult, 5);
}
