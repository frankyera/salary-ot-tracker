export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Returns the number of days in the given month (1-indexed: 1 = Jan, 12 = Dec).
 * Correctly handles 28, 29 (leap years), 30, and 31-day months.
 */
export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Returns { year, month } (1-indexed month) for the previous calendar month.
 */
export function getPreviousMonth(year, month) {
  if (month === 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

/**
 * Returns { year, month } (1-indexed month) for the next calendar month.
 */
export function getNextMonth(year, month) {
  if (month === 12) {
    return { year: year + 1, month: 1 };
  }
  return { year, month: month + 1 };
}

/**
 * Formats a cycle ID as "YYYY-MM" (e.g., "2027-01" for January 2027).
 */
export function getCycleId(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Formats explicit integer date parts as ISO "YYYY-MM-DD".
 */
function formatIso(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Returns today's date in the user's local timezone as "YYYY-MM-DD".
 */
export function getLocalTodayIso(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;
  const day = referenceDate.getDate();
  return formatIso(year, month, day);
}

/**
 * Derives the default active 16th-to-15th payroll cycle for a given date.
 * If day >= 16, today belongs to next month's payroll cycle (e.g. Dec 30, 2026 -> Jan 2027).
 */
export function getDefaultCycle(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;
  const day = referenceDate.getDate();
  if (day >= 16) {
    return getNextMonth(year, month);
  }
  return { year, month };
}

/**
 * Builds a single date entry using UTC weekday math to prevent timezone shifts.
 */
function buildDateEntry(year, month, day, todayIso, isPreviousMonth) {
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const weekdayIndex = utcDate.getUTCDay();
  const iso = formatIso(year, month, day);
  const shortMonth = SHORT_MONTH_NAMES[month - 1];

  return {
    iso,
    year,
    month,
    day,
    label: `${shortMonth} ${day}, ${year}`,
    shortLabel: `${shortMonth} ${String(day).padStart(2, "0")}`,
    weekday: SHORT_WEEKDAYS[weekdayIndex],
    isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
    isToday: iso === todayIso,
    isPreviousMonth,
  };
}

/**
 * Generates ordered dates for the 16th-to-15th payroll cycle.
 * Example: January 2027 -> Dec 16, 2026..Dec 31, 2026, then Jan 1, 2027..Jan 15, 2027.
 */
export function getCycleDates(year, month, referenceDate = new Date()) {
  const prev = getPreviousMonth(year, month);
  const prevMonthDays = getDaysInMonth(prev.year, prev.month);
  const todayIso = getLocalTodayIso(referenceDate);
  const dates = [];

  for (let day = 16; day <= prevMonthDays; day += 1) {
    dates.push(buildDateEntry(prev.year, prev.month, day, todayIso, true));
  }

  for (let day = 1; day <= 15; day += 1) {
    dates.push(buildDateEntry(year, month, day, todayIso, false));
  }

  return dates;
}

/**
 * Formats the cycle's display range, e.g., "Dec 16, 2026 – Jan 15, 2027".
 */
export function formatCycleRange(year, month) {
  const prev = getPreviousMonth(year, month);
  const startLabel = `${SHORT_MONTH_NAMES[prev.month - 1]} 16, ${prev.year}`;
  const endLabel = `${SHORT_MONTH_NAMES[month - 1]} 15, ${year}`;
  return `${startLabel} – ${endLabel}`;
}

/**
 * Formats the cycle title, e.g., "January 2027".
 */
export function formatCycleTitle(year, month) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}
