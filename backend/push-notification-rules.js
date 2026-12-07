const MINUTE = 60 * 1000;

const roomLabel = (type) => String(type || "").split(":").pop().replace(/_/g, " ");

function comfortNotice(rows, now = Date.now()) {
  const latest = new Map();
  for (const row of rows || []) {
    const time = Date.parse(row.timestamp);
    if (!Number.isFinite(time) || time > now || now - time > 120 * MINUTE) continue;
    if (!/^dyson:(upstairs|downstairs)$/.test(row.reading_type || "") &&
        !/^airgradient:/.test(row.reading_type || "")) continue;
    if (!latest.has(row.reading_type)) latest.set(row.reading_type, row);
  }
  const rooms = [...latest.values()];
  const redMetrics = [
    ["pm25", 35, "PM2.5", "ug/m3"],
    ["pm10", 45, "PM10", "ug/m3"],
    ["vocs", 500, "VOCs", "ppb"],
    ["hcho", 80, "HCHO", "ppb"],
    ["no2", 100, "NO2", "ppb"],
  ];
  for (const room of rooms) {
    for (const [metric, threshold, label, unit] of redMetrics) {
      if (room[metric] != null && Number(room[metric]) >= threshold) {
        return { key: `red:${room.reading_type}:${metric}`, type: "comfort",
          title: "Room reading needs attention",
          body: `${roomLabel(room.reading_type)} ${label} is ${Math.round(Number(room[metric]))} ${unit}. Check the room reading in WBP.` };
      }
    }
  }
  const humid = rooms.filter((row) => Number(row.humidity) >= 65 && Number(row.humidity) <= 100)
    .sort((a, b) => Number(b.humidity) - Number(a.humidity))[0];
  if (humid) {
    const cool = Number(humid.temperature_inside) > 0 && Number(humid.temperature_inside) < 19;
    return { key: `humidity:${humid.reading_type}`, type: "comfort",
      title: "Home comfort suggestion",
      body: `${roomLabel(humid.reading_type)} humidity is ${Math.round(Number(humid.humidity))}%. ${cool ? "Consider gentle heating and ventilation." : "Check ventilation and condensation."}` };
  }
  const cold = rooms.filter((row) => Number(row.temperature_inside) > 0 && Number(row.temperature_inside) < 18)
    .sort((a, b) => Number(a.temperature_inside) - Number(b.temperature_inside))[0];
  return cold ? { key: `cold:${cold.reading_type}`, type: "comfort",
    title: "Home comfort suggestion",
    body: `${roomLabel(cold.reading_type)} is ${Number(cold.temperature_inside).toFixed(1)} deg C. Consider warming the room if occupied.` } : null;
}

function heatingNotice(gasRows, outsideRows, now = Date.now()) {
  const outside = (outsideRows || []).find((row) => Number.isFinite(Number(row.temperature_outside)) &&
    now - Date.parse(row.timestamp) < 75 * MINUTE);
  if (!outside || Number(outside.temperature_outside) >= 18) return null;
  const intervals = new Map();
  for (const row of gasRows || []) {
    const time = Date.parse(row.observed_at);
    const kwh = Number(row.usage_kwh);
    if (Number.isFinite(time) && Number.isFinite(kwh) && kwh >= 0) {
      intervals.set(time, Math.max(intervals.get(time) || 0, kwh));
    }
  }
  const ascending = [...intervals.entries()].sort(([a], [b]) => a - b);
  let run = [];
  const runs = [];
  const finish = () => {
    if (run.length >= 3 && run.reduce((sum, [, value]) => sum + value, 0) >= 2) runs.push(run);
    run = [];
  };
  for (const interval of ascending) {
    if (run.length && interval[0] - run[run.length - 1][0] > 45 * MINUTE) finish();
    if (interval[1] >= 0.45) run.push(interval);
    else if (run.length) finish();
  }
  finish();
  const latest = runs[runs.length - 1];
  if (!latest || now - latest[latest.length - 1][0] > 90 * MINUTE) return null;
  return { key: new Date(latest[0][0]).toISOString(), type: "heating",
    title: "Was the heating on?",
    body: "A sustained gas run was detected. Tell WBP whether heating is one-off, intermittent or regular." };
}

module.exports = { comfortNotice, heatingNotice };
