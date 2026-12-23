const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

const completeDays = (rows, beforeDate) => {
  const days = new Map();
  (rows || []).forEach((row) => {
    const time = Date.parse(row.timestamp || row.observed_at);
    const kwh = Number(row.usage_kwh);
    if (!Number.isFinite(time) || !Number.isFinite(kwh) || kwh < 0) return;
    const parts = Object.fromEntries(londonParts.formatToParts(time)
      .map(({ type, value }) => [type, value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    if (date >= beforeDate) return;
    const slot = Number(parts.hour) * 2 + Math.floor(Number(parts.minute) / 30);
    const slots = days.get(date) || new Map();
    slots.set(slot, Math.max(slots.get(slot) || 0, kwh));
    days.set(date, slots);
  });
  return [...days.entries()].filter(([, slots]) => slots.size >= 44)
    .sort(([a], [b]) => a.localeCompare(b));
};

export function compareGasSplits(baselineRows, recentRows, today = new Date().toISOString().slice(0, 10)) {
  const baseline = completeDays(baselineRows, today);
  const recent = completeDays(recentRows, today);
  const pending = { baselineDays: baseline.length, recentDays: recent.length,
    current: null, reference: null };
  if (baseline.length < 14 || recent.length < 3) return pending;

  const reference = new Map();
  for (let slot = 0; slot < 48; slot += 1) {
    const values = baseline.map(([, slots]) => slots.get(slot))
      .filter(Number.isFinite).sort((a, b) => a - b);
    if (values.length >= 10) reference.set(slot, values[Math.floor((values.length - 1) * 0.75)]);
  }
  if (reference.size < 44) return { ...pending, referenceSlots: reference.size };

  const dailyTotals = recent.map(([, slots]) => [...slots.values()].reduce((sum, value) => sum + value, 0));
  const lowDays = [...dailyTotals].sort((a, b) => a - b)
    .slice(0, Math.max(1, Math.ceil(dailyTotals.length * 0.3)));
  const lowUse = mean(lowDays);
  const schedule = Array.from({ length: 48 }, (_, slot) => {
    const hour = Math.floor(slot / 2);
    if (!((hour >= 5 && hour <= 9) || (hour >= 16 && hour <= 21))) return 0;
    const values = recent.map(([, readings]) => readings.get(slot) || 0);
    return values.filter((value) => value > 0).length / recent.length >= 0.25
      ? mean(values) : 0;
  }).reduce((sum, value) => sum + value, 0);
  const currentDhw = Math.min(schedule, lowUse);
  const currentHeating = mean(dailyTotals.map((total) => Math.max(0, total - lowUse)));

  let nonHeating = 0;
  let heating = 0;
  let unclassified = 0;
  let overlapIntervals = 0;
  let totalIntervals = 0;
  recent.forEach(([, slots]) => {
    const ordered = [...slots.entries()].sort(([a], [b]) => a - b);
    const residuals = ordered.map(([slot, value]) => {
      const baselineKwh = Math.min(value, reference.get(slot) || 0);
      nonHeating += baselineKwh;
      return { slot, value, baselineKwh, residual: Math.max(0, value - baselineKwh) };
    });
    residuals.forEach((row, index) => {
      const sustained = row.residual >= 0.45 &&
        ((residuals[index - 1]?.slot === row.slot - 1 && residuals[index - 1].residual >= 0.45) ||
          (residuals[index + 1]?.slot === row.slot + 1 && residuals[index + 1].residual >= 0.45));
      if (sustained) {
        heating += row.residual;
        if (row.baselineKwh >= 0.05) overlapIntervals += 1;
      } else unclassified += row.residual;
      totalIntervals += 1;
    });
  });
  const divisor = recent.length;
  return { baselineDays: baseline.length, recentDays: recent.length,
    referenceSlots: reference.size, from: recent[0][0], to: recent[recent.length - 1][0],
    measuredDaily: mean(dailyTotals),
    current: { dhwDaily: currentDhw, heatingDaily: currentHeating,
      otherDaily: Math.max(0, mean(dailyTotals) - currentDhw - currentHeating) },
    reference: { nonHeatingDaily: nonHeating / divisor, heatingDaily: heating / divisor,
      unclassifiedDaily: unclassified / divisor, overlapIntervals, totalIntervals },
  };
}
