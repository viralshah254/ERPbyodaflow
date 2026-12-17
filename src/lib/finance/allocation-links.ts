/** One customer's or supplier's whole account on the allocation board. */
export function customerAllocationsHref(customerId: string): string {
  return `/ar/receipts/allocate?customer=${encodeURIComponent(customerId)}`;
}

export function supplierAllocationsHref(supplierId: string): string {
  return `/ap/payments/pay/allocate?supplier=${encodeURIComponent(supplierId)}`;
}

