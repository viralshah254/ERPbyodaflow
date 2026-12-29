import { apiRequest } from "@/lib/api/client";

export type ListTotalsMoney = { currency: string; total: number; draft: number; outstanding?: number };
export type ListTotals = {
  count: number;
  cancelledCount: number;
  /** Set when the list is too long to total in full: the first day covered. */
  since: string | null;
  currencies: ListTotalsMoney[];
  months: Array<{ month: string; count: number; currencies: ListTotalsMoney[] }>;
};
export type ListTotalsParams = Record<string, string | undefined>;

/** Totals for every record a list matches, added up by the server. Takes the list's own filters. */
export async function fetchListTotalsApi(
  path: string,
  params: ListTotalsParams,
): Promise<{ totals?: ListTotals | null; reason?: string }> {
  const query = new URLSearchParams({ totalsOnly: "1", limit: "1" });
  for (const [key, value] of Object.entries(params)) if (value?.trim()) query.set(key, value.trim());
  return apiRequest(path, { params: query });
}
