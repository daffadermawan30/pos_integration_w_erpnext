import { Printer, X } from "lucide-react";
import { formatDateTime, formatIDR } from "../lib/format";
import type { SyncTransaction } from "../lib/types";

interface ReceiptModalProps {
  transaction: SyncTransaction | null;
  onClose: () => void;
}

export function ReceiptModal({ transaction, onClose }: ReceiptModalProps) {
  if (!transaction) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <h3 className="font-semibold text-sm">Struk Transaksi POS</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div id="receipt-printable" className="p-5 font-mono text-xs space-y-3 bg-white">
          <div className="text-center border-b border-dashed border-slate-300 pb-3">
            <p className="font-bold text-sm">PT DAFFA DIGITAL NUSANTARA</p>
            <p className="text-slate-500">POS Terintegrasi ERPNext</p>
            <p className="text-slate-500 mt-1">{formatDateTime(transaction.created_at)}</p>
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">No. Struk Lokal</span>
              <span className="font-medium">{transaction.client_tx_id.slice(0, 18)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">ERPNext Invoice</span>
              <span className="font-medium">
                {transaction.erpnext_invoice_name ?? "Menunggu Sync Offline"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kasir</span>
              <span>{transaction.cashier_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Pelanggan</span>
              <span>{transaction.customer}</span>
            </div>
          </div>

          <div className="border-t border-b border-dashed border-slate-300 py-2 space-y-1.5">
            {transaction.items.map((item, i) => {
              const netRate = item.rate * (1 - (item.discount_percentage || 0) / 100);
              const lineTotal = item.line_total ?? netRate * item.qty;
              return (
                <div key={`${item.item_code}-${i}`}>
                  <p className="font-semibold">{item.item_name}</p>
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {item.qty} x {formatIDR(item.rate)}
                      {item.discount_percentage > 0 ? ` (-${item.discount_percentage}%)` : ""}
                    </span>
                    <span>{formatIDR(lineTotal)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL</span>
              <span>{formatIDR(transaction.grand_total)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Bayar ({transaction.payment_method})</span>
              <span>{formatIDR(transaction.paid_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kembalian</span>
              <span>{formatIDR(transaction.change_amount)}</span>
            </div>
          </div>

          <p className="text-center text-slate-500 pt-2 border-t border-dashed border-slate-300">
            Terima kasih telah berbelanja!
          </p>
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Struk
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium hover:bg-white cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
