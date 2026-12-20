import { aggregateCalendarTrend, aggregateYearTrend, averageCalendarMetric, comfortTemperatureDomain, aggregateTypicalDay, energyUsagePosition, fillDailyEnergyMean, fillHistoricalHealthTrend, isFullPictureTrendSelection, mergeSeasonalEnergyDays, mergeYearTrendSources, selectSeasonTrendRecord, toggleTrendGroupSelection, typicalDailyTemperatureHighLow, useEnergyCalendarTrend, yearEnergyReferenceHourly, yearTrendDates } from "./BuildingDashboard";

test("year view keeps archived health without importing seasonal energy", () => {
  const dates = { startDate: "2026-01-01", endDate: "2026-12-31" };
  const seasons = [{ dailyData: [{ date: "2026-07-01", gas: 99, internalTemp: 21, upstairsHumidity: 55 }] }];
  const rows = mergeYearTrendSources([{ date: "2026-07-01", gas: 8, electricity: 3 }], seasons, dates);
  expect(rows).toEqual([{ date: "2026-07-01", gas: 8, electricity: 3, internalTemp: 21, upstairsHumidity: 55 }]);
  const points = aggregateYearTrend(rows, { startDate: "2026-12-01" });
  expect(points.find((point) => point.date === "2026-06-29")).toMatchObject({ gas: 8, internalTemp: 21, upstairsHumidity: 55 });
  expect(mergeYearTrendSources([], seasons, dates)[0].gas).toBeUndefined();
});

test("year energy scale uses annual points rather than a selected season", () => {
  const annual = [{ gas: 12, electricity: 4 }, { gas: 36, electricity: 8 }];
  expect(yearEnergyReferenceHourly(annual, "gas")).toBe(1.5);
  expect(yearEnergyReferenceHourly(annual, "electricity")).toBe(8 / 24);
});

test("trend groups can be combined and toggled independently", () => {
  expect(toggleTrendGroupSelection("all", "energy")).toBe("energy");
  expect(toggleTrendGroupSelection("energy", "comfort")).toBe("energy+comfort");
  expect(toggleTrendGroupSelection("energy+comfort", "energy")).toBe("comfort");
  expect(toggleTrendGroupSelection("comfort", "comfort")).toBe("all");
  expect(toggleTrendGroupSelection("energy+health", "all")).toBe("all");
});

test("winter daily energy uses the same time basis in every metric group", () => {
  const days = mergeSeasonalEnergyDays(
    [{ date: "2026-12-17", internalTemp: 19 }],
    [{ saving_date: "2026-12-17", baseline_electricity_kwh: 4, baseline_gas_kwh: 8 }],
    "2026-12-18"
  );
  expect(useEnergyCalendarTrend("energy", days)).toBe(true);
  expect(useEnergyCalendarTrend("energy+comfort", days)).toBe(true);
  expect(useEnergyCalendarTrend("energy+comfort+health", days)).toBe(true);
  expect(useEnergyCalendarTrend("all", days)).toBe(true);
  const week = aggregateCalendarTrend(days, "seasonal-weekly", "2026-12-01", "2027-02-28");
  expect(week.find((point) => Number.isFinite(point.gas))).toMatchObject({ gas: 8, electricity: 4 });
});

test("selecting every group uses the live Full Picture metrics", () => {
  const allGroups = toggleTrendGroupSelection("energy+comfort", "health");
  expect(allGroups).toBe("energy+comfort+health");
  expect(isFullPictureTrendSelection(allGroups)).toBe(true);
  expect(isFullPictureTrendSelection("energy+comfort")).toBe(false);
});

