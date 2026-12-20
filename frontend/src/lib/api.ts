import { clearAuthSession, getAuthToken } from "./auth";
import type {
  AiBriefing,
  AiChatMessage,
  AiChatResponse,
  AiConfig,
  CatalogItem,
  CheckoutPayload,
  Customer,
  ErpHealth,
  ForecastSummary,
  LoginResponse,
  MaterialRequestLog,
  SyncTransaction,
  User,
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (resp.status === 401) {
    clearAuthSession();
    if (window.location.pathname !== "/login") {
      window.location.href = "/login";
    }
    throw new Error("Sesi login habis, silakan login kembali.");
  }

  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const body = await resp.json();
      detail = body.detail || detail;
    } catch {
      // abaikan parse error
    }
    throw new Error(detail);
  }

  return (await resp.json()) as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => apiFetch<User>("/auth/me"),
  listUsers: () => apiFetch<User[]>("/auth/users"),
  createUser: (data: {
    email: string;
    full_name: string;
    password: string;
    role: "sales_officer" | "sys_admin";
  }) =>
    apiFetch<User>("/auth/users", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  healthErpnext: () => apiFetch<ErpHealth>("/health/erpnext"),

  getCatalogItems: () => apiFetch<CatalogItem[]>("/catalog/items"),
  getCustomers: () => apiFetch<Customer[]>("/catalog/customers"),

  checkout: (payload: CheckoutPayload) =>
    apiFetch<SyncTransaction>("/pos/checkout", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  syncBatch: (transactions: CheckoutPayload[]) =>
    apiFetch<{
      synced_count: number;
      failed_count: number;
      results: Array<{
        client_tx_id: string;
        sync_status: string;
        erpnext_invoice_name?: string | null;
        error_message?: string | null;
      }>;
    }>("/pos/sync-batch", {
      method: "POST",
      body: JSON.stringify({ transactions }),
    }),
  getTransactions: () => apiFetch<SyncTransaction[]>("/pos/transactions"),

  getAiConfig: () => apiFetch<AiConfig>("/ai/config"),
  updateAiConfig: (auto_restock_enabled: boolean) =>
    apiFetch<AiConfig>("/ai/config", {
      method: "PATCH",
      body: JSON.stringify({ auto_restock_enabled }),
    }),
  getForecast: () => apiFetch<ForecastSummary>("/ai/forecast"),
  runForecast: (horizon_days = 7, service_level_z = 1.65) =>
    apiFetch<ForecastSummary>("/ai/forecast/run", {
      method: "POST",
      body: JSON.stringify({ horizon_days, service_level_z }),
    }),
  scanAutoRestock: () =>
    apiFetch<MaterialRequestLog | null>("/ai/auto-restock/scan", {
      method: "POST",
    }),
  getAiBriefing: () =>
    apiFetch<AiBriefing>("/ai/briefing", {
      method: "POST",
    }),
  chatCopilot: (question: string, history: AiChatMessage[]) =>
    apiFetch<AiChatResponse>("/ai/chat", {
      method: "POST",
      body: JSON.stringify({ question, history }),
    }),
  createMaterialRequest: (payload: {
    schedule_date?: string;
    remarks?: string;
    items: Array<{ item_code: string; item_name?: string; qty: number; uom: string }>;
  }) =>
    apiFetch<MaterialRequestLog>("/ai/material-request", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listMaterialRequests: () => apiFetch<MaterialRequestLog[]>("/ai/material-requests"),
};
