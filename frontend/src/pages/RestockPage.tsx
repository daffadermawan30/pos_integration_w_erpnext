import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  BadgeCheck,
  FilePlus2,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { formatDateTime, formatHeaderClock, formatIDR } from "../lib/format";
import { useLiveClock } from "../lib/hooks";
import type { ForecastItem, StockStatus } from "../lib/types";

const PRIORITY_META: Record<
  StockStatus,
  { label: string; badgeClass: string; stockTextClass: string }
> = {
  CRITICAL: {
    label: "Kritis",
    badgeClass: "bg-error-container text-on-error-container",
    stockTextClass: "text-error",
  },
  WARNING: {
    label: "Tinggi",
    badgeClass: "bg-warning-container text-on-warning-container",
    stockTextClass: "text-warning",
  },
  HEALTHY: {
    label: "Sedang",
    badgeClass: "bg-primary-tint text-on-primary-tint",
    stockTextClass: "text-on-surface",
  },
  OVERSTOCK: {
    label: "Overstock",
    badgeClass: "bg-info-container text-on-info-container",
    stockTextClass: "text-on-surface",
  },
};

export function RestockPage() {
  const queryClient = useQueryClient();
  const now = useLiveClock();
  const [horizonDays, setHorizonDays] = useState(7);
  const [statusFilter, setStatusFilter] = useState<"ALL" | StockStatus>("ALL");
  const [search, setSearch] = useState("");
  const [selectedCodes, setSelectedCodes] = useState<Record<string, boolean>>({});
  const [activeItemCode, setActiveItemCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const aiConfigQuery = useQuery({
    queryKey: ["ai-config"],
    queryFn: api.getAiConfig,
  });

  const forecastQuery = useQuery({
    queryKey: ["ai-forecast"],
    queryFn: api.getForecast,
  });

  const mrLogsQuery = useQuery({
    queryKey: ["material-request-logs"],
    queryFn: api.listMaterialRequests,
  });

  const allItems = forecastQuery.data?.items ?? [];

  // Auto-select critical & warning items on initial load so user sees immediate estimated order value
  useEffect(() => {
    if (allItems.length === 0) return;
    setSelectedCodes((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const initial: Record<string, boolean> = {};
      for (const item of allItems) {
        if (
          (item.status === "CRITICAL" || item.status === "WARNING") &&
          item.recommended_order_qty > 0
        ) {
          initial[item.item_code] = true;
        }
      }
      return initial;
    });
  }, [allItems]);

  const runForecastMutation = useMutation({
    mutationFn: () => api.runForecast(horizonDays, 1.65),
    onSuccess: (data) => {
      queryClient.setQueryData(["ai-forecast"], data);
      setNotice(`Forecast AI berhasil diperbarui untuk horizon ${horizonDays} hari (WAPE: ${data.overall_wape}%).`);
    },
  });

  const autoScanMutation = useMutation({
    mutationFn: api.scanAutoRestock,
    onSuccess: (log) => {
      queryClient.invalidateQueries({ queryKey: ["material-request-logs"] });
      queryClient.invalidateQueries({ queryKey: ["ai-forecast"] });
      if (log) {
        setNotice(
          `[AUTO-TRIGGER CRITICAL] Draft Material Request ${log.erpnext_mr_name} otomatis dibuat untuk ${log.items.length} SKU kritis.`
        );
      } else {
        setNotice(
          "Auto-Scan selesai: Tidak ada SKU Kritis baru yang perlu di-trigger saat ini."
        );
      }
    },
  });

  const createMrMutation = useMutation({
    mutationFn: (items: ForecastItem[]) =>
      api.createMaterialRequest({
        remarks: `Pengajuan Restock AI (${items.length} SKU prioritas, horizon ${horizonDays} hari)`,
        items: items.map((i) => ({
          item_code: i.item_code,
          item_name: i.item_name,
          qty: Math.max(1, i.recommended_order_qty),
          uom: i.stock_uom,
        })),
      }),
    onSuccess: (log) => {
      setSelectedCodes({});
      queryClient.invalidateQueries({ queryKey: ["material-request-logs"] });
      queryClient.invalidateQueries({ queryKey: ["ai-forecast"] });
      setNotice(
        `Draft Material Request berhasil dikirim ke ERPNext (${log.erpnext_mr_name}) untuk ditinjau bagian Procurement.`
      );
    },
    onError: (err) => {
      setNotice(err instanceof Error ? err.message : "Gagal membuat Draft Material Request.");
    },
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.item_name.toLowerCase().includes(q) ||
        item.item_code.toLowerCase().includes(q) ||
        item.item_group.toLowerCase().includes(q)
      );
    });
  }, [allItems, statusFilter, search]);

  const activeItem = useMemo(() => {
    if (activeItemCode) {
      return allItems.find((i) => i.item_code === activeItemCode) ?? allItems[0] ?? null;
    }
    return allItems[0] ?? null;
  }, [allItems, activeItemCode]);

  const selectedItems = useMemo(
    () =>
      allItems.filter(
        (i) => selectedCodes[i.item_code] && i.recommended_order_qty > 0
      ),
    [allItems, selectedCodes]
  );

  const estimatedSelectedTotal = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.estimated_order_cost, 0),
    [selectedItems]
  );

  const counts = forecastQuery.data?.counts ?? {
    CRITICAL: 0,
    WARNING: 0,
    HEALTHY: 0,
    OVERSTOCK: 0,
  };

  const needRestockCount = allItems.filter((i) => i.recommended_order_qty > 0).length;
  const accuracyPct = forecastQuery.data
    ? Math.max(0, 100 - forecastQuery.data.overall_wape).toFixed(1).replace(".", ",")
    : "—";

  const selectableFiltered = filteredItems.filter((i) => i.recommended_order_qty > 0);
  const allFilteredSelected =
    selectableFiltered.length > 0 &&
    selectableFiltered.every((i) => Boolean(selectedCodes[i.item_code]));

  const toggleAllFiltered = () => {
    const next = { ...selectedCodes };
    if (allFilteredSelected) {
      for (const item of selectableFiltered) {
        delete next[item.item_code];
      }
    } else {
      for (const item of selectableFiltered) {
        next[item.item_code] = true;
      }
    }
    setSelectedCodes(next);
  };

  const toggleOne = (code: string) => {
    setSelectedCodes((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Bar (Matches AIRestock.html) */}
      <header className="sticky top-0 z-10 h-16 bg-surface-lowest border-b border-outline-variant px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-bold text-on-surface truncate">
            AI Demand Forecasting &amp; Restock
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-tint text-on-primary-tint text-xs font-semibold shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
            AI Forecast Aktif
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden xl:block px-3 py-1.5 rounded-md bg-surface-low">
            <span className="font-mono text-[13px] font-medium text-on-surface tabular-nums">
              {formatHeaderClock(now)}
            </span>
          </div>
          <Link
            to="/pos"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-sm transition-colors duration-100"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Buka Layar Kasir</span>
          </Link>
        </div>
      </header>

      <main className="p-6 flex flex-col gap-6">
        {notice && (
          <div className="rounded-lg bg-primary-tint border border-primary/25 px-4 py-3 text-sm font-medium text-on-primary-tint flex items-center justify-between gap-3">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-bold hover:underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* 3 Insight Summary Cards (Exact Match to AIRestock.html) */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-on-surface-variant">
                Produk Perlu Restock
              </h2>
              <AlertTriangle className="h-5 w-5 text-warning" />
            </header>
            <div>
              <p className="text-[32px] leading-[38px] font-bold text-on-surface tabular-nums">
                {needRestockCount} SKU
              </p>
              <p className="text-sm text-error mt-1">
                {counts.CRITICAL} produk berstatus stok kritis · {counts.WARNING} prioritas tinggi
              </p>
            </div>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-on-surface-variant">
                Estimasi Nilai Order
              </h2>
              <Receipt className="h-5 w-5 text-primary" />
            </header>
            <div>
              <p className="text-[32px] leading-[38px] font-bold text-on-surface tabular-nums">
                {formatIDR(estimatedSelectedTotal)}
              </p>
              <p className="text-sm text-on-surface-variant mt-1">
                Untuk {selectedItems.length} item terpilih di bawah
              </p>
            </div>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-on-surface-variant">
                Akurasi Prediksi {horizonDays} Hari
              </h2>
              <BadgeCheck className="h-5 w-5 text-success" />
            </header>
            <div>
              <p className="text-[32px] leading-[38px] font-bold text-success tabular-nums">
                {accuracyPct === "—" ? "—" : `${accuracyPct}%`}
              </p>
              <p className="text-sm text-on-surface-variant mt-1">
                Sumber: {forecastQuery.data?.data_source ?? "ERPNext"} · WAPE{" "}
                {forecastQuery.data?.overall_wape ?? 0}%
              </p>
            </div>
          </article>
        </section>

        {/* Action Bar + Selectable Restock Table */}
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-on-surface">Rekomendasi Restock Cerdas</h2>
              <p className="text-sm text-on-surface-variant tabular-nums">
                Menampilkan {filteredItems.length} dari {allItems.length} SKU ·{" "}
                {selectedItems.length} item terpilih · Estimasi{" "}
                {formatIDR(estimatedSelectedTotal)} untuk Draft Material Request ERPNext.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={horizonDays}
                onChange={(e) => setHorizonDays(Number(e.target.value))}
                className="min-h-[44px] px-3 py-2 rounded-md bg-surface-lowest border border-outline-variant text-xs font-semibold text-on-surface"
              >
                <option value={7}>Horizon: 7 Hari</option>
                <option value={14}>Horizon: 14 Hari</option>
                <option value={30}>Horizon: 30 Hari</option>
              </select>

              <button
                type="button"
                disabled={runForecastMutation.isPending}
                onClick={() => runForecastMutation.mutate()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-md bg-surface-lowest border border-outline-variant hover:bg-surface-low text-on-surface text-xs font-semibold transition-colors duration-100 cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${runForecastMutation.isPending ? "animate-spin" : ""}`}
                />
                <span>Hitung Ulang</span>
              </button>

              {aiConfigQuery.data && (
                <button
                  type="button"
                  disabled={autoScanMutation.isPending}
                  onClick={() => autoScanMutation.mutate()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-md bg-warning-container text-on-warning-container hover:brightness-95 text-xs font-semibold transition-colors duration-100 cursor-pointer"
                >
                  <Zap className="h-4 w-4" />
                  <span>Auto-Scan Kritis</span>
                </button>
              )}

              <button
                type="button"
                disabled={selectedItems.length === 0 || createMrMutation.isPending}
                onClick={() => createMrMutation.mutate(selectedItems)}
                className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-md bg-primary hover:bg-primary-container disabled:bg-surface-high disabled:text-on-surface-variant text-on-primary text-sm font-semibold shadow-md transition-colors duration-100 cursor-pointer"
              >
                <FilePlus2 className="h-5 w-5" />
                <span>
                  {createMrMutation.isPending
                    ? "Mengirim Draft MR..."
                    : `Buat Draft Material Request (${selectedItems.length})`}
                </span>
              </button>
            </div>
          </div>

          {/* Filter Chips & Search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: "Semua" },
                  { id: "CRITICAL", label: `Kritis (${counts.CRITICAL})` },
                  { id: "WARNING", label: `Tinggi (${counts.WARNING})` },
                  { id: "HEALTHY", label: `Sedang (${counts.HEALTHY})` },
                  { id: "OVERSTOCK", label: `Overstock (${counts.OVERSTOCK})` },
                ] as const
              ).map((chip) => {
                const active = statusFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStatusFilter(chip.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors duration-100 cursor-pointer ${
                      active
                        ? "bg-primary text-on-primary shadow-sm"
                        : "bg-surface-lowest border border-outline-variant text-on-surface hover:bg-primary-tint"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="h-4 w-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama produk / SKU..."
                className="min-h-[40px] pl-9 pr-3 py-2 text-sm rounded-md bg-surface-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Selectable Restock Table */}
          <div className="w-full rounded-lg bg-surface-lowest border border-outline-variant overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-low border-b border-outline-variant">
                  <tr>
                    <th className="px-4 py-3.5 w-12">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleAllFiltered}
                        aria-label="Pilih semua produk"
                        className="w-5 h-5 rounded accent-primary cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold text-on-surface-variant">
                      Produk
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold text-on-surface-variant text-right">
                      Stok Saat Ini
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold text-on-surface-variant text-right">
                      Prediksi Permintaan {horizonDays} Hari
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold text-on-surface-variant text-right">
                      Saran Order
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold text-on-surface-variant text-right">
                      Prioritas
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {filteredItems.map((item) => {
                    const checked = Boolean(selectedCodes[item.item_code]);
                    const isActive = activeItem?.item_code === item.item_code;
                    const meta = PRIORITY_META[item.status];
                    const disabled = item.recommended_order_qty <= 0;
                    return (
                      <tr
                        key={item.item_code}
                        aria-selected={checked}
                        onClick={() => setActiveItemCode(item.item_code)}
                        className={`cursor-pointer transition-colors duration-100 ${
                          checked
                            ? "bg-primary-tint/35"
                            : isActive
                            ? "bg-surface-low"
                            : "hover:bg-surface-low"
                        }`}
                      >
                        <td
                          className="px-4 py-4"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={checked}
                            onChange={() => toggleOne(item.item_code)}
                            aria-label={`Pilih ${item.item_name}`}
                            className="w-5 h-5 rounded accent-primary cursor-pointer disabled:opacity-30"
                          />
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-[15px] font-semibold text-on-surface">
                            {item.item_name}
                          </p>
                          <p className="font-mono text-xs text-on-surface-variant">
                            {item.item_code} · {item.item_group}
                          </p>
                        </td>
                        <td
                          className={`px-4 py-4 text-right text-sm font-semibold tabular-nums ${meta.stockTextClass}`}
                        >
                          {item.actual_qty} {item.stock_uom}
                        </td>
                        <td className="px-4 py-4 text-right text-sm text-on-surface tabular-nums">
                          {Math.round(item.forecast_horizon_demand)} {item.stock_uom}
                        </td>
                        <td className="px-4 py-4 text-right">
                          <p className="text-[15px] font-bold text-primary tabular-nums">
                            {item.recommended_order_qty > 0
                              ? `${item.recommended_order_qty} ${item.stock_uom}`
                              : "0"}
                          </p>
                          {item.estimated_order_cost > 0 && (
                            <p className="text-xs text-on-surface-variant tabular-nums">
                              {formatIDR(item.estimated_order_cost)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Active SKU Forecast Detail Chart & Rationale */}
        {activeItem && (
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <article className="lg:col-span-2 rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-on-surface">
                    Grafik Aktual vs Prediksi AI — {activeItem.item_name}
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Model: {activeItem.model_used} · WAPE SKU: {activeItem.item_wape}% · Days of
                    Cover:{" "}
                    {activeItem.days_of_cover >= 999
                      ? ">99 hari"
                      : `${activeItem.days_of_cover.toFixed(1)} hari`}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    PRIORITY_META[activeItem.status].badgeClass
                  }`}
                >
                  {PRIORITY_META[activeItem.status].label}
                </span>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={activeItem.series}>
                    <CartesianGrid strokeDasharray="4 4" stroke="#E2E0DA" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: "#3E4948" }}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis tick={{ fontSize: 11, fill: "#3E4948" }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Line
                      type="monotone"
                      dataKey="actual"
                      name="Penjualan Aktual"
                      stroke="#181C1C"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="predicted"
                      name="Prediksi AI"
                      stroke="#005454"
                      strokeWidth={2.5}
                      strokeDasharray="5 3"
                      dot={{ r: 2.5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3">
                <h3 className="text-base font-bold text-on-surface">Analisis &amp; Rekomendasi SKU</h3>
                <p className="text-xs text-on-surface leading-relaxed bg-surface-low p-3.5 rounded-md border border-outline-variant/60">
                  {activeItem.rationale}
                </p>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-md bg-surface-low">
                    <p className="text-on-surface-variant">Lead Time</p>
                    <p className="font-bold text-on-surface mt-0.5 tabular-nums">
                      {activeItem.lead_time_days} hari
                    </p>
                  </div>
                  <div className="p-2.5 rounded-md bg-surface-low">
                    <p className="text-on-surface-variant">Safety Stock</p>
                    <p className="font-bold text-on-surface mt-0.5 tabular-nums">
                      {activeItem.safety_stock.toFixed(1)} {activeItem.stock_uom}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-md bg-surface-low">
                    <p className="text-on-surface-variant">Reorder Point</p>
                    <p className="font-bold text-on-surface mt-0.5 tabular-nums">
                      {activeItem.reorder_point.toFixed(1)} {activeItem.stock_uom}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-md bg-primary-tint">
                    <p className="text-on-primary-tint">Saran Order</p>
                    <p className="font-bold text-primary mt-0.5 tabular-nums">
                      {activeItem.recommended_order_qty} {activeItem.stock_uom}
                    </p>
                  </div>
                </div>
              </div>

              {activeItem.recommended_order_qty > 0 && (
                <button
                  type="button"
                  disabled={createMrMutation.isPending}
                  onClick={() => createMrMutation.mutate([activeItem])}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
                >
                  <FilePlus2 className="h-4 w-4" />
                  <span>
                    Ajukan Draft MR ({activeItem.recommended_order_qty} {activeItem.stock_uom})
                  </span>
                </button>
              )}
            </article>
          </section>
        )}

        {/* History of Draft Material Requests Sent to ERPNext */}
        <section className="rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col gap-3">
          <h3 className="text-base font-bold text-on-surface">
            Riwayat Draft Material Request Terkirim ke ERPNext
          </h3>
          {(mrLogsQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-on-surface-variant">
              Belum ada Draft Material Request dikirim. Pilih produk di tabel atas lalu klik{" "}
              <strong>Buat Draft Material Request</strong>.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {(mrLogsQuery.data ?? []).map((mr) => (
                <div
                  key={mr.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-md bg-surface-low border border-outline-variant/60 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-primary">{mr.erpnext_mr_name}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          mr.trigger_type === "AUTO_CRITICAL"
                            ? "bg-warning-container text-on-warning-container"
                            : "bg-success-container text-on-success-container"
                        }`}
                      >
                        {mr.trigger_type === "AUTO_CRITICAL"
                          ? "AUTO-TRIGGER KRITIS"
                          : "MANUAL 1-KLIK"}
                      </span>
                      <span className="text-on-surface-variant">
                        · Target Tiba: {mr.schedule_date}
                      </span>
                    </div>
                    <p className="text-on-surface-variant mt-1">
                      {mr.items.map((it) => `${it.item_code} (${it.qty} ${it.uom})`).join(", ")}
                    </p>
                  </div>
                  <span className="font-mono text-on-surface-variant tabular-nums">
                    {formatDateTime(mr.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
