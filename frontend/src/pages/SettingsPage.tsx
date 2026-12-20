import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw, Server, Sparkles, UserPlus, XCircle, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"sales_officer" | "sys_admin">("sales_officer");
  const [msg, setMsg] = useState<string | null>(null);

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
      setMsg(`Akun ${u.email} (${u.role}) berhasil ditambahkan.`);
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setMsg(err instanceof Error ? err.message : "Gagal menambah user.");
    },
  });

  const handleCreateUser = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    createUserMutation.mutate();
  };

  const health = healthQuery.data;

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Integrasi ERPNext & Manajemen Akun</h1>
        <p className="text-xs text-slate-500">
          Pantau koneksi ke Azure VM ERPNext teman dan kelola akun 2 role aplikasi POS
        </p>
      </div>

      {/* ERPNext Connection Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-slate-700" />
            <h2 className="font-semibold text-sm">Status Koneksi ERPNext (Frappe REST API)</h2>
          </div>
          <button
            type="button"
            onClick={() => healthQuery.refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthQuery.isFetching ? "animate-spin" : ""}`} />
            Tes Koneksi
          </button>
        </div>

        {health && (
          <div className="space-y-3">
            <div
              className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                health.connected
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {health.connected ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              <span>
                <strong>Mode: {health.mode.toUpperCase()}</strong> — {health.message}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[10px] text-slate-500">ERPNext Base URL</p>
                <p className="font-mono font-semibold mt-0.5 truncate">{health.erpnext_url}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[10px] text-slate-500">Company & Warehouse</p>
                <p className="font-semibold mt-0.5">
                  {health.company} • {health.warehouse}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[10px] text-slate-500">Price List & Payment</p>
                <p className="font-semibold mt-0.5">
                  {health.price_list} ({health.modes_of_payment.join(", ")})
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Untuk beralih ke ERPNext Azure VM teman, ubah <code className="bg-slate-100 px-1 rounded">ERPNEXT_MODE=live</code> beserta{" "}
              <code className="bg-slate-100 px-1 rounded">ERPNEXT_URL</code>,{" "}
              <code className="bg-slate-100 px-1 rounded">ERPNEXT_API_KEY</code>, dan{" "}
              <code className="bg-slate-100 px-1 rounded">ERPNEXT_API_SECRET</code> di file <code className="bg-slate-100 px-1 rounded">.env</code> backend.
            </p>
          </div>
        )}
      </div>

      {/* AI & Auto-Trigger Configuration */}
      {aiConfigQuery.data && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            <h2 className="font-semibold text-sm">Konfigurasi AI (Gemini LLM & Auto-Trigger Restock)</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Zap className="h-4 w-4 text-amber-600" />
                  Auto-Trigger Draft Material Request
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Otomatis membuat Draft Material Request di ERPNext setiap kali transaksi POS membuat stok SKU jatuh ke status CRITICAL (cooldown {aiConfigQuery.data.auto_restock_cooldown_hours} jam).
                </p>
              </div>
              <button
                type="button"
                disabled={toggleAutoRestockMutation.isPending}
                onClick={() =>
                  toggleAutoRestockMutation.mutate(!aiConfigQuery.data!.auto_restock_enabled)
                }
                className={`px-3.5 py-2 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition ${
                  aiConfigQuery.data.auto_restock_enabled
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-slate-300 hover:bg-slate-400 text-slate-800"
                }`}
              >
                {aiConfigQuery.data.auto_restock_enabled ? "AKTIF" : "NONAKTIF"}
              </button>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="font-semibold text-slate-900">Status Gemini API (LLM)</p>
              <p className="mt-1">
                <span
                  className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    aiConfigQuery.data.gemini_configured
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {aiConfigQuery.data.gemini_configured
                    ? `TERHUBUNG (${aiConfigQuery.data.gemini_model})`
                    : "MODE FALLBACK LOKAL"}
                </span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Isi <code className="bg-white px-1 rounded border border-slate-200">GEMINI_API_KEY</code> di file <code className="bg-white px-1 rounded border border-slate-200">.env</code> backend untuk mengaktifkan Gemini Live.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* User Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="font-semibold text-sm mb-3">Daftar Akun POS (2 Role)</h2>
          <div className="space-y-2">
            {(usersQuery.data ?? []).map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
              >
                <div>
                  <p className="font-semibold">{u.full_name}</p>
                  <p className="text-slate-500">{u.email}</p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    u.role === "sys_admin"
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {u.role === "sys_admin" ? "Sys Admin" : "Sales Officer"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleCreateUser} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-emerald-600" />
            <h2 className="font-semibold text-sm">Tambah Akun Baru</h2>
          </div>

          {msg && (
            <div className="p-2.5 rounded-lg bg-slate-100 text-xs text-slate-700">{msg}</div>
          )}

          <div>
            <label className="block text-xs text-slate-600 mb-1">Nama Lengkap</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "sales_officer" | "sys_admin")}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="sales_officer">Sales Officer (Kasir)</option>
                <option value="sys_admin">Sys Admin (Kepala Toko)</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={createUserMutation.isPending}
            className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Simpan Akun
          </button>
        </form>
      </div>
    </div>
  );
}
