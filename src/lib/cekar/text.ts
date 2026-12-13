// Primerjava brez velikih črk in šumnikov ("cesen" najde "Česen").
export function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

export const MAX_QUANTITY = 999;

// Količina, vpisana v ime: "2 mleko", "2x mleko", "mleko x2", "mleko 2x".
// Brez količine vrne fallback (vrednost števca ob polju).
export function parseQuantity(text: string, fallback = 1) {
  const t = text.trim();
  const pre = t.match(/^(\d{1,3})\s*[x×]?\s+(.+)$/i);
  const post = t.match(/^(.+?)\s+(?:[x×](\d{1,3})|(\d{1,3})[x×])$/i);
  let name: string, qty: string;
  if (pre) [name, qty] = [pre[2], pre[1]];
  else if (post) [name, qty] = [post[1], post[2] ?? post[3]];
  else return { name: t, quantity: fallback };
  const quantity = Math.min(MAX_QUANTITY, Number(qty));
  return quantity >= 1 ? { name: name.trim(), quantity } : { name: t, quantity: fallback };
}

// "1 izdelek", "2 izdelka", "3 izdelki", "5 izdelkov" (slovenska dvojina/množina).
export function itemsLabel(n: number) {
  const r = n % 100;
  const word = r === 1 ? "izdelek" : r === 2 ? "izdelka" : r === 3 || r === 4 ? "izdelki" : "izdelkov";
  return `${n} ${word}`;
}

// "23,45", "23.45 €", "1.234,50" → število; prazno → null; nesmisel → NaN.
export function parseAmount(text: string) {
  let s = text.replace(/[€\s]/g, "");
  if (s === "") return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d{0,2})?$/.test(s) ? Number(s) : NaN;
}

const EUR = new Intl.NumberFormat("sl-SI", { style: "currency", currency: "EUR" });
export const formatEur = (n: number) => EUR.format(n);

// Dan obiska trgovine v glavi ("tor 25. 11."), po ljubljanskem času.
const VISIT_DAY = new Intl.DateTimeFormat("sl-SI", {
  weekday: "short",
  day: "numeric",
  month: "numeric",
  timeZone: "Europe/Ljubljana",
});
// "pet., 27. 11." → "pet 27. 11."
export const visitDayLabel = (iso: string) =>
  VISIT_DAY.format(new Date(iso)).replace(/\.?,\s*/, " ");

// Datum brez dneva v tednu ("13. 12."), po ljubljanskem času.
const SHORT_DATE = new Intl.DateTimeFormat("sl-SI", {
  day: "numeric",
  month: "numeric",
  timeZone: "Europe/Ljubljana",
});
export const shortDateLabel = (iso: string) => SHORT_DATE.format(new Date(iso));

// Dan in ura ("ned 13. 12. 2026 ob 18:30"), po ljubljanskem času.
const DATE_PARTS = new Intl.DateTimeFormat("sl-SI", {
  weekday: "short",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "Europe/Ljubljana",
});
const TIME = new Intl.DateTimeFormat("sl-SI", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Ljubljana",
});
export const timeLabel = (iso: string) => TIME.format(new Date(iso));
export const dateTimeLabel = (iso: string) => {
  const d = new Date(iso);
  return `${DATE_PARTS.format(d).replace(/\.?,\s*/, " ")} ob ${TIME.format(d)}`;
};
