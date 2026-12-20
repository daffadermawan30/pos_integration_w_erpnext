import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Barcode,
  CloudUpload,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { ReceiptModal } from "../components/ReceiptModal";
import { api } from "../lib/api";
import { getStoredUser } from "../lib/auth";
import { posDb } from "../lib/db";
import { formatIDR, generateTxId } from "../lib/format";
import type { CatalogItem, SyncTransaction } from "../lib/types";

interface CartLine {
  item: CatalogItem;
  qty: number;
  discount_percentage: number;
}

export function PosPage() {
  const user = getStoredUser();
  const maxDiscount = user?.role === "sys_admin" ? 50 : 15;
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("Semua");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState("Walk-in Customer");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [paidAmount, setPaidAmount] = useState<string>("");
  const [pendingCount, setPendingCount] = useState(0);
  const [receiptTx, setReceiptTx] = useState<SyncTransaction | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

  const grandTotal = useMemo(() => {
    return cart.reduce((sum, line) => {
      const net = line.item.price * (1 - line.discount_percentage / 100);
      return sum + Math.round(net * line.qty);
    }, 0);
  }, [cart]);

  const paidNum = Number(paidAmount || 0);
  const change = Math.max(0, paidNum - grandTotal);

  const syncOfflineMutation = useMutation({
    mutationFn: async () => {
      const queued = await posDb.outbox.toArray();
      if (queued.length === 0) return { synced_count: 0, failed_count: 0 };
      const res = await api.syncBatch(queued.map((q) => q.payload));
      for (const r of res.results) {
        if (r.sync_status === "SYNCED") {
          await posDb.outbox.delete(r.client_tx_id);
        }
      }
      await refreshPendingCount();
      return res;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      setToast(`Sync selesai: ${res.synced_count} berhasil, ${res.failed_count} gagal.`);
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const client_tx_id = generateTxId();
      const payload = {
        client_tx_id,
        customer,
        payment_method: paymentMethod,
        paid_amount: paymentMethod === "Cash" ? paidNum : grandTotal,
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
          cashier_name: user?.full_name || "Sales Officer",
          grand_total: grandTotal,
          total_qty: cart.reduce((s, c) => s + c.qty, 0),
          created_at: new Date().toISOString(),
          status: "OFFLINE_PENDING",
        });
        await refreshPendingCount();
        return {
          id: 0,
          client_tx_id,
          cashier_name: user?.full_name || "Sales Officer",
          customer,
          payment_method: paymentMethod,
          total_qty: cart.reduce((s, c) => s + c.qty, 0),
          grand_total: grandTotal,
          paid_amount: payload.paid_amount,
          change_amount: Math.max(0, payload.paid_amount - grandTotal),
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
      setReceiptTx(tx);
      setCart([]);
      setPaidAmount("");
      queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      setToast(
        tx.sync_status === "SYNCED"
          ? `Berhasil! Invoice ERPNext: ${tx.erpnext_invoice_name}${
              tx.auto_triggered_mr_name
                ? ` • AI Auto-Trigger Draft MR: ${tx.auto_triggered_mr_name}`
                : ""
            }`
          : "Tersimpan di antrean offline lokal — akan otomatis sync saat online."
      );
    },
    onError: (err) => {
      setToast(err instanceof Error ? err.message : "Checkout gagal.");
    },
  });

  const canCheckout =
    cart.length > 0 &&
    !checkoutMutation.isPending &&
    (paymentMethod !== "Cash" || paidNum >= grandTotal);

  return (
    <div className="h-screen flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-lg">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleBarcodeEnter}
            placeholder="Scan barcode atau cari nama/kode produk (Tekan Enter)..."
            className="w-full pl-9 pr-9 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <Barcode className="h-4 w-4 text-slate-400 absolute right-3 top-2.5" />
        </div>

        <div className="flex items-center gap-2">
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => syncOfflineMutation.mutate()}
              disabled={syncOfflineMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold cursor-pointer"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Sync Antrean ({pendingCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => catalogQuery.refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${catalogQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh Stok
          </button>
        </div>
      </header>

      {toast && (
        <div className="bg-slate-900 text-white px-6 py-2 text-xs flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-white cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {/* Main Split View */}
      <div className="flex-1 flex min-h-0">
        {/* Product Grid */}
        <section className="flex-1 p-5 overflow-auto">
          <div className="flex gap-2 flex-wrap mb-4">
            {groups.map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setSelectedGroup(grp)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                  selectedGroup === grp
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {grp}
              </button>
            ))}
          </div>

          {catalogQuery.isLoading ? (
            <p className="text-sm text-slate-500">Memuat katalog dari ERPNext...</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredItems.map((item) => {
                const lowStock = item.actual_qty <= 5;
                return (
                  <button
                    key={item.item_code}
                    type="button"
                    onClick={() => addToCart(item)}
                    className="bg-white rounded-xl border border-slate-200 hover:border-emerald-500 hover:shadow-md p-4 text-left transition flex flex-col justify-between cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[10px] font-mono text-slate-400">
                          {item.item_code}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            item.actual_qty <= 0
                              ? "bg-red-100 text-red-700"
                              : lowStock
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          Stok: {item.actual_qty} {item.stock_uom}
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-slate-900 line-clamp-2">
                        {item.item_name}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{item.item_group}</p>
                    </div>
                    <p className="text-base font-bold text-emerald-700 mt-3">
                      {formatIDR(item.price)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Cart Panel */}
        <aside className="w-96 bg-white border-l border-slate-200 flex flex-col shrink-0">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-emerald-600" />
              <h2 className="font-semibold text-sm">Keranjang Kasir</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs text-red-600 hover:underline cursor-pointer"
              >
                Kosongkan
              </button>
            )}
          </div>

          <div className="p-3 border-b border-slate-200">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Pelanggan</label>
            <select
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-slate-50"
            >
              {(customersQuery.data ?? [{ name: "Walk-in Customer", customer_name: "Walk-in Customer" }]).map(
                (c) => (
                  <option key={c.name} value={c.name}>
                    {c.customer_name}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="flex-1 overflow-auto p-3 space-y-2.5">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs text-center p-6">
                <ShoppingCart className="h-8 w-8 mb-2 opacity-40" />
                Klik produk atau scan barcode untuk menambahkan ke keranjang
              </div>
            ) : (
              cart.map((line) => (
                <div
                  key={line.item.item_code}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2"
                >
                  <div className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{line.item.item_name}</p>
                      <p className="text-[11px] text-slate-500">{formatIDR(line.item.price)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateQty(line.item.item_code, -line.qty)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-slate-300 rounded-md bg-white">
                      <button
                        type="button"
                        onClick={() => updateQty(line.item.item_code, -1)}
                        className="p-1 hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold">{line.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(line.item.item_code, 1)}
                        className="p-1 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1 text-[11px]">
                      <span className="text-slate-500">Diskon%</span>
                      <input
                        type="number"
                        min={0}
                        max={maxDiscount}
                        value={line.discount_percentage}
                        onChange={(e) =>
                          updateDiscount(line.item.item_code, Number(e.target.value))
                        }
                        className="w-12 px-1.5 py-0.5 border border-slate-300 rounded bg-white text-right"
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Payment Footer */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-medium text-slate-600">Total Bayar</span>
              <span className="text-lg font-bold text-slate-900">{formatIDR(grandTotal)}</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {["Cash", "QRIS", "Bank Transfer"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(m);
                    if (m !== "Cash") setPaidAmount(String(grandTotal));
                  }}
                  className={`py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    paymentMethod === m
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {paymentMethod === "Cash" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Uang Diterima (Rp)</span>
                  <button
                    type="button"
                    onClick={() => setPaidAmount(String(grandTotal))}
                    className="text-emerald-700 font-medium hover:underline cursor-pointer"
                  >
                    Uang Pas
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  placeholder="Masukkan nominal bayar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
                {paidNum >= grandTotal && grandTotal > 0 && (
                  <div className="flex justify-between text-xs text-emerald-700 font-semibold">
                    <span>Kembalian</span>
                    <span>{formatIDR(change)}</span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!canCheckout}
              onClick={() => checkoutMutation.mutate()}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-semibold text-sm transition cursor-pointer"
            >
              {checkoutMutation.isPending
                ? "Mengirim ke ERPNext..."
                : `Bayar & Buat Sales Invoice (${formatIDR(grandTotal)})`}
            </button>
          </div>
        </aside>
      </div>

      <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />
    </div>
  );
}
