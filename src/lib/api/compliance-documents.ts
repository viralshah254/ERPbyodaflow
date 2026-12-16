import { apiRequest, downloadFile, fetchApiBinary, requireLiveApi, uploadFormData } from "./client";

export const COMPLIANCE_DOCUMENT_TYPES: Array<{ value: string; label: string }> = [
  { value: "kra_pin", label: "KRA PIN certificate" },
  { value: "certificate_of_incorporation", label: "Certificate of incorporation" },
  { value: "cr12", label: "CR12" },
  { value: "tax_compliance", label: "Tax compliance certificate" },
  { value: "kebs", label: "KEBS certificate" },
  { value: "business_permit", label: "Business permit" },
  { value: "health", label: "Health certificate" },
  { value: "fire", label: "Fire certificate" },
  { value: "nema", label: "NEMA licence" },
  { value: "other", label: "Other" },
];

export type ComplianceDocument = {
  id: string;
  docType: string;
  name: string;
  notes: string;
  fileName: string;
  contentType?: string;
  sizeBytes?: number;
  uploadedAt?: string;
};

export async function fetchComplianceDocumentsApi(): Promise<ComplianceDocument[]> {
  requireLiveApi("Compliance documents");
  const res = await apiRequest<{ items: ComplianceDocument[] }>("/api/settings/compliance-documents");
  return res.items ?? [];
}

export async function uploadComplianceDocumentApi(input: { docType: string; name: string; notes: string; file: File }): Promise<ComplianceDocument> {
  requireLiveApi("Compliance documents");
  const form = new FormData();
  form.append("docType", input.docType);
  form.append("name", input.name);
  form.append("notes", input.notes);
  form.append("file", input.file);
  return uploadFormData<ComplianceDocument>("/api/settings/compliance-documents", form);
}

export async function updateComplianceDocumentApi(id: string, patch: Partial<Pick<ComplianceDocument, "docType" | "name" | "notes">>): Promise<ComplianceDocument> {
  return apiRequest<ComplianceDocument>(`/api/settings/compliance-documents/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });
}

export async function deleteComplianceDocumentApi(id: string): Promise<void> {
  await apiRequest(`/api/settings/compliance-documents/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function openComplianceDocument(id: string): Promise<boolean> {
  const blob = await fetchApiBinary(`/api/settings/compliance-documents/${encodeURIComponent(id)}/file?inline=1`);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export async function downloadComplianceDocument(doc: ComplianceDocument, onError: (message: string) => void): Promise<void> {
  await downloadFile(`/api/settings/compliance-documents/${encodeURIComponent(doc.id)}/file`, doc.fileName, onError);
}
