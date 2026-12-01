/**
 * What the door board has been doing: is it checking in now, since when, and
 * the outages before that.
 *
 * The board asks /check every few seconds. It is one device whatever internet
 * address the hub has that day, so it is recognised by its user agent, not its
 * IP. A silence longer than OUTAGE_AFTER_MS is an outage: it starts at the last
 * check before the silence and ends at the next one.
 *
 * Outages and the day's count are kept in a small JSON file, so a redeploy
 * does not wipe the history. The time the server itself was down is not
 * counted as an outage of the board.
 */
import fs from "fs";

export const OUTAGE_AFTER_MS = 30_000;
const MAX_OUTAGES = 200;
const MAX_OTHERS = 20;
const SAVE_EVERY_MS = 60_000;
const TZ = "Europe/Brussels";

export const isBoard = (userAgent = "") => /micropython|esp/i.test(userAgent);
const dayOf = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: TZ });
export const formatTime = (ms) => (ms ? new Date(ms).toLocaleString("en-GB", { timeZone: TZ }) : "");

export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 && m < 10 ? ` ${s % 60}s` : ""}`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function createHardwareStatus({ file, now = () => Date.now() } = {}) {
  /** @type {{ outages: Array<{start:number,end:number}>, day: string, checksToday: number, firstCheck: number|null }} */
  let saved = { outages: [], day: "", checksToday: 0, firstCheck: null };
  if (file) {
    try {
      const read = JSON.parse(fs.readFileSync(file, "utf8"));
      if (Array.isArray(read.outages)) saved = { ...saved, ...read };
    } catch {
      /* no history yet */
    }
  }
  // Not carried over a restart: the silence while the server was down is not the board's.
  let lastCheck = null;
  let onlineSince = null;
  let ip = null;
  let userAgent = null;
  let savedAt = 0;
  const others = new Map();

  const save = (t, force) => {
    if (!file || (!force && t - savedAt < SAVE_EVERY_MS)) return;
    savedAt = t;
    try {
      fs.writeFileSync(file, JSON.stringify(saved) + "\n", "utf8");
    } catch (e) {
      console.error("Could not save the door status history:", e.message);
    }
  };

  function record({ ip: from, userAgent: ua }) {
    const t = now();
    if (!isBoard(ua)) {
      const key = `${from} ${ua || "unknown"}`;
      const prev = others.get(key);
      others.delete(key);
      others.set(key, { ip: from, userAgent: ua || "unknown", lastSeen: t, checks: (prev?.checks ?? 0) + 1 });
      if (others.size > MAX_OTHERS) others.delete(others.keys().next().value);
      return;
    }
    let closed = false;
    if (lastCheck !== null && t - lastCheck > OUTAGE_AFTER_MS) {
      saved.outages.push({ start: lastCheck, end: t });
      if (saved.outages.length > MAX_OUTAGES) saved.outages = saved.outages.slice(-MAX_OUTAGES);
      onlineSince = t;
      closed = true;
    }
    if (onlineSince === null) onlineSince = t;
    const day = dayOf(t);
    if (saved.day !== day) {
      saved.day = day;
      saved.checksToday = 0;
    }
    saved.checksToday += 1;
    saved.firstCheck ??= t;
    lastCheck = t;
    ip = from;
    userAgent = ua;
    save(t, closed);
  }

  function snapshot() {
    const t = now();
    const online = lastCheck !== null && t - lastCheck <= OUTAGE_AFTER_MS;
    const today = dayOf(t);
    const outages = [...saved.outages].reverse().map((o) => ({
      start: new Date(o.start).toISOString(),
      end: new Date(o.end).toISOString(),
      durationMs: o.end - o.start,
    }));
    // An outage under way: not in the history until the board is back.
    const current = lastCheck !== null && !online ? { start: new Date(lastCheck).toISOString(), end: null, durationMs: t - lastCheck } : null;
    return {
      board: {
        seen: lastCheck !== null,
        online,
        // Online: since when without an outage. Offline: since the last check.
        since: lastCheck === null ? null : new Date(online ? onlineSince : lastCheck).toISOString(),
        lastCheck: lastCheck === null ? null : new Date(lastCheck).toISOString(),
        ip,
        userAgent,
        checksToday: saved.day === today ? saved.checksToday : 0,
      },
      outages: current ? [current, ...outages] : outages,
      historySince: saved.firstCheck ? new Date(saved.firstCheck).toISOString() : null,
      others: [...others.values()].reverse().map((o) => ({ ...o, lastSeen: new Date(o.lastSeen).toISOString() })),
    };
  }

  /** One line for Discord's /status. */
  function summary() {
    const s = snapshot();
    if (!s.board.seen) return "The door board has not checked in since the server started.";
    const since = formatTime(Date.parse(s.board.since));
    const last = s.outages.find((o) => o.end);
    const head = s.board.online ? `🟢 **Door board online** since ${since}` : `🔴 **Door board offline** since ${since} (${formatDuration(s.outages[0].durationMs)})`;
    return `${head} · ${s.board.checksToday} checks today${last ? `\nLast outage: ${formatTime(Date.parse(last.start))}, back after ${formatDuration(last.durationMs)}` : ""}`;
  }

  return { record, snapshot, summary };
}
