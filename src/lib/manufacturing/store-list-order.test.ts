import { describe, expect, it } from "vitest";
import {
  bakeryReceivesIntoDispatch,
  compareStoresForBatch,
  findDispatchStore,
  findProductionStore,
  productItemCode,
  recommendOutputStore,
} from "./store-list-order";

const route = { id: "c4", code: "C4", name: "C4 FRIDAY" };
const production = { id: "prd", code: "PRD", name: "PRODUCTION WARE HOUSE", purpose: "STORAGE" };
const dispatch = { id: "dsp", code: "DSP", name: "Dispatch", purpose: "DISPATCH" };
const dispatchExact = { id: "dispatch", code: "DISPATCH", name: "DISPATCH WAREHOUSE", purpose: "DISPATCH" };
const damaged = { id: "dmg", code: "DMG", name: "DAMAGED DISPATCH", purpose: "DISPATCH" };
const receiving = { id: "rcv", code: "RCV", name: "Receiving bay", purpose: "RECEIVING" };
const label = (store: { code?: string | null; name?: string | null }) => [store.code, store.name].filter(Boolean).join(" ");

describe("batch store list order", () => {
  it("keeps the recommended store first, then shelf stores, then route stores", () => {
    const ordered = [dispatch, route, production, receiving].sort((a, b) => compareStoresForBatch(a, b, route.id, label));
    expect(ordered.map((store) => store.id)).toEqual(["c4", "dsp", "prd", "rcv"]);
  });

  it("puts shelf stores ahead of a route store when nothing is recommended", () => {
    const ordered = [route, dispatch, production].sort((a, b) => compareStoresForBatch(a, b, undefined, label));
    expect(ordered.map((store) => store.id)).toEqual(["dsp", "prd", "c4"]);
  });

  it("recommends the production warehouse ahead of other shelf stores and route stores", () => {
    expect(recommendOutputStore([route, dispatch, receiving, production])?.id).toBe("prd");
  });

  it("keeps a formula shelf store as the output recommendation", () => {
    expect(recommendOutputStore([route, production, dispatch], "dsp")?.id).toBe("dsp");
  });

  it("does not recommend a route store named on the formula", () => {
    expect(recommendOutputStore([route, dispatch, production], route.id)?.id).toBe("prd");
  });

  it("finds the production warehouse by PRD code or production in the name", () => {
    expect(findProductionStore([route, dispatch, production])?.id).toBe("prd");
    expect(findProductionStore([route, dispatch])?.id).toBeUndefined();
  });

  it("finds DISPATCH and skips damaged dispatch", () => {
    expect(findDispatchStore([damaged, dispatchExact, production])?.id).toBe("dispatch");
    expect(findDispatchStore([damaged, dispatch, production])?.id).toBe("dsp");
    expect(findDispatchStore([production, route])?.id).toBeUndefined();
  });

  it("marks Joy bakery finished codes that receive into dispatch", () => {
    expect(productItemCode("4 — JOY QUEEN CAKES")).toBe("4");
    expect(bakeryReceivesIntoDispatch("1")).toBe(true);
    expect(bakeryReceivesIntoDispatch("31")).toBe(true);
    expect(bakeryReceivesIntoDispatch("32")).toBe(false);
    expect(bakeryReceivesIntoDispatch("48")).toBe(true);
    expect(bakeryReceivesIntoDispatch("53")).toBe(true);
    expect(bakeryReceivesIntoDispatch("54")).toBe(false);
    expect(bakeryReceivesIntoDispatch("60")).toBe(true);
    expect(bakeryReceivesIntoDispatch("62")).toBe(true);
    expect(bakeryReceivesIntoDispatch("63")).toBe(false);
  });
});
