import { createHardwareStatus, formatDuration } from "../lib/hardware-status.js";

const BOARD = "CHB Door (ESP32-C3)";
const T0 = Date.parse("2026-12-01T10:00:00Z");

function setup() {
  let t = T0;
  const hw = createHardwareStatus({ now: () => t });
  return { hw, at: (ms) => (t = T0 + ms), check: (ip = "1.1.1.1", userAgent = BOARD) => hw.record({ ip, userAgent }) };
}

describe("hardware status", () => {
  test("nothing seen yet", () => {
    const { hw } = setup();
    expect(hw.snapshot().board).toMatchObject({ seen: false, online: false, since: null });
  });

  test("online while the board keeps checking, whatever its address", () => {
    const { hw, at, check } = setup();
    check("1.1.1.1");
    at(5_000);
    check("2.2.2.2");
    at(10_000);
    const s = hw.snapshot();
    expect(s.board).toMatchObject({ online: true, ip: "2.2.2.2", checksToday: 2, since: new Date(T0).toISOString() });
    expect(s.outages).toEqual([]);
  });

  test("a silence is an outage, listed newest first with when it came back", () => {
    const { hw, at, check } = setup();
    check();
    at(120_000);
    check();
    at(125_000);
    check();
    at(600_000);
    check();
    const s = hw.snapshot();
    expect(s.board.online).toBe(true);
    expect(s.board.since).toBe(new Date(T0 + 600_000).toISOString());
    expect(s.outages.map((o) => o.durationMs)).toEqual([475_000, 120_000]);
    expect(s.outages[1]).toMatchObject({ start: new Date(T0).toISOString(), end: new Date(T0 + 120_000).toISOString() });
  });

  test("an outage under way shows first, without an end", () => {
    const { hw, at, check } = setup();
    check();
    at(90_000);
    const s = hw.snapshot();
    expect(s.board).toMatchObject({ online: false, since: new Date(T0).toISOString() });
    expect(s.outages[0]).toMatchObject({ end: null, durationMs: 90_000 });
    expect(hw.summary()).toMatch(/offline/);
  });

  test("the count is per day, and other clients are kept apart", () => {
    const { hw, at, check } = setup();
    check();
    check("9.9.9.9", "curl/8");
    at(24 * 3600_000);
    check();
    const s = hw.snapshot();
    expect(s.board.checksToday).toBe(1);
    expect(s.others).toHaveLength(1);
    expect(s.others[0]).toMatchObject({ ip: "9.9.9.9", checks: 1 });
  });

  test("durations read naturally", () => {
    expect(formatDuration(45_000)).toBe("45s");
    expect(formatDuration(125_000)).toBe("2 min 5s");
    expect(formatDuration(3 * 3600_000 + 5 * 60_000)).toBe("3h 5 min");
  });
});