test("year view spans calendar weeks with measured averages and gaps", () => {
  const winter = { startDate: "2026-12-01" };
  expect(yearTrendDates(winter)).toEqual({ startDate: "2026-01-01", endDate: "2026-12-31" });
  const points = aggregateYearTrend([
    { date: "2026-03-18", electricity: 3, gas: 8 },
    { date: "2026-03-19", electricity: 5, gas: 10 },
    { date: "2026-07-01", electricity: 7, gas: 1 },
  ], winter);
  expect(points).toHaveLength(53);
  expect(points[0].electricity).toBeNull();
  expect(points.find((point) => point.date === "2026-03-16").electricity).toBe(4);
  expect(points.find((point) => point.date === "2026-03-23").electricity).toBeNull();
  expect(points.find((point) => point.date === "2026-06-29").gas).toBe(1);
  expect(points[52].date).toBe("2026-12-28");
});

test("winter chart selects the current winter when an older winter is archived", () => {
  const previous = { name: "Winter", key: "Winter-2026", startDate: "2025-12-01", dailyData: [] };
  const current = { name: "Winter", key: "Winter-2027", startDate: "2026-12-01",
    dailyData: [{ date: "2026-12-17", electricity: 4, gas: 12 }] };
  const archive = { seasons: { [previous.key]: previous, [current.key]: current } };
  expect(selectSeasonTrendRecord(archive, "Winter", current)).toBe(current);
  expect(selectSeasonTrendRecord(archive, "Winter", { name: "Spring", key: "Spring-2027" })).toBe(current);
  expect(selectSeasonTrendRecord({ seasons: { [previous.key]: previous } }, "Winter", current)).toBe(current);
});

test("December energy remains available when the health archive has no energy", () => {
  const health = [{ date: "2026-12-17", internalTemp: 19 }];
  const energy = [{ saving_date: "2026-12-17", baseline_electricity_kwh: 4.5, baseline_gas_kwh: 12.3 }];
  const days = mergeSeasonalEnergyDays(health, energy, "2026-12-18");
  expect(days).toEqual([{ date: "2026-12-17", internalTemp: 19,
    electricity: 4.5, gas: 12.3, energySource: "CarbonSavingsDaily" }]);
  expect(aggregateCalendarTrend(days, "seasonal-weekly", "2026-12-01", "2027-02-28")
    .some((point) => Number.isFinite(point.gas))).toBe(true);
});

test("day view is a 24-hour average, with daily energy clearly marked when hourly data is missing", () => {
  const hourly = Array.from({ length: 168 }, (_, slot) => ({
    slot, hour: slot % 24, internalTemp: 18 + slot % 24 / 24,
  }));
  const filled = fillDailyEnergyMean(hourly, [
    { date: "2026-12-17", electricity: 4, gas: 12 },
    { date: "2026-12-18", electricity: 6, gas: 24 },
  ]);
  const day = aggregateTypicalDay(filled);
  expect(day).toHaveLength(24);
  expect(day[0].hourLabel).toBe("00:00");
  expect(day[23].hourLabel).toBe("23:00");
  expect(day[0].electricity).toBeCloseTo(5 / 24);
  expect(day[0].gas).toBeCloseTo(18 / 24);
  expect(day[0].dailyMeanFallbackKeys).toEqual(["electricity", "gas"]);
  expect(fillDailyEnergyMean([{ hour: 0, electricity: 0.4 }], [{ electricity: 24 }])[0].electricity).toBe(0.4);
});

test("energy has the same band for equivalent hourly and daily values", () => {
  expect(energyUsagePosition(0.5, 1)).toBe(energyUsagePosition(12, 1, true));
  expect(energyUsagePosition(0.5, 1)).toBeGreaterThanOrEqual(30);
  expect(energyUsagePosition(1, 1)).toBeLessThan(70);
  expect(energyUsagePosition(0, 0)).toBe(35);
});

