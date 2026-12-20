import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Banknote,
  Cloud,
  CloudOff,
  HardDrive,
  Headphones,
  Laptop,
  LayoutGrid,
  Minus,
  Monitor,
  Mouse,
  Package,
  PauseCircle,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { PaymentModal } from "../components/PaymentModal";
import { ReceiptModal } from "../components/ReceiptModal";
import { api } from "../lib/api";
import { getStoredUser } from "../lib/auth";
import { posDb } from "../lib/db";
import { formatHeaderClock, formatIDR, generateTxId } from "../lib/format";
import { useLiveClock, useOnlineStatus, useStoreSettings } from "../lib/hooks";
import { matchProductImage } from "../lib/storeSettings";
import type { CatalogItem, SyncTransaction } from "../lib/types";

interface CartLine {
  item: CatalogItem;
  qty: number;
  discount_percentage: number;
}

interface HeldCart {
  id: string;
  customer: string;
  items: CartLine[];
  savedAt: string;
}

const HELD_CARTS_KEY = "berkah_pos_held_carts_v1";

function loadHeldCarts(): HeldCart[] {
  try {
    const raw = localStorage.getItem(HELD_CARTS_KEY);
    return raw ? (JSON.parse(raw) as HeldCart[]) : [];
  } catch {
    return [];
  }
}

function saveHeldCarts(carts: HeldCart[]) {
  try {
    localStorage.setItem(HELD_CARTS_KEY, JSON.stringify(carts));
  } catch {
    // abaikan
  }
}

function CategoryThumbnailIcon({ group }: { group: string }) {
  const g = group.toLowerCase();
  if (g.includes("laptop") || g.includes("komputer")) return <Laptop className="h-9 w-9 text-primary/70" />;
  if (g.includes("monitor") || g.includes("layar")) return <Monitor className="h-9 w-9 text-primary/70" />;
  if (g.includes("storage") || g.includes("ssd")) return <HardDrive className="h-9 w-9 text-primary/70" />;
  if (g.includes("audio") || g.includes("headset")) return <Headphones className="h-9 w-9 text-primary/70" />;
  if (g.includes("aksesoris") || g.includes("mouse") || g.includes("keyboard")) {
    return <Mouse className="h-9 w-9 text-primary/70" />;
  }
  return <Package className="h-9 w-9 text-primary/70" />;
}

