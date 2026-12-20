import { useNavigate } from "@tanstack/react-router";
import { Lock, Mail, ShieldCheck, ShoppingBag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { saveAuthSession } from "../lib/auth";

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("sales@pos.local");
  const [password, setPassword] = useState("sales123");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password);
      saveAuthSession(res.access_token, res.user);
      navigate({ to: "/pos" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login gagal.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className="bg-slate-900 text-white p-6">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-medium mb-3">
            Mini ERP • ERPNext Integrated
          </div>
          <h1 className="text-xl font-bold">POS Retail + AI Restock</h1>
          <p className="text-slate-400 text-xs mt-1">
            Masuk dengan akun Sales Officer (Kasir) atau Sys Admin (Kepala Toko)
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition cursor-pointer"
          >
            {loading ? "Memverifikasi..." : "Masuk ke Aplikasi"}
          </button>

          <div className="pt-3 border-t border-slate-200">
            <p className="text-[11px] text-slate-500 mb-2 font-medium">Akun Demo Cepat (2 Role):</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail("sales@pos.local");
                  setPassword("sales123");
                }}
                className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50 text-left transition cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Sales Officer</p>
                  <p className="text-[10px] text-slate-500">Kasir POS</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@pos.local");
                  setPassword("admin123");
                }}
                className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-left transition cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Sys Admin</p>
                  <p className="text-[10px] text-slate-500">POS + AI Restock</p>
                </div>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
