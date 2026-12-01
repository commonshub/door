/**
 * Status page HTML template
 * Shows connected door hardware status plus the running git version
 * (short hash + latest commit message).
 */

import { formatDuration, formatTime, OUTAGE_AFTER_MS } from "../../lib/hardware-status.js";

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function generateStatusPage(status, gitInfo = {}) {
  const { board, outages, others, historySince } = status;
  const at = (iso) => formatTime(Date.parse(iso));

  // What matters first: is the door board checking in right now?
  const nowHtml = !board.seen
    ? `<div class="log-entry"><div class="log-content">
          <div class="username">⚪ No check-in yet</div>
          <div class="timestamp">The door board has not checked in since the server started.</div>
        </div></div>`
    : `<div class="log-entry"><div class="log-content">
          <div class="username">${board.online ? "🟢 Online" : "🔴 Offline"}</div>
          <div class="timestamp">${board.online ? "Online" : "Offline"} since ${escapeHtml(at(board.since))}${board.online ? "" : ` (${escapeHtml(formatDuration(outages[0].durationMs))})`}</div>
          <div class="agent">Last check ${escapeHtml(at(board.lastCheck))} · ${board.checksToday} check${board.checksToday === 1 ? "" : "s"} today · ${escapeHtml(board.userAgent || "")}${board.ip ? ` · ${escapeHtml(board.ip)}` : ""}</div>
        </div></div>`;

  const past = outages.filter((o) => o.end);
  const outagesHtml =
    past.length > 0
      ? past
          .map(
            (o) => `
        <div class="log-entry">
          <div class="log-content">
            <div class="username">Offline for ${escapeHtml(formatDuration(o.durationMs))}</div>
            <div class="timestamp">From ${escapeHtml(at(o.start))}</div>
            <div class="agent">Back online ${escapeHtml(at(o.end))}</div>
          </div>
        </div>`,
          )
          .join("")
      : `<p>No outage recorded${historySince ? ` since ${escapeHtml(at(historySince))}` : ""}.</p>`;

  const othersHtml =
    others.length > 0
      ? `<details><summary class="agent">Other clients asking /check (${others.length})</summary>${others
          .map(
            (c) => `
        <div class="log-entry">
          <div class="log-content">
            <div class="username">${escapeHtml(c.ip)}</div>
            <div class="timestamp">Last seen ${escapeHtml(at(c.lastSeen))} · ${c.checks} check${c.checks === 1 ? "" : "s"}</div>
            <div class="agent">${escapeHtml(c.userAgent)}</div>
          </div>
        </div>`,
          )
          .join("")}</details>`
      : "";

  const commitDate = gitInfo.date
    ? new Date(gitInfo.date).toLocaleString("en-GB", {
        timeZone: "Europe/Brussels",
      })
    : "";

  const versionHtml = `
    <div class="log-entry">
      <div class="log-content">
        <div class="username">Version ${escapeHtml(
          gitInfo.hash || "unknown",
        )}</div>
        <div class="timestamp">${escapeHtml(gitInfo.message || "")}</div>
        ${commitDate ? `<div class="agent">${escapeHtml(commitDate)}</div>` : ""}
      </div>
    </div>`;

  const body = `
  <a href="/"><img src="/commonshub-icon.svg" class="logo" /></a>
  <h1>Door Status</h1>
  <h2>Door board</h2>
  ${nowHtml}
  <h2>Outages</h2>
  <p class="agent">Newest first. An outage is more than ${OUTAGE_AFTER_MS / 1000} seconds without a check from the board.</p>
  ${outagesHtml}
  ${othersHtml}
  <h2>Version</h2>
  ${versionHtml}
  <p class="agent"><a href="/status.json">View raw status JSON</a></p>
`;

  return `
  <html>
    <head>
      <title>Door Status · Commons Hub</title>
      <link rel="stylesheet" href="/styles.css">
      <meta name="viewport" content="width=device-width, initial-scale=1">
    </head>
    <body>${body}</body>
  </html>
`;
}