test("historical health fills only absent hourly series and flags daily means", () => {
  const hourly = [
    { slot: 0, dayIndex: 0, hour: 0, upstairsHumidity: 51, downstairsHumidity: null },
    { slot: 1, dayIndex: 0, hour: 1, upstairsHumidity: 52, downstairsHumidity: null },
  ];
  const daily = [
    { date: "2026-06-01", upstairsHumidity: 40, downstairsHumidity: 62, upstairsPm25: 5 },
    { date: "2026-06-08", upstairsHumidity: 42, downstairsHumidity: 64, upstairsPm25: 7 },
  ];
  const result = fillHistoricalHealthTrend(hourly, daily);
  expect(result[0]).toMatchObject({ upstairsHumidity: 51, downstairsHumidity: 63,
    upstairsPm25: 6, dailyMeanFallbackKeys: ["downstairsHumidity", "upstairsPm25"] });
  expect(result[1].downstairsHumidity).toBe(63);
  expect(aggregateTypicalDay(result)[0].dailyMeanFallbackKeys).toContain("upstairsPm25");
});

test("typical day averages matching hours across the available week and retains energy", () => {
  const points = aggregateTypicalDay([
    { slot: 14, hour: 14, electricity: 0.7, internalTemp: 25,
      externalTemp: 34, upstairsHumidity: 52 },
    { slot: 38, hour: 14, electricity: 0.9, internalTemp: 23,
      externalTemp: 32, upstairsHumidity: 48 },
  ]);
  expect(points).toHaveLength(24);
  expect(points[14]).toMatchObject({ electricity: 0.8, internalTemp: 24,
    externalTemp: 33, warmthBuffer: -9, upstairsHumidity: 50 });
  expect(points[13].electricity).toBeNull();
});

test("typical day shows hourly temperature spread and average daily highs and lows", () => {
  const weekly = [
    { dayIndex: 0, hour: 0, internalTemp: 16, externalTemp: 4 },
    { dayIndex: 0, hour: 12, internalTemp: 20, externalTemp: 9 },
    { dayIndex: 1, hour: 0, internalTemp: 18, externalTemp: 2 },
    { dayIndex: 1, hour: 12, internalTemp: 22, externalTemp: 8 },
  ];
  const day = aggregateTypicalDay(weekly);
  expect(day[0]).toMatchObject({ internalTemp: 17, internalTempMin: 16,
    internalTempMax: 18, externalTemp: 3, externalTempMin: 2, externalTempMax: 4 });
  expect(day[12]).toMatchObject({ internalTemp: 21, internalTempMin: 20, internalTempMax: 22 });
  expect(typicalDailyTemperatureHighLow(weekly, "internalTemp"))
    .toEqual({ low: 17, high: 21, days: 2 });
  expect(typicalDailyTemperatureHighLow(weekly, "externalTemp"))
    .toEqual({ low: 3, high: 8.5, days: 2 });
});

test("weekly view groups measured days by Monday without filling a missing week", () => {
  const rows = [
    { date: "2026-09-01", electricity: 4, internalTemp: 20, externalTemp: 10 },
    { date: "2026-09-02", electricity: 6, internalTemp: 22, externalTemp: 12 },
    { date: "2026-09-15", electricity: 8, internalTemp: 24, externalTemp: 14 },
  ];
  const points = aggregateCalendarTrend(rows, "weekly", "2026-09-01", "2026-09-20");

  expect(points.map((point) => point.date)).toEqual([
    "2026-08-31", "2026-09-07", "2026-09-14",
  ]);
  expect(points[0]).toMatchObject({ electricity: 5, internalTemp: 21, warmthBuffer: 10, dayCount: 2 });
  expect(points[1]).toMatchObject({ electricity: null, internalTemp: null, dayCount: 0 });
  expect(points[2]).toMatchObject({ electricity: 8, dayCount: 1 });
});

test("seasonal Month view shows weekly averages within each of the three months", () => {
  const rows = [
    { date: "2026-06-29", gas: 2 },
    { date: "2026-06-30", gas: 4 },
    { date: "2026-07-01", gas: 6 },
    { date: "2026-07-02", gas: 8 },
    { date: "2026-08-03", gas: 10 },
  ];
  const points = aggregateCalendarTrend(rows, "seasonal-weekly", "2026-06-01", "2026-08-31");
  expect(points.find((point) => point.date === "2026-06-29")).toMatchObject({ gas: 3, dayCount: 2 });
  expect(points.find((point) => point.date === "2026-07-01")).toMatchObject({ gas: 7, dayCount: 2 });
  expect(points.find((point) => point.date === "2026-08-03")).toMatchObject({ gas: 10, dayCount: 1 });
  expect(points.find((point) => point.date === "2026-07-06")).toMatchObject({ gas: null, dayCount: 0 });
});

