import { apiRequest, requireLiveApi } from "./client";
import type { JoyDeliveryNoteDeliveryState } from "./joy-dispatch";

/** Undo "Goods received note back" pressed by mistake, while nothing happened since: back to not received yet. */
export async function undoJoyDeliveryNoteDelivered(deliveryNoteId: string): Promise<JoyDeliveryNoteDeliveryState> {
  requireLiveApi("Route orders");
  return apiRequest<JoyDeliveryNoteDeliveryState>(
    `/api/joy-dispatch/delivery-notes/${encodeURIComponent(deliveryNoteId)}/undo-delivered`,
    { method: "POST", body: {} },
  );
}
