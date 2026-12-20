import { Link, useRouterState } from "@tanstack/react-router";
import {
  Bot,
  Cloud,
  CloudOff,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  Settings,
  ShoppingBag,
  Store,
  User as UserIcon,
  WifiOff,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { clearAuthSession, getStoredUser } from "../lib/auth";
import { posDb } from "../lib/db";
import { useOnlineStatus, useStoreSettings } from "../lib/hooks";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const user = getStoredUser();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const online = useOnlineStatus();
  const store = useStoreSettings();
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let active = true;
    const loadCount = async () => {
      try {
        const count = await posDb.outbox.count();
        if (active) setPendingCount(count);
      } catch {
        // abaikan
      }
    };
    loadCount();
    const id = window.setInterval(loadCount, 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [pathname]);

  // Layar Login, Kasir, dan Mode Offline memakai full-width shell sendiri sesuai desain Stitch
  if (!user || pathname === "/login" || pathname === "/pos" || pathname === "/offline") {
    return <>{children}</>;
  }

  const navItems = [
    {
      to: "/pos" as const,
      label: "Kasir",
      icon: ShoppingBag,
      roles: ["sales_officer", "sys_admin"],
      badge: 0,
    },
    {
      to: "/transactions" as const,
      label: "Dashboard",
      icon: LayoutDashboard,
      roles: ["sales_officer", "sys_admin"],
      badge: 0,
    },
    {
      to: "/restock" as const,
      label: "AI Restock",
      icon: PackageCheck,
      roles: ["sys_admin"],
      badge: 0,
    },
    {
      to: "/copilot" as const,
      label: "AI Copilot",
      icon: Bot,
      roles: ["sys_admin"],
      badge: 0,
    },
    {
      to: "/offline" as const,
      label: "Antrean Offline",
      icon: WifiOff,
      roles: ["sales_officer", "sys_admin"],
      badge: pendingCount,
    },
    {
      to: "/settings" as const,
      label: "Pengaturan",
      icon: Settings,
      roles: ["sys_admin"],
      badge: 0,
    },
  ].filter((item) => item.roles.includes(user.role));

  const handleLogout = () => {
    clearAuthSession();
    window.location.href = "/login";
  };

  const firstName = user.full_name.split(" ")[0] || user.full_name;

  return (
    <div className="min-h-screen flex bg-background text-on-background">
      {/* Left Sidebar Navigation (Berkah POS Admin Shell) */}
      <aside className="w-64 min-h-screen bg-surface-lowest border-r border-outline-variant p-4 flex flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div className="flex flex-col gap-6">
          <Link to="/transactions" className="flex items-center gap-3 px-2 pt-1 group">
            <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary shadow-sm shrink-0">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-[15px] text-on-surface leading-tight truncate">
                {store.storeName}
              </p>
              <p className="text-xs font-semibold text-on-surface-variant">
                Admin ERPNext POS
              </p>
            </div>
          </Link>

          <nav className="flex flex-col gap-1.5" aria-label="Navigasi Admin POS">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`min-h-[44px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md text-sm font-semibold transition-colors duration-100 ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-on-surface hover:bg-surface-low"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-warning-container text-on-warning-container"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="rounded-lg bg-surface-low border border-outline-variant/60 p-3 flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <UserIcon className="h-4 w-4 text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-on-surface truncate">
                Kasir: {firstName}
              </p>
              <p className="text-[11px] text-on-surface-variant truncate">
                {user.role === "sys_admin" ? "Kepala Toko / Admin" : "Sales Officer"}
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
              online ? "text-on-success-container" : "text-on-warning-container"
            }`}
          >
            {online ? (
              <Cloud className="h-4 w-4 text-success shrink-0" />
            ) : (
              <CloudOff className="h-4 w-4 text-warning shrink-0" />
            )}
            <span>{online ? "ERPNext Tersinkron" : "Offline · Antrean Lokal"}</span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-md bg-surface-lowest border border-outline-variant text-xs font-semibold text-on-surface hover:bg-error-container hover:text-on-error-container hover:border-error/30 transition-colors duration-100 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 flex flex-col min-w-0">{children}</div>
    </div>
  );
}
