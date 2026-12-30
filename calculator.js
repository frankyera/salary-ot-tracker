const CURRENCY_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const HOURS_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Parses a numeric input value into a finite, non-negative number.
 * Empty strings, NaN, Infinity, and negative values become 0.
 */
export function toNonNegativeNumber(value) {
  if (value === null || value === undefined || value === "") {
    return 0;
  }
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || num < 0) {
    return 0;
  }
  return num;
}

/**
 * Rounds a finite number to 2 decimal places without floating-point drift or -0.
 */
export function round2(value) {
  const num = Number.isFinite(value) ? value : 0;
  const sign = num < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(num) + Number.EPSILON) * 100)) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Formats a monetary value cleanly with 2 decimal places (e.g., "113,900.00").
 */
export function formatCurrency(value) {
  return CURRENCY_FORMATTER.format(round2(value));
}

/**
 * Formats OT hours cleanly up to 2 decimal places (e.g., "0", "0.5", "1.5", "12.25").
 */
export function formatHours(value) {
  return HOURS_FORMATTER.format(round2(value));
}

/**
 * Parses an HH.MM time notation value into total integer minutes (base-60).
 * - Digits before decimal = hours; two digits after decimal = minutes.
 * - Single-digit fractional parts are right-padded (e.g., "0.3" or 0.3 -> 30 mins).
 * - Minutes >= 60 normalize naturally (e.g., "1.62" -> 122 mins = 2:02).
 * - Blank, NaN, negative, or invalid values return 0.
 */
export function parseHhMmToMinutes(value) {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  const raw = String(value).trim().replace(":", ".");
  if (!raw || raw.startsWith("-")) {
    return 0;
  }

  const match = raw.match(/^(\d*)(?:\.(\d*))?$/);
  if (!match || (match[1] === "" && !match[2])) {
    return 0;
  }

  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  let minutes = 0;

  if (match[2] !== undefined && match[2] !== "") {
    const frac = match[2];
    if (frac.length === 1) {
      minutes = Number.parseInt(frac, 10) * 10;
    } else if (frac.length === 2) {
      minutes = Number.parseInt(frac, 10);
    } else {
      minutes = Math.round(Number.parseFloat(`0.${frac}`) * 100);
    }
  }

  const total = hours * 60 + minutes;
  if (!Number.isFinite(total) || total < 0) {
    return 0;
  }
  return total;
}

/**
 * Formats total minutes as "H:MM" / "HH:MM" (e.g., 0 -> "0:00", 122 -> "2:02").
 */
export function formatMinutesAsHhMm(totalMinutes) {
  const safeMinutes = Math.max(0, Math.round(toNonNegativeNumber(totalMinutes)));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Formats total minutes as normalized HH.MM input text (e.g., 0 -> "", 30 -> "0.30", 122 -> "2.02").
 */
export function formatMinutesAsHhMmInput(totalMinutes) {
  const safeMinutes = Math.max(0, Math.round(toNonNegativeNumber(totalMinutes)));
  if (safeMinutes === 0) return "";
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  return `${hours}.${String(minutes).padStart(2, "0")}`;
}

/**
 * Calculates full payroll cycle summary totals using base-60 HH.MM time entries.
 * OT pay is calculated from exact decimal hours: (totalMinutes / 60) * hourlyRate.
 */
export function calculateCycleSummary({
  entries = {},
  basicSalary = 0,
  allowance = 0,
  deductions = 0,
  normalOtRate = 0,
  doubleOtRate = 0,
} = {}) {
  const safeBasic = round2(toNonNegativeNumber(basicSalary));
  const safeAllowance = round2(toNonNegativeNumber(allowance));
  const safeDeductions = round2(toNonNegativeNumber(deductions));
  const safeNormalRate = round2(toNonNegativeNumber(normalOtRate));
  const safeDoubleRate = round2(toNonNegativeNumber(doubleOtRate));

  let totalNormalOtMinutes = 0;
  let totalDoubleOtMinutes = 0;
  let loggedDays = 0;

  for (const entry of Object.values(entries)) {
    if (!entry) continue;
    const normalMins = parseHhMmToMinutes(entry.normalOt);
    const doubleMins = parseHhMmToMinutes(entry.doubleOt);
    if (normalMins > 0 || doubleMins > 0) {
      loggedDays += 1;
    }
    totalNormalOtMinutes += normalMins;
    totalDoubleOtMinutes += doubleMins;
  }

  const normalOtAmount = round2((totalNormalOtMinutes / 60) * safeNormalRate);
  const doubleOtAmount = round2((totalDoubleOtMinutes / 60) * safeDoubleRate);
  const totalOtAmount = round2(normalOtAmount + doubleOtAmount);
  const predictedSalary = round2(safeBasic + safeAllowance + totalOtAmount - safeDeductions);

  return {
    basicSalary: safeBasic,
    allowance: safeAllowance,
    deductions: safeDeductions,
    normalOtRate: safeNormalRate,
    doubleOtRate: safeDoubleRate,
    totalNormalOtMinutes,
    totalDoubleOtMinutes,
    totalNormalOtDisplay: formatMinutesAsHhMm(totalNormalOtMinutes),
    totalDoubleOtDisplay: formatMinutesAsHhMm(totalDoubleOtMinutes),
    totalNormalOtHours: round2(totalNormalOtMinutes / 60),
    totalDoubleOtHours: round2(totalDoubleOtMinutes / 60),
    normalOtAmount,
    doubleOtAmount,
    totalOtAmount,
    predictedSalary,
    loggedDays,
  };
}

/**
 * Produces a compact, sanitized entries map for Firestore storage.
 * Drops days where both Normal OT and Double OT are 0 minutes.
 * Stores normalized HH.MM strings alongside exact integer minutes.
 */
export function sanitizeEntriesForStorage(entries = {}, validIsoDates = null) {
  const allowed = validIsoDates ? new Set(validIsoDates) : null;
  const cleaned = {};

  for (const [iso, entry] of Object.entries(entries)) {
    if (allowed && !allowed.has(iso)) continue;
    const normalOtMinutes = parseHhMmToMinutes(entry?.normalOt);
    const doubleOtMinutes = parseHhMmToMinutes(entry?.doubleOt);
    if (normalOtMinutes > 0 || doubleOtMinutes > 0) {
      cleaned[iso] = {
        normalOt: normalOtMinutes > 0 ? formatMinutesAsHhMmInput(normalOtMinutes) : "0.00",
        doubleOt: doubleOtMinutes > 0 ? formatMinutesAsHhMmInput(doubleOtMinutes) : "0.00",
        normalOtMinutes,
        doubleOtMinutes,
      };
    }
  }

  return cleaned;
}
