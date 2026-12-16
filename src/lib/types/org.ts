export type OrgComplianceAttachmentSummary = {
  id: string;
  kind?: string;
  fileName: string;
  contentType?: string;
  sizeBytes?: number;
  uploadedAt?: string;
};

export type OrgAddress = {
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
};

export interface OrgProfileRecord {
  id: string;
  name: string;
  taxId: string;
  registrationNumber: string;
  /** Contact details and address printed on documents. */
  phone: string;
  email: string;
  website: string;
  address: OrgAddress;
  taxPinAttachment: OrgComplianceAttachmentSummary | null;
  certificateOfIncorporationAttachment: OrgComplianceAttachmentSummary | null;
  logoAttachment: OrgComplianceAttachmentSummary | null;
  capsOnProduct: boolean;
}
