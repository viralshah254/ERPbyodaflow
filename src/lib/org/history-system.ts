import { useOrgContextStore } from "@/stores/orgContextStore";

/** The system this company's history was imported from. Top Food moved from Tally; others see Sage. */
export type HistorySystem = "Tally" | "Sage";

export function useHistorySystem(): HistorySystem {
  return useOrgContextStore((s) => (s.featureFlags?.tallyHistory === true ? "Tally" : "Sage"));
}
