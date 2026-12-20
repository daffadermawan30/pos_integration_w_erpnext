export type Role = "sales_officer" | "sys_admin";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface CatalogItem {
  item_code: string;
  item_name: string;
  item_group: string;
  barcode: string | null;
  stock_uom: string;
  price: number;
  actual_qty: number;
  ordered_qty: number;
  reserved_qty: number;
  lead_time_days: number;
  valuation_rate: number | null;
  default_supplier: string | null;
}

export interface Customer {
  name: string;
  customer_name: string;
  customer_group: string | null;
}

export interface CheckoutItemPayload {
  item_code: string;
  item_name: string;
  qty: number;
  rate: number;
  discount_percentage: number;
}

export interface CheckoutPayload {
  client_tx_id: string;
  customer?: string;
  payment_method: string;
  paid_amount: number;
  items: CheckoutItemPayload[];
}

export interface SyncTransaction {
  id: number;
  client_tx_id: string;
  cashier_name: string;
  customer: string;
  payment_method: string;
  total_qty: number;
  grand_total: number;
  paid_amount: number;
  change_amount: number;
  items: Array<CheckoutItemPayload & { line_total?: number }>;
  sync_status: "SYNCED" | "FAILED" | "OFFLINE_PENDING";
  erpnext_invoice_name: string | null;
  error_message: string | null;
  erpnext_mode: string;
  auto_triggered_mr_name?: string | null;
  created_at: string;
}

export interface ForecastPoint {
  date: string;
  actual: number | null;
  predicted: number | null;
}

export type StockStatus = "CRITICAL" | "WARNING" | "HEALTHY" | "OVERSTOCK";

export interface ForecastItem {
  item_code: string;
  item_name: string;
  item_group: string;
  stock_uom: string;
  actual_qty: number;
  ordered_qty: number;
  reserved_qty: number;
  lead_time_days: number;
  avg_daily_demand: number;
  forecast_horizon_demand: number;
  safety_stock: number;
  reorder_point: number;
  days_of_cover: number;
  recommended_order_qty: number;
  estimated_order_cost: number;
  status: StockStatus;
  model_used: string;
  item_wape: number;
  rationale: string;
  series: ForecastPoint[];
}

export interface ForecastSummary {
  run_id: number;
  created_at: string;
  horizon_days: number;
  service_level_z: number;
  overall_wape: number;
  data_source: string;
  triggered_by: string;
  counts: Record<StockStatus, number>;
  items: ForecastItem[];
}

export interface MaterialRequestLog {
  id: number;
  erpnext_mr_name: string;
  requested_by: string;
  trigger_type: "MANUAL" | "AUTO_CRITICAL" | string;
  schedule_date: string;
  items: Array<{ item_code: string; item_name?: string; qty: number; uom: string }>;
  remarks: string | null;
  erpnext_mode: string;
  created_at: string;
}

export interface AiBriefing {
  provider: string;
  model: string;
  summary: string;
  note: string | null;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiChatResponse {
  provider: string;
  model: string;
  answer: string;
  note: string | null;
}

export interface AiConfig {
  gemini_configured: boolean;
  gemini_model: string;
  auto_restock_enabled: boolean;
  auto_restock_cooldown_hours: number;
}

export interface ErpHealth {
  mode: string;
  erpnext_url: string;
  connected: boolean;
  logged_user: string | null;
  company: string;
  warehouse: string;
  price_list: string;
  default_customer: string;
  modes_of_payment: string[];
  message: string;
}
