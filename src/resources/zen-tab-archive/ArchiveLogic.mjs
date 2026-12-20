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
 * Checks whether a single tab descriptor passes all non-time auto-archive exclusions.
 *
 * @param {object} desc
 * @param {{ skipAudible?: boolean }} [options]
 * @returns {boolean}
 */
export function isTabAutoArchiveEligibleBase(desc, { skipAudible = true } = {}) {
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
  return Number.isFinite(desc.lastAccessed) && desc.lastAccessed > 0;
}

function thresholdFor(desc, { thresholdMs, getThresholdMs }) {
  const value = typeof getThresholdMs === "function" ? getThresholdMs(desc) : thresholdMs;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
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
  return options.now - desc.lastAccessed >= threshold;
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
    return Math.max(0, targetDesc.lastAccessed + ownThreshold - options.now);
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
    return Math.max(0, targetDesc.lastAccessed + ownThreshold - options.now);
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
    latestArchiveAt = Math.max(latestArchiveAt, peer.lastAccessed + peerThreshold);
  }
  return Math.max(0, latestArchiveAt - options.now);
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
