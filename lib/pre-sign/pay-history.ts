export type PayMonth = { month: string; total: number; on_time: number; late: number; missing: number };

export function parsePayHistory(payload: unknown): PayMonth[] {
  const invalid = () => new Error("Payment history could not be confirmed.");
  if (!payload || typeof payload !== "object" || !("months" in payload) ||
      Object.keys(payload).length !== 1 || !Array.isArray(payload.months) || payload.months.length > 12) throw invalid();
  const seen = new Set<string>();
  return payload.months.map((row: PayMonth) => {
    if (!row || Object.keys(row).length !== 5 || typeof row.month !== "string" ||
        !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(row.month) || seen.has(row.month) ||
        ![row.total,row.on_time,row.late,row.missing].every(n => Number.isSafeInteger(n) && n >= 0) ||
        row.total < 3 || row.total !== row.on_time + row.late + row.missing) throw invalid();
    seen.add(row.month);
    return row;
  });
}
