/* Zen Tab Archive: shared archive store, retention pruner, and auto-archive scheduler.
 *
 * One singleton instance is shared across every browser window. Archived tabs
 * (with full SessionStore state) are stored in <profile>/zen-tab-archive.jsonlz4
 * (with automatic migration from legacy zen-tab-archive.json) so they survive restarts.
 */

import {
  DEFAULT_ARCHIVE_AFTER_MS,
  DEFAULT_RETENTION_MS,
  MIN_ARCHIVE_AFTER_MS,
  MS,
  byArchivedAtDesc,
  compactEntryIcons,
  dedupeArchiveEntries,
  extractDomainForExclusion,
  extractUrlForExclusion,
  isUrlExcludedByDomain,
  isUrlExcludedByUrlList,
  parseDomainExclusionList,
  parseDuration,
  parseUrlExclusionList,
  pruneEntries,
  resolveDurationMs,
  resolveSpaceThresholdMs,
  updateExclusionList,
  validEntry,
  validWorkspaceSetting,
  validWorkspaceSettings,
} from "./ArchiveLogic.mjs";
import { registerUrlbarArchive } from "./UrlbarArchive.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const FILE_NAME = "zen-tab-archive.jsonlz4";
const LEGACY_FILE_NAME = "zen-tab-archive.json";
const FILE_VERSION = 1;
const PREF_BRANCH = "zen.tab-archive.";
const CHANGED_TOPIC = "zen-tab-archive-changed";
const L10N_SOURCE = "zen-tab-archive";
const L10N_LOCALES = ["en-US", "id", "fr", "es-ES", "ru", "de", "it", "pt-BR"];
const RESOURCE_URL = new URL("./", import.meta.url).href;

// Check inactive tabs periodically without waking the CPU unnecessarily.
const DEFAULT_SWEEP_INTERVAL_MS = 5 * MS.m;
const MIN_SWEEP_INTERVAL_MS = 30 * 1000;
const STARTUP_SWEEP_DELAY_MS = 5 * 1000;

class TabArchiveStore {
  /** @type {object[]} Sorted newest archivedAt first */
  entries = [];
  /** @type {Record<string, { mode: "disabled"|"custom", archiveAfter?: string }>} */
  workspaceSettings = {};
  #path = PathUtils.join(PathUtils.profileDir, FILE_NAME);
  #legacyPath = PathUtils.join(PathUtils.profileDir, LEGACY_FILE_NAME);
  #loaded = null;
  #dirty = false;
  #pendingLegacyRemove = false;
  #queue = Promise.resolve();
  #windows = new Map();
  #sweepTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  #startupTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  #startupDone = false;
  #shuttingDown = false;
  #deactivated = false;
  #sweepPromise = null;
  #urlbarProvider = null;

  constructor() {
    this.#registerL10n();
    this.#registerShutdownBlocker();
    this.#registerUrlbarProvider();
    Services.obs.addObserver(this, "wake_notification");
    Services.obs.addObserver(this, "quit-application-granted");
    Services.prefs.addObserver(PREF_BRANCH, this);
    this.#rescheduleTimer();
  }

