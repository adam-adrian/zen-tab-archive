/* Pure logic for Zen Tab Archive: duration parsing, per-workspace policies,
 * auto-archive eligibility, countdown calculation, split-view grouping,
 * sorting, and retention pruning.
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

export const WORKSPACE_DURATION_PRESETS = Object.freeze([
  "1h",
  "3h",
  "6h",
  "12h",
  "24h",
  "3d",
  "7d",
  "14d",
  "30d",
]);

export const SNOOZE_DURATION_PRESETS = Object.freeze(["1h", "3h", "6h", "24h"]);
export const PENDING_SORT_MODES = Object.freeze(["newest", "oldest", "domain", "title"]);

const DURATION_RE = /^(\d+(?:\.\d+)?)\s*([mhdw])$/i;
const BLANK_URLS = new Set(["", "about:blank", "about:newtab", "about:home"]);
const SAFE_DATA_ICON_RE =
  /^data:image\/(?:png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon|bmp|avif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_CHROME_ICON_RE = /^chrome:\/\/(?:browser|global|branding|mozapps)\/[^\s"'<>]+$/;
const MAX_ICON_URL_LENGTH = 100_000;

/** Returns true if `url` is a valid http:// or https:// URL. */
export function isHttpUrl(url) {
  if (typeof url !== "string" || !url) {
    return false;
  }
  try {
    const scheme = new URL(url).protocol;
    return scheme === "http:" || scheme === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates that a tab favicon URL is safe to render in chrome UI (Library / URL bar)
 * without triggering remote network fetches, SVG scripts, or path traversal.
 *
 * @param {unknown} url
 * @returns {boolean}
 */
export function isSafeIcon(url) {
  if (typeof url !== "string" || !url || url.length >= MAX_ICON_URL_LENGTH) {
    return false;
  }
  if (SAFE_DATA_ICON_RE.test(url)) {
    return true;
  }
  if (SAFE_CHROME_ICON_RE.test(url) && !url.includes("..")) {
    return true;
  }
  return url.startsWith("page-icon:") && isHttpUrl(url.slice("page-icon:".length));
}

/**
 * Returns a safe icon URL for an archived tab entry, falling back to Firefox's
 * cached `page-icon:` protocol for http(s) pages or a built-in fallback icon.
 *
 * @param {unknown} icon
 * @param {unknown} pageUrl
 * @param {string} [fallbackIcon]
 * @returns {string}
 */
export function safeIconUrl(
  icon,
  pageUrl,
  fallbackIcon = "chrome://browser/skin/zen-icons/selectable/globe.svg"
) {
  if (isSafeIcon(icon)) {
    return icon;
  }
  return isHttpUrl(pageUrl) ? `page-icon:${pageUrl}` : fallbackIcon;
}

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
 * Formats a positive millisecond duration compactly for UI labels (e.g. "4h 20m", "2d 3h", "< 1m").
 * Returns null if ms <= 0 or non-finite.
 *
 * @param {number} ms
 * @returns {string|null}
 */
export function formatDurationShort(ms) {
  if (!Number.isFinite(ms) || ms <= 0) {
    return null;
  }
  if (ms < MS.m) {
    return "< 1m";
  }
  const totalMins = Math.ceil(ms / MS.m);
  if (totalMins < 60) {
    return `${totalMins}m`;
  }
  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    return remMins ? `${totalHours}h ${remMins}m` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Validates a single per-workspace archive setting object.
 *
 * @param {unknown} setting
 * @returns {boolean}
 */
export function validWorkspaceSetting(setting) {
  if (!setting || typeof setting !== "object" || Array.isArray(setting)) {
    return false;
  }
  if (setting.mode === "disabled" || setting.mode === "default") {
    return true;
  }
  if (setting.mode === "custom") {
    if (typeof setting.archiveAfter !== "string") {
      return false;
    }
    const parsed = parseDuration(setting.archiveAfter);
    return typeof parsed === "number" && parsed >= MIN_ARCHIVE_AFTER_MS;
  }
  return false;
}

/**
 * Validates the persisted workspaceSettings map.
 *
 * @param {unknown} map
 * @returns {boolean}
 */
export function validWorkspaceSettings(map) {
  if (map === undefined) {
    return true;
  }
  if (!map || typeof map !== "object" || Array.isArray(map)) {
    return false;
  }
  return Object.entries(map).every(
    ([key, val]) =>
      typeof key === "string" &&
      key.length > 0 &&
      val?.mode !== "default" &&
      validWorkspaceSetting(val)
  );
}

/**
 * Resolves the effective auto-archive threshold in ms for a specific workspace.
 * Returns null if auto-archive is disabled globally or for this workspace.
 *
 * @param {string|null|undefined} workspaceId
 * @param {Record<string, { mode: string, archiveAfter?: string }>} workspaceSettings
 * @param {{
 *   globalEnabled: boolean,
 *   globalThresholdMs: number,
 *   ignoreGlobalEnabled?: boolean,
 *   ignoreSpaceDisabled?: boolean,
 * }} options
 * @returns {number|null}
 */
export function resolveSpaceThresholdMs(
  workspaceId,
  workspaceSettings,
  {
    globalEnabled,
    globalThresholdMs,
    ignoreGlobalEnabled = false,
    ignoreSpaceDisabled = false,
  }
) {
  if (!globalEnabled && !ignoreGlobalEnabled) {
    return null;
  }
  const setting = workspaceId ? workspaceSettings?.[workspaceId] : null;
  if (!setting || setting.mode === "default") {
    return globalThresholdMs;
  }
  if (setting.mode === "disabled") {
    return ignoreSpaceDisabled ? globalThresholdMs : null;
  }
  if (setting.mode === "custom") {
    const parsed = parseDuration(setting.archiveAfter);
    if (typeof parsed === "number" && parsed > 0) {
      return Math.max(MIN_ARCHIVE_AFTER_MS, parsed);
    }
  }
  return globalThresholdMs;
}

const SPLIT_GRID_TYPES = new Set(["vsep", "hsep", "grid"]);

/**
 * Parses a comma/whitespace/newline-separated list of domains that should never
 * be auto-archived (e.g. "localhost, mail.google.com, *.figma.com").
 * Tolerates pasted URLs by stripping protocol, path, port, and leading "*.".
 *
 * @param {unknown} raw
 * @returns {string[]} Normalized unique domain patterns
 */
export function parseDomainExclusionList(raw) {
  const tokens = Array.isArray(raw)
    ? raw.flatMap(item => (typeof item === "string" ? item.split(/[\s,;]+/) : []))
    : typeof raw === "string"
      ? raw.split(/[\s,;]+/)
      : [];
  const result = [];
  const seen = new Set();
  for (const token of tokens) {
    let cleaned = token.trim().toLowerCase();
    if (!cleaned) {
      continue;
    }
    cleaned = cleaned.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    cleaned = cleaned.replace(/[/?#].*$/, "");
    // Strip userinfo if pasted
    const atIdx = cleaned.lastIndexOf("@");
    if (atIdx >= 0) {
      cleaned = cleaned.slice(atIdx + 1);
    }
    // Strip trailing port (keep IPv6 bracketed hosts intact)
    if (cleaned.startsWith("[")) {
      const closeBracket = cleaned.indexOf("]");
      if (closeBracket > 1) {
        cleaned = cleaned.slice(1, closeBracket);
      }
    } else {
      cleaned = cleaned.replace(/:\d+$/, "");
    }
    cleaned = cleaned.replace(/^\*\./, "").replace(/^\.+|\.+$/g, "");
    if (!cleaned || /\s/.test(cleaned) || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

/**
 * Checks whether `url`'s hostname matches any normalized domain in `patterns`
 * (matching both exact domain and any subdomain, e.g. `figma.com` matches `www.figma.com`).
 *
 * @param {unknown} url
 * @param {string[]} patterns
 * @returns {boolean}
 */
export function isUrlExcludedByDomain(url, patterns) {
  if (!Array.isArray(patterns) || !patterns.length || typeof url !== "string" || !url) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) {
    return false;
  }
  return patterns.some(domain => host === domain || host.endsWith(`.${domain}`));
}

/**
 * Extracts a normalized domain from an http(s) URL for exclusion rules.
 * Strips a leading "www." only when a multi-label domain remains (so
 * "www.figma.com" becomes "figma.com" while "mail.google.com" stays exact).
 *
 * @param {unknown} url
 * @returns {string|null}
 */
export function extractDomainForExclusion(url) {
  if (typeof url !== "string" || !url) {
    return null;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  let host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) {
    return null;
  }
  if (host.startsWith("www.")) {
    const bare = host.slice(4);
    if (bare.includes(".")) {
      host = bare;
    }
  }
  return host;
}

/**
 * Normalizes an http(s) URL or trailing-* prefix pattern for URL exclusion rules.
 *
 * @param {unknown} raw
 * @param {{ stripHash?: boolean }} [options]
 * @returns {string|null}
 */
export function normalizeExclusionUrl(raw, { stripHash = false } = {}) {
  if (typeof raw !== "string") {
    return null;
  }
  let cleaned = raw.trim();
  if (!cleaned) {
    return null;
  }
  const hasWildcard = cleaned.endsWith("*");
  if (hasWildcard) {
    cleaned = cleaned.slice(0, -1);
    if (!cleaned) {
      return null;
    }
  }
  let inferredScheme = false;
  const looksLikeHostPort = /^(?:localhost|(?:[a-z0-9-]+\.)+[a-z]{2,}):\d+(?:[/?#]|$)/i.test(
    cleaned
  );
  if (looksLikeHostPort || !/^[a-z][a-z0-9+.-]*:/i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
    inferredScheme = true;
  }
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || (inferredScheme && host !== "localhost" && !host.includes("."))) {
    return null;
  }
  if (stripHash) {
    parsed.hash = "";
  }
  const normalized = parsed.href;
  return hasWildcard ? `${normalized}*` : normalized;
}

/**
 * Extracts the canonical hash-free http(s) URL for one-click "Exclude This URL".
 *
 * @param {unknown} url
 * @returns {string|null}
 */
export function extractUrlForExclusion(url) {
  return normalizeExclusionUrl(url, { stripHash: true });
}

/**
 * Parses a comma/whitespace/newline-separated list of excluded http(s) URLs
 * (with optional trailing `*` prefix wildcards). Preserves commas inside URLs
 * (such as Google Maps coordinates) when entries are separated by whitespace,
 * newlines, or `,<scheme>://`.
 *
 * @param {unknown} raw
 * @returns {string[]} Normalized unique URL patterns
 */
export function parseUrlExclusionList(raw) {
  const rawItems = Array.isArray(raw)
    ? raw.filter(item => typeof item === "string")
    : typeof raw === "string"
      ? [raw]
      : [];
  const tokens = rawItems.flatMap(item =>
    item
      .split(/[\r\n\s]+/)
      .flatMap(part =>
        part.split(
          /,+(?=https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}[:/?#*]|localhost[:/?#*])/i
        )
      )
      .map(part => part.replace(/^,+|,+$/g, ""))
  );
  const result = [];
  const seen = new Set();
  for (const token of tokens) {
    const normalized = normalizeExclusionUrl(token);
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/**
 * Checks whether `url` matches any normalized pattern in `patterns`.
 * Patterns without `#` match ignoring the target URL's hash fragment.
 * Patterns ending with `*` match as a URL prefix.
 *
 * @param {unknown} url
 * @param {string[]} patterns
 * @returns {boolean}
 */
export function isUrlExcludedByUrlList(url, patterns) {
  if (!Array.isArray(patterns) || !patterns.length || typeof url !== "string" || !url) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }
  const full = parsed.href;
  const noHash = `${parsed.origin}${parsed.pathname}${parsed.search}`;
  return patterns.some(pattern => {
    if (typeof pattern !== "string" || !pattern) {
      return false;
    }
    if (pattern.endsWith("*")) {
      const prefix = pattern.slice(0, -1);
      if (!prefix) {
        return false;
      }
      return prefix.includes("#") ? full.startsWith(prefix) : noHash.startsWith(prefix);
    }
    return pattern.includes("#") ? full === pattern : noHash === pattern;
  });
}

/**
 * Adds, removes, or toggles a normalized item in a serialized exclusion list.
 *
 * @param {unknown} raw
 * @param {string} value
 * @param {{ parse: (input: unknown) => string[], action?: "toggle"|"add"|"remove" }} options
 * @returns {{ list: string[], serialized: string, item: string|null, present: boolean, changed: boolean }}
 */
export function updateExclusionList(raw, value, { parse, action = "toggle" }) {
  const list = parse(raw);
  const normalized = parse(value)[0] ?? null;
  if (!normalized) {
    return {
      list,
      serialized: list.join(", "),
      item: null,
      present: false,
      changed: false,
    };
  }
  const index = list.indexOf(normalized);
  const exists = index >= 0;
  let changed = false;
  if (action === "add" || (action === "toggle" && !exists)) {
    if (!exists) {
      list.push(normalized);
      changed = true;
    }
  } else if (action === "remove" || (action === "toggle" && exists)) {
    if (exists) {
      list.splice(index, 1);
      changed = true;
    }
  }
  return {
    list,
    serialized: list.join(", "),
    item: normalized,
    present: list.includes(normalized),
    changed,
  };
}

/**
 * Deduplicates archive entries by `(workspaceId, url)` when adding new entries,
 * replacing older existing copies with the fresh incoming entry while preserving
 * same-URL peers that belong to the same incoming split view.
 *
 * @param {object[]} incoming
 * @param {object[]} existing
 * @returns {{ entries: object[], replaced: object[] }}
 */
export function dedupeArchiveEntries(incoming, existing) {
  const keyOf = entry => `${entry.workspaceId || ""}::${entry.url}`;
  const keptIncoming = [];
  const incomingKeys = new Map(); // key -> Set<splitGroupId | null>

  for (const entry of incoming) {
    const key = keyOf(entry);
    const sg = entry.splitGroupId || null;
    if (!incomingKeys.has(key)) {
      incomingKeys.set(key, new Set([sg]));
      keptIncoming.push(entry);
    } else if (sg && incomingKeys.get(key).has(sg)) {
      // Allow two tabs with identical URLs inside the same split view batch.
      keptIncoming.push(entry);
    }
  }

  const keptExisting = [];
  const replaced = [];
  for (const entry of existing) {
    if (incomingKeys.has(keyOf(entry))) {
      replaced.push(entry);
    } else {
      keptExisting.push(entry);
    }
  }

  return { entries: [...keptIncoming, ...keptExisting], replaced };
}

/**
 * Returns all archived entries belonging to the same archived split view as
 * `entry` (sorted by `splitIndex`), or `[entry]` if no peer remains.
 *
 * @param {object[]} entries
 * @param {object} entry
 * @returns {object[]}
 */
export function getSplitGroupPeers(entries, entry) {
  if (!entry) {
    return [];
  }
  if (!entry.splitGroupId || !Array.isArray(entries)) {
    return [entry];
  }
  const peers = entries
    .filter(item => item?.splitGroupId === entry.splitGroupId)
    .sort((a, b) => (a.splitIndex ?? 0) - (b.splitIndex ?? 0) || byArchivedAtDesc(a, b));
  return peers.length >= 2 ? peers : [entry];
}

/**
 * Returns the most recently archived entry (or split-view batch if the latest
 * entry belongs to an archived split view with >= 2 remaining peers) in
 * `activeWorkspaceId`.
 *
 * @param {object[]} entries
 * @param {string|null|undefined} activeWorkspaceId
 * @returns {object[]}
 */
export function getLastArchivedBatch(entries, activeWorkspaceId) {
  if (!Array.isArray(entries) || !entries.length) {
    return [];
  }
  const scoped = activeWorkspaceId
    ? entries.filter(entry => entry?.workspaceId === activeWorkspaceId)
    : [...entries];
  if (!scoped.length) {
    return [];
  }
  const sorted = [...scoped].sort(byArchivedAtDesc);
  const latest = sorted[0];
  return getSplitGroupPeers(sorted, latest);
}

/**
 * Groups restored `{ entry, tab }` pairs that share an archived `splitGroupId`
 * (only groups with >= 2 restored tabs) in original split order.
 *
 * @param {Array<{ entry: object, tab: any }>} restoredItems
 * @returns {Array<{ splitGroupId: string, gridType: string, items: Array<{ entry: object, tab: any }> }>}
 */
export function groupRestoredSplitTabs(restoredItems) {
  const groups = new Map();
  for (const item of restoredItems) {
    const sg = item?.entry?.splitGroupId;
    if (!sg) {
      continue;
    }
    if (!groups.has(sg)) {
      groups.set(sg, []);
    }
    groups.get(sg).push(item);
  }
  const result = [];
  for (const [splitGroupId, items] of groups) {
    if (items.length < 2) {
      continue;
    }
    items.sort((a, b) => (a.entry.splitIndex ?? 0) - (b.entry.splitIndex ?? 0));
    const gridType = SPLIT_GRID_TYPES.has(items[0].entry.splitGridType)
      ? items[0].entry.splitGridType
      : "grid";
    result.push({ splitGroupId, gridType, items });
  }
  return result;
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
    (entry.splitGroupId === undefined ||
      entry.splitGroupId === null ||
      (typeof entry.splitGroupId === "string" && entry.splitGroupId.length > 0)) &&
    (entry.splitGridType === undefined ||
      entry.splitGridType === null ||
      SPLIT_GRID_TYPES.has(entry.splitGridType)) &&
    (entry.splitIndex === undefined ||
      entry.splitIndex === null ||
      (Number.isInteger(entry.splitIndex) && entry.splitIndex >= 0)) &&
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
 * Checks whether a single tab descriptor passes all non-time auto-archive exclusions.
 *
 * @param {object} desc
 * @param {{ skipAudible?: boolean, excludedDomains?: string[], excludedUrls?: string[] }} [options]
 * @returns {boolean}
 */
export function isTabAutoArchiveEligibleBase(
  desc,
  { skipAudible = true, excludedDomains = [], excludedUrls = [] } = {}
) {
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
    desc.zenModeActive ||
    desc.excluded
  ) {
    return false;
  }
  if (skipAudible && (desc.soundPlaying || desc.pictureInPicture)) {
    return false;
  }
  if (isBlankOrInternalUrl(desc.url)) {
    return false;
  }
  if (excludedDomains?.length && isUrlExcludedByDomain(desc.url, excludedDomains)) {
    return false;
  }
  if (excludedUrls?.length && isUrlExcludedByUrlList(desc.url, excludedUrls)) {
    return false;
  }
  return Number.isFinite(desc.lastAccessed) && desc.lastAccessed > 0;
}

function thresholdFor(desc, { thresholdMs, getThresholdMs }) {
  const value = typeof getThresholdMs === "function" ? getThresholdMs(desc) : thresholdMs;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function dueAtFor(desc, threshold) {
  const baseDue = desc.lastAccessed + threshold;
  const snoozed = Number.isFinite(desc.snoozedUntil) && desc.snoozedUntil > 0 ? desc.snoozedUntil : 0;
  return Math.max(baseDue, snoozed);
}

/**
 * Checks whether a single tab descriptor is eligible for automatic archiving
 * (ignoring split-view peer coordination, which is handled at group level).
 *
 * @param {object} desc
 * @param {{
 *   now: number,
 *   thresholdMs?: number,
 *   getThresholdMs?: (desc: object) => number|null,
 *   skipAudible?: boolean,
 *   excludedDomains?: string[],
 *   excludedUrls?: string[],
 * }} options
 * @returns {boolean}
 */
export function isTabEligibleForAutoArchive(desc, options) {
  if (!isTabAutoArchiveEligibleBase(desc, options)) {
    return false;
  }
  const threshold = thresholdFor(desc, options);
  if (threshold === null) {
    return false;
  }
  return options.now >= dueAtFor(desc, threshold);
}

/**
 * Selects tab descriptors that should be auto-archived, honoring Arc-style
 * split-view rules and per-workspace thresholds: a split group is only archived
 * if every tab in that split group is eligible and inactive past its threshold.
 *
 * @param {object[]} descriptors
 * @param {{
 *   now: number,
 *   thresholdMs?: number,
 *   getThresholdMs?: (desc: object) => number|null,
 *   skipAudible?: boolean,
 * }} options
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

/**
 * Computes milliseconds remaining until a specific tab will be auto-archived,
 * taking its workspace policy and split-view peers into account.
 * Returns null if the tab is excluded from auto-archive, or 0 if already due.
 *
 * @param {object} targetDesc
 * @param {object[]} allDescriptors
 * @param {{
 *   now: number,
 *   thresholdMs?: number,
 *   getThresholdMs?: (desc: object) => number|null,
 *   skipAudible?: boolean,
 * }} options
 * @returns {number|null}
 */
export function computeAutoArchiveRemainingMs(targetDesc, allDescriptors, options) {
  if (!isTabAutoArchiveEligibleBase(targetDesc, options)) {
    return null;
  }
  const ownThreshold = thresholdFor(targetDesc, options);
  if (ownThreshold === null) {
    return null;
  }

  const hasSplit =
    targetDesc.splitGroupId !== null &&
    targetDesc.splitGroupId !== undefined &&
    targetDesc.splitGroupId !== "";

  if (!hasSplit) {
    return Math.max(0, dueAtFor(targetDesc, ownThreshold) - options.now);
  }

  const groupKey = String(targetDesc.splitGroupId);
  const peers = allDescriptors.filter(
    d =>
      d?.splitGroupId !== null &&
      d?.splitGroupId !== undefined &&
      d?.splitGroupId !== "" &&
      String(d.splitGroupId) === groupKey
  );
  if (!peers.length) {
    return Math.max(0, dueAtFor(targetDesc, ownThreshold) - options.now);
  }

  let latestArchiveAt = 0;
  for (const peer of peers) {
    if (!isTabAutoArchiveEligibleBase(peer, options)) {
      return null;
    }
    const peerThreshold = thresholdFor(peer, options);
    if (peerThreshold === null) {
      return null;
    }
    latestArchiveAt = Math.max(latestArchiveAt, dueAtFor(peer, peerThreshold));
  }
  return Math.max(0, latestArchiveAt - options.now);
}

/**
 * Groups pending auto-archive descriptors into UI items where split-view tabs
 * sharing a `splitGroupId` form one atomic group. Sorted oldest-activity first.
 *
 * @param {object[]} descriptors
 * @returns {Array<{
 *   type: "tab"|"split",
 *   key: string,
 *   workspaceId: string,
 *   splitGroupId: string|null,
 *   descriptors: object[],
 *   latestLastAccessed: number,
 * }>}
 */
export function groupPendingDescriptors(descriptors) {
  const splitGroups = new Map();
  const items = [];

  for (let i = 0; i < descriptors.length; i++) {
    const desc = descriptors[i];
    if (!desc) {
      continue;
    }
    const hasSplit =
      desc.splitGroupId !== null &&
      desc.splitGroupId !== undefined &&
      desc.splitGroupId !== "";
    if (hasSplit) {
      const key = String(desc.splitGroupId);
      if (!splitGroups.has(key)) {
        const item = {
          type: "split",
          key: `split:${key}`,
          workspaceId: desc.workspaceId || "",
          splitGroupId: key,
          descriptors: [],
          latestLastAccessed: 0,
        };
        splitGroups.set(key, item);
        items.push(item);
      }
      const item = splitGroups.get(key);
      item.descriptors.push(desc);
      item.latestLastAccessed = Math.max(item.latestLastAccessed, desc.lastAccessed || 0);
    } else {
      items.push({
        type: "tab",
        key: `tab:${i}:${desc.url || ""}`,
        workspaceId: desc.workspaceId || "",
        splitGroupId: null,
        descriptors: [desc],
        latestLastAccessed: desc.lastAccessed || 0,
      });
    }
  }

  // Collapse single-member split buckets back into plain tab items.
  for (const item of items) {
    if (item.type === "split" && item.descriptors.length < 2) {
      item.type = "tab";
    }
  }

  items.sort((a, b) => a.latestLastAccessed - b.latestLastAccessed);
  return items;
}

/**
 * Sorts grouped pending items without mutating the input array.
 *
 * @param {object[]} items
 * @param {"newest"|"oldest"|"domain"|"title"} [sortBy]
 * @returns {object[]}
 */
export function sortPendingItems(items, sortBy = "newest") {
  const mode = PENDING_SORT_MODES.includes(sortBy) ? sortBy : "newest";
  const hostFor = item => {
    const url = item?.descriptors?.[0]?.url || "";
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return url.toLowerCase();
    }
  };
  const titleFor = item => {
    const desc = item?.descriptors?.[0];
    return String(desc?.title || desc?.url || "").toLowerCase();
  };

  return [...items].sort((a, b) => {
    if (mode === "newest") {
      return (b.latestLastAccessed || 0) - (a.latestLastAccessed || 0);
    }
    if (mode === "domain") {
      return (
        hostFor(a).localeCompare(hostFor(b)) ||
        titleFor(a).localeCompare(titleFor(b)) ||
        (a.latestLastAccessed || 0) - (b.latestLastAccessed || 0)
      );
    }
    if (mode === "title") {
      return (
        titleFor(a).localeCompare(titleFor(b)) ||
        (a.latestLastAccessed || 0) - (b.latestLastAccessed || 0)
      );
    }
    return (a.latestLastAccessed || 0) - (b.latestLastAccessed || 0);
  });
}

/**
 * Groups pending UI items by workspaceId, putting `activeWorkspaceId` first,
 * followed by `orderedWorkspaceIds`, then any remaining workspaces.
 *
 * @param {object[]} items
 * @param {string[]} [orderedWorkspaceIds]
 * @param {string} [activeWorkspaceId]
 * @returns {Array<{ workspaceId: string, items: object[], tabCount: number }>}
 */
export function groupPendingBySpace(items, orderedWorkspaceIds = [], activeWorkspaceId = "") {
  const bySpace = new Map();
  for (const item of items) {
    const wsId = item?.workspaceId || "";
    if (!bySpace.has(wsId)) {
      bySpace.set(wsId, []);
    }
    bySpace.get(wsId).push(item);
  }

  const order = [];
  const seen = new Set();
  const pushId = id => {
    if (id !== undefined && id !== null && !seen.has(id) && bySpace.has(id)) {
      seen.add(id);
      order.push(id);
    }
  };

  if (activeWorkspaceId) {
    pushId(activeWorkspaceId);
  }
  for (const id of orderedWorkspaceIds) {
    pushId(id);
  }
  const rest = [...bySpace.keys()].filter(id => !seen.has(id)).sort();
  for (const id of rest) {
    pushId(id);
  }

  return order.map(workspaceId => {
    const groupItems = bySpace.get(workspaceId);
    const tabCount = groupItems.reduce((sum, item) => sum + (item.descriptors?.length || 0), 0);
    return { workspaceId, items: groupItems, tabCount };
  });
}

/**
 * Counts pending tab descriptors per workspaceId.
 *
 * @param {object[]} descriptors
 * @returns {Map<string, number>}
 */
export function countPendingByWorkspace(descriptors) {
  const counts = new Map();
  for (const desc of descriptors) {
    const wsId = desc?.workspaceId || "";
    counts.set(wsId, (counts.get(wsId) || 0) + 1);
  }
  return counts;
}

// --- URL Bar Matching & Native Search Mode -----------------------------------

export const ARCHIVE_RESULT_SOURCE = 99;
export const ARCHIVE_RESTRICT_TOKEN = "~";
export const ARCHIVE_SEARCH_MODE_KEYWORDS = Object.freeze(["Archived"]);
export const URLBAR_MIN_QUERY_LENGTH = 2;
export const URLBAR_MAX_RESULTS = 3;
export const URLBAR_MAX_PREFIXED_RESULTS = 8;
export const URLBAR_MAX_SEARCH_MODE_RESULTS = 15;

const URLBAR_PREFIX_RE = /^arc\s+/i;
const URLBAR_PROTOCOL_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Registers the Archived local search mode on a realm's `UrlbarShared` module
 * (must be called in both the shared system global and each browser window
 * realm because `chrome://` ES modules are instantiated per global).
 * Returns a cleanup function that restores `UrlbarShared`.
 *
 * @param {object} UrlbarShared
 * @param {() => boolean} isEnabled
 * @returns {() => void}
 */
export function patchUrlbarShared(UrlbarShared, isEnabled) {
  if (!UrlbarShared || UrlbarShared.__zenTabArchivePatched) {
    return () => {};
  }
  const origResultSource = UrlbarShared.RESULT_SOURCE;
  const origLocalModesDesc = Object.getOwnPropertyDescriptor(UrlbarShared, "LOCAL_SEARCH_MODES");
  if (!origResultSource || !origLocalModesDesc?.get) {
    return () => {};
  }

  UrlbarShared.RESULT_SOURCE = Object.freeze({
    ...origResultSource,
    ARCHIVED: ARCHIVE_RESULT_SOURCE,
  });
  UrlbarShared._resultSourceNamesBySource = null;

  Object.defineProperty(UrlbarShared, "LOCAL_SEARCH_MODES", {
    configurable: true,
    enumerable: origLocalModesDesc.enumerable ?? true,
    get() {
      const base = origLocalModesDesc.get.call(this);
      if (!isEnabled()) {
        return base;
      }
      return [
        ...base,
        {
          source: ARCHIVE_RESULT_SOURCE,
          restrict: ARCHIVE_RESTRICT_TOKEN,
          icon: "chrome://browser/skin/zen-icons/save.svg",
          pref: "shortcuts.tabs",
          telemetryLabel: "archived",
          // SearchModeSwitcher.#getSearchModeLabel only queries browser/browser.ftl,
          // so use a guaranteed built-in key as a crash-proof fallback; Zen's pill
          // uses `urlbar-search-mode-${sourceName}` (`urlbar-search-mode-archived`).
          uiLabel: "urlbar-searchmode-tabs4",
        },
      ];
    },
  });
  UrlbarShared.__zenTabArchivePatched = true;

  return () => {
    try {
      UrlbarShared.RESULT_SOURCE = origResultSource;
      UrlbarShared._resultSourceNamesBySource = null;
      Object.defineProperty(UrlbarShared, "LOCAL_SEARCH_MODES", origLocalModesDesc);
      delete UrlbarShared.__zenTabArchivePatched;
    } catch {}
  };
}

/**
 * Parses a URL bar search string for archived tab suggestions.
 * In native Archived search mode (`inSearchMode: true`), even an empty or
 * 1-char query returns results. Outside search mode, `@...` inputs are left
 * to Zen/Firefox's native restrict-keyword dropdown and autofill, while `arc `
 * and normal 2+ char non-protocol queries trigger archived suggestions.
 *
 * @param {unknown} rawSearchString
 * @param {{ inSearchMode?: boolean }} [options]
 * @returns {{ isPrefixed: boolean, query: string, tokens: string[] }|null}
 */
export function parseUrlbarArchiveQuery(rawSearchString, { inSearchMode = false } = {}) {
  if (typeof rawSearchString !== "string") {
    return null;
  }
  if (inSearchMode) {
    const query = rawSearchString.trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    return { isPrefixed: true, query, tokens };
  }
  const trimmedStart = rawSearchString.trimStart();
  if (!trimmedStart || trimmedStart.startsWith("@")) {
    return null;
  }
  const prefixMatch = trimmedStart.match(URLBAR_PREFIX_RE);
  if (prefixMatch) {
    const query = trimmedStart.slice(prefixMatch[0].length).trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    return { isPrefixed: true, query, tokens };
  }
  const query = trimmedStart.trim().toLowerCase();
  if (query.length < URLBAR_MIN_QUERY_LENGTH || URLBAR_PROTOCOL_RE.test(query)) {
    return null;
  }
  const tokens = query.split(/\s+/).filter(Boolean);
  if (!tokens.length) {
    return null;
  }
  return { isPrefixed: false, query, tokens };
}

/**
 * Matches and ranks archived entries for the URL bar, strictly scoped to
 * `activeWorkspaceId`.
 *
 * @param {object[]} entries Sorted newest-first archived entries
 * @param {{
 *   activeWorkspaceId: string|null|undefined,
 *   searchString: string,
 *   inSearchMode?: boolean,
 *   maxResults?: number,
 *   maxPrefixedResults?: number,
 *   maxSearchModeResults?: number,
 * }} options
 * @returns {{ isPrefixed: boolean, tokens: string[], entries: object[] }}
 */
export function matchArchivedEntriesForUrlbar(
  entries,
  {
    activeWorkspaceId,
    searchString,
    inSearchMode = false,
    maxResults = URLBAR_MAX_RESULTS,
    maxPrefixedResults = URLBAR_MAX_PREFIXED_RESULTS,
    maxSearchModeResults = URLBAR_MAX_SEARCH_MODE_RESULTS,
  }
) {
  const parsed = parseUrlbarArchiveQuery(searchString, { inSearchMode });
  if (!parsed || !activeWorkspaceId || !Array.isArray(entries) || !entries.length) {
    return { isPrefixed: Boolean(parsed?.isPrefixed), tokens: parsed?.tokens ?? [], entries: [] };
  }

  const limit = inSearchMode
    ? maxSearchModeResults
    : parsed.isPrefixed
      ? maxPrefixedResults
      : maxResults;
  const scoped = entries.filter(entry => entry?.workspaceId === activeWorkspaceId);
  if (!scoped.length || limit <= 0) {
    return { isPrefixed: parsed.isPrefixed, tokens: parsed.tokens, entries: [] };
  }

  if (!parsed.tokens.length) {
    return {
      isPrefixed: true,
      tokens: [],
      entries: [...scoped].sort(byArchivedAtDesc).slice(0, limit),
    };
  }

  const scored = [];
  for (const entry of scoped) {
    const title = (entry.title || "").toLowerCase();
    const url = (entry.url || "").toLowerCase();
    let host = "";
    try {
      host = new URL(entry.url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {}

    let score = 0;
    let matchedAll = true;
    let matchedChars = 0;

    for (const token of parsed.tokens) {
      const inTitle = title.includes(token);
      const inHost = host.includes(token);
      const inUrl = url.includes(token);
      if (!inTitle && !inUrl) {
        matchedAll = false;
        break;
      }
      matchedChars += token.length;
      if (title.startsWith(token) || host.startsWith(token)) {
        score += 50;
      } else if (inTitle) {
        score += 25;
      } else if (inHost) {
        score += 20;
      } else {
        score += 10;
      }
    }
    if (!matchedAll) {
      continue;
    }

    if (title === parsed.query || host === parsed.query) {
      score += 100;
    } else if (title.startsWith(parsed.query) || host.startsWith(parsed.query)) {
      score += 40;
    }
    const denom = Math.max(1, title.length || url.length);
    score += Math.min(1, matchedChars / denom) * 15;
    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score || byArchivedAtDesc(a.entry, b.entry));
  return {
    isPrefixed: parsed.isPrefixed,
    tokens: parsed.tokens,
    entries: scored.slice(0, limit).map(item => item.entry),
  };
}
