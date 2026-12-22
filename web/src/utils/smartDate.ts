import * as chrono from "chrono-node";

export interface DateSpan {
  start: Date;
  end: Date;
}

export interface SmartDateOptions {
  preferFuture?: boolean;
  today?: Date;
}

const MONTHS: Record<string, number> = {
  jan: 0, januar: 0, january: 0, jänner: 0,
  feb: 1, februar: 1, february: 1,
  mar: 2, mär: 2, märz: 2, maerz: 2, march: 2,
  apr: 3, april: 3,
  mai: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oct: 9, oktober: 9, october: 9,
  nov: 10, november: 10,
  dez: 11, dec: 11, dezember: 11, december: 11,
};

const WEEKDAYS: Record<string, number> = {
  so: 0, sonntag: 0, sun: 0, sunday: 0,
  mo: 1, montag: 1, mon: 1, monday: 1,
  di: 2, dienstag: 2, tue: 2, tues: 2, tuesday: 2,
  mi: 3, mittwoch: 3, wed: 3, wednesday: 3,
  do: 4, donnerstag: 4, thu: 4, thurs: 4, thursday: 4,
  fr: 5, freitag: 5, fri: 5, friday: 5,
  sa: 6, samstag: 6, sat: 6, saturday: 6,
};

const LAST_WORDS = "(?:letzte[nmrs]?|vergangene[nmrs]?|vorige[nmrs]?|last|past|the last|the past|previous)";
const THIS_WORDS = "(?:diese[nmrs]?|this|current|aktuelle[nmrs]?)";
const NEXT_WORDS = "(?:nächste[nmrs]?|naechste[nmrs]?|kommende[nmrs]?|next|coming)";

type Unit = "day" | "week" | "month" | "quarter" | "year";

function unitOf(word: string): Unit | null {
  if (/^(d|t|tag|tage|tagen|day|days)$/.test(word)) return "day";
  if (/^(w|wo|woche|wochen|week|weeks|wk|wks)$/.test(word)) return "week";
  if (/^(m|mo|mon|monat|monate|monaten|monats|month|months)$/.test(word)) return "month";
  if (/^(q|quartal|quartale|quartalen|quarter|quarters)$/.test(word)) return "quarter";
  if (/^(j|y|jahr|jahre|jahren|jahres|year|years|yr|yrs)$/.test(word)) return "year";

  return null;
}

function day(y: number, m: number, d: number): Date {
  return new Date(y, m, d);
}

function startOfDay(date: Date): Date {
  return day(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, n: number): Date {
  return day(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

function addMonths(date: Date, n: number): Date {
  const target = day(date.getFullYear(), date.getMonth() + n, 1);
  const lastDay = day(target.getFullYear(), target.getMonth() + 1, 0).getDate();

  return day(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), lastDay));
}

function startOfWeek(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

function shift(date: Date, unit: Unit, n: number): Date {
  if (unit === "day") return addDays(date, n);
  if (unit === "week") return addDays(date, n * 7);
  if (unit === "month") return addMonths(date, n);
  if (unit === "quarter") return addMonths(date, n * 3);

  return addMonths(date, n * 12);
}

function periodOf(date: Date, unit: Unit): DateSpan {
  if (unit === "day") return { start: date, end: date };

  if (unit === "week") {
    const start = startOfWeek(date);

    return { start, end: addDays(start, 6) };
  }

  if (unit === "month") {
    return { start: day(date.getFullYear(), date.getMonth(), 1), end: day(date.getFullYear(), date.getMonth() + 1, 0) };
  }

  if (unit === "quarter") {
    const q = Math.floor(date.getMonth() / 3) * 3;

    return { start: day(date.getFullYear(), q, 1), end: day(date.getFullYear(), q + 3, 0) };
  }

  return { start: day(date.getFullYear(), 0, 1), end: day(date.getFullYear(), 11, 31) };
}

function single(date: Date): DateSpan {
  return { start: date, end: date };
}

function fullYear(raw: string): number {
  const n = Number(raw);

  return raw.length <= 2 ? 2000 + n : n;
}

function validDay(y: number, m: number, d: number): Date | null {
  const date = day(y, m, d);

  if (date.getFullYear() !== y || date.getMonth() !== m || date.getDate() !== d) return null;

  return date;
}

function pickYear(m: number, d: number, today: Date, preferFuture: boolean): Date | null {
  const thisYear = validDay(today.getFullYear(), m, d);

  if (!thisYear) return null;

  if (preferFuture && thisYear < today) return validDay(today.getFullYear() + 1, m, d);

  if (!preferFuture && thisYear > today) return validDay(today.getFullYear() - 1, m, d);

  return thisYear;
}

function monthIndex(word: string): number | null {
  const key = word.replace(/\.$/, "");

  return key in MONTHS ? MONTHS[key] : null;
}

function parseNumericDate(text: string, today: Date, preferFuture: boolean): Date | null {
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);

  if (m) return validDay(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

  m = text.match(/^(\d{1,2})\.(\d{1,2})\.?(\d{2}|\d{4})?$/);

  if (m) {
    return m[3]
      ? validDay(fullYear(m[3]), Number(m[2]) - 1, Number(m[1]))
      : pickYear(Number(m[2]) - 1, Number(m[1]), today, preferFuture);
  }

  m = text.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);

  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const [month, dayOfMonth] = a > 12 ? [b, a] : [a, b];

    return m[3]
      ? validDay(fullYear(m[3]), month - 1, dayOfMonth)
      : pickYear(month - 1, dayOfMonth, today, preferFuture);
  }

  return null;
}

