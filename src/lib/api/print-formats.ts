import { apiRequest, postApiBinary, requireLiveApi } from "./client";

export type PrintFormatKind = "lines" | "statement" | "receipt";
export type PrintColumn = { key: string; show: boolean; label?: string };

export type PrintFormat = {
  title: string;
  /** null = automatic columns (the layout used before print formats). */
  columns: PrintColumn[] | null;
  header: Record<string, boolean>;
  footer: Record<string, boolean>;
  bankAccountIds: string[];
  terms: string;
  footerText: string;
};

export type PrintFormatType = {
  key: string;
  kind: PrintFormatKind;
  columns: Array<{ key: string; label: string; defaultShow: boolean }>;
  defaults: PrintFormat;
  format: PrintFormat;
};

export type PrintBankAccount = {
  id: string;
  name: string;
  bankName?: string;
  branchName?: string;
  accountNumber: string;
  currency: string;
};

export async function fetchPrintFormatsApi(): Promise<{ types: PrintFormatType[]; bankAccounts: PrintBankAccount[] }> {
  requireLiveApi("Print formats");
  return apiRequest("/api/settings/print-formats");
}

export async function savePrintFormatApi(key: string, format: PrintFormat): Promise<PrintFormat> {
  requireLiveApi("Print formats");
  const res = await apiRequest<{ format: PrintFormat }>(`/api/settings/print-formats/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: { format },
  });
  return res.format;
}

export async function previewPrintFormatApi(key: string, format: PrintFormat): Promise<Blob> {
  requireLiveApi("Print format preview");
  return postApiBinary(`/api/settings/print-formats/${encodeURIComponent(key)}/preview`, { format });
}
