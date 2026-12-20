import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Nfc,
  QrCode,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatIDR, formatNumberID } from "../lib/format";
import { useStoreSettings } from "../lib/hooks";

export type PaymentTab = "tunai" | "qris" | "kartu";

interface PaymentModalProps {
  open: boolean;
  txId: string;
  cashierName: string;
  customer: string;
  itemKindsCount: number;
  totalQty: number;
  grandTotal: number;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (backendPaymentMethod: string, paidAmount: number) => void;
}

function buildQuickDenominations(total: number): number[] {
  if (total <= 0) return [50_000, 100_000, 200_000];
  const candidates = new Set<number>();
  const steps = [5_000, 10_000, 20_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];
  for (const step of steps) {
    const rounded = Math.ceil(total / step) * step;
    if (rounded > total) {
      candidates.add(rounded);
    }
  }
  const sorted = Array.from(candidates).sort((a, b) => a - b);
  const picked: number[] = [];
  for (const val of sorted) {
    if (picked.length === 0 || val >= picked[picked.length - 1] * 1.15) {
      picked.push(val);
    }
    if (picked.length >= 3) break;
  }
  if (picked.length < 3) {
    const base = Math.ceil(total / 50_000) * 50_000;
    for (const extra of [base + 50_000, base + 100_000, base + 250_000]) {
      if (!picked.includes(extra) && extra > total) picked.push(extra);
      if (picked.length >= 3) break;
    }
  }
  return picked.slice(0, 3).sort((a, b) => a - b);
}

