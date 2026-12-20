import { ArrowLeft, Printer, Share2, ShoppingCart } from "lucide-react";
import { formatDateTime, formatIDR, formatNumberID } from "../lib/format";
import { useStoreSettings } from "../lib/hooks";
import { formatPaymentMethodLabel } from "../lib/storeSettings";
import type { SyncTransaction } from "../lib/types";

interface ReceiptModalProps {
  transaction: SyncTransaction | null;
  onClose: () => void;
  backLabel?: string;
}

export function ReceiptModal({
  transaction,
  onClose,
  backLabel = "Kembali ke Kasir",
}: ReceiptModalProps) {
  const store = useStoreSettings();

  if (!transaction) return null;

  const grossSubtotal = transaction.items.reduce(
    (sum, item) => sum + Math.round(item.rate * item.qty),
    0
  );
  const totalDiscount = Math.max(0, grossSubtotal - transaction.grand_total);
  const taxRate = store.taxRate || 0;
  const taxIncluded =
    taxRate > 0
      ? Math.round(transaction.grand_total - transaction.grand_total / (1 + taxRate / 100))
      : 0;

  const txCode = transaction.erpnext_invoice_name || transaction.client_tx_id.slice(0, 18);
  const paymentLabel = formatPaymentMethodLabel(transaction.payment_method);

  const handleShareWhatsApp = () => {
    const lines = [
      `*${store.storeName.toUpperCase()}*`,
      store.storeAddress,
      `Telp: ${store.storePhone}`,
      "------------------------",
      `No. Faktur: ${txCode}`,
      `Tanggal: ${formatDateTime(transaction.created_at)}`,
      `Kasir: ${transaction.cashier_name}`,
      `Pelanggan: ${transaction.customer}`,
      "------------------------",
      ...transaction.items.map((item) => {
        const netRate = item.rate * (1 - (item.discount_percentage || 0) / 100);
        const lineTotal = item.line_total ?? Math.round(netRate * item.qty);
        return `${item.item_name} (${item.qty} x ${formatNumberID(item.rate)}) = ${formatIDR(lineTotal)}`;
      }),
      "------------------------",
      `TOTAL: *${formatIDR(transaction.grand_total)}*`,
      `Bayar (${paymentLabel}): ${formatIDR(transaction.paid_amount)}`,
      `Kembalian: ${formatIDR(transaction.change_amount)}`,
      "",
      store.receiptFooter,
    ];
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-surface-low flex flex-col overflow-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Struk Thermal 80mm"
    >
      {/* Top Preview Bar (Matches Struk80mm.html) */}
      <header className="sticky top-0 z-10 h-16 bg-surface-lowest border-b border-outline-variant px-6 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-surface-lowest border border-outline-variant text-on-surface hover:bg-surface-low text-xs font-semibold transition-colors duration-100 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{backLabel}</span>
          </button>
          <h2 className="text-lg font-bold text-on-surface">
            Pratinjau Struk Thermal {store.paperSize}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-primary hover:bg-primary-container text-on-primary text-sm font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak Struk</span>
        </button>
      </header>

      {/* Centered Realistic 80mm Thermal Receipt Paper */}
      <main className="flex-1 flex flex-col items-center justify-center gap-5 p-6 sm:p-8">
        <article
          id="receipt-printable"
          className={`${
            store.paperSize === "58mm" ? "w-[290px]" : "w-[340px]"
          } bg-surface-lowest border border-outline-variant rounded-sm shadow-lg px-6 py-7 font-mono text-on-surface flex flex-col gap-4`}
        >
          {/* Store Header */}
          <header className="text-center flex flex-col items-center gap-1 pb-3 border-b border-dashed border-outline">
            <h3 className="font-mono font-bold text-lg text-on-surface tracking-wide text-center">
              {store.storeName.toUpperCase()}
            </h3>
            <p className="font-mono text-xs text-on-surface text-center">{store.storeAddress}</p>
            <p className="font-mono text-xs text-on-surface-variant text-center">
              Telp: {store.storePhone}
            </p>
          </header>

          {/* Invoice Metadata */}
          <div className="flex flex-col gap-1 pb-3 border-b border-dashed border-outline text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">No. Faktur</span>
              <span className="text-on-surface font-medium truncate">{txCode}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Tanggal</span>
              <span className="text-on-surface tabular-nums">
                {formatDateTime(transaction.created_at)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Kasir</span>
              <span className="text-on-surface">{transaction.cashier_name}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Pelanggan</span>
              <span className="text-on-surface truncate">{transaction.customer}</span>
            </div>
            {transaction.sync_status === "OFFLINE_PENDING" && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-on-surface-variant">Status</span>
                <span className="text-warning font-semibold">Antrean Offline</span>
              </div>
            )}
          </div>

          {/* Item Lines */}
          <div className="flex flex-col gap-2.5 pb-3 border-b border-dashed border-outline">
            {transaction.items.map((item, idx) => {
              const netRate = item.rate * (1 - (item.discount_percentage || 0) / 100);
              const lineTotal = item.line_total ?? Math.round(netRate * item.qty);
              return (
                <div key={`${item.item_code}-${idx}`} className="flex flex-col gap-0.5">
                  <p className="font-mono text-[13px] font-medium text-on-surface">
                    {item.item_name}
                  </p>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="font-mono text-xs text-on-surface-variant">
                      {item.qty} x {formatNumberID(item.rate)}
                      {item.discount_percentage > 0 ? ` (-${item.discount_percentage}%)` : ""}
                    </span>
                    <span className="font-mono text-[13px] font-medium text-on-surface">
                      {formatNumberID(lineTotal)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Totals & Payment */}
          <div className="flex flex-col gap-1.5 pb-3 border-b border-dashed border-outline tabular-nums text-xs">
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">Subtotal</span>
              <span className="text-on-surface text-right">{formatIDR(grossSubtotal)}</span>
            </div>
            {totalDiscount > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">Diskon</span>
                <span className="text-on-surface text-right">-{formatIDR(totalDiscount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">
                {store.taxName} {taxRate}% (term.)
              </span>
              <span className="text-on-surface text-right">{formatIDR(taxIncluded)}</span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-outline-variant">
              <span className="font-bold text-base text-on-surface">TOTAL</span>
              <span className="font-bold text-xl text-on-surface text-right">
                {formatIDR(transaction.grand_total)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-on-surface-variant">Bayar ({paymentLabel})</span>
              <span className="text-on-surface text-right">
                {formatIDR(transaction.paid_amount)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">Kembalian</span>
              <span className="text-[13px] font-medium text-on-surface text-right">
                {formatIDR(transaction.change_amount)}
              </span>
            </div>
          </div>

          {/* Thank You + Barcode */}
          <footer className="text-center flex flex-col items-center gap-3 pt-1">
            <p className="font-mono text-xs text-on-surface">{store.receiptFooter}</p>
            <svg
              width="220"
              height="44"
              viewBox="0 0 220 44"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-label={`Barcode Transaksi ${txCode}`}
            >
              <rect x="4" y="2" width="3" height="38" fill="#181C1C" />
              <rect x="10" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="15" y="2" width="5" height="38" fill="#181C1C" />
              <rect x="24" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="29" y="2" width="4" height="38" fill="#181C1C" />
              <rect x="37" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="43" y="2" width="6" height="38" fill="#181C1C" />
              <rect x="53" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="58" y="2" width="3" height="38" fill="#181C1C" />
              <rect x="65" y="2" width="5" height="38" fill="#181C1C" />
              <rect x="74" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="80" y="2" width="4" height="38" fill="#181C1C" />
              <rect x="88" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="94" y="2" width="6" height="38" fill="#181C1C" />
              <rect x="104" y="2" width="3" height="38" fill="#181C1C" />
              <rect x="111" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="117" y="2" width="4" height="38" fill="#181C1C" />
              <rect x="125" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="131" y="2" width="5" height="38" fill="#181C1C" />
              <rect x="140" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="146" y="2" width="4" height="38" fill="#181C1C" />
              <rect x="154" y="2" width="6" height="38" fill="#181C1C" />
              <rect x="164" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="170" y="2" width="3" height="38" fill="#181C1C" />
              <rect x="177" y="2" width="5" height="38" fill="#181C1C" />
              <rect x="186" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="192" y="2" width="4" height="38" fill="#181C1C" />
              <rect x="200" y="2" width="2" height="38" fill="#181C1C" />
              <rect x="206" y="2" width="5" height="38" fill="#181C1C" />
              <rect x="214" y="2" width="2" height="38" fill="#181C1C" />
            </svg>
            <span className="font-mono text-xs text-on-surface-variant">*{txCode}*</span>
          </footer>
        </article>

        {/* Post-Receipt Actions */}
        <div className="w-[340px] flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-primary hover:bg-primary-container text-on-primary text-sm font-semibold shadow-sm transition-colors duration-100 cursor-pointer"
          >
            <ShoppingCart className="h-4 w-4" />
            <span>Transaksi Baru</span>
          </button>
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-surface-lowest border border-outline-variant text-on-surface hover:bg-surface-container text-sm font-semibold transition-colors duration-100 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            <span>Kirim via WhatsApp</span>
          </button>
        </div>
      </main>
    </div>
  );
}
