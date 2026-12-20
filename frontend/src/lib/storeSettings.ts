export interface StoreSettings {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  paperSize: "80mm" | "58mm";
  autoPrint: boolean;
  taxName: string;
  taxRate: number;
  posProfile: string;
  receiptFooter: string;
  paymentMethods: {
    tunai: boolean;
    qris: boolean;
    kartu: boolean;
  };
}

const STORAGE_KEY = "berkah_pos_store_settings_v1";

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: "Toko Berkah Retail",
  storeAddress: "Jl. Kemang Raya No. 88, Jakarta Selatan",
  storePhone: "(021) 719-4421",
  paperSize: "80mm",
  autoPrint: true,
  taxName: "PPN",
  taxRate: 11,
  posProfile: "Kasir Toko Berkah",
  receiptFooter: "Terima kasih telah berbelanja di Toko Berkah Retail",
  paymentMethods: {
    tunai: true,
    qris: true,
    kartu: true,
  },
};

export function getStoreSettings(): StoreSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STORE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StoreSettings>;
    return {
      ...DEFAULT_STORE_SETTINGS,
      ...parsed,
      paymentMethods: {
        ...DEFAULT_STORE_SETTINGS.paymentMethods,
        ...(parsed.paymentMethods ?? {}),
      },
    };
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

export function saveStoreSettings(settings: StoreSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  window.dispatchEvent(new CustomEvent("store-settings-updated", { detail: settings }));
}

const IMAGE_MATCHERS: Array<{ keywords: string[]; src: string }> = [
  { keywords: ["beras", "rice"], src: "/images/prod_beras.jpg" },
  { keywords: ["minyak", "bimoli", "cooking oil"], src: "/images/prod_minyak.jpg" },
  { keywords: ["kopi", "coffee"], src: "/images/prod_kopi.jpg" },
  { keywords: ["teh", "tea"], src: "/images/prod_teh.jpg" },
  { keywords: ["roti", "bread"], src: "/images/prod_roti.jpg" },
  { keywords: ["biskuit", "biscuit", "cokelat", "snack"], src: "/images/prod_biskuit.jpg" },
  { keywords: ["sabun", "soap", "mandi"], src: "/images/prod_sabun.jpg" },
  { keywords: ["deterjen", "detergent", "cuci"], src: "/images/prod_deterjen.jpg" },
  { keywords: ["indomie", "mie", "mi instan", "noodle"], src: "/images/prod_indomie.jpg" },
  { keywords: ["air mineral", "aqua", "mineral"], src: "/images/prod_air_mineral.jpg" },
  { keywords: ["telur", "egg"], src: "/images/prod_telur.jpg" },
  { keywords: ["gula", "sugar"], src: "/images/prod_gula.jpg" },
];

export function matchProductImage(itemName: string): string | null {
  const lower = itemName.toLowerCase();
  for (const entry of IMAGE_MATCHERS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.src;
    }
  }
  return null;
}

export function formatPaymentMethodLabel(method: string): string {
  const m = method.toLowerCase();
  if (m === "cash" || m === "tunai") return "Tunai";
  if (m === "qris") return "QRIS";
  if (m === "bank transfer" || m === "card" || m === "kartu" || m.includes("debit") || m.includes("kartu")) {
    return "Kartu Debit";
  }
  return method;
}