export function PaymentModal({
  open,
  txId,
  cashierName,
  customer,
  itemKindsCount,
  totalQty,
  grandTotal,
  submitting,
  onClose,
  onConfirm,
}: PaymentModalProps) {
  const store = useStoreSettings();

  const availableTabs = useMemo<PaymentTab[]>(() => {
    const list: PaymentTab[] = [];
    if (store.paymentMethods.tunai) list.push("tunai");
    if (store.paymentMethods.qris) list.push("qris");
    if (store.paymentMethods.kartu) list.push("kartu");
    return list.length > 0 ? list : ["tunai", "qris", "kartu"];
  }, [store.paymentMethods]);

  const [activeTab, setActiveTab] = useState<PaymentTab>("tunai");
  const [cashAmount, setCashAmount] = useState<number>(0);

  const quickChips = useMemo(() => buildQuickDenominations(grandTotal), [grandTotal]);

  useEffect(() => {
    if (open) {
      setActiveTab(availableTabs[0]);
      setCashAmount(quickChips[0] ?? grandTotal);
    }
  }, [open, grandTotal, availableTabs, quickChips]);

  if (!open) return null;

  const changeAmount = cashAmount - grandTotal;
  const isCashValid = activeTab !== "tunai" || cashAmount >= grandTotal;

  const handleCashInputChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    setCashAmount(digits ? Number(digits) : 0);
  };

  const handleConfirm = () => {
    if (!isCashValid || submitting) return;
    const methodMap: Record<PaymentTab, string> = {
      tunai: "Cash",
      qris: "QRIS",
      kartu: "Bank Transfer",
    };
    const paid = activeTab === "tunai" ? cashAmount : grandTotal;
    onConfirm(methodMap[activeTab], paid);
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-on-surface/50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="w-full max-w-2xl rounded-lg bg-surface-lowest border border-outline-variant shadow-xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between gap-4">
          <div>
            <h2
              id="payment-modal-title"
              className="text-2xl font-bold text-on-surface tracking-[-0.2px]"
            >
              Pembayaran Transaksi
            </h2>
            <p className="font-mono text-[13px] text-on-surface-variant mt-0.5">
              {txId} · Kasir: {cashierName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal pembayaran"
            className="inline-flex items-center justify-center w-11 h-11 rounded-md bg-surface-low text-on-surface hover:bg-surface-container transition-colors duration-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 flex flex-col gap-5">
          {/* Total Tagihan Banner */}
          <div className="rounded-lg bg-primary-tint p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-on-primary-tint">
                Total Tagihan (termasuk {store.taxName} {store.taxRate}%)
              </p>
              <p className="text-sm text-on-surface-variant">
                {customer} · {itemKindsCount} jenis · {totalQty} item
              </p>
            </div>
            <p className="text-[36px] sm:text-[40px] leading-[44px] font-bold tracking-[-0.5px] text-primary tabular-nums">
              {formatIDR(grandTotal)}
            </p>
          </div>

          {/* Payment Method Tabs */}
          <div
            className="grid gap-2 p-1.5 rounded-lg bg-surface-low border border-outline-variant"
            style={{ gridTemplateColumns: `repeat(${availableTabs.length}, minmax(0, 1fr))` }}
            role="tablist"
          >
            {availableTabs.includes("tunai") && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "tunai"}
                onClick={() => setActiveTab("tunai")}
                className={`min-h-[44px] py-2.5 px-4 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors duration-100 cursor-pointer ${
                  activeTab === "tunai"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface hover:bg-surface-lowest"
                }`}
              >
                <Banknote className="h-4 w-4" />
                <span>Tunai</span>
              </button>
            )}
            {availableTabs.includes("qris") && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "qris"}
                onClick={() => setActiveTab("qris")}
                className={`min-h-[44px] py-2.5 px-4 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors duration-100 cursor-pointer ${
                  activeTab === "qris"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface hover:bg-surface-lowest"
                }`}
              >
                <QrCode className="h-4 w-4" />
                <span>QRIS</span>
              </button>
            )}
            {availableTabs.includes("kartu") && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "kartu"}
                onClick={() => setActiveTab("kartu")}
                className={`min-h-[44px] py-2.5 px-4 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors duration-100 cursor-pointer ${
                  activeTab === "kartu"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface hover:bg-surface-lowest"
                }`}
              >
                <CreditCard className="h-4 w-4" />
                <span>Kartu</span>
              </button>
            )}
          </div>

          {/* Panel: Tunai */}
          {activeTab === "tunai" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="cash-input" className="text-sm font-semibold text-on-surface">
                  Uang Diterima
                </label>
                <div className="relative">
                  <span className="text-xl font-bold text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2">
                    Rp
                  </span>
                  <input
                    id="cash-input"
                    type="text"
                    inputMode="numeric"
                    value={cashAmount > 0 ? formatNumberID(cashAmount) : ""}
                    onChange={(e) => handleCashInputChange(e.target.value)}
                    placeholder="0"
                    className="w-full pl-14 pr-4 py-3.5 rounded-lg bg-surface-lowest border border-outline-variant text-[30px] leading-[36px] font-bold text-on-surface tabular-nums focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              {/* Quick Denomination Chips */}
              <div className="flex flex-wrap items-center gap-2.5">
                {quickChips.map((amt) => {
                  const selected = cashAmount === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashAmount(amt)}
                      className={`min-h-[44px] px-4 py-2 rounded-full border text-sm font-semibold tabular-nums transition-colors duration-100 cursor-pointer ${
                        selected
                          ? "bg-primary-tint border-primary text-on-primary-tint"
                          : "bg-surface-low border-outline-variant text-on-surface hover:bg-primary-tint"
                      }`}
                    >
                      {formatIDR(amt)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setCashAmount(grandTotal)}
                  className={`min-h-[44px] px-4 py-2 rounded-full border text-sm font-semibold transition-colors duration-100 cursor-pointer ${
                    cashAmount === grandTotal
                      ? "bg-primary-tint border-primary text-on-primary-tint"
                      : "bg-surface-low border-outline-variant text-on-surface hover:bg-primary-tint"
                  }`}
                >
                  Uang Pas
                </button>
              </div>

              {/* Automatic Kembalian */}
              <div
                className={`rounded-lg p-4 flex items-center justify-between gap-4 ${
                  changeAmount >= 0
                    ? "bg-success-container text-on-success-container"
                    : "bg-warning-container text-on-warning-container"
                }`}
              >
                <span className="text-lg font-bold">
                  {changeAmount >= 0 ? "Kembalian" : "Uang Kurang"}
                </span>
                <span
                  className={`text-[32px] sm:text-[36px] leading-[40px] font-bold tabular-nums ${
                    changeAmount >= 0 ? "text-success" : "text-warning"
                  }`}
                >
                  {formatIDR(Math.abs(changeAmount))}
                </span>
              </div>
            </div>
          )}

          {/* Panel: QRIS */}
          {activeTab === "qris" && (
            <div className="flex flex-col items-center gap-4 py-2">
              <div className="p-4 rounded-lg bg-surface-lowest border border-outline-variant shadow-sm flex flex-col items-center gap-2.5">
                <svg
                  width="168"
                  height="168"
                  viewBox="0 0 168 168"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="Kode QRIS Pembayaran"
                >
                  <rect width="168" height="168" rx="8" fill="#FFFFFF" />
                  <rect x="14" y="14" width="42" height="42" rx="4" stroke="#181C1C" strokeWidth="6" />
                  <rect x="26" y="26" width="18" height="18" fill="#005454" />
                  <rect x="112" y="14" width="42" height="42" rx="4" stroke="#181C1C" strokeWidth="6" />
                  <rect x="124" y="26" width="18" height="18" fill="#005454" />
                  <rect x="14" y="112" width="42" height="42" rx="4" stroke="#181C1C" strokeWidth="6" />
                  <rect x="26" y="124" width="18" height="18" fill="#005454" />
                  <rect x="68" y="20" width="10" height="10" fill="#181C1C" />
                  <rect x="86" y="20" width="14" height="10" fill="#181C1C" />
                  <rect x="68" y="38" width="18" height="10" fill="#181C1C" />
                  <rect x="68" y="68" width="32" height="32" rx="4" fill="#005454" />
                  <rect x="20" y="72" width="14" height="14" fill="#181C1C" />
                  <rect x="42" y="72" width="14" height="14" fill="#181C1C" />
                  <rect x="112" y="72" width="14" height="14" fill="#181C1C" />
                  <rect x="134" y="72" width="14" height="14" fill="#181C1C" />
                  <rect x="72" y="114" width="14" height="14" fill="#181C1C" />
                  <rect x="94" y="114" width="14" height="14" fill="#181C1C" />
                  <rect x="116" y="114" width="32" height="14" fill="#181C1C" />
                  <rect x="72" y="136" width="24" height="14" fill="#181C1C" />
                  <rect x="116" y="136" width="16" height="14" fill="#181C1C" />
                </svg>
                <span className="font-mono text-xs text-on-surface-variant">
                  QRIS · {store.storeName} (NMID: ID1029384756)
                </span>
              </div>
              <p className="text-sm text-on-surface-variant text-center">
                Minta pelanggan memindai kode QRIS di atas dengan GoPay, OVO, DANA, atau m-Banking.
              </p>
            </div>
          )}

          {/* Panel: Kartu */}
          {activeTab === "kartu" && (
            <div className="flex flex-col gap-3 py-2">
              <div className="rounded-lg bg-surface-low p-4 border border-outline-variant flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-md bg-primary-tint text-primary flex items-center justify-center shrink-0">
                    <Nfc className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-on-surface">
                      Terminal EDC Terhubung
                    </p>
                    <p className="text-sm text-on-surface-variant">
                      Silakan tempel atau gesek kartu Debit / Kredit pada mesin EDC.
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container text-xs font-semibold shrink-0">
                  Siap
                </span>
              </div>
            </div>
          )}

          {/* Confirm Payment Button */}
          <button
            type="button"
            disabled={!isCashValid || submitting}
            onClick={handleConfirm}
            className="w-full min-h-[56px] inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-md bg-primary hover:bg-primary-container disabled:bg-surface-high disabled:text-on-surface-variant text-on-primary shadow-md transition-colors duration-100 cursor-pointer"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span className="text-lg font-bold">
              {submitting ? "Memproses & Mengirim ke ERPNext..." : "Konfirmasi Pembayaran"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
