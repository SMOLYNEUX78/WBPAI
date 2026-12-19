import { fetchSeasonalDailyRange } from "./historicalHealth";

test("annual daily readings use requests within the 92-day database limit", async () => {
  const calls = [];
  const client = {
    rpc: async (_name, args) => {
      calls.push(args);
      return { data: [{ reading_date: args.p_start_date }], error: null };
    },
  };

  const rows = await fetchSeasonalDailyRange(client, "home", "2026-01-01", "2026-12-31");
  expect(calls.map(({ p_start_date, p_end_date }) => [p_start_date, p_end_date])).toEqual([
    ["2026-01-01", "2026-04-01"],
    ["2026-04-02", "2026-07-01"],
    ["2026-07-02", "2026-09-30"],
    ["2026-10-01", "2026-12-30"],
    ["2026-12-31", "2026-12-31"],
  ]);
  expect(rows).toHaveLength(5);
});
