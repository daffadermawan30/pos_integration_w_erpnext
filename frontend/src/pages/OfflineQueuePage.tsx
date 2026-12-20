import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  History,
  Loader2,
  RefreshCw,
  Router,
  ShieldCheck,
  Store,
  User as UserIcon,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { getStoredUser } from "../lib/auth";
import { posDb, type OfflineTransactionRecord } from "../lib/db";
import { formatHeaderClock, formatIDR, formatTimeOnly } from "../lib/format";
import { useLiveClock, useOnlineStatus, useStoreSettings } from "../lib/hooks";
import { formatPaymentMethodLabel } from "../lib/storeSettings";

interface QueueDisplayRow {
  id: string;
  time: string;
  localNo: string;
  method: string;
  total: number;
  status: "FAILED" | "SYNCING" | "PENDING" | "SYNCED";
  errorMessage?: string | null;
  erpInvoice?: string | null;
  record?: OfflineTransactionRecord;
}

export function OfflineQueuePage() {
  const user = getStoredUser();
  const online = useOnlineStatus();
  const now = useLiveClock();
  const store = useStoreSettings();
  const queryClient = useQueryClient();

  const [outbox, setOutbox] = useState<OfflineTransactionRecord[]>([]);
  const [syncingIds, setSyncingIds] = useState<Record<string, boolean>>({});
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
  );
  const [countdown, setCountdown] = useState(30);
  const [notice, setNotice] = useState<string | null>(null);

  const firstName = (user?.full_name || "Kasir").split(" ")[0];

  const loadOutbox = async () => {
    const items = await posDb.outbox.orderBy("created_at").reverse().toArray();
    setOutbox(items);
  };

  useEffect(() => {
    loadOutbox();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 30 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const recentTxQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: api.getTransactions,
    retry: 0,
  });

  const syncAllMutation = useMutation({
    mutationFn: async (targetRecords?: OfflineTransactionRecord[]) => {
      const queued = targetRecords ?? (await posDb.outbox.toArray());
      if (queued.length === 0) return { synced_count: 0, failed_count: 0 };

      const flags: Record<string, boolean> = {};
      queued.forEach((q) => {
        flags[q.client_tx_id] = true;
      });
      setSyncingIds(flags);

      try {
        const res = await api.syncBatch(queued.map((q) => q.payload));
        for (const r of res.results) {
          if (r.sync_status === "SYNCED") {
            await posDb.outbox.delete(r.client_tx_id);
          } else {
            await posDb.outbox.update(r.client_tx_id, {
              status: "FAILED",
              error_message: r.error_message || "Gagal sinkronisasi ke ERPNext",
            });
          }
        }
        await loadOutbox();
        setLastSyncedAt(
          new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
        );
        return res;
      } finally {
        setSyncingIds({});
      }
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
      setNotice(
        `Sinkronisasi selesai: ${res.synced_count} transaksi berhasil, ${res.failed_count} gagal.`
      );
    },
    onError: (err) => {
      setNotice(
        err instanceof Error
          ? `Server ERPNext belum dapat dijangkau: ${err.message}`
          : "Sinkronisasi gagal — periksa koneksi internet."
      );
    },
  });

  const rows = useMemo<QueueDisplayRow[]>(() => {
    const localRows: QueueDisplayRow[] = outbox.map((o) => {
      const isSyncing = Boolean(syncingIds[o.client_tx_id]);
      return {
        id: o.client_tx_id,
        time: formatTimeOnly(o.created_at),
        localNo: o.client_tx_id,
        method: formatPaymentMethodLabel(o.payload.payment_method),
        total: o.grand_total,
        status: isSyncing ? "SYNCING" : o.status === "FAILED" ? "FAILED" : "PENDING",
        errorMessage: o.error_message,
        record: o,
      };
    });

    const syncedRows: QueueDisplayRow[] = (recentTxQuery.data ?? [])
      .slice(0, 6)
      .map((tx) => ({
        id: `srv-${tx.id}`,
        time: formatTimeOnly(tx.created_at),
        localNo: tx.client_tx_id,
        method: formatPaymentMethodLabel(tx.payment_method),
        total: tx.grand_total,
        status: tx.sync_status === "FAILED" ? "FAILED" : "SYNCED",
        errorMessage: tx.error_message,
        erpInvoice: tx.erpnext_invoice_name,
      }));

    return [...localRows, ...syncedRows];
  }, [outbox, syncingIds, recentTxQuery.data]);

  const counts = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        if (r.status === "PENDING") acc.pending += 1;
        else if (r.status === "SYNCING") acc.syncing += 1;
        else if (r.status === "SYNCED") acc.synced += 1;
        else if (r.status === "FAILED") acc.failed += 1;
        return acc;
      },
      { pending: 0, syncing: 0, synced: 0, failed: 0 }
    );
  }, [rows]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background">
      {/* Top Header (Matches ModeOffline.html) */}
      <header className="sticky top-0 z-20 h-16 bg-surface-lowest border-b border-outline-variant px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-on-surface leading-tight">{store.storeName}</h1>
            <p className="text-xs font-semibold text-on-surface-variant">
              Terminal Kasir · Antrean ERPNext
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-low border border-outline-variant">
            <UserIcon className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold text-on-surface">Kasir: {firstName}</span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${
              online
                ? "bg-success-container text-on-success-container"
                : "bg-warning-container text-on-warning-container"
            }`}
          >
            {online ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
            <span>{online ? "Online · Siap Sync" : "Offline · Lokal"}</span>
          </div>

          <div className="hidden lg:block px-3 py-1.5 rounded-md bg-surface-low">
            <span className="font-mono text-[13px] font-medium text-on-surface tabular-nums">
              {formatHeaderClock(now)}
            </span>
          </div>

          <Link
            to="/pos"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-surface-lowest text-on-surface border border-outline-variant hover:bg-surface-low text-xs font-semibold transition-colors duration-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Kasir</span>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-6 flex flex-col gap-6">
        {/* Status Banner */}
        <div
          className={`rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4 border ${
            !online || outbox.length > 0
              ? "bg-warning-container border-warning/30"
              : "bg-success-container border-success/25"
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                !online || outbox.length > 0
                  ? "bg-warning text-on-warning"
                  : "bg-success text-on-success"
              }`}
            >
              {!online ? <WifiOff className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
            </div>
            <div>
              <p
                className={`text-lg font-bold ${
                  !online || outbox.length > 0
                    ? "text-on-warning-container"
                    : "text-on-success-container"
                }`}
              >
                {!online
                  ? "Mode Offline — transaksi disimpan lokal"
                  : outbox.length > 0
                  ? `${outbox.length} transaksi lokal siap disinkronkan ke ERPNext`
                  : "Koneksi Online — seluruh transaksi sudah tersinkron"}
              </p>
              <p
                className={`text-sm ${
                  !online || outbox.length > 0
                    ? "text-on-warning-container"
                    : "text-on-success-container"
                }`}
              >
                {!online
                  ? "Koneksi ke server ERPNext terputus. Kasir tetap dapat mencatat penjualan dan mencetak struk 80mm."
                  : "Antrean lokal IndexedDB dipantau otomatis dan akan mengirim Sales Invoice ke ERPNext."}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={syncAllMutation.isPending || outbox.length === 0}
            onClick={() => syncAllMutation.mutate(undefined)}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-md bg-primary hover:bg-primary-container disabled:opacity-50 text-on-primary text-sm font-semibold shadow-sm transition-colors duration-100 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${syncAllMutation.isPending ? "animate-spin" : ""}`} />
            <span>Sinkronkan Semua</span>
          </button>
        </div>

        {notice && (
          <div className="rounded-lg bg-primary-tint border border-primary/20 px-4 py-3 text-sm font-medium text-on-primary-tint flex items-center justify-between gap-3">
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

        {/* Summary Counts (4 Stat Cards) */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <span className="text-sm font-semibold text-on-surface-variant">Menunggu</span>
              <Clock className="h-5 w-5 text-warning" />
            </header>
            <p className="text-[32px] leading-[38px] font-bold text-on-surface tabular-nums">
              {counts.pending}
            </p>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <span className="text-sm font-semibold text-on-surface-variant">Sedang Sinkron</span>
              <RefreshCw className="h-5 w-5 text-info" />
            </header>
            <p className="text-[32px] leading-[38px] font-bold text-on-surface tabular-nums">
              {counts.syncing}
            </p>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <span className="text-sm font-semibold text-on-surface-variant">Berhasil</span>
              <CheckCircle2 className="h-5 w-5 text-success" />
            </header>
            <p className="text-[32px] leading-[38px] font-bold text-on-surface tabular-nums">
              {counts.synced}
            </p>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between">
              <span className="text-sm font-semibold text-on-surface-variant">Gagal</span>
              <AlertCircle className="h-5 w-5 text-error" />
            </header>
            <p className="text-[32px] leading-[38px] font-bold text-error tabular-nums">
              {counts.failed}
            </p>
          </article>
        </section>

        {/* Queue List Table */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-on-surface">Antrean Sinkronisasi Transaksi</h2>
            <span className="text-sm text-on-surface-variant">
              Menampilkan {rows.length} transaksi ({outbox.length} antrean lokal)
            </span>
          </div>

          <div className="w-full rounded-lg bg-surface-lowest border border-outline-variant overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-low border-b border-outline-variant">
                  <tr>
                    <th className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant">
                      Waktu
                    </th>
                    <th className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant">
                      No. Faktur Lokal
                    </th>
                    <th className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant">
                      Metode
                    </th>
                    <th className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant text-right">
                      Total
                    </th>
                    <th className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant">
                      Status
                    </th>
                    <th className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant text-right">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-10 text-center text-sm text-on-surface-variant"
                      >
                        Belum ada transaksi di antrean sinkronisasi.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr
                        key={row.id}
                        className={
                          row.status === "FAILED"
                            ? "bg-error-container/25"
                            : "hover:bg-surface-low transition-colors duration-100"
                        }
                      >
                        <td className="px-5 py-4 font-mono text-[13px] font-medium text-on-surface tabular-nums">
                          {row.time}
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-mono text-[13px] font-medium text-on-surface">
                            {row.localNo}
                          </p>
                          {row.errorMessage && (
                            <p className="text-xs text-error mt-0.5">{row.errorMessage}</p>
                          )}
                        </td>
                        <td className="px-5 py-4 text-sm text-on-surface">{row.method}</td>
                        <td className="px-5 py-4 text-sm font-semibold text-on-surface text-right tabular-nums">
                          {formatIDR(row.total)}
                        </td>
                        <td className="px-5 py-4">
                          {row.status === "FAILED" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-on-error-container text-xs font-semibold">
                              <AlertCircle className="h-3.5 w-3.5" />
                              Gagal
                            </span>
                          )}
                          {row.status === "SYNCING" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-info-container text-on-info-container text-xs font-semibold">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Menyinkronkan
                            </span>
                          )}
                          {row.status === "PENDING" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold">
                              <Clock className="h-3.5 w-3.5" />
                              Menunggu
                            </span>
                          )}
                          {row.status === "SYNCED" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container text-xs font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Berhasil
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right">
                          {row.status === "FAILED" && row.record ? (
                            <button
                              type="button"
                              disabled={syncAllMutation.isPending}
                              onClick={() => syncAllMutation.mutate([row.record!])}
                              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold transition-colors duration-100 cursor-pointer"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Coba Lagi</span>
                            </button>
                          ) : row.status === "SYNCING" ? (
                            <span className="text-sm text-on-surface-variant">Mengirim...</span>
                          ) : row.status === "PENDING" ? (
                            <span className="text-sm text-on-surface-variant">
                              Menunggu jaringan
                            </span>
                          ) : (
                            <span className="font-mono text-[13px] text-on-surface-variant">
                              {row.erpInvoice || "Tersinkron"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Bottom Info Cards */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col gap-3">
            <header className="flex items-center gap-2.5">
              <Router className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-bold text-on-surface">Status Koneksi</h2>
            </header>
            <ul className="flex flex-col gap-2 text-sm text-on-surface-variant">
              <li className="flex items-center gap-2">
                <History className="h-4 w-4 text-warning shrink-0" />
                <span>Terakhir terhubung {lastSyncedAt}</span>
              </li>
              <li className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-info shrink-0" />
                <span>
                  Percobaan sinkronisasi berikutnya otomatis dalam{" "}
                  <strong className="font-mono tabular-nums">{countdown} detik</strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                <span>
                  {outbox.length} transaksi tersimpan aman di penyimpanan lokal (IndexedDB)
                </span>
              </li>
            </ul>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col gap-3">
            <header className="flex items-center gap-2.5">
              <BookOpen className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-bold text-on-surface">Panduan Kasir Saat Offline</h2>
            </header>
            <ol className="flex flex-col gap-2 text-sm text-on-surface-variant list-decimal pl-5">
              <li>Tetap layani pelanggan dan cetak struk seperti biasa.</li>
              <li>Jangan hapus data aplikasi sebelum semua transaksi berhasil tersinkron.</li>
              <li>Tekan Coba Lagi pada transaksi Gagal setelah koneksi pulih.</li>
            </ol>
          </article>
        </section>
      </main>
    </div>
  );
}
