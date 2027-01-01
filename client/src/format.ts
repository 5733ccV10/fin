const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const amounts = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const numbers = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 6 });
const dates = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatMoney(paise: number): string {
  return rupees.format(paise / 100);
}

export function formatAmount(paise: number): string {
  return (paise < 0 ? "−" : "") + amounts.format(Math.abs(paise) / 100);
}

export function formatSignedAmount(paise: number): string {
  return (paise > 0 ? "+" : "") + formatAmount(paise);
}

export function formatNumber(value: string | number): string {
  return numbers.format(Number(value));
}

export function formatDate(date: string): string {
  return dates.format(new Date(`${date}T00:00:00Z`));
}

export function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function dateToText(date: string): string {
  return date.split("-").reverse().join("/");
}

export function readDate(text: string, reference = today()): string {
  const match = /^(\d{1,2})(?:[/.\-\s](\d{1,2})(?:[/.\-\s](\d{4}|\d{2}))?)?$/.exec(text.trim());
  if (!match) return "";
  const [thisYear = "", thisMonth = ""] = reference.split("-");
  const day = (match[1] ?? "").padStart(2, "0");
  const month = (match[2] ?? thisMonth).padStart(2, "0");
  const year = (match[3] ?? thisYear).padStart(4, "20");
  const date = `${year}-${month}-${day}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  const exists = !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
  return exists ? date : "";
}

export function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

export function moneyToText(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const size = Math.abs(paise);
  const rest = String(size % 100).padStart(2, "0");
  return `${sign}${Math.floor(size / 100)}.${rest}`;
}

export function parseMoney(text: string, label: string): number {
  const match = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(strip(text));
  if (!match) {
    throw new Error(`${label} must be an amount like 1234.50.`);
  }
  const paise = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return match[1] && paise !== 0 ? -paise : paise;
}

export function parseOptionalMoney(text: string, label: string): number {
  return text.trim() === "" ? 0 : parseMoney(text, label);
}

export function parseDecimal(text: string, label: string): string {
  const value = strip(text);
  if (!/^\d{1,12}(\.\d+)?$/.test(value)) {
    throw new Error(`${label} must be a number like 12.5.`);
  }
  return value;
}

export function parseWhole(text: string, label: string): number {
  const value = strip(text);
  if (!/^\d{1,9}$/.test(value)) {
    throw new Error(`${label} must be a whole number.`);
  }
  return Number(value);
}

function strip(text: string): string {
  return text.replace(/[₹,\s]/g, "");
}
