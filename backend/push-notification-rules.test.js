const test = require("node:test");
const assert = require("node:assert/strict");
const { comfortNotice, heatingNotice } = require("./push-notification-rules");

const now = Date.parse("2026-12-07T12:00:00Z");

test("fresh high humidity creates a comfort alert", () => {
  const notice = comfortNotice([{ timestamp: "2026-12-07T11:50:00Z",
    reading_type: "dyson:downstairs", temperature_inside: 17.5, humidity: 70 }], now);
  assert.equal(notice.key, "humidity:dyson:downstairs");
  assert.match(notice.body, /70%/);
});

test("stale room readings do not alert", () => {
  assert.equal(comfortNotice([{ timestamp: "2026-12-07T09:00:00Z",
    reading_type: "dyson:upstairs", temperature_inside: 16, humidity: 75 }], now), null);
});

test("fresh high particulate reading takes priority", () => {
  const notice = comfortNotice([{ timestamp: "2026-12-07T11:50:00Z",
    reading_type: "dyson:upstairs", temperature_inside: 18, humidity: 70, pm25: 38 }], now);
  assert.equal(notice.key, "red:dyson:upstairs:pm25");
});

test("sustained gas in cool weather asks about heating", () => {
  const gas = ["10:00", "10:30", "11:00"].map((time) => ({
    observed_at: `2026-12-07T${time}:00Z`, usage_kwh: 1,
  }));
  const outside = [{ timestamp: "2026-12-07T11:45:00Z", temperature_outside: 5 }];
  assert.equal(heatingNotice(gas, outside, now)?.type, "heating");
  assert.equal(heatingNotice(gas.slice(0, 2), outside, now), null);
  assert.equal(heatingNotice(gas, [{ ...outside[0], temperature_outside: 19 }], now), null);
});
