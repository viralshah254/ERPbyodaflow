export type SalesDocRow = {
  id: string;
  number: string;
  date: string;
  /** ISO timestamp when the document was created (preferred for list display). */
  createdAt?: string;
  party?: string;
  partyId?: string;
  total?: number;
  currency?: string;
  exchangeRate?: number;
  status: string;
  /** KRA Control Unit number sitting beside this invoice number. */
  cuInvoiceNumber?: string;
  /** Channel the order was placed through (e.g. WHATSAPP). Used for list badges. */
  orderChannel?: string;
  reference?: string;
  /** Odaflow SFA sync metadata (sales orders only). */
  externalSource?: string;
  odaflowChannel?: string;
  odaflowOrderTitle?: string;
  odaflowSalesRepName?: string;
  odaflowSourcePdfUrl?: string;
  /** Sales rep on a route order, or the SFA rep who placed it. */
  salesRepName?: string;
  salesRepId?: string;
  /** Delivery route for a route sales order. */
  routeName?: string;
  routeId?: string;
  /** Store the order is picked from. */
  sourceWarehouse?: string;
  sourceWarehouseId?: string;
  /** Outlet or address this order is delivered to. */
  shipTo?: string;
};
