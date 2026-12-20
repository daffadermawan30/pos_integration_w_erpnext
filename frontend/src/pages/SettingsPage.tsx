import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Network,
  RefreshCw,
  Save,
  Sparkles,
  UserPlus,
  XCircle,
  Zap,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import {
  getStoreSettings,
  saveStoreSettings,
  type StoreSettings,
} from "../lib/storeSettings";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<StoreSettings>(() => getStoreSettings());
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // User creation state
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"sales_officer" | "sys_admin">("sales_officer");
  const [userMsg, setUserMsg] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ["erpnext-health"],
    queryFn: api.healthErpnext,
  });

  const aiConfigQuery = useQuery({
    queryKey: ["ai-config"],
    queryFn: api.getAiConfig,
  });

  const toggleAutoRestockMutation = useMutation({
    mutationFn: (enabled: boolean) => api.updateAiConfig(enabled),
    onSuccess: (cfg) => {
      queryClient.setQueryData(["ai-config"], cfg);
    },
  });

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: api.listUsers,
  });

  const createUserMutation = useMutation({
    mutationFn: () => api.createUser({ email, full_name: fullName, password, role }),
    onSuccess: (u) => {
      setEmail("");
      setFullName("");
      setPassword("");
      setUserMsg(`Akun ${u.email} (${u.role}) berhasil ditambahkan.`);
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setUserMsg(err instanceof Error ? err.message : "Gagal menambah user.");
    },
  });

  const handleSaveSettings = () => {
    saveStoreSettings(form);
    setSavedBanner(
      "Pengaturan toko, printer thermal, pajak, dan metode pembayaran berhasil disimpan."
    );
    window.setTimeout(() => setSavedBanner(null), 4000);
  };

  const handleCreateUser = (e: FormEvent) => {
    e.preventDefault();
    setUserMsg(null);
    createUserMutation.mutate();
  };

  const health = healthQuery.data;
  const isMock = (health?.mode ?? "mock").toLowerCase() === "mock";

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Bar (Matches Pengaturan.html) */}
      <header className="sticky top-0 z-10 h-16 bg-surface-lowest border-b border-outline-variant px-6 flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-on-surface">Pengaturan Sistem &amp; ERPNext</h1>
        <button
          type="button"
          onClick={handleSaveSettings}
          className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          <span>Simpan Pengaturan</span>
        </button>
      </header>

      <main className="p-6 max-w-5xl w-full flex flex-col gap-6">
        {savedBanner && (
          <div className="rounded-lg bg-success-container text-on-success-container px-4 py-3 text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedBanner}</span>
          </div>
        )}

        {/* ERPNext Connection Status Card */}
        <article className="rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-5">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-md flex items-center justify-center ${
                  health?.connected !== false
                    ? "bg-success-container text-on-success-container"
                    : "bg-error-container text-on-error-container"
                }`}
              >
                <Network className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-on-surface">Status Koneksi ERPNext</h2>
                <p className="text-sm text-on-surface-variant">
                  Integrasi POS Profile, Sales Invoice, dan Material Request
                </p>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                health?.connected !== false
                  ? "bg-success-container text-on-success-container"
                  : "bg-error-container text-on-error-container"
              }`}
            >
              {health?.connected !== false ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              <span>
                {health
                  ? health.connected
                    ? `${isMock ? "Simulasi Terhubung" : "Terhubung"} · Mode ${health.mode.toUpperCase()}`
                    : "Terputus dari ERPNext"
                  : "Memeriksa koneksi..."}
              </span>
            </span>
          </header>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="erp-url" className="text-xs font-semibold text-on-surface">
                URL Server ERPNext
              </label>
              <input
                id="erp-url"
                type="url"
                readOnly
                value={health?.erpnext_url ?? "https://erp.tokoberkah.id"}
                className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant font-mono text-[13px] text-on-surface px-3.5 py-2.5"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-on-surface">Mode Integrasi (Backend .env)</span>
              <div className="inline-flex gap-1.5 p-1 rounded-md bg-surface-low border border-outline-variant w-fit">
                <span
                  className={`min-h-[38px] inline-flex items-center px-4 py-1.5 rounded-sm text-xs font-semibold ${
                    isMock
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-surface-lowest text-on-surface-variant border border-outline-variant"
                  }`}
                >
                  Mode Mock
                </span>
                <span
                  className={`min-h-[38px] inline-flex items-center px-4 py-1.5 rounded-sm text-xs font-semibold ${
                    !isMock
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-surface-lowest text-on-surface-variant border border-outline-variant"
                  }`}
                >
                  Mode Live
                </span>
              </div>
            </div>
          </div>

          <footer className="pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-4">
            <span className="text-sm text-on-surface-variant">
              {health?.message ??
                "Untuk beralih Mode Live, atur ERPNEXT_MODE=live dan API Key di file .env backend."}
            </span>
            <button
              type="button"
              onClick={() => healthQuery.refetch()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-surface-low border border-outline-variant text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors duration-100 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${healthQuery.isFetching ? "animate-spin" : ""}`} />
              <span>Uji Koneksi Ulang</span>
            </button>
          </footer>
        </article>

        {/* Store Settings + Printer + Tax Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Store Profile Form */}
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-4">
            <h2 className="text-lg font-bold text-on-surface">Profil Toko</h2>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="store-name" className="text-xs font-semibold text-on-surface">
                  Nama Toko
                </label>
                <input
                  id="store-name"
                  type="text"
                  value={form.storeName}
                  onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                  className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5 focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="store-address" className="text-xs font-semibold text-on-surface">
                  Alamat Outlet
                </label>
                <input
                  id="store-address"
                  type="text"
                  value={form.storeAddress}
                  onChange={(e) => setForm({ ...form, storeAddress: e.target.value })}
                  className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5 focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="store-phone" className="text-xs font-semibold text-on-surface">
                  Telepon
                </label>
                <input
                  id="store-phone"
                  type="text"
                  value={form.storePhone}
                  onChange={(e) => setForm({ ...form, storePhone: e.target.value })}
                  className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant font-mono text-[13px] text-on-surface px-3.5 py-2.5 focus:outline-none focus:border-primary"
                />
              </div>
            </div>
          </article>

          {/* Receipt Printer & Tax Settings */}
          <div className="flex flex-col gap-6">
            <article className="rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-4">
              <h2 className="text-lg font-bold text-on-surface">Printer Struk Thermal</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="paper-size" className="text-xs font-semibold text-on-surface">
                    Ukuran Kertas
                  </label>
                  <select
                    id="paper-size"
                    value={form.paperSize}
                    onChange={(e) =>
                      setForm({ ...form, paperSize: e.target.value as "80mm" | "58mm" })
                    }
                    className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3 py-2.5"
                  >
                    <option value="80mm">Thermal 80mm</option>
                    <option value="58mm">Thermal 58mm</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="auto-print" className="text-xs font-semibold text-on-surface">
                    Cetak Otomatis
                  </label>
                  <select
                    id="auto-print"
                    value={form.autoPrint ? "auto" : "ask"}
                    onChange={(e) =>
                      setForm({ ...form, autoPrint: e.target.value === "auto" })
                    }
                    className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3 py-2.5"
                  >
                    <option value="auto">Aktif setelah bayar</option>
                    <option value="ask">Tanya kasir dahulu</option>
                  </select>
                </div>
              </div>
            </article>

            <article className="rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-4">
              <h2 className="text-lg font-bold text-on-surface">Pengaturan Pajak</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="tax-name" className="text-xs font-semibold text-on-surface">
                    Nama Pajak
                  </label>
                  <input
                    id="tax-name"
                    type="text"
                    value={form.taxName}
                    onChange={(e) => setForm({ ...form, taxName: e.target.value })}
                    className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="tax-rate" className="text-xs font-semibold text-on-surface">
                    Tarif (%)
                  </label>
                  <input
                    id="tax-rate"
                    type="number"
                    min={0}
                    max={30}
                    value={form.taxRate}
                    onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) || 0 })}
                    className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant font-mono text-[13px] text-on-surface px-3.5 py-2.5 tabular-nums"
                  />
                </div>
              </div>
            </article>
          </div>
        </div>

        {/* ERPNext Warehouse/POS Profile & Payment Methods Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-4">
            <h2 className="text-lg font-bold text-on-surface">Gudang &amp; Profil POS ERPNext</h2>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="erp-company" className="text-xs font-semibold text-on-surface">
                  Perusahaan
                </label>
                <input
                  id="erp-company"
                  type="text"
                  readOnly
                  value={health?.company ?? "PT Berkah Retail"}
                  className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="erp-warehouse" className="text-xs font-semibold text-on-surface">
                  Gudang
                </label>
                <input
                  id="erp-warehouse"
                  type="text"
                  readOnly
                  value={health?.warehouse ?? "Gudang Toko Kemang (WH-KMG)"}
                  className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="erp-pos-profile" className="text-xs font-semibold text-on-surface">
                  Profil POS
                </label>
                <input
                  id="erp-pos-profile"
                  type="text"
                  value={form.posProfile}
                  onChange={(e) => setForm({ ...form, posProfile: e.target.value })}
                  className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5"
                />
              </div>
            </div>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-bold text-on-surface">Metode Pembayaran</h2>
              <div className="flex flex-col gap-2.5">
                <label className="min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-md bg-surface-low border border-outline-variant cursor-pointer">
                  <span className="text-sm font-semibold text-on-surface">Tunai</span>
                  <input
                    type="checkbox"
                    checked={form.paymentMethods.tunai}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        paymentMethods: { ...form.paymentMethods, tunai: e.target.checked },
                      })
                    }
                    className="w-5 h-5 rounded accent-primary cursor-pointer"
                  />
                </label>
                <label className="min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-md bg-surface-low border border-outline-variant cursor-pointer">
                  <span className="text-sm font-semibold text-on-surface">QRIS</span>
                  <input
                    type="checkbox"
                    checked={form.paymentMethods.qris}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        paymentMethods: { ...form.paymentMethods, qris: e.target.checked },
                      })
                    }
                    className="w-5 h-5 rounded accent-primary cursor-pointer"
                  />
                </label>
                <label className="min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-md bg-surface-low border border-outline-variant cursor-pointer">
                  <span className="text-sm font-semibold text-on-surface">Kartu Debit/Kredit</span>
                  <input
                    type="checkbox"
                    checked={form.paymentMethods.kartu}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        paymentMethods: { ...form.paymentMethods, kartu: e.target.checked },
                      })
                    }
                    className="w-5 h-5 rounded accent-primary cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
              <label htmlFor="receipt-footer" className="text-xs font-semibold text-on-surface">
                Teks Kaki Struk
              </label>
              <input
                id="receipt-footer"
                type="text"
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                className="min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface px-3.5 py-2.5"
              />
            </div>
          </article>
        </div>

        {/* AI & Auto-Trigger Configuration */}
        {aiConfigQuery.data && (
          <article className="rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-bold text-on-surface">
                Konfigurasi AI (Gemini LLM &amp; Auto-Trigger Restock)
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-md bg-surface-low border border-outline-variant flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-on-surface">
                    <Zap className="h-4 w-4 text-warning" />
                    <span>Auto-Trigger Draft Material Request</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Otomatis membuat Draft MR di ERPNext saat stok SKU jatuh ke status Kritis
                    (cooldown {aiConfigQuery.data.auto_restock_cooldown_hours} jam).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={toggleAutoRestockMutation.isPending}
                  onClick={() =>
                    toggleAutoRestockMutation.mutate(!aiConfigQuery.data!.auto_restock_enabled)
                  }
                  className={`min-h-[40px] px-4 py-2 rounded-md text-xs font-bold shrink-0 cursor-pointer transition-colors duration-100 ${
                    aiConfigQuery.data.auto_restock_enabled
                      ? "bg-primary hover:bg-primary-container text-on-primary"
                      : "bg-surface-high text-on-surface hover:bg-surface-highest"
                  }`}
                >
                  {aiConfigQuery.data.auto_restock_enabled ? "AKTIF" : "NONAKTIF"}
                </button>
              </div>

              <div className="p-4 rounded-md bg-surface-low border border-outline-variant">
                <p className="text-sm font-semibold text-on-surface">Status Gemini API (LLM)</p>
                <p className="mt-1.5">
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${
                      aiConfigQuery.data.gemini_configured
                        ? "bg-primary-tint text-on-primary-tint"
                        : "bg-warning-container text-on-warning-container"
                    }`}
                  >
                    {aiConfigQuery.data.gemini_configured
                      ? `Terhubung (${aiConfigQuery.data.gemini_model})`
                      : "Mode Fallback Lokal"}
                  </span>
                </p>
                <p className="text-xs text-on-surface-variant mt-2">
                  Tambahkan <code className="font-mono bg-surface-lowest px-1 rounded">GEMINI_API_KEY</code> di{" "}
                  <code className="font-mono bg-surface-lowest px-1 rounded">.env</code> backend untuk mengaktifkan Gemini Live.
                </p>
              </div>
            </div>
          </article>
        )}

        {/* User Management (2 Roles) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-4">
            <h2 className="text-lg font-bold text-on-surface">Daftar Akun POS (2 Role)</h2>
            <div className="flex flex-col gap-2.5">
              {(usersQuery.data ?? []).map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between p-3.5 rounded-md bg-surface-low border border-outline-variant/60 text-sm"
                >
                  <div>
                    <p className="font-semibold text-on-surface">{u.full_name}</p>
                    <p className="font-mono text-xs text-on-surface-variant">{u.email}</p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      u.role === "sys_admin"
                        ? "bg-primary-tint text-on-primary-tint"
                        : "bg-success-container text-on-success-container"
                    }`}
                  >
                    {u.role === "sys_admin" ? "Sys Admin" : "Sales Officer"}
                  </span>
                </div>
              ))}
            </div>
          </article>

          <form
            onSubmit={handleCreateUser}
            className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-6 shadow-sm flex flex-col gap-3.5"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-bold text-on-surface">Tambah Akun Baru</h2>
            </div>

            {userMsg && (
              <div className="p-3 rounded-md bg-primary-tint text-on-primary-tint text-xs font-semibold">
                {userMsg}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-fullname" className="text-xs font-semibold text-on-surface">
                Nama Lengkap
              </label>
              <input
                id="new-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 text-sm rounded-md bg-surface-low border border-outline-variant"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-email" className="text-xs font-semibold text-on-surface">
                Email
              </label>
              <input
                id="new-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 text-sm rounded-md bg-surface-low border border-outline-variant"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="new-password" className="text-xs font-semibold text-on-surface">
                  Password
                </label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[44px] px-3.5 py-2 text-sm rounded-md bg-surface-low border border-outline-variant"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="new-role" className="text-xs font-semibold text-on-surface">
                  Role
                </label>
                <select
                  id="new-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as "sales_officer" | "sys_admin")}
                  className="min-h-[44px] px-3 py-2 text-sm rounded-md bg-surface-low border border-outline-variant"
                >
                  <option value="sales_officer">Sales Officer (Kasir)</option>
                  <option value="sys_admin">Sys Admin (Kepala Toko)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={createUserMutation.isPending}
              className="mt-1 w-full min-h-[44px] py-2.5 rounded-md bg-primary hover:bg-primary-container text-on-primary text-sm font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
            >
              Simpan Akun
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