test("monthly view retains gaps and uses a recorded peak rather than an average peak", () => {
  const rows = [
    { date: "2026-06-10", gas: 2, externalTemp: 20, externalTempPeak: 31 },
    { date: "2026-06-11", gas: 4, externalTemp: 22, externalTempPeak: 29 },
    { date: "2026-08-01", gas: 6, externalTemp: 24, externalTempPeak: 35 },
  ];
  const points = aggregateCalendarTrend(rows, "monthly", "2026-06-01", "2026-08-31");

  expect(points.map((point) => point.date)).toEqual(["2026-06", "2026-07", "2026-08"]);
  expect(points[0]).toMatchObject({ gas: 3, externalTemp: 21, externalTempPeak: 31 });
  expect(points[1]).toMatchObject({ gas: null, externalTemp: null, dayCount: 0 });
  expect(points[2]).toMatchObject({ gas: 6, externalTempPeak: 35 });
});

test("summer monthly view averages dated health readings in June, July and August", () => {
  const rows = [
    { date: "2026-06-10", upstairsHumidity: 50, downstairsHumidity: 60, upstairsPm25: 4 },
    { date: "2026-06-11", upstairsHumidity: 54, downstairsHumidity: 64, upstairsPm25: 6 },
    { date: "2026-07-01", upstairsHumidity: 56, downstairsHumidity: 66 },
    { date: "2026-08-01", upstairsHumidity: 58, downstairsHumidity: 68, upstairsPm25: 8 },
  ];
  const points = aggregateCalendarTrend(rows, "monthly", "2026-06-01", "2026-08-31");

  expect(points.map((point) => point.date)).toEqual(["2026-06", "2026-07", "2026-08"]);
  expect(points[0]).toMatchObject({ upstairsHumidity: 52, downstairsHumidity: 62, upstairsPm25: 5 });
  expect(points[1]).toMatchObject({ upstairsHumidity: 56, downstairsHumidity: 66, upstairsPm25: null });
  expect(points[2]).toMatchObject({ upstairsHumidity: 58, downstairsHumidity: 68, upstairsPm25: 8 });
});

test("calendar comfort uses paired days and preserves daily temperature ranges", () => {
  const rows = [
    { date: "2026-06-10", internalTemp: 25, externalTemp: 30, externalTempPeak: 35 },
    { date: "2026-06-11", internalTemp: 24, externalTemp: 20, externalTempPeak: 31 },
    { date: "2026-06-12", internalTemp: 28 },
  ];
  const [june] = aggregateCalendarTrend(rows, "monthly", "2026-06-01", "2026-06-30");
  expect(june).toMatchObject({ internalTempMin: 24, internalTempMax: 28,
    externalTempMin: 20, externalTempMax: 30, externalTempPeak: 35,
    warmthBuffer: -0.5, metricDayCounts: { internalTemp: 3, externalTemp: 2, warmthBuffer: 2 } });
});

test("seasonal summaries weight weekly or monthly averages by measured days", () => {
  const points = [
    { internalTemp: 20, metricDayCounts: { internalTemp: 1 } },
    { internalTemp: 25, metricDayCounts: { internalTemp: 9 } },
  ];
  expect(averageCalendarMetric(points, "internalTemp")).toBe(24.5);
});

test("comfort scale includes hot outdoor peaks rather than clipping at 35 degrees", () => {
  expect(comfortTemperatureDomain([{ internalTemp: 25, externalTemp: 27, externalTempPeak: 37.4 }]))
    .toEqual({ min: -5, max: 39 });
});
