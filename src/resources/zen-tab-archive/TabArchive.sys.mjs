/* Zen Tab Archive: shared archive store, retention pruner, and auto-archive scheduler.
 *
 * One singleton instance is shared across every browser window. Archived tabs
 * (with full SessionStore state) are stored in <profile>/zen-tab-archive.json
 * so they survive restarts.
 */

import {
  DEFAULT_ARCHIVE_AFTER_MS,
  DEFAULT_RETENTION_MS,
  MIN_ARCHIVE_AFTER_MS,
  MS,
  byArchivedAtDesc,
  parseDuration,
  pruneEntries,
  resolveDurationMs,
  resolveSpaceThresholdMs,
  validEntry,
  validWorkspaceSetting,
  validWorkspaceSettings,
} from "./ArchiveLogic.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const FILE_NAME = "zen-tab-archive.json";
const FILE_VERSION = 1;
const PREF_BRANCH = "zen.tab-archive.";
const CHANGED_TOPIC = "zen-tab-archive-changed";
const L10N_SOURCE = "zen-tab-archive";
const L10N_LOCALES = ["en-US"];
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
  #loaded = null;
  #dirty = false;
  #queue = Promise.resolve();
  #windows = new Map();
  #sweepTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  #startupTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  #startupDone = false;
  #shuttingDown = false;
  #sweepPromise = null;
  #registeredL10nLocales = new Set();

  constructor() {
    this.#registerL10n();
    this.#registerShutdownBlocker();
    Services.obs.addObserver(this, "intl:app-locales-changed");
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

  getRetentionMs() {
    const prefValue = Services.prefs.getStringPref(PREF_BRANCH + "retention", "30d");
    const customValue = Services.prefs.getStringPref(PREF_BRANCH + "custom-retention", "30d");
    return resolveDurationMs(prefValue, customValue, DEFAULT_RETENTION_MS, {
      allowNever: true,
      minMs: MS.h,
    });
  }

  shouldRemoveOnRestore() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "remove-on-restore", true);
  }

  shouldSkipAudible() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "skip-audible", true);
  }

  shouldSelectOnRestore() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "select-on-restore", true);
  }

  shouldShowAutoToast() {
    return Services.prefs.getBoolPref(PREF_BRANCH + "show-auto-toast", true);
  }

  // --- Localization ----------------------------------------------------------

  #l10nLocales() {
    const locales = new Set(L10N_LOCALES);
    for (const list of [Services.locale?.availableLocales, Services.locale?.appLocalesAsBCP47]) {
      if (Array.isArray(list)) {
        for (const loc of list) {
          if (typeof loc === "string" && loc) {
            locales.add(loc);
          }
        }
      }
    }
    return [...locales];
  }

  #registerL10n() {
    try {
      const registry = L10nRegistry.getInstance();
      const locales = this.#l10nLocales();
      const alreadyRegistered = registry.hasSource(L10N_SOURCE);
      if (alreadyRegistered && locales.every(loc => this.#registeredL10nLocales.has(loc))) {
        return;
      }
      const prePath = `${RESOURCE_URL}locales/en-US/`;
      const source = new L10nFileSource(L10N_SOURCE, "app", locales, prePath, {}, [
        `${prePath}zen-tab-archive.ftl`,
      ]);
      // Record before mutating the registry so any synchronous intl:app-locales-changed
      // notification cannot re-enter and loop.
      this.#registeredL10nLocales = new Set(locales);
      if (alreadyRegistered) {
        registry.updateSources([source]);
      } else {
        registry.registerSources([source]);
      }
    } catch (e) {
      console.error("Zen Tab Archive: could not register strings", e);
    }
  }

  // --- Persistence -----------------------------------------------------------

  load() {
    this.#loaded ??= (async () => {
      try {
        const data = await IOUtils.readJSON(this.#path);
        if (
          data?.version > FILE_VERSION ||
          !Array.isArray(data?.entries) ||
          !data.entries.every(validEntry) ||
          !validWorkspaceSettings(data.workspaceSettings)
        ) {
          throw new Error(`Invalid or unsupported ${FILE_NAME}`);
        }
        this.entries = [...data.entries].sort(byArchivedAtDesc);
        this.workspaceSettings = data.workspaceSettings
          ? structuredClone(data.workspaceSettings)
          : {};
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
    await IOUtils.writeJSON(this.#path, data, { tmpPath: `${this.#path}.tmp` });
    this.#dirty = false;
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
      await this.load();
      const ids = new Set(this.entries.map(entry => entry.id));
      for (const entry of entries) {
        if (!validEntry(entry) || ids.has(entry.id)) {
          throw new Error("Invalid or duplicate archive entry");
        }
        ids.add(entry.id);
      }
      const { kept } = pruneEntries([...entries, ...this.entries], this.getRetentionMs());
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

  // --- Window registry & Restoring -------------------------------------------

  registerWindow(window, hooks) {
    if (lazy.PrivateBrowsingUtils.isWindowPrivate(window)) {
      return;
    }
    this.#windows.set(window, hooks);
  }

  unregisterWindow(window) {
    this.#windows.delete(window);
  }

  startupDone() {
    if (this.#startupDone) {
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
        await this.#save(this.entries).catch(console.error);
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
    if (this.#shuttingDown) {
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

  /**
   * Runs one auto-archive pass across all registered normal windows (or a single workspace).
   * Returns the total number of tabs archived.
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

      for (const [win, hooks] of [...this.#windows]) {
        if (win.closed || !hooks?.scanAndArchive) {
          continue;
        }
        try {
          const entries = await hooks.scanAndArchive({
            workspaceId,
            getThresholdMs,
            skipAudible,
            showToast,
          });
          if (entries?.length) {
            archivedCount += entries.length;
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
      if (data === PREF_BRANCH + "archive-after") {
        this.#rescheduleTimer();
        // Don't immediately sweep with a stale default when switching to "custom".
        const val = Services.prefs.getStringPref(data, "").trim().toLowerCase();
        if (val !== "custom" && this.#startupDone && this.isAutoArchiveEnabled()) {
          this.runAutoArchiveSweep().catch(console.error);
        }
      } else if (data === PREF_BRANCH + "custom-archive-after" || data === PREF_BRANCH + "enabled") {
        this.#rescheduleTimer();
        if (this.#startupDone && this.isAutoArchiveEnabled()) {
          this.runAutoArchiveSweep().catch(console.error);
        }
      } else if (data === PREF_BRANCH + "retention") {
        // Don't immediately prune with a stale default when switching to "custom".
        const val = Services.prefs.getStringPref(data, "").trim().toLowerCase();
        if (val !== "custom") {
          this.prune().catch(console.error);
        }
      } else if (data === PREF_BRANCH + "custom-retention") {
        this.prune().catch(console.error);
      }
      return;
    }
    if (topic === "intl:app-locales-changed") {
      if (!this.#shuttingDown) {
        this.#registerL10n();
      }
      return;
    }
    if (topic === "wake_notification") {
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
      Services.obs.removeObserver(this, "intl:app-locales-changed");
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
