import { beforeEach, expect, it, vi } from "vitest";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<object>()), apiRequest, requireLiveApi: vi.fn() }));
import { searchArCustomerOptionsApi } from "./payments";

const customers = Array.from({ length: 120 }, (_, i) => ({ id: `c${i}`, name: `CUSTOMER ${String(i).padStart(3, "0")}` }));
beforeEach(() => {
  apiRequest.mockReset().mockImplementation(async (_path: string, { params }: { params: URLSearchParams }) => {
    const offset = Number(params.get("offset") ?? 0);
    const limit = Number(params.get("limit") ?? 0);
    return { items: limit ? customers.slice(offset, offset + limit) : customers };
  });
});

it("gives a dropdown 50 customers at a time until every one was listed", async () => {
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const page = (await searchArCustomerOptionsApi("", { cursor })) as { options: { id: string }[]; nextCursor: string | null };
    expect(page.options.length).toBeLessThanOrEqual(50);
    seen.push(...page.options.map((option) => option.id));
    cursor = page.nextCursor;
  } while (cursor);
  expect(seen).toEqual(customers.map((customer) => customer.id));
  expect(apiRequest).toHaveBeenCalledTimes(3);
});

it("still returns every match to callers that do not page", async () => {
  expect(await searchArCustomerOptionsApi("cust")).toHaveLength(120);
});
