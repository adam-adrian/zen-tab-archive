/* Pure logic for Zen Tab Archive: duration parsing, auto-archive eligibility,
 * split-view grouping, sorting, and retention pruning.
 *
 * Kept free of Mozilla/Firefox globals so it can be shared between the browser
 * runtime (TabArchive.sys.mjs / zen-tab-archive.uc.mjs) and Node unit tests.
 */

export const MS = Object.freeze({
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
});

export const MIN_ARCHIVE_AFTER_MS = MS.m;
export const DEFAULT_ARCHIVE_AFTER_MS = 12 * MS.h;
export const DEFAULT_RETENTION_MS = 30 * MS.d;

const DURATION_RE = /^(\d+(?:\.\d+)?)\s*([mhdw])$/i;
const BLANK_URLS = new Set(["", "about:blank", "about:newtab", "about:home"]);

/**
 * Parses a human duration string such as "12h", "30m", "7d", "2w", or "never".
 *
 * @param {unknown} input
 * @returns {number|null|undefined} Milliseconds, null for "never"/"off"/"0", or undefined if invalid.
 */
export function parseDuration(input) {
  if (typeof input === "number") {
    if (input === 0) {
      return null;
    }
    return Number.isFinite(input) && input > 0 ? Math.round(input) : undefined;
  }
  if (typeof input !== "string") {
    return undefined;
  }
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed === "never" || trimmed === "off" || trimmed === "none" || trimmed === "0") {
    return null;
  }
  const match = DURATION_RE.exec(trimmed);
  if (!match) {
    return undefined;
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.round(value * MS[unit]);
}

/**
 * Resolves a dropdown preference + optional custom string into milliseconds.
 *
 * @param {string} prefValue
 * @param {string} customValue
 * @param {number|null} fallbackMs
 * @param {{ allowNever?: boolean, minMs?: number }} [options]
 * @returns {number|null}
 */
export function resolveDurationMs(
  prefValue,
  customValue,
  fallbackMs,
  { allowNever = false, minMs = 0 } = {}
) {
  const raw =
    typeof prefValue === "string" && prefValue.trim().toLowerCase() === "custom"
      ? customValue
      : prefValue;
  const parsed = parseDuration(raw);
  if (parsed === undefined) {
    return fallbackMs;
  }
  if (parsed === null) {
    return allowNever ? null : fallbackMs;
  }
  return Math.max(minMs, parsed);
}

/**
 * Checks whether an archived entry object has a valid schema.
 *
 * @param {unknown} entry
 * @returns {boolean}
 */
export function validEntry(entry) {
  return (
    typeof entry?.id === "string" &&
    entry.id.length > 0 &&
    typeof entry.url === "string" &&
    (entry.title === undefined || typeof entry.title === "string") &&
    (entry.icon === undefined || typeof entry.icon === "string") &&
    (entry.workspaceId === undefined || typeof entry.workspaceId === "string") &&
    Number.isFinite(entry.archivedAt) &&
    Math.abs(entry.archivedAt) <= 8.64e15 &&
    (entry.lastAccessed === undefined ||
      entry.lastAccessed === null ||
      Number.isFinite(entry.lastAccessed)) &&
    (entry.reason === undefined || entry.reason === "auto" || entry.reason === "manual") &&
    !!entry.state &&
    typeof entry.state === "object" &&
    !Array.isArray(entry.state)
  );
}

/** Newest archived tabs first; ties break by id for deterministic ordering. */
export function byArchivedAtDesc(a, b) {
  return (b.archivedAt ?? 0) - (a.archivedAt ?? 0) || String(a.id).localeCompare(String(b.id));
}

/**
 * Splits entries into kept and expired based on retentionMs.
 *
 * @param {object[]} entries
 * @param {number|null} retentionMs - null disables auto-pruning
 * @param {number} [now]
 * @returns {{ kept: object[], pruned: object[] }}
 */
export function pruneEntries(entries, retentionMs, now = Date.now()) {
  if (retentionMs === null || !Number.isFinite(retentionMs) || retentionMs <= 0) {
    return { kept: [...entries], pruned: [] };
  }
  const cutoff = now - retentionMs;
  const kept = [];
  const pruned = [];
  for (const entry of entries) {
    if ((entry.archivedAt ?? now) <= cutoff) {
      pruned.push(entry);
    } else {
      kept.push(entry);
    }
  }
  return { kept, pruned };
}

/** Returns true for blank/newtab pages that shouldn't clutter the archive on auto-archive. */
export function isBlankOrInternalUrl(url) {
  if (typeof url !== "string") {
    return true;
  }
  return BLANK_URLS.has(url.trim().toLowerCase());
}

/**
 * Checks whether a single tab descriptor is eligible for automatic archiving
 * (ignoring split-view peer coordination, which is handled at group level).
 *
 * @param {object} desc
 * @param {{ now: number, thresholdMs: number, skipAudible?: boolean }} options
 * @returns {boolean}
 */
export function isTabEligibleForAutoArchive(desc, { now, thresholdMs, skipAudible = true }) {
  if (!desc || desc.isPrivate) {
    return false;
  }
  if (!desc.isConnected || desc.closing || !desc.hasBrowser) {
    return false;
  }
  if (
    desc.selected ||
    desc.pinned ||
    desc.isEssential ||
    desc.inFolder ||
    desc.isEmptyTab ||
    desc.isGlance ||
    desc.isLiveFolderItem ||
    desc.undiscardable ||
    desc.zenModeActive
  ) {
    return false;
  }
  if (skipAudible && (desc.soundPlaying || desc.pictureInPicture)) {
    return false;
  }
  if (isBlankOrInternalUrl(desc.url)) {
    return false;
  }
  if (!Number.isFinite(desc.lastAccessed) || desc.lastAccessed <= 0) {
    return false;
  }
  return now - desc.lastAccessed >= thresholdMs;
}

/**
 * Selects tab descriptors that should be auto-archived, honoring Arc-style
 * split-view rules: a split group is only archived if every tab in that split
 * group is eligible and inactive past the threshold.
 *
 * @param {object[]} descriptors
 * @param {{ now: number, thresholdMs: number, skipAudible?: boolean }} options
 * @returns {object[]}
 */
export function selectAutoArchiveCandidates(descriptors, options) {
  const splitGroups = new Map();
  const singles = [];

  for (const desc of descriptors) {
    if (desc?.splitGroupId !== null && desc?.splitGroupId !== undefined && desc?.splitGroupId !== "") {
      const key = String(desc.splitGroupId);
      if (!splitGroups.has(key)) {
        splitGroups.set(key, []);
      }
      splitGroups.get(key).push(desc);
    } else {
      singles.push(desc);
    }
  }

  const eligible = [];

  for (const desc of singles) {
    if (isTabEligibleForAutoArchive(desc, options)) {
      eligible.push(desc);
    }
  }

  for (const group of splitGroups.values()) {
    if (group.length && group.every(desc => isTabEligibleForAutoArchive(desc, options))) {
      eligible.push(...group);
    }
  }

  return eligible;
}
