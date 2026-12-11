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

export function formatOpportunityPoolsHtml(result, maxItems = 10) {
  const opportunities = (result?.opportunities || []).slice(0, maxItems);
  const header = `<b>Opportunity Pools</b> [<code>${escapeHtml(result.preset)}</code> | minScore ${result.min_score}]`;

  if (opportunities.length === 0) {
    const topFallback = (result?.all_scored || []).slice(0, 3);
    if (topFallback.length === 0) {
      return `${header}\nNo opportunity pools found (screened ${result?.total_screened ?? 0}).`;
    }
    const near = topFallback
      .map((p, i) => `${i + 1}. ${escapeHtml(p.name)} — Degen <b>${p.degen_score}</b>`)
      .join("\n");
    return `${header}\nNo pools cleared Degen Score ≥ ${result.min_score}.\n\n<b>Closest:</b>\n${near}`;
  }

  const lines = opportunities.map((p, idx) => {
    const pvpTag = p.is_pvp ? " ⚠️PVP" : "";
    const url = `https://app.meteora.ag/dlmm/${p.pool}`;
    return (
      `${idx + 1}. <a href="${url}">${escapeHtml(p.name)}</a>${pvpTag} — Degen <b>${p.degen_score}</b>\n` +
      `   TVL ${fmtUsd(p.tvl)} (act ${fmtUsd(p.active_tvl)}) | Vol ${fmtUsd(p.volume_window)} | Fee/aTVL ${fmtNum(p.fee_active_tvl_ratio, 3)}\n` +
      `   LPs ${p.unique_lps ?? "?"} | Pos+ ${p.positions_created ?? "?"} | Org ${p.organic_score ?? "?"}\n` +
      `   Mint: <code>${escapeHtml(p.base?.mint || "?")}</code>`
    );
  });

  return `${header} (${opportunities.length})\n\n${lines.join("\n\n")}`;
}

export function formatCycleSummaryHtml(topResult, oppResult) {
  const opps = oppResult?.opportunities || [];
  const tops = topResult?.candidates || [];

  const parts = [
    `<b>Screening Cycle</b> [<code>${escapeHtml(topResult.preset)}</code> | ${escapeHtml(topResult.timeframe)}]`,
    `TopCandidate: <b>${tops.length}</b> | OpportunityPool: <b>${opps.length}</b> (minScore ${oppResult.min_score})`,
  ];

  if (opps.length > 0) {
    parts.push("");
    parts.push("<b>🔥 Opportunity Pools:</b>");
    for (const [i, p] of opps.slice(0, 5).entries()) {
      const url = `https://app.meteora.ag/dlmm/${p.pool}`;
      parts.push(
        `${i + 1}. <a href="${url}">${escapeHtml(p.name)}</a> (Degen <b>${p.degen_score}</b>) | aTVL ${fmtUsd(p.active_tvl)} | Vol ${fmtUsd(p.volume_window)} | Fee/aTVL ${fmtNum(p.fee_active_tvl_ratio, 3)}`
      );
    }
  }

  if (tops.length > 0) {
    parts.push("");
    parts.push("<b>📊 Top Candidates:</b>");
    for (const [i, p] of tops.slice(0, 5).entries()) {
      const url = `https://app.meteora.ag/dlmm/${p.pool}`;
      parts.push(
        `${i + 1}. <a href="${url}">${escapeHtml(p.name)}</a> | TVL ${fmtUsd(p.tvl)} | Vol ${fmtUsd(p.volume_window)} | Fee/aTVL ${fmtNum(p.fee_active_tvl_ratio, 3)} | Org ${p.organic_score ?? "?"}`
      );
    }
  }

  return parts.join("\n");
}