function parseMonthDate(text: string, today: Date, preferFuture: boolean): Date | null {
  let m = text.match(/^(\d{1,2})\.?\s*([a-zäöü]+\.?)\s*(\d{4})?$/);

  if (m) {
    const month = monthIndex(m[2]);

    if (month === null) return null;

    return m[3] ? validDay(Number(m[3]), month, Number(m[1])) : pickYear(month, Number(m[1]), today, preferFuture);
  }

  m = text.match(/^([a-zäöü]+\.?)\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?$/);

  if (m) {
    const month = monthIndex(m[1]);

    if (month === null) return null;

    return m[3] ? validDay(Number(m[3]), month, Number(m[2])) : pickYear(month, Number(m[2]), today, preferFuture);
  }

  return null;
}

function parseWeekday(text: string, today: Date, preferFuture: boolean): Date | null {
  const m = text.match(new RegExp(`^(?:(${LAST_WORDS}|${NEXT_WORDS}|${THIS_WORDS})\\s+)?(?:am\\s+|on\\s+)?([a-z]+)$`));

  if (!m || !(m[2] in WEEKDAYS)) return null;

  const target = WEEKDAYS[m[2]];
  const modifier = m[1] ?? "";
  const back = (today.getDay() - target + 7) % 7;
  const forward = (target - today.getDay() + 7) % 7;

  if (new RegExp(`^${LAST_WORDS}$`).test(modifier)) return addDays(today, -(back === 0 ? 7 : back));

  if (new RegExp(`^${NEXT_WORDS}$`).test(modifier)) return addDays(today, forward === 0 ? 7 : forward);

  if (new RegExp(`^${THIS_WORDS}$`).test(modifier)) return addDays(startOfWeek(today), (target + 6) % 7);

  return preferFuture ? addDays(today, forward) : addDays(today, -back);
}

function parseRelativePeriod(text: string, today: Date): DateSpan | null {
  let m = text.match(new RegExp(`^(?:${LAST_WORDS}\\s+)?(\\d+)\\s*([a-z]+)$`));

  if (m) {
    const unit = unitOf(m[2]);
    const n = Number(m[1]);

    if (!unit || n <= 0) return null;

    return { start: addDays(shift(today, unit, -n), 1), end: today };
  }

  m = text.match(new RegExp(`^${LAST_WORDS}\\s+([a-z]+)$`));

  if (m) {
    const unit = unitOf(m[1]);

    if (!unit) return null;

    if (unit === "day") return single(addDays(today, -1));

    return periodOf(shift(today, unit, -1), unit);
  }

  m = text.match(new RegExp(`^${THIS_WORDS}\\s+([a-z]+)$`));

  if (m) {
    const unit = unitOf(m[1]);

    if (!unit) return null;

    return { start: periodOf(today, unit).start, end: today };
  }

  m = text.match(new RegExp(`^${NEXT_WORDS}\\s+(?:(\\d+)\\s*)?([a-z]+)$`));

  if (m) {
    const unit = unitOf(m[2]);

    if (!unit) return null;

    if (m[1]) return { start: today, end: addDays(shift(today, unit, Number(m[1])), -1) };

    return periodOf(shift(today, unit, 1), unit);
  }

  if (/^(mtd|month to date)$/.test(text)) return { start: periodOf(today, "month").start, end: today };

  if (/^(ytd|year to date)$/.test(text)) return { start: periodOf(today, "year").start, end: today };

  if (/^(qtd|quarter to date)$/.test(text)) return { start: periodOf(today, "quarter").start, end: today };

  if (/^(wtd|week to date)$/.test(text)) return { start: periodOf(today, "week").start, end: today };

  return null;
}