export function PosPage() {
  const user = getStoredUser();
  const online = useOnlineStatus();
  const now = useLiveClock();
  const store = useStoreSettings();
  const maxDiscount = user?.role === "sys_admin" ? 50 : 15;
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("Semua");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>(() => loadHeldCarts());
  const [customer, setCustomer] = useState("Walk-in Customer");
  const [pendingCount, setPendingCount] = useState(0);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [pendingTxId, setPendingTxId] = useState(() => generateTxId());
  const [receiptTx, setReceiptTx] = useState<SyncTransaction | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const firstName = (user?.full_name || "Kasir").split(" ")[0];

  const refreshPendingCount = async () => {
    const count = await posDb.outbox.count();
    setPendingCount(count);
  };

  useEffect(() => {
    refreshPendingCount();
  }, []);

  const catalogQuery = useQuery({
    queryKey: ["catalog-items"],
    queryFn: async () => {
      try {
        const items = await api.getCatalogItems();
        await posDb.catalog.clear();
        await posDb.catalog.bulkPut(items);
        return items;
      } catch {
        const cached = await posDb.catalog.toArray();
        if (cached.length > 0) return cached;
        throw new Error("Katalog tidak tersedia dan cache offline masih kosong.");
      }
    },
  });

  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: api.getCustomers,
    retry: 1,
  });

  const items = catalogQuery.data ?? [];

  const groups = useMemo(() => {
    const set = new Set(items.map((i) => i.item_group));
    return ["Semua", ...Array.from(set)];
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedGroup !== "Semua" && item.item_group !== selectedGroup) return false;
      if (!q) return true;
      return (
        item.item_name.toLowerCase().includes(q) ||
        item.item_code.toLowerCase().includes(q) ||
        (item.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, search, selectedGroup]);

  const addToCart = (item: CatalogItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.item_code === item.item_code);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { item, qty: 1, discount_percentage: 0 }];
    });
  };

  const handleBarcodeEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = items.find(
      (i) => i.barcode?.toLowerCase() === q || i.item_code.toLowerCase() === q
    );
    if (exact) {
      addToCart(exact);
      setSearch("");
    }
  };

  const updateQty = (code: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.item_code === code ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const updateDiscount = (code: string, pct: number) => {
    const clamped = Math.max(0, Math.min(maxDiscount, Number.isNaN(pct) ? 0 : pct));
    setCart((prev) =>
      prev.map((c) =>
        c.item.item_code === code ? { ...c, discount_percentage: clamped } : c
      )
    );
  };

  const totalQty = useMemo(() => cart.reduce((s, c) => s + c.qty, 0), [cart]);

  const grossSubtotal = useMemo(
    () => cart.reduce((sum, line) => sum + Math.round(line.item.price * line.qty), 0),
    [cart]
  );

  const grandTotal = useMemo(() => {
    return cart.reduce((sum, line) => {
      const net = line.item.price * (1 - line.discount_percentage / 100);
      return sum + Math.round(net * line.qty);
    }, 0);
  }, [cart]);

  const totalDiscount = Math.max(0, grossSubtotal - grandTotal);
  const taxIncluded = useMemo(() => {
    const rate = store.taxRate || 0;
    if (rate <= 0 || grandTotal <= 0) return 0;
    return Math.round(grandTotal - grandTotal / (1 + rate / 100));
  }, [grandTotal, store.taxRate]);

  const handleHoldTransaction = () => {
    if (cart.length === 0) return;
    const next: HeldCart[] = [
      {
        id: `T-${String(heldCarts.length + 1).padStart(2, "0")}`,
        customer,
        items: cart,
        savedAt: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      },
      ...heldCarts,
    ];
    setHeldCarts(next);
    saveHeldCarts(next);
    setCart([]);
    setToast("Transaksi ditahan. Klik chip transaksi tertahan di panel keranjang untuk melanjutkannya.");
  };

  const handleResumeHeld = (held: HeldCart) => {
    setCart(held.items);
    setCustomer(held.customer);
    const next = heldCarts.filter((h) => h.id !== held.id);
    setHeldCarts(next);
    saveHeldCarts(next);
  };

  const checkoutMutation = useMutation({
    mutationFn: async ({
      backendPaymentMethod,
      paidAmount,
    }: {
      backendPaymentMethod: string;
      paidAmount: number;
    }) => {
      const client_tx_id = pendingTxId;
      const payload = {
        client_tx_id,
        customer,
        payment_method: backendPaymentMethod,
        paid_amount: paidAmount,
        items: cart.map((c) => ({
          item_code: c.item.item_code,
          item_name: c.item.item_name,
          qty: c.qty,
          rate: c.item.price,
          discount_percentage: c.discount_percentage,
        })),
      };

      if (!navigator.onLine) {
        await posDb.outbox.put({
          client_tx_id,
          payload,
          cashier_name: user?.full_name || "Kasir",
          grand_total: grandTotal,
          total_qty: totalQty,
          created_at: new Date().toISOString(),
          status: "OFFLINE_PENDING",
        });
        await refreshPendingCount();
        return {
          id: 0,
          client_tx_id,
          cashier_name: user?.full_name || "Kasir",
          customer,
          payment_method: backendPaymentMethod,
          total_qty: totalQty,
          grand_total: grandTotal,
          paid_amount: paidAmount,
          change_amount: Math.max(0, paidAmount - grandTotal),
          items: payload.items,
          sync_status: "OFFLINE_PENDING",
          erpnext_invoice_name: null,
          error_message: null,
          erpnext_mode: "offline",
          created_at: new Date().toISOString(),
        } as SyncTransaction;
      }

      return await api.checkout(payload);
    },
    onSuccess: (tx) => {
      setPaymentModalOpen(false);
      setReceiptTx(tx);
      setCart([]);
      setPendingTxId(generateTxId());
      queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      setToast(
        tx.sync_status === "SYNCED"
          ? `Transaksi tersinkron ke ERPNext (${tx.erpnext_invoice_name})${
              tx.auto_triggered_mr_name
                ? ` · AI Auto-Restock Draft MR: ${tx.auto_triggered_mr_name}`
                : ""
            }`
          : "Mode Offline — transaksi disimpan di antrean lokal dan siap disinkronkan."
      );
    },
    onError: (err) => {
      setToast(err instanceof Error ? err.message : "Checkout gagal.");
    },
  });

  const openPaymentModal = () => {
    if (cart.length === 0) return;
    setPendingTxId(generateTxId());
    setPaymentModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background">
      {/* Top Header (Matches LayarKasir.html 64px Cashier Bar) */}
      <header className="sticky top-0 z-20 h-16 bg-surface-lowest border-b border-outline-variant px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary shrink-0">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-on-surface leading-tight truncate">
              {store.storeName}
            </h1>
            <p className="text-xs font-semibold text-on-surface-variant">
              Terminal Kasir · ERPNext POS
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-low border border-outline-variant">
            <UserIcon className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold text-on-surface">Kasir: {firstName}</span>
          </div>

          {/* Online / Offline & Queue Pill */}
          <Link
            to="/offline"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors duration-100 ${
              !online || pendingCount > 0
                ? "bg-warning-container text-on-warning-container hover:brightness-95"
                : "bg-success-container text-on-success-container hover:brightness-95"
            }`}
          >
            {online ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
            <span>
              {!online
                ? `Offline · Lokal${pendingCount > 0 ? ` (${pendingCount})` : ""}`
                : pendingCount > 0
                ? `Antrean Sync (${pendingCount})`
                : "Online · Tersinkron"}
            </span>
          </Link>

          <div className="hidden xl:block px-3 py-1.5 rounded-md bg-surface-low">
            <span className="font-mono text-[13px] font-medium text-on-surface tabular-nums">
              {formatHeaderClock(now)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => catalogQuery.refetch()}
            title="Refresh Stok ERPNext"
            aria-label="Refresh Stok ERPNext"
            className="inline-flex items-center justify-center min-h-[44px] w-11 rounded-md bg-surface-lowest text-on-surface border border-outline-variant hover:bg-surface-low transition-colors duration-100 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${catalogQuery.isFetching ? "animate-spin" : ""}`} />
          </button>

          <Link
            to="/transactions"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-surface-lowest text-on-surface border border-outline-variant hover:bg-surface-low text-xs font-semibold transition-colors duration-100"
          >
            <LayoutGrid className="h-4 w-4" />
            <span>Menu Admin</span>
          </Link>
        </div>
      </header>

      {/* Toast Notification Bar */}
      {toast && (
        <div className="bg-primary text-on-primary px-6 py-2.5 text-xs font-medium flex items-center justify-between gap-4">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-white/80 hover:text-white font-semibold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main POS Split Workspace */}
      <main className="flex-1 flex flex-col lg:flex-row gap-5 p-5 items-start">
        {/* Left/Center Product Panel */}
        <section className="flex-1 min-w-0 w-full flex flex-col gap-4">
          {/* Search Bar + Barcode Scanner */}
          <div className="relative flex-1">
            <Search className="h-5 w-5 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="product-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleBarcodeEnter}
              placeholder="Cari produk / scan barcode..."
              className="w-full min-h-[48px] pl-12 pr-12 py-3 rounded-lg bg-surface-lowest border border-outline-variant text-base text-on-surface placeholder:text-on-surface-variant shadow-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            <ScanBarcode className="h-5 w-5 text-primary absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Category Chips */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kategori Produk">
            {groups.map((grp) => {
              const active = selectedGroup === grp;
              return (
                <button
                  key={grp}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedGroup(grp)}
                  className={`inline-flex items-center min-h-[44px] px-4 py-2 rounded-full text-sm font-semibold transition-colors duration-100 cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-surface-lowest text-on-surface border border-outline-variant hover:bg-primary-tint"
                  }`}
                >
                  {grp}
                </button>
              );
            })}
          </div>

          {/* Product Grid (4 columns aligned) */}
          {catalogQuery.isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-lg bg-surface-lowest border border-outline-variant p-3 animate-pulse flex flex-col gap-2"
                >
                  <div className="aspect-square rounded-md bg-surface-low" />
                  <div className="h-4 bg-surface-low rounded w-3/4" />
                  <div className="h-5 bg-surface-low rounded w-1/2 mt-1" />
                </div>
              ))}
            </div>
          ) : catalogQuery.isError ? (
            <div className="rounded-lg bg-error-container text-on-error-container p-5 text-sm font-medium">
              {catalogQuery.error instanceof Error
                ? catalogQuery.error.message
                : "Gagal memuat katalog produk."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-lg bg-surface-lowest border border-outline-variant p-10 text-center text-sm text-on-surface-variant">
              Produk tidak ditemukan. Coba kata kunci atau kategori lain.
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 items-stretch">
              {filteredItems.map((item) => {
                const imgSrc = matchProductImage(item.item_name);
                const outOfStock = item.actual_qty <= 0;
                const lowStock = item.actual_qty > 0 && item.actual_qty <= 5;
                const inCart = cart.find((c) => c.item.item_code === item.item_code);
                return (
                  <button
                    key={item.item_code}
                    type="button"
                    onClick={() => addToCart(item)}
                    className={`h-full rounded-lg bg-surface-lowest border p-3 shadow-sm hover:border-primary hover:shadow-md transition-all duration-100 cursor-pointer flex flex-col justify-between gap-2 text-left ${
                      inCart ? "border-primary ring-1 ring-primary/20" : "border-outline-variant"
                    }`}
                  >
                    <div className="flex flex-col gap-2 w-full">
                      <div className="relative rounded-md overflow-hidden bg-surface-low aspect-square flex items-center justify-center">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={item.item_name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary-tint/60 to-surface-low p-3">
                            <CategoryThumbnailIcon group={item.item_group} />
                            <span className="font-mono text-[11px] font-medium text-on-surface-variant/80 px-2 py-0.5 rounded bg-surface-lowest/80 border border-outline-variant/60">
                              {item.item_code}
                            </span>
                          </div>
                        )}

                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                            outOfStock
                              ? "bg-error-container text-on-error-container"
                              : lowStock
                              ? "bg-warning-container text-on-warning-container"
                              : "bg-surface-lowest/95 border border-outline-variant text-on-surface"
                          }`}
                        >
                          {outOfStock
                            ? "Habis"
                            : lowStock
                            ? `Menipis: ${item.actual_qty}`
                            : `Stok: ${item.actual_qty}`}
                        </span>

                        {inCart && (
                          <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-primary text-on-primary text-xs font-bold tabular-nums shadow-sm">
                            {inCart.qty} di keranjang
                          </span>
                        )}
                      </div>

                      <h3 className="text-[15px] font-semibold text-on-surface leading-snug line-clamp-2">
                        {item.item_name}
                      </h3>
                    </div>

                    <p className="text-lg font-bold text-primary tabular-nums">
                      {formatIDR(item.price)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Cart Panel (380px wide, pinned TOTAL + Bayar at bottom) */}
        <aside className="w-full lg:w-[380px] shrink-0 lg:h-[calc(100vh-6.5rem)] rounded-lg bg-surface-lowest border border-outline-variant shadow-sm p-4 flex flex-col gap-3 sticky top-20">
          {/* Cart Header & Customer Selector */}
          <div className="shrink-0 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline-variant">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-primary" />
                <h2 className="text-xl font-bold text-on-surface">Keranjang</h2>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-primary-tint text-on-primary-tint text-xs font-semibold tabular-nums">
                {cart.length} jenis · {totalQty} item
              </span>
            </div>

            {heldCarts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {heldCarts.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleResumeHeld(h)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold hover:brightness-95 cursor-pointer"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    <span>
                      Lanjutkan {h.id} ({h.savedAt})
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="customer-select" className="sr-only">
                Pilih Pelanggan
              </label>
              <select
                id="customer-select"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                className="w-full min-h-[44px] rounded-md bg-surface-low border border-outline-variant text-sm text-on-surface py-2 px-3 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              >
                {(
                  customersQuery.data ?? [
                    { name: "Walk-in Customer", customer_name: "Pelanggan Umum" },
                  ]
                ).map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.customer_name === "Walk-in Customer" ? "Pelanggan Umum" : c.customer_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Cart Line Items */}
          <div className="flex-1 overflow-y-auto divide-y divide-outline-variant pr-1">
            {cart.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-on-surface-variant text-sm text-center p-6 gap-2">
                <div className="w-12 h-12 rounded-full bg-surface-low flex items-center justify-center">
                  <ShoppingCart className="h-6 w-6 text-outline" />
                </div>
                <p className="font-semibold text-on-surface">Keranjang masih kosong</p>
                <p className="text-xs text-on-surface-variant">
                  Ketuk produk di sebelah kiri atau scan barcode untuk memulai transaksi.
                </p>
              </div>
            ) : (
              cart.map((line) => {
                const imgSrc = matchProductImage(line.item.item_name);
                const netRate = line.item.price * (1 - line.discount_percentage / 100);
                const lineSubtotal = Math.round(netRate * line.qty);
                return (
                  <div key={line.item.item_code} className="py-2.5 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={line.item.item_name}
                            className="w-11 h-11 rounded-md object-cover bg-surface-low shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-md bg-primary-tint/70 text-primary flex items-center justify-center shrink-0">
                            <Package className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-on-surface leading-snug line-clamp-2">
                            {line.item.item_name}
                          </p>
                          <p className="text-xs text-on-surface-variant tabular-nums">
                            {formatIDR(line.item.price)} × {line.qty}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateQty(line.item.item_code, -line.qty)}
                        aria-label={`Hapus ${line.item.item_name}`}
                        className="w-10 h-10 shrink-0 flex items-center justify-center rounded-md text-error hover:bg-error-container transition-colors duration-100 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="inline-flex items-center rounded-md border border-outline-variant bg-surface-low">
                          <button
                            type="button"
                            onClick={() => updateQty(line.item.item_code, -1)}
                            aria-label="Kurangi jumlah"
                            className="w-8 h-8 flex items-center justify-center text-on-surface hover:bg-surface-container cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-semibold text-on-surface tabular-nums">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(line.item.item_code, 1)}
                            aria-label="Tambah jumlah"
                            className="w-8 h-8 flex items-center justify-center text-on-surface hover:bg-surface-container cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-on-surface-variant">
                          <span>Disc%</span>
                          <input
                            type="number"
                            min={0}
                            max={maxDiscount}
                            value={line.discount_percentage}
                            onChange={(e) =>
                              updateDiscount(line.item.item_code, Number(e.target.value))
                            }
                            className="w-10 px-1 py-1 rounded border border-outline-variant bg-surface-lowest text-right font-mono text-xs text-on-surface tabular-nums"
                          />
                        </label>
                      </div>

                      <p className="text-right text-sm font-bold text-on-surface tabular-nums truncate">
                        {formatIDR(lineSubtotal)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pinned Totals & Primary Action Footer */}
          <div className="shrink-0 pt-3 border-t border-outline-variant flex flex-col gap-3">
            <div className="rounded-md bg-surface-low p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-on-surface-variant">Subtotal</span>
                <span className="font-semibold text-on-surface text-right tabular-nums">
                  {formatIDR(grossSubtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-on-surface-variant">Diskon</span>
                <span
                  className={`font-semibold text-right tabular-nums ${
                    totalDiscount > 0 ? "text-on-success-container" : "text-on-surface-variant"
                  }`}
                >
                  {totalDiscount > 0 ? `-${formatIDR(totalDiscount)}` : "Rp0"}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-on-surface-variant">
                  Pajak ({store.taxName} {store.taxRate}% term.)
                </span>
                <span className="font-semibold text-on-surface text-right tabular-nums">
                  {formatIDR(taxIncluded)}
                </span>
              </div>
              <div className="pt-2.5 mt-1 border-t border-outline-variant flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold text-on-surface">TOTAL</span>
                <span className="text-[34px] leading-[38px] font-bold tracking-[-0.5px] text-primary text-right tabular-nums">
                  {formatIDR(grandTotal)}
                </span>
              </div>
            </div>

            {/* Primary & Secondary Actions */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={cart.length === 0 || checkoutMutation.isPending}
                onClick={openPaymentModal}
                className="w-full min-h-[56px] inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-md bg-primary hover:bg-primary-container disabled:bg-surface-high disabled:text-on-surface-variant text-on-primary shadow-md transition-colors duration-100 cursor-pointer"
              >
                <Banknote className="h-5 w-5" />
                <span className="text-xl font-bold">Bayar</span>
              </button>

              <button
                type="button"
                disabled={cart.length === 0}
                onClick={handleHoldTransaction}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-surface-lowest text-on-surface border border-outline-variant hover:bg-surface-low disabled:opacity-50 text-sm font-semibold transition-colors duration-100 cursor-pointer"
              >
                <PauseCircle className="h-4 w-4" />
                <span>Tahan Transaksi</span>
              </button>
            </div>
          </div>
        </aside>
      </main>

      {/* Screen 2: Modal Pembayaran */}
      <PaymentModal
        open={paymentModalOpen}
        txId={pendingTxId}
        cashierName={firstName}
        customer={customer === "Walk-in Customer" ? "Pelanggan Umum" : customer}
        itemKindsCount={cart.length}
        totalQty={totalQty}
        grandTotal={grandTotal}
        submitting={checkoutMutation.isPending}
        onClose={() => setPaymentModalOpen(false)}
        onConfirm={(backendPaymentMethod, paidAmount) =>
          checkoutMutation.mutate({ backendPaymentMethod, paidAmount })
        }
      />

      {/* Screen 8: Pratinjau Struk Thermal 80mm */}
      <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />
    </div>
  );
}
