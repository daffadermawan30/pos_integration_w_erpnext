import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  Bot,
  BrainCircuit,
  CheckCircle2,
  PackagePlus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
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
import { formatDateTime, formatIDR } from "../lib/format";
import type { AiChatMessage, ForecastItem, StockStatus } from "../lib/types";

const columnHelper = createColumnHelper<ForecastItem>();

const STATUS_BADGE: Record<StockStatus, string> = {
  CRITICAL: "bg-red-100 text-red-700 border-red-200",
  WARNING: "bg-amber-100 text-amber-800 border-amber-200",
  HEALTHY: "bg-emerald-100 text-emerald-700 border-emerald-200",
  OVERSTOCK: "bg-sky-100 text-sky-700 border-sky-200",
};

const QUICK_PROMPTS = [
  "Produk apa yang paling rawan habis minggu ini?",
  "Berapa estimasi biaya modal restock item Critical?",
  "Saran promo untuk barang yang Overstock?",
];

export function RestockPage() {
  const queryClient = useQueryClient();
  const [horizonDays, setHorizonDays] = useState(7);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selectedCodes, setSelectedCodes] = useState<Record<string, boolean>>({});
  const [activeItemCode, setActiveItemCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // State Chat AI Copilot
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<AiChatMessage[]>([
    {
      role: "assistant",
      content:
        "Halo! Saya AI Store Copilot (Gemini). Tanyakan tentang prediksi stok, estimasi anggaran restock, atau strategi promo Overstock berdasarkan data ERPNext Anda.",
    },
  ]);
  const [chatProviderNote, setChatProviderNote] = useState<string | null>(null);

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

  const runForecastMutation = useMutation({
    mutationFn: () => api.runForecast(horizonDays, 1.65),
    onSuccess: (data) => {
      queryClient.setQueryData(["ai-forecast"], data);
      setNotice(`Forecast AI berhasil diperbarui (WAPE: ${data.overall_wape}%).`);
    },
  });

  const autoScanMutation = useMutation({
    mutationFn: api.scanAutoRestock,
    onSuccess: (log) => {
      queryClient.invalidateQueries({ queryKey: ["material-request-logs"] });
      queryClient.invalidateQueries({ queryKey: ["ai-forecast"] });
      if (log) {
        setNotice(
          `[AUTO-TRIGGER CRITICAL] Draft Material Request ${log.erpnext_mr_name} otomatis dibuat untuk ${log.items.length} SKU kritis!`
        );
      } else {
        setNotice(
          "Auto-Scan selesai: Tidak ada SKU CRITICAL baru yang perlu di-trigger (atau sedang dalam masa cooldown 24 jam / Auto-Trigger nonaktif)."
        );
      }
    },
  });

  const briefingMutation = useMutation({
    mutationFn: api.getAiBriefing,
  });

  const chatMutation = useMutation({
    mutationFn: async (question: string) => {
      const nextHistory: AiChatMessage[] = [...chatHistory, { role: "user", content: question }];
      setChatHistory(nextHistory);
      const res = await api.chatCopilot(question, nextHistory.slice(0, -1));
      return res;
    },
    onSuccess: (res) => {
      setChatHistory((prev) => [...prev, { role: "assistant", content: res.answer }]);
      setChatProviderNote(res.note);
    },
    onError: (err) => {
      setChatHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          content: err instanceof Error ? `Maaf, terjadi kendala: ${err.message}` : "Gagal menghubungi AI.",
        },
      ]);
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
        `Draft Material Request berhasil dikirim ke ERPNext (${log.erpnext_mr_name}) untuk ditinjau bagian Procurement!`
      );
    },
    onError: (err) => {
      setNotice(err instanceof Error ? err.message : "Gagal membuat Draft Material Request.");
    },
  });

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatMutation.isPending) return;
    setChatInput("");
    chatMutation.mutate(q);
  };

  const allItems = forecastQuery.data?.items ?? [];

  const filteredItems = useMemo(() => {
    return allItems.filter((item) =>
      statusFilter === "ALL" ? true : item.status === statusFilter
    );
  }, [allItems, statusFilter]);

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

  const toggleSelect = (code: string) => {
    setSelectedCodes((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const selectAllUrgent = () => {
    const next: Record<string, boolean> = {};
    for (const item of allItems) {
      if ((item.status === "CRITICAL" || item.status === "WARNING") && item.recommended_order_qty > 0) {
        next[item.item_code] = true;
      }
    }
    setSelectedCodes(next);
  };

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "select",
        header: "Pilih",
        cell: ({ row }) => {
          const item = row.original;
          const disabled = item.recommended_order_qty <= 0;
          return (
            <input
              type="checkbox"
              disabled={disabled}
              checked={Boolean(selectedCodes[item.item_code])}
              onChange={(e) => {
                e.stopPropagation();
                toggleSelect(item.item_code);
              }}
              className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:opacity-30"
            />
          );
        },
      }),
      columnHelper.accessor("item_name", {
        header: "Produk",
        cell: ({ row }) => (
          <div>
            <p className="text-xs font-semibold text-slate-900">{row.original.item_name}</p>
            <p className="text-[11px] font-mono text-slate-400">
              {row.original.item_code} • {row.original.item_group}
            </p>
          </div>
        ),
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (info) => (
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              STATUS_BADGE[info.getValue()]
            }`}
          >
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor("actual_qty", {
        header: "Stok / On-Order",
        cell: ({ row }) => (
          <span className="text-xs">
            <strong>{row.original.actual_qty}</strong>{" "}
            {row.original.ordered_qty > 0 && (
              <span className="text-emerald-700 text-[11px]">(+{row.original.ordered_qty} PO/MR)</span>
            )}
          </span>
        ),
      }),
      columnHelper.accessor("avg_daily_demand", {
        header: "Prediksi/Hari",
        cell: (info) => <span className="text-xs">{info.getValue().toFixed(1)}</span>,
      }),
      columnHelper.accessor("days_of_cover", {
        header: "Days of Cover",
        cell: ({ row }) => {
          const doc = row.original.days_of_cover;
          const urgent = doc < row.original.lead_time_days;
          return (
            <span className={`text-xs font-semibold ${urgent ? "text-red-600" : "text-slate-700"}`}>
              {doc >= 999 ? ">99 hari" : `${doc.toFixed(1)} hari`}
            </span>
          );
        },
      }),
      columnHelper.accessor("reorder_point", {
        header: "ROP / Safety",
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">
            {row.original.reorder_point.toFixed(1)} / {row.original.safety_stock.toFixed(1)}
          </span>
        ),
      }),
      columnHelper.accessor("recommended_order_qty", {
        header: "Saran Restock",
        cell: ({ row }) => (
          <div>
            <span
              className={`text-xs font-bold ${
                row.original.recommended_order_qty > 0 ? "text-emerald-700" : "text-slate-400"
              }`}
            >
              {row.original.recommended_order_qty > 0
                ? `${row.original.recommended_order_qty} ${row.original.stock_uom}`
                : "0"}
            </span>
            {row.original.estimated_order_cost > 0 && (
              <p className="text-[10px] text-slate-400">
                {formatIDR(row.original.estimated_order_cost)}
              </p>
            )}
          </div>
        ),
      }),
    ],
    [selectedCodes]
  );

  const table = useReactTable({
    data: filteredItems,
    columns,
    state: { globalFilter, sorting },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const counts = forecastQuery.data?.counts ?? {
    CRITICAL: 0,
    WARNING: 0,
    HEALTHY: 0,
    OVERSTOCK: 0,
  };

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-emerald-600" />
            <h1 className="text-xl font-bold text-slate-900">
              AI Demand Forecasting, Copilot & Auto-Restock
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Prediksi kebutuhan stok, analisis Gemini AI, dan Auto-Trigger Draft Material Request ke Procurement ERPNext
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {aiConfigQuery.data && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                aiConfigQuery.data.auto_restock_enabled
                  ? "bg-amber-50 border-amber-300 text-amber-800"
                  : "bg-slate-100 border-slate-300 text-slate-600"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Auto-Trigger Critical: {aiConfigQuery.data.auto_restock_enabled ? "AKTIF" : "NONAKTIF"}
            </span>
          )}
          <button
            type="button"
            onClick={() => autoScanMutation.mutate()}
            disabled={autoScanMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            Auto-Scan Critical
          </button>
          <select
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value))}
            className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2"
          >
            <option value={7}>Horizon: 7 Hari</option>
            <option value={14}>Horizon: 14 Hari</option>
            <option value={30}>Horizon: 30 Hari</option>
          </select>
          <button
            type="button"
            onClick={() => runForecastMutation.mutate()}
            disabled={runForecastMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${runForecastMutation.isPending ? "animate-spin" : ""}`} />
            Jalankan Ulang Forecast
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-red-200 p-4">
          <div className="flex items-center justify-between text-red-600">
            <span className="text-xs font-semibold">CRITICAL (Segera Order)</span>
            <AlertTriangle className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{counts.CRITICAL}</p>
          <p className="text-[11px] text-slate-500">Days of Cover &lt; Lead Time</p>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4">
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-xs font-semibold">WARNING (Sentuh ROP)</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{counts.WARNING}</p>
          <p className="text-[11px] text-slate-500">Perlu dijadwalkan restock</p>
        </div>
        <div className="bg-white rounded-xl border border-sky-200 p-4">
          <div className="flex items-center justify-between text-sky-700">
            <span className="text-xs font-semibold">OVERSTOCK (&gt;45 Hari)</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{counts.OVERSTOCK}</p>
          <p className="text-[11px] text-slate-500">Sarankan promo di POS</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-xs font-semibold">Akurasi Backtest (WAPE)</span>
            <BrainCircuit className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {forecastQuery.data ? `${forecastQuery.data.overall_wape}%` : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            Sumber: {forecastQuery.data?.data_source ?? "..."}
          </p>
        </div>
      </div>

      {/* Gemini Executive Briefing + AI Store Copilot Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Executive Briefing */}
        <div className="bg-white rounded-xl border border-indigo-200 p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  AI Executive Briefing (Gemini)
                </h2>
              </div>
              <button
                type="button"
                disabled={briefingMutation.isPending}
                onClick={() => briefingMutation.mutate()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {briefingMutation.isPending ? "Menganalisis..." : "Generate Ringkasan AI"}
              </button>
            </div>

            {briefingMutation.data ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[10px]">
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      briefingMutation.data.provider === "gemini"
                        ? "bg-indigo-100 text-indigo-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {briefingMutation.data.provider === "gemini"
                      ? `Gemini Live (${briefingMutation.data.model})`
                      : "Fallback Lokal (Data Aktual)"}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-indigo-50/50 border border-indigo-100 text-xs text-slate-800 whitespace-pre-line leading-relaxed max-h-60 overflow-auto">
                  {briefingMutation.data.summary}
                </div>
                {briefingMutation.data.note && (
                  <p className="text-[11px] text-slate-500">{briefingMutation.data.note}</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-lg border border-dashed border-slate-200">
                Klik <strong>Generate Ringkasan AI</strong> untuk mendapatkan analisis prioritas belanja Critical,
                estimasi anggaran modal restock, dan saran promo barang Overstock langsung dari data ERPNext & forecast terbaru.
              </p>
            )}
          </div>
        </div>

        {/* AI Store Copilot Chat */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col h-80">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">AI Store Copilot (Tanya Data Toko)</h2>
            </div>
            <span className="text-[10px] text-slate-500">
              {aiConfigQuery.data?.gemini_configured
                ? `Gemini (${aiConfigQuery.data.gemini_model})`
                : "Grounded Fallback"}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={chatMutation.isPending}
                onClick={() => chatMutation.mutate(q)}
                className="text-[10px] px-2 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-600 transition cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-auto space-y-2 pr-1">
            {chatHistory.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-lg text-xs whitespace-pre-line leading-relaxed ${
                  m.role === "user"
                    ? "bg-slate-900 text-white ml-8"
                    : "bg-slate-100 text-slate-800 mr-6"
                }`}
              >
                {m.content}
              </div>
            ))}
            {chatMutation.isPending && (
              <div className="p-2.5 rounded-lg text-xs bg-slate-100 text-slate-500 mr-6 italic">
                AI Copilot sedang menganalisis data toko...
              </div>
            )}
          </div>

          {chatProviderNote && (
            <p className="text-[10px] text-slate-400 mt-1 truncate">{chatProviderNote}</p>
          )}

          <form onSubmit={handleChatSubmit} className="mt-2 flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tanya soal stok kritis, omzet POS, atau estimasi biaya restock..."
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatMutation.isPending}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Selected Item Chart & Rationale */}
      {activeItem && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Grafik Aktual vs Prediksi AI — {activeItem.item_name}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Model: {activeItem.model_used} • WAPE SKU: {activeItem.item_wape}%
                </p>
              </div>
              <span
                className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                  STATUS_BADGE[activeItem.status]
                }`}
              >
                {activeItem.status}
              </span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={activeItem.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(v) => String(v).slice(5)} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Penjualan Aktual"
                    stroke="#0f172a"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Prediksi AI"
                    stroke="#10b981"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={{ r: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Analisis & Rekomendasi SKU</h3>
              <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                {activeItem.rationale}
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50">
                  <p className="text-[10px] text-slate-500">Lead Time Supplier</p>
                  <p className="font-bold">{activeItem.lead_time_days} hari</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50">
                  <p className="text-[10px] text-slate-500">Safety Stock</p>
                  <p className="font-bold">{activeItem.safety_stock.toFixed(1)} {activeItem.stock_uom}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50">
                  <p className="text-[10px] text-slate-500">Reorder Point (ROP)</p>
                  <p className="font-bold">{activeItem.reorder_point.toFixed(1)} {activeItem.stock_uom}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50">
                  <p className="text-[10px] text-emerald-700">Saran Order</p>
                  <p className="font-bold text-emerald-800">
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
                className="mt-4 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                <PackagePlus className="h-4 w-4" />
                Ajukan Draft Material Request ({activeItem.recommended_order_qty} {activeItem.stock_uom})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Bar & Forecast Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "CRITICAL", "WARNING", "HEALTHY", "OVERSTOCK"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                  statusFilter === st
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {st}
              </button>
            ))}
            <div className="relative ml-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                placeholder="Cari SKU..."
                className="pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={selectAllUrgent}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50 cursor-pointer"
            >
              Pilih Semua Critical & Warning
            </button>
            <button
              type="button"
              disabled={selectedItems.length === 0 || createMrMutation.isPending}
              onClick={() => createMrMutation.mutate(selectedItems)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              Kirim Draft Material Request ({selectedItems.length} SKU)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      className="px-4 py-3 font-semibold cursor-pointer select-none"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.getRowModel().rows.map((row) => {
                const isActive = activeItem?.item_code === row.original.item_code;
                return (
                  <tr
                    key={row.id}
                    onClick={() => setActiveItemCode(row.original.item_code)}
                    className={`cursor-pointer transition ${
                      isActive ? "bg-emerald-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* History of Draft Material Requests Sent to ERPNext */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="text-sm font-bold text-slate-900 mb-3">
          Riwayat Draft Material Request Terkirim ke ERPNext (Untuk Bagian Procurement)
        </h3>
        {(mrLogsQuery.data ?? []).length === 0 ? (
          <p className="text-xs text-slate-400">
            Belum ada Draft Material Request dikirim. Pilih item di atas atau lakukan transaksi POS hingga stok kritis untuk memicu Auto-Trigger.
          </p>
        ) : (
          <div className="space-y-2">
            {(mrLogsQuery.data ?? []).map((mr) => (
              <div
                key={mr.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-emerald-700">{mr.erpnext_mr_name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        mr.trigger_type === "AUTO_CRITICAL"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {mr.trigger_type === "AUTO_CRITICAL" ? "AUTO-TRIGGER CRITICAL" : "MANUAL 1-KLIK"}
                    </span>
                    <span className="text-slate-500">• Target Tiba: {mr.schedule_date}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    {mr.items.map((it) => `${it.item_code} (${it.qty} ${it.uom})`).join(", ")}
                  </p>
                </div>
                <span className="text-[11px] text-slate-400">{formatDateTime(mr.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