  #registerShutdownBlocker() {
    try {
      lazy.AsyncShutdown?.profileBeforeChange?.addBlocker(
        "ZenTabArchive: flush pending archive writes",
        async () => {
          await this.#queue;
          if (this.#dirty) {
            await this.#save(this.entries).catch(console.error);
          }
        }
      );
    } catch (e) {
      console.error("Zen Tab Archive: could not register shutdown blocker", e);
    }
  }

  get resourceURL() {
    return RESOURCE_URL;
  }

  get changedTopic() {
    return CHANGED_TOPIC;
  }

  get prefBranch() {
    return PREF_BRANCH;
  }

  // --- Preferences -----------------------------------------------------------

  isAutoArchiveEnabled() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "enabled", true);
  }

  getThresholdMs() {
    const prefValue = Services.prefs.getStringPref(PREF_BRANCH + "archive-after", "12h");
    const customValue = Services.prefs.getStringPref(PREF_BRANCH + "custom-archive-after", "12h");
    return resolveDurationMs(prefValue, customValue, DEFAULT_ARCHIVE_AFTER_MS, {
      allowNever: false,
      minMs: MIN_ARCHIVE_AFTER_MS,
    });
  }

  #hasInvalidCustomArchiveAfter() {
    const prefValue = Services.prefs
      .getStringPref(PREF_BRANCH + "archive-after", "12h")
      .trim()
      .toLowerCase();
    if (prefValue !== "custom") {
      return false;
    }
    const customValue = Services.prefs.getStringPref(PREF_BRANCH + "custom-archive-after", "12h");
    const parsed = parseDuration(customValue);
    return typeof parsed !== "number" || parsed <= 0;
  }

  getRetentionMs() {
    const prefValue = Services.prefs.getStringPref(PREF_BRANCH + "retention", "30d");
    const customValue = Services.prefs.getStringPref(PREF_BRANCH + "custom-retention", "30d");
    // Never fall back to a shorter default retention and wipe older entries
    // while the user has a typo or half-typed custom retention string.
    if (prefValue.trim().toLowerCase() === "custom" && parseDuration(customValue) === undefined) {
      return null;
    }
    return resolveDurationMs(prefValue, customValue, DEFAULT_RETENTION_MS, {
      allowNever: true,
      minMs: MS.h,
    });
  }

  shouldRemoveOnRestore() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "remove-on-restore", true);
  }

  shouldDeduplicate() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "deduplicate", true);
  }

  shouldSkipAudible() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "skip-audible", true);
  }

  getExcludedDomains() {
    return parseDomainExclusionList(
      Services.prefs.getStringPref(PREF_BRANCH + "excluded-domains", "")
    );
  }

  getExcludedUrls() {
    return parseUrlExclusionList(
      Services.prefs.getStringPref(PREF_BRANCH + "excluded-urls", "")
    );
  }

  getDomainExclusionState(url) {
    const domain = extractDomainForExclusion(url);
    if (!domain) {
      return { domain: null, exact: false, matched: false };
    }
    const domains = this.getExcludedDomains();
    const exact = domains.includes(domain);
    const matched = exact || isUrlExcludedByDomain(url, domains);
    return { domain, exact, matched };
  }

  getUrlExclusionState(url) {
    const normalized = extractUrlForExclusion(url);
    if (!normalized) {
      return { url: null, exact: false, matched: false };
    }
    const urls = this.getExcludedUrls();
    const exact = urls.includes(normalized);
    const matched = exact || isUrlExcludedByUrlList(url, urls);
    return { url: normalized, exact, matched };
  }

  toggleExcludedDomain(urlOrDomain, action = "toggle") {
    const target = extractDomainForExclusion(urlOrDomain) ?? urlOrDomain;
    const raw = Services.prefs.getStringPref(PREF_BRANCH + "excluded-domains", "");
    const result = updateExclusionList(raw, target, {
      parse: parseDomainExclusionList,
      action,
    });
    if (result.changed) {
      Services.prefs.setStringPref(PREF_BRANCH + "excluded-domains", result.serialized);
    }
    return { domain: result.item, excluded: result.present, changed: result.changed };
  }

  toggleExcludedUrl(url, action = "toggle") {
    const target = extractUrlForExclusion(url) ?? url;
    const raw = Services.prefs.getStringPref(PREF_BRANCH + "excluded-urls", "");
    const result = updateExclusionList(raw, target, {
      parse: parseUrlExclusionList,
      action,
    });
    if (result.changed) {
      Services.prefs.setStringPref(PREF_BRANCH + "excluded-urls", result.serialized);
    }
    return { url: result.item, excluded: result.present, changed: result.changed };
  }

  shouldSelectOnRestore() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "select-on-restore", true);
  }

  shouldShowAutoToast() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "show-auto-toast", true);
  }

  shouldAskBeforeArchive() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "ask-before-archive", false);
  }

  shouldSuggestInUrlbar() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "urlbar-suggestions", true);
  }

  // --- Localization ----------------------------------------------------------

  #registerL10n() {
    try {
      const registry = L10nRegistry.getInstance();
      if (registry.hasSource(L10N_SOURCE)) {
        return;
      }
      const index = L10N_LOCALES.map(
        locale => `${RESOURCE_URL}locales/${locale}/zen-tab-archive.ftl`
      );
      registry.registerSources([
        new L10nFileSource(
          L10N_SOURCE,
          "app",
          L10N_LOCALES,
          `${RESOURCE_URL}locales/{locale}/`,
          {},
          index
        ),
      ]);
    } catch (e) {
      console.error("Zen Tab Archive: could not register strings", e);
    }
  }

  #unregisterL10n() {
    try {
      const registry = L10nRegistry.getInstance();
      if (registry.hasSource(L10N_SOURCE)) {
        registry.removeSources([L10N_SOURCE]);
      }
    } catch {}
  }

  // --- URL Bar Provider ------------------------------------------------------

  #registerUrlbarProvider() {
    this.#urlbarProvider = registerUrlbarArchive(this, {
      getTopWindow: () => lazy.BrowserWindowTracker.getTopWindow({ private: false }),
    });
  }

  #unregisterUrlbarProvider() {
    if (!this.#urlbarProvider) {
      return;
    }
    this.#urlbarProvider.unregister();
    this.#urlbarProvider = null;
  }

  // --- Persistence -----------------------------------------------------------

  load() {
    this.#loaded ??= (async () => {
      try {
        let data;
        let fromLegacy = false;
        try {
          data = await IOUtils.readJSON(this.#path, { decompress: true });
        } catch (e) {
          if (e.name !== "NotFoundError") {
            throw e;
          }
          data = await IOUtils.readJSON(this.#legacyPath);
          fromLegacy = true;
        }
        if (
          data?.version > FILE_VERSION ||
          !Array.isArray(data?.entries) ||
          !data.entries.every(validEntry) ||
          !validWorkspaceSettings(data.workspaceSettings)
        ) {
          throw new Error(`Invalid or unsupported ${fromLegacy ? LEGACY_FILE_NAME : FILE_NAME}`);
        }
        let compactedAny = false;
        const compacted = data.entries.map(entry => {
          const next = compactEntryIcons(entry);
          if (next !== entry) {
            compactedAny = true;
          }
          return next;
        });
        this.entries = compacted.sort(byArchivedAtDesc);
        this.workspaceSettings = data.workspaceSettings
          ? structuredClone(data.workspaceSettings)
          : {};
        if (fromLegacy) {
          this.#pendingLegacyRemove = true;
          try {
            await this.#save(this.entries, this.workspaceSettings);
          } catch (e) {
            this.#dirty = true;
            console.error("Zen Tab Archive: will retry migrating legacy archive", e);
          }
        } else if (compactedAny) {
          this.#dirty = true;
        }
        this.#rescheduleTimer();
      } catch (e) {
        if (e.name !== "NotFoundError") {
          this.#loaded = null;
          throw e;
        }
      }
    })();
    return this.#loaded;
  }

  async #save(entries, workspaceSettings = this.workspaceSettings) {
    const data = { version: FILE_VERSION, entries, workspaceSettings };
    await IOUtils.writeJSON(this.#path, data, {
      tmpPath: `${this.#path}.tmp`,
      compress: true,
    });
    this.#dirty = false;
    if (this.#pendingLegacyRemove) {
      this.#pendingLegacyRemove = false;
      await IOUtils.remove?.(this.#legacyPath, { ignoreAbsent: true })?.catch?.(e => {
        this.#pendingLegacyRemove = true;
        console.error("Zen Tab Archive: could not remove legacy archive file", e);
      });
    }
  }

  async #commit(
    entries,
    { workspaceSettings = this.workspaceSettings, ignoreWriteFailure = false } = {}
  ) {
    const sorted = [...entries].sort(byArchivedAtDesc);
    const nextWorkspaceSettings = structuredClone(workspaceSettings);
    try {
      await this.#save(sorted, nextWorkspaceSettings);
    } catch (e) {
      if (!ignoreWriteFailure) {
        throw e;
      }
      this.#dirty = true;
      console.error("Zen Tab Archive: will retry saving archive", e);
      this.#rescheduleTimer();
    }
    this.entries = sorted;
    this.workspaceSettings = nextWorkspaceSettings;
    Services.obs.notifyObservers(null, CHANGED_TOPIC);
  }

  #enqueue(fn) {
    const run = this.#queue.then(fn, fn);
    this.#queue = run.catch(() => {});
    return run;
  }

  // --- Per-Workspace Settings ------------------------------------------------

  /** @returns {{ mode: "default"|"disabled"|"custom", archiveAfter?: string }} */
  getWorkspaceSetting(workspaceId) {
    if (!workspaceId || !this.workspaceSettings[workspaceId]) {
      return { mode: "default" };
    }
    return { ...this.workspaceSettings[workspaceId] };
  }

  /**
   * Resolves the effective auto-archive threshold for a workspace, or null if disabled.
   *
   * @param {string|null|undefined} workspaceId
   * @param {{ ignoreGlobalEnabled?: boolean, ignoreSpaceDisabled?: boolean }} [options]
   * @returns {number|null}
   */
  getEffectiveThresholdMs(
    workspaceId,
    { ignoreGlobalEnabled = false, ignoreSpaceDisabled = false } = {}
  ) {
    const setting = workspaceId ? this.workspaceSettings?.[workspaceId] : null;
    const inheritsGlobal =
      !setting ||
      setting.mode === "default" ||
      (setting.mode === "disabled" && ignoreSpaceDisabled);
    if (inheritsGlobal && this.#hasInvalidCustomArchiveAfter()) {
      return null;
    }
    return resolveSpaceThresholdMs(workspaceId, this.workspaceSettings, {
      globalEnabled: this.isAutoArchiveEnabled(),
      globalThresholdMs: this.getThresholdMs(),
      ignoreGlobalEnabled,
      ignoreSpaceDisabled,
    });
  }

  /**
   * Sets or clears a workspace-specific auto-archive policy.
   *
   * @param {string} workspaceId
   * @param {{ mode: "default"|"disabled"|"custom", archiveAfter?: string }} setting
   */
  setWorkspaceSetting(workspaceId, setting) {
    return this.#enqueue(async () => {
      if (typeof workspaceId !== "string" || !workspaceId) {
        throw new Error("Invalid workspaceId");
      }
      if (!validWorkspaceSetting(setting)) {
        throw new Error("Invalid workspace setting");
      }
      await this.load();
      const next = { ...this.workspaceSettings };
      if (setting.mode === "default") {
        delete next[workspaceId];
      } else if (setting.mode === "disabled") {
        next[workspaceId] = { mode: "disabled" };
      } else {
        next[workspaceId] = { mode: "custom", archiveAfter: setting.archiveAfter.trim() };
      }
      await this.#commit(this.entries, { workspaceSettings: next });
      this.#rescheduleTimer();
      this.refreshPendingBuckets({ notifyNew: false });
    });
  }

  /**
   * Removes persisted per-workspace overrides for Spaces that no longer exist.
   * No-ops if `validWorkspaceIds` is empty so startup races cannot wipe settings.
   *
   * @param {string[]} validWorkspaceIds
   * @returns {Promise<string[]>} Removed workspace IDs
   */
  pruneWorkspaceSettings(validWorkspaceIds) {
    return this.#enqueue(async () => {
      if (!Array.isArray(validWorkspaceIds) || !validWorkspaceIds.length) {
        return [];
      }
      await this.load();
      const valid = new Set(validWorkspaceIds.filter(id => typeof id === "string" && id));
      if (!valid.size) {
        return [];
      }
      const removed = Object.keys(this.workspaceSettings).filter(id => !valid.has(id));
      if (!removed.length) {
        return [];
      }
      const next = {};
      for (const [id, setting] of Object.entries(this.workspaceSettings)) {
        if (valid.has(id)) {
          next[id] = setting;
        }
      }
      await this.#commit(this.entries, { workspaceSettings: next });
      this.#rescheduleTimer();
      return removed;
    });
  }

  // --- CRUD & Pruning --------------------------------------------------------

  get(id) {
    return this.entries.find(entry => entry.id === id) ?? null;
  }

  add(entries) {
    return this.#enqueue(async () => {
      if (!Array.isArray(entries) || !entries.length) {
        return;
      }
      await this.load();
      const ids = new Set(this.entries.map(entry => entry.id));
      const normalized = [];
      for (const entry of entries) {
        if (!validEntry(entry) || ids.has(entry.id)) {
          throw new Error("Invalid or duplicate archive entry");
        }
        ids.add(entry.id);
        normalized.push(compactEntryIcons(entry));
      }
      const combined = this.shouldDeduplicate()
        ? dedupeArchiveEntries(normalized, this.entries).entries
        : [...normalized, ...this.entries];
      const { kept } = pruneEntries(combined, this.getRetentionMs());
      await this.#commit(kept);
    });
  }

  remove(ids) {
    return this.#enqueue(async () => {
      await this.load();
      const set = new Set(ids);
      const removed = this.entries.filter(entry => set.has(entry.id));
      if (removed.length) {
        await this.#commit(this.entries.filter(entry => !set.has(entry.id)));
      }
      return removed;
    });
  }

  clear() {
    return this.#enqueue(async () => {
      await this.load();
      const previous = [...this.entries];
      if (previous.length) {
        await this.#commit([]);
      }
      return previous;
    });
  }

  prune(now = Date.now()) {
    return this.#enqueue(async () => {
      await this.load();
      const { kept, pruned } = pruneEntries(this.entries, this.getRetentionMs(), now);
      if (pruned.length) {
        await this.#commit(kept);
      }
      return pruned;
    });
  }

  // --- Window Sync & Window Registry -----------------------------------------

  isWindowSyncEnabled() {
    try {
      return Services.prefs.getBoolPref("zen.window-sync.enabled", true);
    } catch {
      return false;
    }
  }

  isUnpinnedWindowSyncEnabled() {
    try {
      return (
        this.isWindowSyncEnabled() &&
        !Services.prefs.getBoolPref("zen.window-sync.sync-only-pinned-tabs", false)
      );
    } catch {
      return false;
    }
  }

  isSyncedWindow(win) {
    return (
      !!win &&
      !win.closed &&
      !win._zenClosingWindow &&
      !win.gZenWorkspaces?.privateWindowOrDisabled &&
      this.isWindowSyncEnabled() &&
      !win.document?.documentElement?.hasAttribute?.("zen-unsynced-window")
    );
  }

  isSyncedUnpinnedWindow(win) {
    return this.isSyncedWindow(win) && this.isUnpinnedWindowSyncEnabled();
  }

  /**
   * Finds the synced window/tab that currently owns the live browser contents
   * (`tab._zenContentsVisible === true`) for `syncId`.
   *
   * Respects both `zen.window-sync.enabled` and `zen.window-sync.sync-only-pinned-tabs`:
   * pinned tabs still sync across synced windows in pinned-only mode, whereas
   * unpinned tabs only resolve across windows in full sync mode.
   */
  findSyncedOwner(forWindow, syncId, { pinned = false } = {}) {
    if (!syncId || !this.isSyncedWindow(forWindow)) {
      return null;
    }
    if (!pinned && !this.isUnpinnedWindowSyncEnabled()) {
      return null;
    }
    for (const [win, hooks] of [...this.#windows]) {
      if (win === forWindow || !this.isSyncedWindow(win)) {
        continue;
      }
      if (typeof hooks?.findSyncedOwner !== "function") {
        continue;
      }
      try {
        const owner = hooks.findSyncedOwner(syncId);
        if (owner) {
          return owner;
        }
      } catch (e) {
        console.error("Zen Tab Archive: failed to resolve synced owner tab", e);
      }
    }
    return null;
  }

  /**
   * Aggregates synced unpinned tab protection, latest activity timestamps,
   * snooze deadlines, and live content ownership from all *other* synced windows.
   *
   * Returns `null` when unpinned window sync is inactive (e.g. window sync
   * disabled, `zen.window-sync.sync-only-pinned-tabs = true`, unsynced window,
   * or only one synced window is open).
   */
  getSyncedTabState(forWindow, { skipAudible = this.shouldSkipAudible(), extraProtectedSyncIds = null } = {}) {
    if (!this.isSyncedUnpinnedWindow(forWindow)) {
      return null;
    }
    const protectedSyncIds = new Set(extraProtectedSyncIds ?? []);
    const lastAccessedBySyncId = new Map();
    const snoozedUntilBySyncId = new Map();
    const keptAtBySyncId = new Map();
    const seenPendingBySyncId = new Map();
    const ownedByOtherSyncIds = new Set();
    const ownerUrlBySyncId = new Map();
    let otherSyncedCount = 0;

    for (const [win, hooks] of [...this.#windows]) {
      if (win === forWindow || !this.isSyncedUnpinnedWindow(win)) {
        continue;
      }
      otherSyncedCount++;
      try {
        if (typeof hooks?.getSyncedTabStates === "function") {
          const snap = hooks.getSyncedTabStates({ skipAudible });
          if (snap) {
            for (const syncId of snap.protectedSyncIds ?? []) {
              if (typeof syncId === "string" && syncId) {
                protectedSyncIds.add(syncId);
              }
            }
            for (const [syncId, ts] of snap.lastAccessedBySyncId ?? []) {
              if (typeof syncId === "string" && syncId && Number.isFinite(ts) && ts > 0) {
                const prev = lastAccessedBySyncId.get(syncId) || 0;
                if (ts > prev) {
                  lastAccessedBySyncId.set(syncId, ts);
                }
              }
            }
            for (const [syncId, ts] of snap.snoozedUntilBySyncId ?? []) {
              if (typeof syncId === "string" && syncId && Number.isFinite(ts) && ts > 0) {
                const prev = snoozedUntilBySyncId.get(syncId) || 0;
                if (ts > prev) {
                  snoozedUntilBySyncId.set(syncId, ts);
                }
              }
            }
            for (const [syncId, ts] of snap.keptAtBySyncId ?? []) {
              if (typeof syncId === "string" && syncId && Number.isFinite(ts) && ts > 0) {
                const prev = keptAtBySyncId.get(syncId) || 0;
                if (ts > prev) {
                  keptAtBySyncId.set(syncId, ts);
                }
              }
            }
            for (const [syncId, ts] of snap.seenPendingBySyncId ?? []) {
              if (typeof syncId === "string" && syncId && Number.isFinite(ts) && ts > 0) {
                const prev = seenPendingBySyncId.get(syncId) || 0;
                if (ts > prev) {
                  seenPendingBySyncId.set(syncId, ts);
                }
              }
            }
            if (typeof hooks?.scanAndArchive === "function") {
              for (const syncId of snap.ownedSyncIds ?? []) {
                if (typeof syncId === "string" && syncId) {
                  ownedByOtherSyncIds.add(syncId);
                }
              }
            }
            for (const [syncId, url] of snap.ownerUrlBySyncId ?? []) {
              if (typeof syncId === "string" && syncId && typeof url === "string" && url) {
                ownerUrlBySyncId.set(syncId, url);
              }
            }
          }
          continue;
        }
        if (typeof hooks?.getProtectedSyncIds === "function") {
          for (const syncId of hooks.getProtectedSyncIds({ skipAudible }) ?? []) {
            if (typeof syncId === "string" && syncId) {
              protectedSyncIds.add(syncId);
            }
          }
        }
      } catch (e) {
        console.error("Zen Tab Archive: failed to collect synced tab state", e);
      }
    }

    if (!otherSyncedCount && !protectedSyncIds.size) {
      return null;
    }
    return {
      protectedSyncIds,
      lastAccessedBySyncId,
      snoozedUntilBySyncId,
      keptAtBySyncId,
      seenPendingBySyncId,
      ownedByOtherSyncIds,
      ownerUrlBySyncId,
    };
  }

  /**
   * Propagates per-tab protection/activity updates (excluded, snooze, touch)
   * from `sourceWindow` to all other synced unpinned windows.
   */
  propagateSyncedTabState(sourceWindow, updates) {
    if (!Array.isArray(updates) || !updates.length || !this.isSyncedUnpinnedWindow(sourceWindow)) {
      return;
    }
    for (const [win, hooks] of [...this.#windows]) {
      if (win === sourceWindow || !this.isSyncedUnpinnedWindow(win)) {
        continue;
      }
      if (typeof hooks?.applySyncedTabState !== "function") {
        continue;
      }
      try {
        hooks.applySyncedTabState(updates);
      } catch (e) {
        console.error("Zen Tab Archive: failed to propagate synced tab state", e);
      }
    }
  }

  // --- Window registry & Restoring -------------------------------------------

  ensureActive() {
    if (this.#shuttingDown) {
      return;
    }
    this.#deactivated = false;
    this.#registerL10n();
    if (!this.#urlbarProvider) {
      this.#registerUrlbarProvider();
    }
  }

  registerWindow(window, hooks) {
    if (lazy.PrivateBrowsingUtils.isWindowPrivate(window)) {
      return;
    }
    const wasEmpty = this.#windows.size === 0;
    this.#deactivated = false;
    this.#windows.set(window, hooks);
    if (wasEmpty && !this.#shuttingDown) {
      this.ensureActive();
      this.#rescheduleTimer();
    }
  }

  unregisterWindow(window, { deactivateIfEmpty = false } = {}) {
    this.#windows.delete(window);
    if (deactivateIfEmpty && this.#windows.size === 0) {
      this.#deactivated = true;
      this.#sweepTimer.cancel();
      this.#startupTimer.cancel();
      this.#unregisterUrlbarProvider();
      this.#unregisterL10n();
    }
  }

  startupDone() {
    if (this.#startupDone || this.#deactivated || this.#shuttingDown) {
      return;
    }
    this.#startupDone = true;
    this.#startupTimer.cancel();
    this.#startupTimer.initWithCallback(
      () => {
        this.prune().catch(console.error);
        this.runAutoArchiveSweep().catch(console.error);
      },
      STARTUP_SWEEP_DELAY_MS,
      Ci.nsITimer.TYPE_ONE_SHOT
    );
  }

  #pickWindow(preferred) {
    if (preferred && !preferred.closed && this.#windows.has(preferred)) {
      return preferred;
    }
    const top = lazy.BrowserWindowTracker.getTopWindow({ private: false });
    if (top && !top.closed && this.#windows.has(top)) {
      return top;
    }
    for (const win of this.#windows.keys()) {
      if (!win.closed) {
        return win;
      }
    }
    return null;
  }

  /**
   * Restores one or more archived entries into a browser window.
   * Respects `zen.tab-archive.remove-on-restore` unless overridden.
   * Only entries that actually succeeded in restoring are removed.
   *
   * @param {string[]} ids
   * @param {{
   *   window?: Window,
   *   targetWorkspaceId?: string|null,
   *   select?: boolean,
   *   selectedId?: string|null,
   *   keepLibraryOpen?: boolean,
   *   removeEntry?: boolean,
   * }} [options]
   * @returns {Promise<object[]>} Restored entries
   */
  restore(ids, options = {}) {
    return this.#enqueue(async () => {
      await this.load();
      const set = new Set(ids);
      const targets = this.entries.filter(entry => set.has(entry.id));
      if (!targets.length) {
        return [];
      }
      const win = this.#pickWindow(options.window);
      const hooks = win ? this.#windows.get(win) : null;
      if (!hooks?.restoreEntries) {
        throw new Error("No available browser window to restore tabs");
      }
      const select = options.select ?? this.shouldSelectOnRestore();
      const restored = await hooks.restoreEntries(targets, {
        targetWorkspaceId: options.targetWorkspaceId ?? null,
        select,
        selectedId: options.selectedId ?? null,
        keepLibraryOpen: !!options.keepLibraryOpen,
        restoreSplitViews: options.restoreSplitViews ?? true,
      });

      const restoredEntries = Array.isArray(restored) ? restored : targets;
      const restoredIds = new Set(restoredEntries.map(entry => entry.id));
      const shouldRemove = options.removeEntry ?? this.shouldRemoveOnRestore();
      if (shouldRemove && restoredIds.size) {
        await this.#commit(
          this.entries.filter(entry => !restoredIds.has(entry.id)),
          { ignoreWriteFailure: true }
        );
      }
      return restoredEntries;
    });
  }

  // --- Auto-archive scheduler ------------------------------------------------

  #flushDirty() {
    if (!this.#dirty) {
      return Promise.resolve();
    }
    return this.#enqueue(async () => {
      if (this.#dirty) {
        try {
          await this.#save(this.entries);
          if (!this.isAutoArchiveEnabled() && this.getRetentionMs() === null) {
            this.#rescheduleTimer();
          }
        } catch (e) {
          console.error(e);
        }
      }
    });
  }

  #computeSweepIntervalMs() {
    if (!this.isAutoArchiveEnabled()) {
      return DEFAULT_SWEEP_INTERVAL_MS;
    }
    let shortest = this.getThresholdMs();
    for (const setting of Object.values(this.workspaceSettings)) {
      if (setting?.mode === "custom") {
        const parsed = parseDuration(setting.archiveAfter);
        if (typeof parsed === "number" && parsed > 0) {
          shortest = Math.min(shortest, Math.max(MIN_ARCHIVE_AFTER_MS, parsed));
        }
      }
    }
    return Math.max(MIN_SWEEP_INTERVAL_MS, Math.min(DEFAULT_SWEEP_INTERVAL_MS, Math.floor(shortest / 4)));
  }

  #rescheduleTimer() {
    this.#sweepTimer.cancel();
    if (this.#shuttingDown || this.#deactivated) {
      return;
    }
    if (!this.isAutoArchiveEnabled() && this.getRetentionMs() === null && !this.#dirty) {
      return;
    }
    const interval = this.#computeSweepIntervalMs();
    this.#sweepTimer.initWithCallback(
      () => {
        this.#flushDirty().catch(console.error);
        this.prune().catch(console.error);
        this.runAutoArchiveSweep().catch(console.error);
      },
      interval,
      Ci.nsITimer.TYPE_REPEATING_SLACK
    );
  }

  refreshPendingBuckets({ notifyNew = false } = {}) {
    for (const [win, hooks] of [...this.#windows]) {
      if (win.closed || !hooks?.refreshPendingBucket) {
        continue;
      }
      try {
        hooks.refreshPendingBucket({ notifyNew });
      } catch (e) {
        console.error("Zen Tab Archive: failed to refresh pending bucket", e);
      }
    }
  }

  #notifyUrlbarSuggestionsChanged() {
    for (const [win, hooks] of [...this.#windows]) {
      if (win.closed || !hooks?.onUrlbarSuggestionsChanged) {
        continue;
      }
      try {
        hooks.onUrlbarSuggestionsChanged();
      } catch (e) {
        console.error("Zen Tab Archive: failed to refresh URL bar suggestions", e);
      }
    }
  }

  /**
   * Runs one auto-archive pass across all registered normal windows (or a single workspace).
   * Returns the total number of tabs archived (0 when ask-before-archive queues tabs instead).
   *
   * @param {{ force?: boolean, workspaceId?: string|null }} [options]
   */
  async runAutoArchiveSweep({ force = false, workspaceId = null } = {}) {
    if (this.#shuttingDown || (!force && (!this.#startupDone || !this.isAutoArchiveEnabled()))) {
      return 0;
    }
    while (this.#sweepPromise) {
      if (!force) {
        return 0;
      }
      await this.#sweepPromise;
      if (this.#shuttingDown) {
        return 0;
      }
    }

    const run = (async () => {
      await this.load();
      const skipAudible = this.shouldSkipAudible();
      const excludedDomains = this.getExcludedDomains();
      const excludedUrls = this.getExcludedUrls();
      const askBeforeArchive = !force && this.shouldAskBeforeArchive();
      const showToast = force ? true : this.shouldShowAutoToast();
      const getThresholdMs = desc => {
        const wsId = desc?.workspaceId ?? null;
        if (workspaceId && wsId !== workspaceId) {
          return null;
        }
        return this.getEffectiveThresholdMs(wsId, {
          ignoreGlobalEnabled: force,
          ignoreSpaceDisabled: force && !!workspaceId,
        });
      };
      let archivedCount = 0;
      const windows = [...this.#windows];
      const syncedWindows = windows.filter(([win]) => this.isSyncedUnpinnedWindow(win));
      const topWindow = syncedWindows.length > 1 ? this.#pickWindow() : null;
      const toastOwnerWin =
        syncedWindows.length > 1
          ? syncedWindows.some(([win]) => win === topWindow)
            ? topWindow
            : syncedWindows[0][0]
          : null;
      const archivedSyncIds = new Set();

      for (const [win, hooks] of windows) {
        if (win.closed || !hooks?.scanAndArchive) {
          continue;
        }
        const isSynced = this.isSyncedUnpinnedWindow(win);
        const syncedTabState = isSynced
          ? this.getSyncedTabState(win, { skipAudible, extraProtectedSyncIds: archivedSyncIds })
          : null;
        const winProtectedSyncIds = syncedTabState?.protectedSyncIds ?? new Set();
        const baselineProtected = new Set(winProtectedSyncIds);
        const winShowToast =
          askBeforeArchive && isSynced && toastOwnerWin ? showToast && win === toastOwnerWin : showToast;
        try {
          const entries = await hooks.scanAndArchive({
            workspaceId,
            getThresholdMs,
            skipAudible,
            excludedDomains,
            excludedUrls,
            protectedSyncIds: winProtectedSyncIds,
            syncedTabState,
            showToast: winShowToast,
            askBeforeArchive,
          });
          if (isSynced) {
            for (const syncId of winProtectedSyncIds) {
              if (!baselineProtected.has(syncId)) {
                archivedSyncIds.add(syncId);
              }
            }
          }
          if (entries?.length) {
            archivedCount += entries.length;
            if (isSynced) {
              for (const entry of entries) {
                if (typeof entry?._syncId === "string" && entry._syncId) {
                  archivedSyncIds.add(entry._syncId);
                }
              }
            }
          }
        } catch (e) {
          console.error("Zen Tab Archive: auto-archive sweep failed in window", e);
        }
      }
      return archivedCount;
    })();

    this.#sweepPromise = run;
    try {
      return await run;
    } finally {
      if (this.#sweepPromise === run) {
        this.#sweepPromise = null;
      }
    }
  }

  // --- nsIObserver -----------------------------------------------------------

  observe(_subject, topic, data) {
    if (topic === "nsPref:changed") {
      if (this.#deactivated) {
        return;
      }
      if (data === PREF_BRANCH + "archive-after") {
        this.#rescheduleTimer();
        // Don't immediately sweep with a stale default when switching to "custom".
        const val = Services.prefs.getStringPref(data, "").trim().toLowerCase();
        if (val !== "custom" && this.#startupDone && this.isAutoArchiveEnabled()) {
          this.runAutoArchiveSweep().catch(console.error);
        } else {
          this.refreshPendingBuckets({ notifyNew: false });
        }
      } else if (data === PREF_BRANCH + "custom-archive-after") {
        this.#rescheduleTimer();
        const mode = Services.prefs
          .getStringPref(PREF_BRANCH + "archive-after", "12h")
          .trim()
          .toLowerCase();
        if (
          mode === "custom" &&
          !this.#hasInvalidCustomArchiveAfter() &&
          this.#startupDone &&
          this.isAutoArchiveEnabled()
        ) {
          this.runAutoArchiveSweep().catch(console.error);
        } else {
          this.refreshPendingBuckets({ notifyNew: false });
        }
      } else if (data === PREF_BRANCH + "enabled") {
        this.#rescheduleTimer();
        if (this.#startupDone && this.isAutoArchiveEnabled()) {
          this.runAutoArchiveSweep().catch(console.error);
        } else {
          this.refreshPendingBuckets({ notifyNew: false });
        }
      } else if (data === PREF_BRANCH + "urlbar-suggestions") {
        this.#notifyUrlbarSuggestionsChanged();
      } else if (
        data === PREF_BRANCH + "ask-before-archive" ||
        data === PREF_BRANCH + "excluded-domains" ||
        data === PREF_BRANCH + "excluded-urls" ||
        data === PREF_BRANCH + "skip-audible"
      ) {
        this.refreshPendingBuckets({ notifyNew: false });
      } else if (data === PREF_BRANCH + "retention") {
        this.#rescheduleTimer();
        // Don't immediately prune with a stale default when switching to "custom".
        const val = Services.prefs.getStringPref(data, "").trim().toLowerCase();
        if (val !== "custom") {
          this.prune().catch(console.error);
        }
      } else if (data === PREF_BRANCH + "custom-retention") {
        this.#rescheduleTimer();
        const mode = Services.prefs
          .getStringPref(PREF_BRANCH + "retention", "30d")
          .trim()
          .toLowerCase();
        const raw = Services.prefs.getStringPref(data, "");
        if (mode === "custom" && parseDuration(raw) !== undefined) {
          this.prune().catch(console.error);
        }
      }
      return;
    }
    if (topic === "wake_notification") {
      if (this.#deactivated) {
        return;
      }
      if (this.#startupDone) {
        this.#flushDirty().catch(console.error);
        this.prune().catch(console.error);
        this.runAutoArchiveSweep().catch(console.error);
      }
      return;
    }
    if (topic === "quit-application-granted") {
      this.#shuttingDown = true;
      this.#sweepTimer.cancel();
      this.#startupTimer.cancel();
      this.#unregisterUrlbarProvider();
      Services.obs.removeObserver(this, "wake_notification");
      Services.obs.removeObserver(this, "quit-application-granted");
      Services.prefs.removeObserver(PREF_BRANCH, this);
      if (this.#dirty && !lazy.AsyncShutdown?.profileBeforeChange) {
        this.#save(this.entries).catch(console.error);
      }
    }
  }
}

export const TabArchive = new TabArchiveStore();