function parseAgo(text: string, today: Date): Date | null {
  let m = text.match(/^vor\s+(\d+|einem|einer|einen|ein)\s+([a-z]+)$/);

  if (!m) m = text.match(/^(\d+|a|an|one)\s+([a-z]+)\s+ago$/);

  if (!m) return null;

  const unit = unitOf(m[2]);
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;

  return unit ? shift(today, unit, -n) : null;
}

function parseNamedPeriod(text: string, today: Date, preferFuture: boolean): DateSpan | null {
  let m = text.match(/^q([1-4])\s*(\d{4})?$/) ?? text.match(/^(\d{4})\s*q([1-4])$/);

  if (m) {
    const [q, y] = /^q/.test(text) ? [Number(m[1]), m[2] ? Number(m[2]) : null] : [Number(m[2]), Number(m[1])];
    let year = y ?? today.getFullYear();

    if (y === null && !preferFuture && day(year, (q - 1) * 3, 1) > today) year -= 1;

    return periodOf(day(year, (q - 1) * 3, 1), "quarter");
  }

  m = text.match(/^(\d{4})$/);

  if (m) return periodOf(day(Number(m[1]), 0, 1), "year");

  m = text.match(/^([a-zäöü]+\.?)\s*(\d{4})?$/);

  if (m) {
    const month = monthIndex(m[1]);

    if (month === null) return null;

    let year = m[2] ? Number(m[2]) : today.getFullYear();

    if (!m[2] && !preferFuture && day(year, month, 1) > today) year -= 1;

    if (!m[2] && preferFuture && day(year, month + 1, 0) < today) year += 1;

    return periodOf(day(year, month, 1), "month");
  }

  m = text.match(/^(\d{1,2})[./](\d{4})$/);

  if (m) return periodOf(day(Number(m[2]), Number(m[1]) - 1, 1), "month");

  return null;
}

function parseKeyword(text: string, today: Date): Date | null {
  if (/^(heute|today|jetzt|now|tdy)$/.test(text)) return today;
  if (/^(gestern|yesterday|yday)$/.test(text)) return addDays(today, -1);
  if (/^(vorgestern|day before yesterday)$/.test(text)) return addDays(today, -2);
  if (/^(morgen|tomorrow)$/.test(text)) return addDays(today, 1);
  if (/^(übermorgen|uebermorgen|day after tomorrow)$/.test(text)) return addDays(today, 2);

  return null;
}

function parseWithChrono(text: string, today: Date, preferFuture: boolean): DateSpan | null {
  for (const parser of [chrono.de, chrono.en]) {
    const results = parser.parse(text, today, { forwardDate: preferFuture });
    const [first] = results;

    if (first && first.text.length >= text.length - 2) {
      const start = startOfDay(first.start.date());

      return { start, end: first.end ? startOfDay(first.end.date()) : start };
    }
  }

  return null;
}

function cleanup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[,;]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(von|vom|ab dem|ab|from|between|zwischen|seit dem|seit|since|starting|am|on|der|den|dem|die|the)\s+/, "")
    .trim();
}

