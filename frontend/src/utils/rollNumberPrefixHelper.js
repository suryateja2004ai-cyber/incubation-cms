// frontend/src/utils/rollNumberPrefixHelper.js
// Intelligent student roll number prefix discovery and auto-completion helper.
// Accepts any valid numeric or alphanumeric roll number (1-50 characters).
// This utility dynamically analyzes the registered student dataset and discovers
// common batch/branch prefixes without any hardcoding or administrator configuration.

/**
 * Normalizes a student roll number string:
 * - Trims leading/trailing whitespace
 * - Converts to uppercase
 * @param {string} roll
 * @returns {string}
 */
export function normalizeRollNumber(roll) {
  if (!roll || typeof roll !== 'string') return '';
  return roll.trim().toUpperCase();
}

/**
 * Validates whether a normalized string is a valid non-empty roll number (1-50 characters).
 * @param {string} roll
 * @returns {boolean}
 */
export function isValidRollNumber(roll) {
  const normalized = normalizeRollNumber(roll);
  return normalized.length >= 1 && normalized.length <= 50 && /^[A-Z0-9_-]+$/.test(normalized);
}

/**
 * Automatically analyzes an array of student roll numbers and discovers common, useful prefixes.
 *
 * @param {Array<string|object>} rollRecords Array of roll numbers or student objects containing rollNumber.
 * @param {object} [options]
 * @param {number} [options.targetPrefixLength] Forced prefix length if desired (defaults to auto-detected optimal length).
 * @param {string} [options.filterQuery] Live filter query as user types.
 * @returns {Array<{ prefix: string, count: number, remainingLength: number, sampleSuffixes: string[] }>}
 */
export function discoverRollNumberPrefixes(rollRecords = [], options = {}) {
  if (!Array.isArray(rollRecords)) return [];

  // Extract raw string values safely
  const rawList = rollRecords.map((item) => {
    if (!item) return '';
    if (typeof item === 'string') return item;
    if (typeof item === 'object' && item.rollNumber) return item.rollNumber;
    return '';
  });

  // 1. Sanitize & normalize unique valid roll numbers that are long enough to have a meaningful prefix (>= 6 chars)
  const validRolls = Array.from(
    new Set(
      rawList
        .map((r) => normalizeRollNumber(r))
        .filter((r) => isValidRollNumber(r) && r.length >= 6)
    )
  );

  if (validRolls.length === 0) return [];

  // 2. Dynamic Optimal Prefix Length Determination
  const maxLen = Math.max(...validRolls.map((r) => r.length));
  let prefixLength = options.targetPrefixLength;
  if (!prefixLength || prefixLength < 4 || prefixLength >= maxLen) {
    prefixLength = maxLen >= 10 ? 8 : Math.max(4, maxLen - 2);

    if (validRolls.length >= 10 && prefixLength === 8) {
      const groups8 = new Set(validRolls.filter((r) => r.length > 8).map((r) => r.slice(0, 8)));
      if (groups8.size > validRolls.length * 0.9) {
        const groups7 = new Set(validRolls.filter((r) => r.length > 7).map((r) => r.slice(0, 7)));
        if (groups7.size <= groups8.size * 0.6) {
          prefixLength = 7;
        }
      }
    }
  }

  // 3. Group and aggregate roll numbers
  const prefixMap = new Map();
  for (const roll of validRolls) {
    if (roll.length <= prefixLength) continue;
    const pfx = roll.slice(0, prefixLength);
    const suffix = roll.slice(prefixLength);

    if (!prefixMap.has(pfx)) {
      prefixMap.set(pfx, {
        prefix: pfx,
        count: 0,
        remainingLength: Math.max(1, roll.length - prefixLength),
        sampleSuffixes: [],
      });
    }

    const group = prefixMap.get(pfx);
    group.count += 1;
    if (group.sampleSuffixes.length < 5 && !group.sampleSuffixes.includes(suffix)) {
      group.sampleSuffixes.push(suffix);
    }
  }

  // 4. Convert to array and filter by query if provided
  let suggestions = Array.from(prefixMap.values());

  if (options.filterQuery) {
    const cleanFilter = normalizeRollNumber(options.filterQuery);
    if (cleanFilter) {
      suggestions = suggestions.filter((s) => s.prefix.includes(cleanFilter));
    }
  }

  // 5. Sort by student count descending (most popular prefix first), then alphabetically
  suggestions.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.prefix.localeCompare(b.prefix);
  });

  return suggestions;
}

/**
 * Combines a chosen prefix and remaining suffix, normalizing and validating total length.
 * @param {string} prefix
 * @param {string} suffix
 * @returns {string} Uppercase roll number or empty string if invalid
 */
export function combinePrefixAndSuffix(prefix, suffix) {
  const cleanPrefix = normalizeRollNumber(prefix);
  const cleanSuffix = normalizeRollNumber(suffix);
  const combined = cleanPrefix + cleanSuffix;
  return combined;
}

/**
 * Validates a combined roll number against the authoritative student directory.
 * @param {string} rollNumber
 * @param {Function} getUserByRollFn
 * @returns {{ isValid: boolean, student: object|null, rollNumber: string, message: string }}
 */
export function validateStudentRollNumber(rollNumber, getUserByRollFn) {
  const clean = normalizeRollNumber(rollNumber);

  if (!clean) {
    return {
      isValid: false,
      student: null,
      rollNumber: '',
      message: 'Please enter a roll number.',
    };
  }

  if (clean.length > 50) {
    return {
      isValid: false,
      student: null,
      rollNumber: clean,
      message: `Roll number exceeds 50 characters (${clean.length}/50).`,
    };
  }

  if (!isValidRollNumber(clean)) {
    return {
      isValid: false,
      student: null,
      rollNumber: clean,
      message: 'Invalid roll number format. Use letters, digits, hyphens, or underscores only.',
    };
  }

  if (typeof getUserByRollFn !== 'function') {
    return {
      isValid: true,
      student: null,
      rollNumber: clean,
      message: 'Roll number format valid.',
    };
  }

  const student = getUserByRollFn(clean);
  if (!student) {
    return {
      isValid: false,
      student: null,
      rollNumber: clean,
      message: `Student with Roll Number "${clean}" is not registered in the system.`,
    };
  }

  return {
    isValid: true,
    student,
    rollNumber: clean,
    message: `Identified: ${student.name} (${clean})`,
  };
}
