import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  Bot,
  FilePlus2,
  Package,
  QrCode,
  Send,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { formatHeaderClock, formatIDR } from "../lib/format";
import { useLiveClock, useStoreSettings } from "../lib/hooks";
import type { AiChatMessage, ForecastItem } from "../lib/types";

const SUGGESTED_PROMPTS = [
  { label: "Produk apa yang hampir habis?", icon: Package },
  { label: "Ringkas penjualan minggu ini", icon: BarChart3 },
  { label: "Persentase QRIS vs Tunai hari ini", icon: QrCode },
  { label: "Berapa estimasi modal restock item kritis?", icon: Sparkles },
];

export function CopilotPage() {
  const now = useLiveClock();
  const store = useStoreSettings();
  const queryClient = useQueryClient();
  const endRef = useRef<HTMLDivElement | null>(null);

  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<AiChatMessage[]>([]);
  const [providerNote, setProviderNote] = useState<string | null>(null);
  const [mrNotice, setMrNotice] = useState<string | null>(null);

  const forecastQuery = useQuery({
    queryKey: ["ai-forecast"],
    queryFn: api.getForecast,
  });

  const aiConfigQuery = useQuery({
    queryKey: ["ai-config"],
    queryFn: api.getAiConfig,
  });

  const criticalItems = useMemo<ForecastItem[]>(() => {
    const items = forecastQuery.data?.items ?? [];
    return items
      .filter((i) => (i.status === "CRITICAL" || i.status === "WARNING") && i.recommended_order_qty > 0)
      .slice(0, 4);
  }, [forecastQuery.data]);

  const criticalTotalCost = useMemo(
    () => criticalItems.reduce((s, i) => s + i.estimated_order_cost, 0),
    [criticalItems]
  );

  const briefingMutation = useMutation({
    mutationFn: api.getAiBriefing,
    onSuccess: (res) => {
      setChatHistory((prev) => [
        ...prev,
        { role: "user", content: "Buatkan ringkasan eksekutif kondisi toko & stok saat ini." },
        { role: "assistant", content: res.summary },
      ]);
      setProviderNote(res.note);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    },
  });

  const chatMutation = useMutation({
    mutationFn: async (question: string) => {
      const nextHistory: AiChatMessage[] = [...chatHistory, { role: "user", content: question }];
      setChatHistory(nextHistory);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
      return await api.chatCopilot(question, nextHistory.slice(0, -1));
    },
    onSuccess: (res) => {
      setChatHistory((prev) => [...prev, { role: "assistant", content: res.answer }]);
      setProviderNote(res.note);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    },
    onError: (err) => {
      setChatHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            err instanceof Error
              ? `Maaf, terjadi kendala saat menghubungi AI: ${err.message}`
              : "Gagal menghubungi AI Copilot.",
        },
      ]);
    },
  });

  const createMrMutation = useMutation({
    mutationFn: (items: ForecastItem[]) =>
      api.createMaterialRequest({
        remarks: `Pengajuan Restock via AI Copilot (${items.length} SKU prioritas)`,
        items: items.map((i) => ({
          item_code: i.item_code,
          item_name: i.item_name,
          qty: Math.max(1, i.recommended_order_qty),
          uom: i.stock_uom,
        })),
      }),
    onSuccess: (log) => {
      queryClient.invalidateQueries({ queryKey: ["material-request-logs"] });
      queryClient.invalidateQueries({ queryKey: ["ai-forecast"] });
      setMrNotice(
        `Draft Material Request ${log.erpnext_mr_name} berhasil dikirim ke ERPNext untuk ${log.items.length} SKU.`
      );
    },
    onError: (err) => {
      setMrNotice(err instanceof Error ? err.message : "Gagal membuat Draft Material Request.");
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatMutation.isPending) return;
    setChatInput("");
    chatMutation.mutate(q);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-screen">
      {/* Top Bar (Matches AICopilot.html) */}
      <header className="sticky top-0 z-10 h-16 bg-surface-lowest border-b border-outline-variant px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-on-surface">AI Copilot</h1>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-tint text-on-primary-tint text-xs font-semibold">
            <Sparkles className="h-3.5 w-3.5" />
            {aiConfigQuery.data?.gemini_configured
              ? `Terhubung · ${aiConfigQuery.data.gemini_model}`
              : "Terhubung ke Data ERPNext"}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={briefingMutation.isPending}
            onClick={() => briefingMutation.mutate()}
            className="hidden sm:inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-md bg-surface-lowest border border-outline-variant hover:bg-primary-tint text-on-surface text-xs font-semibold transition-colors duration-100 cursor-pointer"
          >
            <Sparkles className="h-4 w-4 text-primary" />
            <span>{briefingMutation.isPending ? "Menganalisis..." : "Ringkasan AI"}</span>
          </button>

          <div className="hidden lg:block px-3 py-1.5 rounded-md bg-surface-low">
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

      <main className="flex-1 p-6 max-w-5xl w-full mx-auto flex flex-col justify-between gap-5">
        {mrNotice && (
          <div className="rounded-lg bg-success-container text-on-success-container px-4 py-3 text-sm font-medium flex items-center justify-between gap-3">
            <span>{mrNotice}</span>
            <button
              type="button"
              onClick={() => setMrNotice(null)}
              className="text-xs font-bold hover:underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Chat Thread Card */}
        <div className="rounded-lg bg-surface-lowest border border-outline-variant shadow-sm p-6 flex flex-col gap-5 flex-1 overflow-y-auto">
          {/* Assistant Welcome */}
          <div className="flex items-start gap-3.5 max-w-3xl">
            <div className="w-9 h-9 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Bot className="h-5 w-5" />
            </div>
            <div className="rounded-lg bg-surface-low p-4 flex flex-col gap-1.5">
              <p className="text-xs font-semibold text-primary">Asisten AI {store.storeName}</p>
              <p className="text-sm text-on-surface leading-relaxed">
                Halo! Saya siap membantu menganalisis penjualan POS, stok gudang ERPNext, dan
                rekomendasi restock hari ini. Pilih pertanyaan cepat di bawah atau ketik langsung.
              </p>
            </div>
          </div>

          {/* Live Recommendation Snapshot Card (Matches AICopilot.html Data Table & 1-Click Action) */}
          {criticalItems.length > 0 && (
            <div className="flex items-start gap-3.5 max-w-3xl">
              <div className="w-9 h-9 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
                <Bot className="h-5 w-5" />
              </div>
              <div className="rounded-lg bg-surface-low p-4 flex flex-col gap-3.5 flex-1">
                <p className="text-xs font-semibold text-primary">
                  Asisten AI {store.storeName} · Rekomendasi ERPNext Real-Time
                </p>
                <p className="text-sm text-on-surface leading-relaxed">
                  Berdasarkan kecepatan jual dan stok ERPNext saat ini, berikut{" "}
                  <strong>{criticalItems.length} produk prioritas</strong> yang disarankan segera
                  di-restock:
                </p>

                <div className="rounded-md bg-surface-lowest border border-outline-variant overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-low border-b border-outline-variant">
                      <tr>
                        <th className="px-3.5 py-2.5 text-xs font-semibold text-on-surface-variant">
                          Produk
                        </th>
                        <th className="px-3.5 py-2.5 text-xs font-semibold text-on-surface-variant text-right">
                          Stok
                        </th>
                        <th className="px-3.5 py-2.5 text-xs font-semibold text-on-surface-variant text-right">
                          Saran Order
                        </th>
                        <th className="px-3.5 py-2.5 text-xs font-semibold text-on-surface-variant text-right">
                          Estimasi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {criticalItems.map((item) => (
                        <tr key={item.item_code}>
                          <td className="px-3.5 py-2.5 text-sm text-on-surface">
                            {item.item_name}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-xs font-semibold text-right tabular-nums ${
                              item.status === "CRITICAL" ? "text-error" : "text-warning"
                            }`}
                          >
                            {item.actual_qty} {item.stock_uom}
                          </td>
                          <td className="px-3.5 py-2.5 text-sm font-semibold text-primary text-right tabular-nums">
                            {item.recommended_order_qty} {item.stock_uom}
                          </td>
                          <td className="px-3.5 py-2.5 text-sm font-semibold text-on-surface text-right tabular-nums">
                            {formatIDR(item.estimated_order_cost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-sm text-on-surface-variant tabular-nums">
                    Total estimasi: <strong>{formatIDR(criticalTotalCost)}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={createMrMutation.isPending}
                    onClick={() => createMrMutation.mutate(criticalItems)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-primary hover:bg-primary-container disabled:opacity-50 text-on-primary text-sm font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
                  >
                    <FilePlus2 className="h-4 w-4" />
                    <span>
                      {createMrMutation.isPending
                        ? "Mengirim ke ERPNext..."
                        : "Buat Draft Material Request"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Chat Messages */}
          {chatHistory.map((m, idx) =>
            m.role === "user" ? (
              <div key={idx} className="flex items-start justify-end gap-3">
                <div className="rounded-lg bg-primary text-on-primary px-4 py-3 max-w-xl shadow-sm">
                  <p className="text-sm whitespace-pre-line leading-relaxed">{m.content}</p>
                </div>
              </div>
            ) : (
              <div key={idx} className="flex items-start gap-3.5 max-w-3xl">
                <div className="w-9 h-9 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="rounded-lg bg-surface-low p-4 flex flex-col gap-1.5 flex-1">
                  <p className="text-xs font-semibold text-primary">
                    Asisten AI {store.storeName} · Analisis Real-time
                  </p>
                  <p className="text-sm text-on-surface whitespace-pre-line leading-relaxed">
                    {m.content}
                  </p>
                </div>
              </div>
            )
          )}

          {chatMutation.isPending && (
            <div className="flex items-start gap-3.5 max-w-3xl">
              <div className="w-9 h-9 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
                <Bot className="h-5 w-5" />
              </div>
              <div className="rounded-lg bg-surface-low px-4 py-3 text-sm text-on-surface-variant italic">
                AI Copilot sedang menganalisis data toko &amp; ERPNext...
              </div>
            </div>
          )}

          {providerNote && (
            <p className="text-xs text-on-surface-variant/80 px-1">{providerNote}</p>
          )}
          <div ref={endRef} />
        </div>

        {/* Suggested Prompt Chips & Input Bar */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {SUGGESTED_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={chatMutation.isPending}
                  onClick={() => chatMutation.mutate(item.label)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-surface-lowest text-on-surface border border-outline-variant hover:bg-primary-tint text-xs font-semibold transition-colors duration-100 cursor-pointer"
                >
                  <Icon className="h-4 w-4 text-primary" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            <label htmlFor="copilot-input" className="sr-only">
              Tulis pertanyaan untuk AI Copilot
            </label>
            <input
              id="copilot-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tanyakan seputar penjualan, stok ERPNext, atau performa kasir..."
              className="flex-1 min-h-[48px] px-4 py-3 rounded-lg bg-surface-lowest border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant shadow-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatMutation.isPending}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-md bg-primary hover:bg-primary-container disabled:bg-surface-high disabled:text-on-surface-variant text-on-primary text-sm font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span>Kirim</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
