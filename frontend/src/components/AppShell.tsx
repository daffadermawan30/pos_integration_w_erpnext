import { Link, useRouterState } from "@tanstack/react-router";
import {
  BrainCircuit,
  LogOut,
  ReceiptText,
  Settings,
  ShoppingCart,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { clearAuthSession, getStoredUser } from "../lib/auth";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const user = getStoredUser();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (!user || pathname === "/login") {
    return <>{children}</>;
  }

  const navItems = [
    { to: "/pos" as const, label: "Kasir POS", icon: ShoppingCart, roles: ["sales_officer", "sys_admin"] },
    { to: "/transactions" as const, label: "Riwayat Transaksi", icon: ReceiptText, roles: ["sales_officer", "sys_admin"] },
    { to: "/restock" as const, label: "AI Demand & Restock", icon: BrainCircuit, roles: ["sys_admin"] },
    { to: "/settings" as const, label: "Integrasi ERPNext", icon: Settings, roles: ["sys_admin"] },
  ].filter((item) => item.roles.includes(user.role));

  const handleLogout = () => {
    clearAuthSession();
    window.location.href = "/login";
  };

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500 text-slate-950 font-bold flex items-center justify-center">
              POS
            </div>
            <div>
              <h1 className="font-semibold text-sm leading-tight">Mini ERP POS + AI</h1>
              <p className="text-xs text-slate-400">ERPNext Connected</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div
            className={`flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-md ${
              online ? "bg-emerald-950 text-emerald-300" : "bg-amber-950 text-amber-300"
            }`}
          >
            {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{online ? "Online • Siap Sync ERPNext" : "Offline • Mode Antrean Lokal"}</span>
          </div>

          <div className="text-xs">
            <p className="font-medium text-white truncate">{user.full_name}</p>
            <p className="text-slate-400 uppercase tracking-wide text-[10px]">
              {user.role === "sys_admin" ? "Sys Admin / Kepala Toko" : "Sales Officer (Kasir)"}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-auto">{children}</main>
    </div>
  );
}
