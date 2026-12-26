/* Zen Tab Archive: shared archive store, retention pruner, and auto-archive scheduler.
 *
 * One singleton instance is shared across every browser window. Archived tabs
 * (with full SessionStore state) are stored in <profile>/zen-tab-archive.json
 * so they survive restarts.
 */

import {
  ARCHIVE_RESTRICT_TOKEN,
  ARCHIVE_RESULT_SOURCE,
  ARCHIVE_SEARCH_MODE_KEYWORDS,
  DEFAULT_ARCHIVE_AFTER_MS,
  DEFAULT_RETENTION_MS,
  MIN_ARCHIVE_AFTER_MS,
  MS,
  URLBAR_MAX_SEARCH_MODE_RESULTS,
  byArchivedAtDesc,
  dedupeArchiveEntries,
  extractDomainForExclusion,
  extractUrlForExclusion,
  formatDurationShort,
  isSafeIcon,
  isUrlExcludedByDomain,
  isUrlExcludedByUrlList,
  matchArchivedEntriesForUrlbar,
  parseDomainExclusionList,
  parseDuration,
  parseUrlExclusionList,
  parseUrlbarArchiveQuery,
  patchUrlbarShared,
  pruneEntries,
  resolveDurationMs,
  resolveSpaceThresholdMs,
  updateExclusionList,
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
const URLBAR_PROVIDER_NAME = "ZenTabArchiveUrlbarProvider";
const URLBAR_DYNAMIC_TYPE = "zen-tab-archive";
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

  // --- URL Bar Provider ------------------------------------------------------

  #registerUrlbarProvider() {
    try {
      if (typeof ChromeUtils?.importESModule !== "function") {
        return;
      }
      const { ProvidersManager } = ChromeUtils.importESModule(
        "moz-src:///browser/components/urlbar/UrlbarProvidersManager.sys.mjs"
      );
      const { UrlbarProvider } = ChromeUtils.importESModule(
        "moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs"
      );
      const { UrlbarShared } = ChromeUtils.importESModule(
        "chrome://browser/content/urlbar/UrlbarShared.mjs"
      );
      const { UrlbarResult } = ChromeUtils.importESModule(
        "chrome://browser/content/urlbar/UrlbarResult.mjs"
      );
      let UrlbarTokenizer = null;
      try {
        ({ UrlbarTokenizer } = ChromeUtils.importESModule(
          "moz-src:///browser/components/urlbar/UrlbarTokenizer.sys.mjs"
        ));
      } catch {}

      const manager = ProvidersManager?.getInstanceForSap?.("urlbar");
      if (!manager || !UrlbarProvider || !UrlbarShared || !UrlbarResult) {
        return;
      }
      if (manager.getProvider?.(URLBAR_PROVIDER_NAME)) {
        return;
      }

      const store = this;
      const unpatchShared = patchUrlbarShared(UrlbarShared, () => store.shouldSuggestInUrlbar());

      // Hook UrlbarTokenizer so `@` dropdown & `@ar`/`@archive` autofill offer
      // `@archived` natively alongside @tabs, @bookmarks, @history, @actions, @spaces.
      // Return a shallow Map copy so UrlbarTokenizer's internal cache is never mutated.
      const cleanups = [unpatchShared];
      let origGetKeywords = null;
      if (typeof UrlbarTokenizer?.getL10nRestrictKeywords === "function") {
        origGetKeywords = UrlbarTokenizer.getL10nRestrictKeywords.bind(UrlbarTokenizer);
        UrlbarTokenizer.getL10nRestrictKeywords = async () => {
          const base = await origGetKeywords();
          if (!(base instanceof Map)) {
            return base;
          }
          const copy = new Map(base);
          if (store.shouldSuggestInUrlbar()) {
            copy.set(ARCHIVE_RESTRICT_TOKEN, [...ARCHIVE_SEARCH_MODE_KEYWORDS]);
          } else {
            copy.delete(ARCHIVE_RESTRICT_TOKEN);
          }
          return copy;
        };
        cleanups.push(() => {
          UrlbarTokenizer.getL10nRestrictKeywords = origGetKeywords;
        });
      }

      // Suppress `@Archived` in private windows where Zen Tab Archive is inactive.
      const restrictProvider = manager.getProvider?.("UrlbarProviderRestrictKeywords");
      if (typeof restrictProvider?.startQuery === "function") {
        const origStartQuery = restrictProvider.startQuery;
        restrictProvider.startQuery = function (queryContext, addCallback, controller) {
          if (!queryContext?.isPrivate) {
            return origStartQuery.call(this, queryContext, addCallback, controller);
          }
          const filteredAdd = (prov, result) => {
            if (result?.payload?.keyword === ARCHIVE_RESTRICT_TOKEN) {
              return;
            }
            addCallback(prov, result);
          };
          return origStartQuery.call(this, queryContext, filteredAdd, controller);
        };
        cleanups.push(() => {
          restrictProvider.startQuery = origStartQuery;
        });
      }

      const autofillProvider = manager.getProvider?.("UrlbarProviderRestrictKeywordsAutofill");
      if (typeof autofillProvider?.isActive === "function") {
        const origIsActive = autofillProvider.isActive;
        const origStartQuery = autofillProvider.startQuery;
        autofillProvider.isActive = async function (queryContext) {
          if (
            queryContext?.isPrivate &&
            origGetKeywords &&
            typeof queryContext.searchString === "string"
          ) {
            const trimmed = queryContext.searchString.trim().toLowerCase();
            const base = await origGetKeywords();
            const matchesBase =
              base instanceof Map &&
              [...base.values()]
                .flat()
                .some(kw => `@${String(kw).toLowerCase()}`.startsWith(trimmed));
            if (!matchesBase) {
              return false;
            }
          }
          return origIsActive.call(this, queryContext);
        };
        if (typeof origStartQuery === "function") {
          autofillProvider.startQuery = function (queryContext, addCallback, controller) {
            if (!queryContext?.isPrivate) {
              return origStartQuery.call(this, queryContext, addCallback, controller);
            }
            const filteredAdd = (prov, result) => {
              if (result?.payload?.keyword === ARCHIVE_RESTRICT_TOKEN) {
                return;
              }
              addCallback(prov, result);
            };
            return origStartQuery.call(this, queryContext, filteredAdd, controller);
          };
        }
        cleanups.push(() => {
          autofillProvider.isActive = origIsActive;
          if (typeof origStartQuery === "function") {
            autofillProvider.startQuery = origStartQuery;
          }
        });
      }

      class ZenTabArchiveUrlbarProvider extends UrlbarProvider {
        get name() {
          return URLBAR_PROVIDER_NAME;
        }

        get type() {
          return UrlbarShared.PROVIDER_TYPE.PROFILE;
        }

        getPriority() {
          return 0;
        }

        async isActive(queryContext) {
          if (queryContext.isPrivate || !store.shouldSuggestInUrlbar()) {
            return false;
          }
          const inSearchMode = queryContext.searchMode?.source === ARCHIVE_RESULT_SOURCE;
          if (inSearchMode) {
            queryContext.maxResults = Math.max(
              queryContext.maxResults || 0,
              URLBAR_MAX_SEARCH_MODE_RESULTS
            );
            return true;
          }
          if (queryContext.searchMode || queryContext.restrictSource) {
            return false;
          }
          return Boolean(parseUrlbarArchiveQuery(queryContext.searchString));
        }

        async startQuery(queryContext, addCallback, controller) {
          await store.load().catch(() => {});
          if (queryContext.canceled) {
            return;
          }
          const win =
            controller?.browserWindow ??
            lazy.BrowserWindowTracker.getTopWindow({ private: false });
          if (!win || win.closed) {
            return;
          }
          const activeWorkspaceId = win.gZenWorkspaces?.activeWorkspace || "";
          const inSearchMode = queryContext.searchMode?.source === ARCHIVE_RESULT_SOURCE;
          if (inSearchMode) {
            queryContext.maxResults = Math.max(
              queryContext.maxResults || 0,
              URLBAR_MAX_SEARCH_MODE_RESULTS
            );
          }
          const { isPrefixed, tokens, entries } = matchArchivedEntriesForUrlbar(store.entries, {
            activeWorkspaceId,
            searchString: queryContext.searchString,
            inSearchMode,
          });
          if (!entries.length) {
            return;
          }

          const highlightTokens = tokens.map(t => ({ value: t, lowerCaseValue: t }));
          const now = Date.now();
          const maxLen = UrlbarShared.MAX_TEXT_LENGTH || 255;

          entries.forEach((entry, index) => {
            const title = (entry.title || entry.url || "").slice(0, maxLen);
            const displayUrl = (
              UrlbarShared.prepareUrlForDisplay?.(entry.url) ||
              entry.url ||
              ""
            ).slice(0, maxLen);
            const icon = isSafeIcon(entry.icon)
              ? entry.icon
              : UrlbarShared.getIconForUrl?.(entry.url) ||
                "chrome://global/skin/icons/defaultFavicon.svg";
            const badgeAge = formatDurationShort(Math.max(0, now - entry.archivedAt)) || "";

            const titleHighlights = highlightTokens.length
              ? UrlbarShared.getTokenMatches?.(
                  highlightTokens,
                  title,
                  UrlbarShared.HIGHLIGHT.TYPED
                ) || []
              : [];
            const urlHighlights = highlightTokens.length
              ? UrlbarShared.getTokenMatches?.(
                  highlightTokens,
                  displayUrl,
                  UrlbarShared.HIGHLIGHT.TYPED
                ) || []
              : [];

            // Local search modes drop `heuristic: true` results in UrlbarProvidersManager
            // unless they are autofill or ZEN_ACTIONS, so keep all entries non-heuristic.
            // Use OTHER_LOCAL for explicit `arc ` queries so disabling suggest.openpage
            // doesn't block them.
            const source = inSearchMode
              ? ARCHIVE_RESULT_SOURCE
              : isPrefixed
                ? (UrlbarShared.RESULT_SOURCE.OTHER_LOCAL ?? UrlbarShared.RESULT_SOURCE.TABS)
                : UrlbarShared.RESULT_SOURCE.TABS;
            const suggestedIndex = inSearchMode ? index : (isPrefixed ? 1 : 2) + index;

            addCallback(
              this,
              new UrlbarResult({
                type: UrlbarShared.RESULT_TYPE.DYNAMIC,
                source,
                heuristic: false,
                suggestedIndex,
                payload: {
                  dynamicType: URLBAR_DYNAMIC_TYPE,
                  archiveId: entry.id,
                  input: entry.url,
                  title,
                  displayUrl,
                  icon,
                  badgeAge,
                  titleHighlights,
                  urlHighlights,
                },
              })
            );
          });
        }

        getViewTemplate() {
          return {
            attributes: {
              selectable: true,
            },
            children: [
              {
                name: "icon",
                tag: "img",
                classList: ["urlbarView-favicon"],
              },
              {
                name: "content",
                tag: "span",
                classList: ["zen-tab-archive-urlbar-content"],
                children: [
                  {
                    name: "title",
                    tag: "span",
                    classList: ["urlbarView-title"],
                  },
                  {
                    name: "sep",
                    tag: "span",
                    classList: ["urlbarView-title-separator"],
                  },
                  {
                    name: "url",
                    tag: "span",
                    classList: ["urlbarView-url"],
                  },
                ],
              },
              {
                name: "badge",
                tag: "span",
                classList: ["urlbarView-prettyName", "zen-tab-archive-urlbar-badge"],
                children: [
                  {
                    name: "badgeIcon",
                    tag: "img",
                    attributes: {
                      src: "chrome://browser/skin/zen-icons/save.svg",
                    },
                  },
                  {
                    name: "badgeText",
                    tag: "span",
                  },
                ],
              },
            ],
          };
        }

        getViewUpdate(result) {
          const { title, displayUrl, icon, badgeAge, titleHighlights, urlHighlights } =
            result.payload;
          const hideUrl = !displayUrl || displayUrl === title;
          return {
            icon: {
              attributes: {
                src: icon,
              },
            },
            title: {
              textContent: title,
              highlights: titleHighlights,
            },
            sep: {
              attributes: {
                hidden: hideUrl,
              },
            },
            url: {
              textContent: displayUrl,
              highlights: urlHighlights,
              attributes: {
                dir: "ltr",
                hidden: hideUrl,
              },
            },
            badgeText: {
              l10n: badgeAge
                ? { id: "zen-tab-archive-urlbar-badge-age", args: { age: badgeAge } }
                : { id: "zen-tab-archive-urlbar-badge" },
            },
          };
        }

        onEngagement(_queryContext, controller, details) {
          const archiveId = details?.result?.payload?.archiveId;
          if (!archiveId) {
            return;
          }
          const win =
            details?.element?.documentGlobal ??
            controller?.browserWindow ??
            lazy.BrowserWindowTracker.getTopWindow({ private: false });
          const where = details?.event ? controller?.whereToOpen?.(details.event) : "current";
          const background = where === "tabshifted";
          if (!background) {
            win?.gBrowser?.selectedBrowser?.focus?.();
          }
          store.restore([archiveId], { window: win, select: !background }).catch(e => {
            console.error("Zen Tab Archive: urlbar restore failed", e);
            win?.gZenTabArchive?.showRestoreFailedToast?.();
          });
        }
      }

      const provider = new ZenTabArchiveUrlbarProvider();
      manager.registerProvider(provider);
      this.#urlbarProvider = { manager, provider, cleanups };
    } catch (e) {
      console.warn("Zen Tab Archive: URL bar suggestions unavailable in this build", e);
    }
  }

  #unregisterUrlbarProvider() {
    if (!this.#urlbarProvider) {
      return;
    }
    try {
      this.#urlbarProvider.manager?.unregisterProvider?.(this.#urlbarProvider.provider);
      for (const cleanup of [...(this.#urlbarProvider.cleanups ?? [])].reverse()) {
        try {
          cleanup();
        } catch {}
      }
    } catch {}
    this.#urlbarProvider = null;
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
      await this.load();
      const ids = new Set(this.entries.map(entry => entry.id));
      for (const entry of entries) {
        if (!validEntry(entry) || ids.has(entry.id)) {
          throw new Error("Invalid or duplicate archive entry");
        }
        ids.add(entry.id);
      }
      const combined = this.shouldDeduplicate()
        ? dedupeArchiveEntries(entries, this.entries).entries
        : [...entries, ...this.entries];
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

  // --- Window registry & Restoring -------------------------------------------

  registerWindow(window, hooks) {
    if (lazy.PrivateBrowsingUtils.isWindowPrivate(window)) {
      return;
    }
    const wasEmpty = this.#windows.size === 0;
    this.#deactivated = false;
    this.#windows.set(window, hooks);
    if (wasEmpty && !this.#shuttingDown) {
      if (!this.#urlbarProvider) {
        this.#registerUrlbarProvider();
      }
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
    }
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
    if (this.#shuttingDown || this.#deactivated) {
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

      for (const [win, hooks] of [...this.#windows]) {
        if (win.closed || !hooks?.scanAndArchive) {
          continue;
        }
        try {
          const entries = await hooks.scanAndArchive({
            workspaceId,
            getThresholdMs,
            skipAudible,
            excludedDomains,
            excludedUrls,
            showToast,
            askBeforeArchive,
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
      if (this.#deactivated) {
        return;
      }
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
        } else {
          this.refreshPendingBuckets({ notifyNew: false });
        }
      } else if (
        data === PREF_BRANCH + "ask-before-archive" ||
        data === PREF_BRANCH + "excluded-domains" ||
        data === PREF_BRANCH + "excluded-urls" ||
        data === PREF_BRANCH + "skip-audible"
      ) {
        this.refreshPendingBuckets({ notifyNew: false });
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
