// Shared year extraction, filtering, and year-wise grouping helpers for Research Papers & Projects

/**
 * Extract the 4-digit upload/publication year from a record.
 * Falls back to currentYear when no valid date/year is available.
 */
export function extractRecordYear(record, fallbackYear = new Date().getFullYear()) {
  if (!record) return fallbackYear;

  const explicitYear = Number(record.projectYear || record.publicationYear || record.year);
  if (Number.isInteger(explicitYear) && explicitYear >= 1900 && explicitYear <= 2100) {
    return explicitYear;
  }

  const candidates = [
    record.publicationDate,
    record.projectDate,
    record.date,
    record.createdAt,
    record.created_at,
    record.updatedAt,
    record.updated_at,
  ];

  for (const val of candidates) {
    if (!val) continue;
    const str = String(val).trim();
    const prefixMatch = str.match(/^(\d{4})(?:[-/]|T|$)/);
    if (prefixMatch) {
      const parsed = Number(prefixMatch[1]);
      if (parsed >= 1900 && parsed <= 2100) return parsed;
    }
    const parsedDate = new Date(str);
    if (!Number.isNaN(parsedDate.getTime())) {
      const y = parsedDate.getFullYear();
      if (y >= 1900 && y <= 2100) return y;
    }
  }

  return fallbackYear;
}

/**
 * Extract timestamp for sorting newest-first within a year group.
 */
function extractSortTimestamp(record) {
  const raw =
    record?.publicationDate ||
    record?.projectDate ||
    record?.createdAt ||
    record?.created_at ||
    '';
  if (!raw) return 0;
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? 0 : ts;
}

/**
 * Return the past N calendar years descending, e.g. [2026, 2025, 2024].
 */
export function getRecentYearsWindow(count = 3, baseYear = new Date().getFullYear()) {
  const years = [];
  for (let i = 0; i < count; i += 1) {
    years.push(baseYear - i);
  }
  return years;
}

/**
 * Check whether a record matches the active year filter:
 * - mode === 'all': matches every year
 * - mode === 'past3': matches [currentYear, currentYear - 1, currentYear - 2]
 * - mode === 'year': matches exact 4-digit targetYear
 */
export function matchesYearFilter(record, { mode = 'all', targetYear = '', baseYear = new Date().getFullYear() } = {}) {
  const year = extractRecordYear(record, baseYear);
  if (mode === 'all') return true;
  if (mode === 'past3') {
    const recent = getRecentYearsWindow(3, baseYear);
    return recent.includes(year);
  }
  if (mode === 'year') {
    const parsed = Number(String(targetYear).trim());
    if (Number.isInteger(parsed) && parsed >= 1900 && parsed <= 2100) {
      return year === parsed;
    }
    return true;
  }
  return true;
}

/**
 * Compute item counts per year across a list of records.
 */
export function getYearCounts(records = [], baseYear = new Date().getFullYear()) {
  const counts = {};
  for (const r of records) {
    const y = extractRecordYear(r, baseYear);
    counts[y] = (counts[y] || 0) + 1;
  }
  return counts;
}

/**
 * Group records by year descending (newest year first), sorting entries within each year newest-first.
 */
export function groupRecordsByYear(records = [], baseYear = new Date().getFullYear()) {
  const map = new Map();
  for (const r of records) {
    const y = extractRecordYear(r, baseYear);
    if (!map.has(y)) map.set(y, []);
    map.get(y).push(r);
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({
      year,
      items: [...items].sort((a, b) => extractSortTimestamp(b) - extractSortTimestamp(a)),
    }));
}
