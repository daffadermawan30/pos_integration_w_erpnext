export function formatIDR(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function generateTxId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `POS-${crypto.randomUUID()}`;
  }
  return `POS-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