function parseSpan(raw: string, today: Date, preferFuture: boolean): DateSpan | null {
  const text = cleanup(raw);

  if (!text) return null;

  const keyword = parseKeyword(text, today);

  if (keyword) return single(keyword);

  const numeric = parseNumericDate(text, today, preferFuture);

  if (numeric) return single(numeric);

  const relative = parseRelativePeriod(text, today);

  if (relative) return relative;

  const ago = parseAgo(text, today);

  if (ago) return single(ago);

  const weekday = parseWeekday(text, today, preferFuture);

  if (weekday) return single(weekday);

  const monthDate = parseMonthDate(text, today, preferFuture);

  if (monthDate) return single(monthDate);

  const named = parseNamedPeriod(text, today, preferFuture);

  if (named) return named;

  return parseWithChrono(text, today, preferFuture);
}

const RANGE_SEPARATORS = [
  /\s+(?:bis zum|bis|to|until|till|thru|through|und|and)\s+/,
  /\s*(?:–|—)\s*/,
  /\s+-\s+/,
  /(?<=\.)-(?=\d)/,
  /(?<=[a-zäöü.])-(?=[a-zäöü0-9])/,
];

function splitRange(text: string): [string, string] | null {
  for (const separator of RANGE_SEPARATORS) {
    const parts = text.split(separator);

    if (parts.length === 2 && parts[0].trim() && parts[1].trim()) return [parts[0], parts[1]];
  }

  return null;
}

function parseEndSide(right: string, left: DateSpan, today: Date): DateSpan | null {
  const text = cleanup(right);

  if (text in WEEKDAYS) return single(addDays(left.start, (WEEKDAYS[text] - left.start.getDay() + 7) % 7));

  const m = text.match(/^(\d{1,2})\.?$/);

  if (m) return single(validDay(left.start.getFullYear(), left.start.getMonth(), Number(m[1])) ?? left.start);

  const withLeftYear = text.match(/^(\d{1,2})\.(\d{1,2})\.?$/);

  if (withLeftYear) {
    const date = validDay(left.start.getFullYear(), Number(withLeftYear[2]) - 1, Number(withLeftYear[1]));

    if (date && date >= left.start) return single(date);
  }

  return parseSpan(text, today, false);
}

export function parseSmartDateRange(input: string, options: SmartDateOptions = {}): DateSpan | null {
  const today = startOfDay(options.today ?? new Date());
  const preferFuture = options.preferFuture ?? false;
  const text = input.trim().toLowerCase();

  if (!text) return null;

  const sinceMatch = text.match(/^(?:seit|since|ab|from|starting)\s+(.+)$/);

  if (sinceMatch && !splitRange(sinceMatch[1])) {
    const since = parseSpan(sinceMatch[1], today, preferFuture);

    if (since) return { start: since.start, end: today };
  }

  const untilMatch = text.match(/^(?:bis|until|till|up to)\s+(.+)$/);

  if (untilMatch) {
    const until = parseSpan(untilMatch[1], today, preferFuture);

    if (until) return { start: until.end < today ? until.end : today, end: until.end };
  }

  const parts = splitRange(text);

  if (parts) {
    const bareDay = cleanup(parts[0]).match(/^(\d{1,2})\.?$/);

    if (bareDay) {
      const right = parseSpan(parts[1], today, preferFuture);
      const start = right ? validDay(right.start.getFullYear(), right.start.getMonth(), Number(bareDay[1])) : null;

      if (right && start && start <= right.end) return { start, end: right.end };
    }

    const left = parseSpan(parts[0], today, preferFuture);
    const right = left ? parseEndSide(parts[1], left, today) : null;

    if (left && right) {
      const start = left.start <= right.end ? left.start : right.start;
      const end = left.start <= right.end ? right.end : left.end;

      return { start, end };
    }
  }

  return parseSpan(text, today, preferFuture);
}

export function parseSmartDate(input: string, options: SmartDateOptions = {}): Date | null {
  const today = startOfDay(options.today ?? new Date());
  const span = parseSpan(input, today, options.preferFuture ?? false);

  return span ? span.start : null;
}

export function toIsoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");

  return `${y}-${m}-${d}`;
}

export function fromIsoDay(iso: string): Date | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!m) return null;

  return validDay(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatDay(date: Date, withYear = true): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function formatSpan(start: Date, end: Date): string {
  if (start.getTime() === end.getTime()) return formatDay(start);

  const sameYear = start.getFullYear() === end.getFullYear();

  return `${formatDay(start, !sameYear)} – ${formatDay(end)}`;
}
