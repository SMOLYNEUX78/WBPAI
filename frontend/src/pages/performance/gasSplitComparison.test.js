import { compareGasSplits } from "./gasSplitComparison";

const dayRows = (date, summer, usage) => Array.from({ length: 48 }, (_, slot) => ({
  observed_at: new Date(Date.parse(`${date}T00:00:00Z`) +
    (slot - (summer ? 2 : 0)) * 1800000).toISOString(),
  usage_kwh: usage(slot),
}));

test("separates a hot-water slot overlapping a sustained heating run without double counting", () => {
  const baseline = Array.from({ length: 20 }, (_, index) =>
    dayRows(`2026-06-${String(index + 1).padStart(2, "0")}`, true,
      (slot) => slot === 14 ? 1 : slot === 36 ? 0.5 : 0)).flat();
  const recent = Array.from({ length: 5 }, (_, index) =>
    dayRows(`2026-12-${String(index + 1).padStart(2, "0")}`, false,
      (slot) => (slot === 14 ? 1 : slot === 36 ? 0.5 : 0) +
        (slot >= 12 && slot <= 20 ? 1 : 0))).flat();
  const result = compareGasSplits(baseline, recent, "2026-12-08");
  expect(result.baselineDays).toBeGreaterThanOrEqual(19);
  expect(result.recentDays).toBe(5);
  expect(result.reference.nonHeatingDaily).toBeCloseTo(1.5);
  expect(result.reference.heatingDaily).toBeCloseTo(9);
  expect(result.reference.unclassifiedDaily).toBeCloseTo(0);
  expect(result.reference.overlapIntervals).toBe(5);
  expect(result.reference.heatingDaily + result.reference.nonHeatingDaily +
    result.reference.unclassifiedDaily).toBeCloseTo(result.measuredDaily);
  expect(result.current.heatingDaily).toBe(0);
});

test("does not claim a split without enough complete pre-heating and recent days", () => {
  const baseline = dayRows("2026-06-01", true, () => 0);
  const recent = dayRows("2026-12-01", false, () => 1);
  const result = compareGasSplits(baseline, recent, "2026-12-08");
  expect(result.reference).toBeNull();
  expect(result.current).toBeNull();
});
