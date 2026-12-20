import { useNavigate } from "@tanstack/react-router";
import { Lock, Mail, ShieldCheck, ShoppingBag, Store } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { saveAuthSession } from "../lib/auth";
import { useStoreSettings } from "../lib/hooks";

export function LoginPage() {
  const navigate = useNavigate();
  const store = useStoreSettings();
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
      navigate({ to: res.user.role === "sys_admin" ? "/transactions" : "/pos" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login gagal.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg bg-surface-lowest border border-outline-variant shadow-lg overflow-hidden">
        {/* Brand Header */}
        <div className="bg-primary text-on-primary p-6 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-md bg-white/15 flex items-center justify-center">
              <Store className="h-6 w-6 text-on-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold leading-tight">{store.storeName}</h1>
              <p className="text-xs font-medium text-white/80">
                Terminal Kasir &amp; Admin ERPNext POS
              </p>
            </div>
          </div>
          <p className="text-xs text-white/85 leading-relaxed">
            Masuk menggunakan akun <strong>Sales Officer (Kasir)</strong> atau{" "}
            <strong>Sys Admin (Kepala Toko)</strong> untuk mulai bertransaksi.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4">
          {error && (
            <div className="p-3 rounded-md bg-error-container text-on-error-container text-xs font-medium">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-email" className="text-xs font-semibold text-on-surface">
              Email Akun
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-md bg-surface-low border border-outline-variant text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-password" className="text-xs font-semibold text-on-surface">
              Kata Sandi
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-md bg-surface-low border border-outline-variant text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] py-3 px-5 rounded-md bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary text-sm font-bold shadow-sm transition-colors duration-100 cursor-pointer"
          >
            {loading ? "Memverifikasi..." : "Masuk ke Aplikasi"}
          </button>

          <div className="pt-4 border-t border-outline-variant flex flex-col gap-2.5">
            <p className="text-xs font-semibold text-on-surface-variant">
              Akun Demo Cepat (2 Role):
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEmail("sales@pos.local");
                  setPassword("sales123");
                }}
                className={`flex items-center gap-2.5 p-3 rounded-md border text-left transition-colors duration-100 cursor-pointer ${
                  email === "sales@pos.local"
                    ? "bg-primary-tint border-primary"
                    : "bg-surface-low border-outline-variant hover:bg-primary-tint/50"
                }`}
              >
                <ShoppingBag className="h-4 w-4 text-primary shrink-0" />
                <div>
                  <p className="text-xs font-bold text-on-surface">Sales Officer</p>
                  <p className="text-[11px] text-on-surface-variant">Layar Kasir</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@pos.local");
                  setPassword("admin123");
                }}
                className={`flex items-center gap-2.5 p-3 rounded-md border text-left transition-colors duration-100 cursor-pointer ${
                  email === "admin@pos.local"
                    ? "bg-primary-tint border-primary"
                    : "bg-surface-low border-outline-variant hover:bg-primary-tint/50"
                }`}
              >
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                <div>
                  <p className="text-xs font-bold text-on-surface">Sys Admin</p>
                  <p className="text-[11px] text-on-surface-variant">Dashboard &amp; AI</p>
                </div>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
