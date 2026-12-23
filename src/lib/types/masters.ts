export type ProductRow = {
  id: string;
  sku: string;
  /** Spreadsheet item code when the org uses numeric finished-goods codes. */
  code?: string;
  /** Previous bakery code when the SKU was rewritten to a Sage code. */
  legacySku?: string;
  name: string;
  /** Commercial barcode / EAN — unique per org; join key for SFA MT+GT. */
  barcode?: string;
  /** FMCG / SFA size label (e.g. 500ml, 12x330ml). */
  size?: string;
  /** High-level line for grouping in pickers and grids (e.g. Tilapia, Nile Perch). */
  productFamily?: string;
  /** Category id (raw reference). */
  category?: string;
  /** Human-readable category name resolved by the backend. */
  categoryName?: string;
  unit?: string;
  baseUom?: string;
  /** Catalogue price per base unit: standard cost (excl. VAT) on raw materials, selling price on finished goods. */
  unitPrice?: number;
  productType?: "RAW" | "FINISHED" | "BOTH";
  /** Plant material type. Absent until the item is classified. */
  itemRole?: "FINISHED" | "RAW" | "PACKAGING" | "SEMI";
  defaultTaxCodeId?: string;
  /** Catalog logistics weight (kg) per sellable unit / pack. */
  grossWeightKg?: number;
  /** Catalog logistics volume (m³) per sellable unit / pack. */
  grossVolumeM3?: number;
  status: string;
  currentStock?: number;
  /** Pack units (CTN, BALE…) and pieces per pack, returned with stock. */
  stockUnits?: Array<{ uom: string; unitsPer: number; reporting?: boolean }>;
  /** Available at fulfilment warehouse when fetched with includeStock + warehouseId. */
  availableQuantity?: number;
  /** Internal notes / long description (not printed on docs unless configured). */
  description?: string;
  updatedAt?: string;
};

export type PartyRole = "customer" | "supplier" | "franchisee";

export type CustomerType =
  | "DISTRIBUTOR"
  | "WHOLESALER"
  | "RETAILER"
  | "FRANCHISEE"
  | "END_CUSTOMER"
  | "CASH"
  | "EXPORT"
  | "INDUSTRY"
  | "HORECA"
  | "MULTICHAIN";

export type PartyChannel = "MODERN_TRADE" | "GENERAL_TRADE" | "E_COM" | "HORECA" | "OTHER";

export type SfaSegment =
  | "MODERN_TRADE_HQ"
  | "MODERN_TRADE_BRANCH"
  | "GENERAL_TRADE_CLIENT"
  | "DISTRIBUTOR"
  | "VAN_SALES";

export type SupplierType = "RAW_MATERIAL" | "SERVICE" | "LOGISTICS" | "OTHER";

/** CoolCatch: direct farm gate vs broker/aggregator supplier. */
export type CoolcatchSupplierKind = "FARM" | "BROKER";

export type ArApGroup = "CASH" | "CREDIT" | "SALES" | "BAD_DEBT";

export type PartyRow = {
  id: string;
  name: string;
  tradingName?: string;
  code?: string;
  type: "customer" | "supplier";
  roles?: PartyRole[];
  customerType?: CustomerType;
  channel?: PartyChannel;
  sfaSegment?: SfaSegment;
  parentPartyId?: string;
  /** Multichain: PARENT invoices the chain, BRANCH invoices this outlet. */
  multichainBillTo?: "PARENT" | "BRANCH";
  supplierType?: SupplierType;
  coolcatchSupplierKind?: CoolcatchSupplierKind;
  contactPersonFirstName?: string;
  contactPersonLastName?: string;
  customerCategoryId?: string;
  supplierCategoryId?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  vatWithholding?: {
    agent: boolean;
    source?: "KRA_CERTIFICATE" | "MANUAL";
    matchMethod?: "PIN" | "LEGAL_NAME";
    withholderName?: string;
    pin?: string;
    appointedAt?: string;
  };
  sageDcLink?: number;
  arApGroup?: ArApGroup;
  onHold?: boolean;
  /** Route loads: delivery note first, invoice after the customer's goods received note (Naivas). */
  deliveryNoteFirst?: boolean;
  notes?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
  route?: string;
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  pinCertificateUrl?: string;
  companyRegistrationUrl?: string;
  supplierPaymentMethod?: "BANK" | "MPESA" | "PAYBILL" | "TILL";
  supplierBankName?: string;
  supplierBankAccountName?: string;
  supplierBankAccountNumber?: string;
  supplierBankBranchName?: string;
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
  paymentTermsId?: string;
  salesRepId?: string;
  creditControlMode?: "AMOUNT" | "DAYS" | "HYBRID";
  creditLimitAmount?: number;
  maxOutstandingInvoiceAgeDays?: number;
  perInvoiceDaysToPayCap?: number;
  creditWarningThresholdPct?: number;
  /** Customer price tag (PriceList id). */
  defaultPriceListId?: string;
  /** FMCG tax tag (TaxConfig id). */
  defaultTaxConfigId?: string;
  /** Customer UOM wording → ERP UOM (e.g. CASE → CTN). */
  uomAliases?: Array<{ customerUom: string; erpUom: string }>;
  status: string;
  hiddenInOrgAt?: string | null;
};

export type WarehouseRow = {
  id: string;
  branchId?: string;
  code: string;
  name: string;
  branch?: string;
  purpose?: "STORAGE" | "RECEIVING" | "QUARANTINE" | "DISPATCH" | "TRANSIT";
  capabilities: string[];
  status: string;
  stockDisposition?: string;
  dispositionPending?: string;
};
