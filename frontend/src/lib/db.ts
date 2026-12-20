import Dexie, { type EntityTable } from "dexie";
import type { CatalogItem, CheckoutPayload } from "./types";

export interface OfflineTransactionRecord {
  client_tx_id: string;
  payload: CheckoutPayload;
  cashier_name: string;
  grand_total: number;
  total_qty: number;
  created_at: string;
  status: "OFFLINE_PENDING" | "FAILED";
  error_message?: string;
}

class PosDatabase extends Dexie {
  catalog!: EntityTable<CatalogItem, "item_code">;
  outbox!: EntityTable<OfflineTransactionRecord, "client_tx_id">;

  constructor() {
    super("pos_erp_offline_db");
    this.version(1).stores({
      catalog: "item_code, item_name, item_group, barcode",
      outbox: "client_tx_id, status, created_at",
    });
  }
}

export const posDb = new PosDatabase();
