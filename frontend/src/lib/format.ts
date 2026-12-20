export function formatIDR(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${rounded < 0 ? "-" : ""}Rp${abs}`;
}

export function formatIDRCompact(amount: number): string {
  if (amount >= 1_000_000) {
    const val = (amount / 1_000_000).toFixed(amount % 1_000_000 === 0 ? 0 : 1).replace(".", ",");
    return `Rp${val} jt`;
  }
  if (amount >= 1_000) {
    const val = Math.round(amount / 1_000);
    return `Rp${val} rb`;
  }
  return formatIDR(amount);
}

export function formatNumberID(amount: number): string {
  return Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatTimeOnly(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatHeaderClock(date: Date): string {
  try {
    const dayPart = new Intl.DateTimeFormat("id-ID", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
    const timePart = new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
    return `${dayPart} · ${timePart}`;
  } catch {
    return date.toLocaleString("id-ID");
  }
}

export function generateTxId(): string {
  const now = new Date();
  const yr = now.getFullYear();
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `POS-${yr}-${suffix}`;
}
