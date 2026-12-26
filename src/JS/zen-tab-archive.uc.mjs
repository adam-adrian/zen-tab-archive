// ==UserScript==
// @name           Zen Tab Archive
// @description    Arc-style auto-archiving for inactive tabs in Zen Browser, with a dedicated Archived tab in Zen Library.
// @version        0.1.0
// @include        main
// ==/UserScript==

/*
 * Automatically archives inactive unpinned tabs after a configurable duration
 * (default 12 hours, like Arc) and stores them with full SessionStore state
 * in <profile>/zen-tab-archive.json.
 *
 * View, search, filter by Space, and restore archived tabs in Zen Library >
 * Archived. Also supports manual archiving from the tab context menu or via
 * Alt+Shift+A (customizable in about:keyboard).
 */

const BASE_RES = import.meta.url.startsWith("chrome://sine/")
  ? new URL("../resources/zen-tab-archive/", import.meta.url).href
  : "chrome://userchrome/content/zen-tab-archive/";

const { TabArchive } = ChromeUtils.importESModule(`${BASE_RES}TabArchive.sys.mjs`);
const {
  ARCHIVE_RESTRICT_TOKEN,
  ARCHIVE_RESULT_SOURCE,
  MIN_ARCHIVE_AFTER_MS,
  MS,
  PENDING_SORT_MODES,
  SNOOZE_DURATION_PRESETS,
  WORKSPACE_DURATION_PRESETS,
  computeAutoArchiveRemainingMs,
  countPendingByWorkspace,
  formatDurationShort,
  getLastArchivedBatch,
  getSplitGroupPeers,
  groupPendingBySpace,
  groupPendingDescriptors,
  groupRestoredSplitTabs,
  isBlankOrInternalUrl,
  isSafeIcon,
  isUrlExcludedByDomain,
  isUrlExcludedByUrlList,
  parseDuration,
  patchUrlbarShared,
  safeIconUrl,
  selectAutoArchiveCandidates,
  sortPendingItems,
} = ChromeUtils.importESModule(`${BASE_RES}ArchiveLogic.mjs`);

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const RES = TabArchive.resourceURL;
const PREF = TabArchive.prefBranch;
const SECTION_ID = "archived";
const TAB_EXCLUDED_KEY = "zen-tab-archive-excluded";
const TAB_SNOOZE_KEY = "zen-tab-archive-snooze-until";
const ZEN_ICONS = "chrome://browser/skin/zen-icons/";
const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";
const HTML_NS = "http://www.w3.org/1999/xhtml";

const isPrivate = lazy.PrivateBrowsingUtils.isWindowPrivate(window);
const isUnsupportedWindow =
  isPrivate ||
  !!window.gZenVerticalTabsManager?.hidesTabsToolbar ||
  !!window.gZenLittleWindow ||
  document.documentElement.hasAttribute("popup-window") ||
  document.documentElement.hasAttribute("zen-little-window") ||
  !window.toolbar?.visible;

// Fallback activity timestamps for tabs whose tab.lastAccessed is 0/unset or just restored.
const fallbackAccessTime = new WeakMap();
const archivingTabs = new WeakSet();
const splitGroupKeys = new WeakMap();
const notifiedPendingTabs = new WeakSet();
const seenPendingTabs = new WeakSet();
let nextSplitGroupKey = 0;
let pendingDescriptors = [];
let pendingRefreshTimer = null;
let pendingPanelController = null;
let toastContainerObserver = null;
let librarySectionClassPromise = null;

const windowCleanups = [];
let tornDown = false;
let windowApi = null;

function onCleanup(fn) {
  if (tornDown) {
    try {
      fn();
    } catch {}
    return;
  }
  windowCleanups.push(fn);
}

function getPendingSpaceFilter() {
  return window.__zenTabArchivePendingSpaceFilter ?? null;
}

function setPendingSpaceFilter(workspaceId) {
  window.__zenTabArchivePendingSpaceFilter = workspaceId || null;
}

function teardown() {
  if (tornDown) {
    return;
  }
  tornDown = true;
  window.removeEventListener("unload", teardown);
  for (const cleanup of [...windowCleanups].reverse()) {
    try {
      cleanup();
    } catch {}
  }
  windowCleanups.length = 0;
  TabArchive.unregisterWindow(window, { deactivateIfEmpty: true });
  if (window.gZenTabArchive === windowApi) {
    delete window.gZenTabArchive;
  }
}

// --- Helpers -----------------------------------------------------------------

function el(tag, attrs = {}, children = []) {
  const [ns, name] = tag.startsWith("html:") ? [HTML_NS, tag.slice(5)] : [XUL_NS, tag];
  const node = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (key === "text") {
      node.textContent = value;
    } else if (key.startsWith("on")) {
      node.addEventListener(key.slice(2), value);
    } else {
      node.setAttribute(key, value === true ? "true" : value);
    }
  }
  node.append(...children);
  return node;
}

const locale = Services.locale.appLocaleAsBCP47;
const fmt = {
  time: new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }),
  date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }),
  dateYear: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }),
  weekday: new Intl.DateTimeFormat(locale, { weekday: "long" }),
  relDay: new Intl.RelativeTimeFormat(locale, { numeric: "auto" }),
  relShort: new Intl.RelativeTimeFormat(locale, { numeric: "always", style: "short" }),
};

const capitalize = text => (text ? text[0].toLocaleUpperCase(locale) + text.slice(1) : "");

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function daysFromToday(ts) {
  return Math.round((startOfDay(ts) - startOfDay(Date.now())) / 86400e3);
}

function archivedDayTitle(ts) {
  const delta = daysFromToday(ts);
  if (delta >= -1 && delta <= 0) {
    return capitalize(fmt.relDay.format(delta, "day"));
  }
  if (delta >= -6 && delta < -1) {
    return capitalize(fmt.weekday.format(ts));
  }
  const sameYear = new Date(ts).getFullYear() === new Date().getFullYear();
  return sameYear ? fmt.date.format(ts) : fmt.dateYear.format(ts);
}

function relativeAgeText(ts) {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) {
    return fmt.relShort.format(0, "minute");
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return fmt.relShort.format(-diffMin, "minute");
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return fmt.relShort.format(-diffHr, "hour");
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) {
    return fmt.relShort.format(-diffDay, "day");
  }
  return fmt.relShort.format(-Math.floor(diffDay / 30), "month");
}

function hostOf(url) {
  try {
    return Services.io.newURI(url).displayHost.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

const SAFE_ABOUT_PAGES = new Set([
  "about:addons",
  "about:config",
  "about:downloads",
  "about:home",
  "about:keyboard",
  "about:newtab",
  "about:preferences",
  "about:profiles",
  "about:protections",
  "about:settings",
  "about:support",
]);

function fallbackHistoryEntry(url, title, userContextId = 0) {
  if (typeof url !== "string") {
    return null;
  }
  let uri;
  try {
    uri = Services.io.newURI(url);
  } catch {
    return null;
  }
  const baseAbout = uri.spec.split(/[?#]/, 1)[0].toLowerCase();
  if (uri.scheme !== "http" && uri.scheme !== "https" && !SAFE_ABOUT_PAGES.has(baseAbout)) {
    return null;
  }
  let triggeringPrincipal_base64;
  try {
    const principal =
      uri.scheme === "about"
        ? Services.scriptSecurityManager.getSystemPrincipal()
        : Services.scriptSecurityManager.createNullPrincipal({ userContextId });
    triggeringPrincipal_base64 = E10SUtils.serializePrincipal(principal);
  } catch {
    return null;
  }
  return {
    url,
    title: title || url,
    triggeringPrincipal_base64,
  };
}

function spaces() {
  try {
    return window.gZenWorkspaces?.getWorkspaces() ?? [];
  } catch {
    return [];
  }
}

function spaceById(id) {
  return spaces().find(space => space.uuid === id) ?? null;
}

function allWindowTabs() {
  const source = window.gZenWorkspaces?.allStoredTabs ?? gBrowser.tabs ?? [];
  return [...new Set(source)];
}

async function toast(messageId, { button, extraButtons, ...options } = {}) {
  try {
    const manager = window.gZenUIManager;
    const wrapCommand = spec => async event => {
      const action = event.currentTarget;
      if (action.disabled) {
        return;
      }
      action.disabled = true;
      try {
        await spec.command();
        if (action.isConnected && !spec.keepToastOpen) {
          manager.hideToast?.(messageId);
        }
      } catch {
        action.disabled = false;
        if (spec.errorToastId) {
          toast(spec.errorToastId, { timeout: 4000 });
        } else {
          saveFailed();
        }
      }
    };

    if (button) {
      options.button = {
        id: button.id,
        command: wrapCommand(button),
      };
    }
    const shown = manager?.showToast(messageId, options);
    const toastContainer = document.getElementById("zen-toast-container");
    const toastEl = toastContainer
      ? [...toastContainer.children].find(
          child =>
            child._messageId === messageId ||
            child.querySelector(`label[data-l10n-id="${CSS.escape(messageId)}"]`)
        )
      : null;
    if (toastEl) {
      toastEl.setAttribute("data-zen-tab-archive-toast", "true");
      toastContainer?.setAttribute("data-zen-tab-archive-toast", "true");
      if (toastContainer && !toastContainerObserver) {
        const syncToastContainer = () => {
          if (!toastContainer.querySelector('.zen-toast[data-zen-tab-archive-toast="true"]')) {
            toastContainer.removeAttribute("data-zen-tab-archive-toast");
            toastContainerObserver?.disconnect();
            toastContainerObserver = null;
          }
        };
        toastContainerObserver = new MutationObserver(syncToastContainer);
        toastContainerObserver.observe(toastContainer, { childList: true });
        onCleanup(() => {
          toastContainerObserver?.disconnect();
          toastContainerObserver = null;
          toastContainer.removeAttribute("data-zen-tab-archive-toast");
        });
      }
      for (const stale of toastEl.querySelectorAll(
        ':scope > :is(button, toolbarbutton)[data-zen-tab-archive-extra="true"]'
      )) {
        stale.remove();
      }
    }
    const action = toastEl?.querySelector(
      ':scope > :is(button, toolbarbutton):not([data-zen-tab-archive-extra="true"])'
    );
    if (action && button) {
      const label = button.labelId ?? "zen-tab-archive-toast-undo";
      document.l10n.setAttributes(action, label, button.l10nArgs);
    } else {
      action?.remove();
    }
    if (toastEl && Array.isArray(extraButtons) && extraButtons.length) {
      for (const extra of extraButtons) {
        const extraBtn = el("toolbarbutton", {
          id: extra.id,
          class: "zen-raised-button zen-squircle-before",
          "data-zen-tab-archive-extra": "true",
        });
        document.l10n.setAttributes(extraBtn, extra.labelId, extra.l10nArgs);
        extraBtn.addEventListener("command", wrapCommand(extra));
        toastEl.appendChild(extraBtn);
      }
      toastEl.setAttribute("button", "true");
    }
    await shown;
  } catch (e) {
    console.error("Zen Tab Archive: toast failed", e);
  }
}

function saveFailed() {
  toast("zen-tab-archive-toast-save-failed", { timeout: 4000 });
}

// --- Tab Inspection & Session State ------------------------------------------

function canManualArchive(tab) {
  return (
    !isPrivate &&
    tab?.isConnected &&
    tab.ownerDocument === document &&
    !tab.closing &&
    tab.linkedBrowser &&
    !tab.hasAttribute("zen-empty-tab") &&
    !tab.hasAttribute("zen-glance-tab") &&
    !tab.hasAttribute("glance-id")
  );
}

function tabUrl(tab, state) {
  const entries = state?.entries ?? [];
  const entry = entries[(state?.index || entries.length) - 1];
  const current = tab.linkedBrowser?.currentURI?.spec;
  return current && current !== "about:blank" ? current : entry?.url || current || "";
}

function getTabStateFlusher() {
  for (const url of [
    "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs",
    "resource:///modules/sessionstore/TabStateFlusher.sys.mjs",
  ]) {
    try {
      return ChromeUtils.importESModule(url).TabStateFlusher;
    } catch {}
  }
  return null;
}

const flusher = getTabStateFlusher();

function ensureHistory(state, url, title) {
  if (state.entries?.length) {
    return;
  }
  const fallback = fallbackHistoryEntry(url, title, state.userContextId || 0);
  if (!fallback) {
    throw new Error("No restorable tab history");
  }
  state.entries = [fallback];
  state.index = 1;
}

function uniqueObjectKey(obj, prefix) {
  if (!splitGroupKeys.has(obj)) {
    splitGroupKeys.set(obj, `${prefix}-${++nextSplitGroupKey}`);
  }
  return splitGroupKeys.get(obj);
}

function getSplitGroupId(tab) {
  if (Array.isArray(window.gZenViewSplitter?._data)) {
    const group = window.gZenViewSplitter._data.find(g => g?.tabs?.includes(tab));
    if (group) {
      return group.groupId !== undefined && group.groupId !== null
        ? `split-data-${group.groupId}`
        : uniqueObjectKey(group, "split-data");
    }
  }
  if (tab.group?.hasAttribute("split-view-group")) {
    return tab.group.id ? `split-dom-${tab.group.id}` : uniqueObjectKey(tab.group, "split-dom");
  }
  return null;
}

function getEffectiveLastAccessed(tab, now) {
  const raw = tab.lastAccessed;
  const recorded = fallbackAccessTime.get(tab) ?? 0;
  if (Number.isFinite(raw) && raw > 0) {
    return Math.max(raw, recorded);
  }
  if (!recorded) {
    fallbackAccessTime.set(tab, now);
    return now;
  }
  return recorded;
}

function setMenuChecked(item, checked) {
  if (checked) {
    item.setAttribute("checked", "true");
  } else {
    item.removeAttribute("checked");
  }
}

function isTabManuallyExcluded(tab) {
  if (!tab) {
    return false;
  }
  try {
    return SessionStore.getCustomTabValue(tab, TAB_EXCLUDED_KEY) === "1";
  } catch {
    return false;
  }
}

function setTabManuallyExcluded(tab, excluded) {
  if (!tab) {
    return;
  }
  try {
    if (excluded) {
      SessionStore.setCustomTabValue(tab, TAB_EXCLUDED_KEY, "1");
      tab.setAttribute(TAB_EXCLUDED_KEY, "true");
    } else {
      SessionStore.deleteCustomTabValue(tab, TAB_EXCLUDED_KEY);
      tab.removeAttribute(TAB_EXCLUDED_KEY);
    }
  } catch (e) {
    console.error("Zen Tab Archive: could not update tab exclusion", e);
  }
}

function getTabSnoozedUntil(tab) {
  if (!tab) {
    return 0;
  }
  try {
    const raw = SessionStore.getCustomTabValue(tab, TAB_SNOOZE_KEY);
    if (!raw) {
      return 0;
    }
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 ? ts : 0;
  } catch {
    return 0;
  }
}

function setTabSnoozedUntil(tab, ts) {
  if (!tab) {
    return;
  }
  try {
    if (Number.isFinite(ts) && ts > 0) {
      SessionStore.setCustomTabValue(tab, TAB_SNOOZE_KEY, String(Math.round(ts)));
    } else {
      SessionStore.deleteCustomTabValue(tab, TAB_SNOOZE_KEY);
    }
  } catch (e) {
    console.error("Zen Tab Archive: could not update tab snooze", e);
  }
}

function expandTabsWithSplitPeers(tabs) {
  const expanded = new Set();
  for (const tab of tabs) {
    if (!tab) {
      continue;
    }
    const splitPeers = getLiveSplitGroupTabs(tab);
    if (splitPeers.length >= 2) {
      for (const peer of splitPeers) {
        expanded.add(peer);
      }
    } else {
      expanded.add(tab);
    }
  }
  return [...expanded];
}

function snoozeTabs(tabs, durationMs, { showFeedback = false } = {}) {
  const targets = expandTabsWithSplitPeers(tabs).filter(canManualArchive);
  if (!targets.length || !Number.isFinite(durationMs) || durationMs <= 0) {
    return 0;
  }
  const until = Date.now() + durationMs;
  for (const tab of targets) {
    setTabSnoozedUntil(tab, until);
    notifiedPendingTabs.delete(tab);
    seenPendingTabs.delete(tab);
  }
  refreshPendingBucket({ notifyNew: false });
  if (showFeedback) {
    toast("zen-tab-archive-toast-delayed", {
      l10nArgs: { tabCount: targets.length, duration: formatDurationShort(durationMs) || "1h" },
      timeout: 3000,
    });
  }
  return targets.length;
}

function keepTabsOpen(tabs, { showFeedback = false } = {}) {
  const targets = expandTabsWithSplitPeers(tabs).filter(canManualArchive);
  if (!targets.length) {
    return 0;
  }
  const now = Date.now();
  for (const tab of targets) {
    const wsId = tab.getAttribute("zen-workspace-id") || window.gZenWorkspaces?.activeWorkspace || "";
    const threshold = TabArchive.getEffectiveThresholdMs(wsId) ?? TabArchive.getThresholdMs();
    fallbackAccessTime.set(tab, now);
    setTabSnoozedUntil(tab, now + threshold);
    notifiedPendingTabs.delete(tab);
    seenPendingTabs.delete(tab);
  }
  refreshPendingBucket({ notifyNew: false });
  if (showFeedback) {
    toast("zen-tab-archive-toast-kept", {
      l10nArgs: { tabCount: targets.length },
      timeout: 3000,
    });
  }
  return targets.length;
}

async function promptCustomDelay(tabs) {
  const [title, text] = await document.l10n.formatValues([
    "zen-tab-archive-delay-custom-title",
    "zen-tab-archive-delay-custom-prompt",
  ]);
  const input = { value: "2h" };
  const ok = Services.prompt.prompt(
    window,
    title || "Delay Auto-Archive",
    text || "Delay auto-archiving these tabs by (e.g. 30m, 2h, 1d):",
    input,
    null,
    {}
  );
  if (!ok) {
    return 0;
  }
  const parsed = parseDuration(input.value);
  if (typeof parsed !== "number" || parsed < MIN_ARCHIVE_AFTER_MS) {
    toast("zen-tab-archive-toast-invalid-duration", { timeout: 3500 });
    return 0;
  }
  return snoozeTabs(tabs, parsed, { showFeedback: true });
}

function canExcludeTabFromAutoArchive(tab) {
  return (
    !isPrivate &&
    canManualArchive(tab) &&
    !tab.pinned &&
    !tab.hasAttribute("zen-essential") &&
    !tab.group?.isZenFolder &&
    !tab.closest?.("zen-folder") &&
    !tab.hasAttribute("zen-live-folder-item-id")
  );
}

function getTabUrlForExclusion(tab) {
  const spec = tab?.linkedBrowser?.currentURI?.spec || "";
  if (spec && spec !== "about:blank") {
    return spec;
  }
  try {
    const lazyUrl = SessionStore.getLazyTabValue?.(tab, "url");
    if (lazyUrl && lazyUrl !== "about:blank") {
      return lazyUrl;
    }
    const state = JSON.parse(SessionStore.getTabState(tab));
    return tabUrl(tab, state);
  } catch {
    return spec;
  }
}

function syncUrlDomainExclusionItems(url, urlItem, domainItem) {
  const urlState = TabArchive.getUrlExclusionState(url);
  if (urlItem) {
    urlItem.hidden = !urlState.url;
    if (!urlItem.hidden) {
      setMenuChecked(urlItem, urlState.matched);
      urlItem.disabled = urlState.matched && !urlState.exact;
    }
  }

  const domainState = TabArchive.getDomainExclusionState(url);
  if (domainItem) {
    domainItem.hidden = !domainState.domain;
    if (!domainItem.hidden) {
      document.l10n.setAttributes(domainItem, "zen-tab-archive-exclude-domain", {
        domain: domainState.domain,
      });
      setMenuChecked(domainItem, domainState.matched);
      domainItem.disabled = domainState.matched && !domainState.exact;
    }
  }
  return { urlState, domainState };
}

function isAutoArchivableTabState(tab, skipAudible = true) {
  if (!canManualArchive(tab)) {
    return false;
  }
  if (
    tab.selected ||
    tab === gBrowser.selectedTab ||
    tab.pinned ||
    tab.hasAttribute("zen-essential") ||
    tab.group?.isZenFolder ||
    tab.closest?.("zen-folder") ||
    tab.hasAttribute("zen-live-folder-item-id") ||
    tab.undiscardable ||
    tab.linkedBrowser?.zenModeActive ||
    isTabManuallyExcluded(tab)
  ) {
    return false;
  }
  if (
    skipAudible &&
    (tab.soundPlaying ||
      tab.hasAttribute("soundplaying") ||
      tab.pictureinpicture ||
      tab.hasAttribute("pictureinpicture"))
  ) {
    return false;
  }
  return true;
}

function describeTab(tab, now, { thresholdMs = 0, getThresholdMs = null, skipAudible = true } = {}) {
  const isConnected = !!tab?.isConnected && tab.ownerDocument === document;
  const closing = !!tab?.closing;
  const hasBrowser = !!tab?.linkedBrowser;
  const selected = !!tab?.selected || tab === gBrowser.selectedTab;
  const pinned = !!tab?.pinned;
  const isEssential = !!tab?.hasAttribute("zen-essential");
  const inFolder = !!(tab?.group?.isZenFolder || tab?.closest?.("zen-folder"));
  const isEmptyTab = !!tab?.hasAttribute("zen-empty-tab");
  const isGlance = !!(tab?.hasAttribute("zen-glance-tab") || tab?.hasAttribute("glance-id"));
  const isLiveFolderItem = !!tab?.hasAttribute("zen-live-folder-item-id");
  const undiscardable = !!tab?.undiscardable;
  const zenModeActive = !!tab?.linkedBrowser?.zenModeActive;
  const excluded = isTabManuallyExcluded(tab);
  const snoozedUntil = getTabSnoozedUntil(tab);
  const soundPlaying = !!(tab?.soundPlaying || tab?.hasAttribute("soundplaying"));
  const pictureInPicture = !!(tab?.pictureinpicture || tab?.hasAttribute("pictureinpicture"));
  const workspaceId = tab?.getAttribute?.("zen-workspace-id") || window.gZenWorkspaces?.activeWorkspace || "";
  const lastAccessed = getEffectiveLastAccessed(tab, now);
  const splitGroupId = getSplitGroupId(tab);

  const effectiveThreshold =
    typeof getThresholdMs === "function" ? getThresholdMs({ workspaceId }) : thresholdMs;
  const disabledForTab = typeof getThresholdMs === "function" && effectiveThreshold === null;

  const hasDueFilter = effectiveThreshold > 0 || typeof getThresholdMs === "function";

  const cheaplyExcluded =
    isPrivate ||
    disabledForTab ||
    !isConnected ||
    closing ||
    !hasBrowser ||
    selected ||
    pinned ||
    isEssential ||
    inFolder ||
    isEmptyTab ||
    isGlance ||
    isLiveFolderItem ||
    undiscardable ||
    zenModeActive ||
    excluded ||
    (hasDueFilter && snoozedUntil > 0 && now < snoozedUntil) ||
    (skipAudible && (soundPlaying || pictureInPicture)) ||
    (effectiveThreshold > 0 && now - lastAccessed < effectiveThreshold);

  let url = tab.linkedBrowser?.currentURI?.spec || "";
  // Avoid expensive SessionStore JSON serialization/parsing on tabs already excluded by cheap checks.
  if (!cheaplyExcluded && (!url || url === "about:blank")) {
    try {
      const lazyUrl = SessionStore.getLazyTabValue?.(tab, "url");
      if (lazyUrl && lazyUrl !== "about:blank") {
        url = lazyUrl;
      } else {
        const state = JSON.parse(SessionStore.getTabState(tab));
        url = tabUrl(tab, state);
      }
    } catch {
      url = tab.linkedBrowser?.currentURI?.spec || "";
    }
  }

  return {
    tab,
    workspaceId,
    isPrivate,
    isConnected,
    closing,
    hasBrowser,
    selected,
    pinned,
    isEssential,
    inFolder,
    isEmptyTab,
    isGlance,
    isLiveFolderItem,
    undiscardable,
    zenModeActive,
    excluded,
    snoozedUntil,
    soundPlaying,
    pictureInPicture,
    title: tab?.zenStaticLabel || tab?.label || url,
    url,
    lastAccessed,
    splitGroupId,
  };
}

function entryFromTab(tab, { reason = "manual", now = Date.now() } = {}) {
  const state = JSON.parse(SessionStore.getTabState(tab));
  state.zenSyncId = null;
  delete state._zenIsActiveTab;
  // Restored archived tabs come back as standalone tabs rather than half-splits.
  delete state.zenSplitView;
  delete state.splitView;
  if (tab.group?.hasAttribute("split-view-group")) {
    delete state.groupId;
  }

  // Essentials stay put when manually archived: save a normal copy instead.
  const copy = tab.hasAttribute("zen-essential");
  if (copy) {
    state.zenEssential = false;
    state.pinned = false;
    state.zenPinnedIcon = null;
    delete state._zenPinnedInitialState;
    delete state.groupId;
  }

  const url = tabUrl(tab, state);
  ensureHistory(state, url, tab.label);
  const image = tab.getAttribute("image") || state.image || "";
  const activeSpace = window.gZenWorkspaces?.activeWorkspace || "";
  const lastAccessed = Number.isFinite(tab.lastAccessed) && tab.lastAccessed > 0 ? tab.lastAccessed : now;

  return {
    id: Services.uuid.generateUUID().toString().slice(1, -1),
    url,
    title: tab.zenStaticLabel || tab.label || url,
    icon: isSafeIcon(image) ? image : "",
    workspaceId: copy ? activeSpace : tab.getAttribute("zen-workspace-id") || activeSpace,
    copy,
    pinned: !copy && !!tab.pinned,
    reason,
    archivedAt: now,
    lastAccessed,
    state,
  };
}

// --- Archiving & Restoring ---------------------------------------------------

function getLiveSplitGroupTabs(tab) {
  if (!tab) {
    return [];
  }
  const groups = window.gZenViewSplitter?._data;
  if (Array.isArray(groups)) {
    const group = groups.find(g => Array.isArray(g?.tabs) && g.tabs.includes(tab));
    if (group?.tabs?.length) {
      return group.tabs.filter(canManualArchive);
    }
  }
  if (tab.group?.hasAttribute("split-view-group") && Array.isArray(tab.group.tabs)) {
    return [...tab.group.tabs].filter(canManualArchive);
  }
  const groupId = getSplitGroupId(tab);
  if (groupId) {
    return allWindowTabs().filter(
      other => getSplitGroupId(other) === groupId && canManualArchive(other)
    );
  }
  return [];
}

function getLiveSplitMeta(tab) {
  const groups = window.gZenViewSplitter?._data;
  if (Array.isArray(groups)) {
    const group = groups.find(g => Array.isArray(g?.tabs) && g.tabs.includes(tab));
    if (group) {
      return {
        gridType:
          group.gridType === "vsep" || group.gridType === "hsep" || group.gridType === "grid"
            ? group.gridType
            : "grid",
        index: group.tabs.indexOf(tab),
      };
    }
  }
  return { gridType: "grid", index: -1 };
}

function attachSplitGroupMetadata(tabs, entries) {
  const byLiveGroup = new Map();
  for (let i = 0; i < tabs.length; i++) {
    if (entries[i].copy) {
      continue;
    }
    const liveGroupId = getSplitGroupId(tabs[i]);
    if (!liveGroupId) {
      continue;
    }
    if (!byLiveGroup.has(liveGroupId)) {
      byLiveGroup.set(liveGroupId, []);
    }
    byLiveGroup.get(liveGroupId).push({ tab: tabs[i], entry: entries[i], order: i });
  }
  for (const members of byLiveGroup.values()) {
    if (members.length < 2) {
      continue;
    }
    const splitGroupId = Services.uuid.generateUUID().toString().slice(1, -1);
    const enriched = members.map(item => ({ ...item, meta: getLiveSplitMeta(item.tab) }));
    enriched.sort((a, b) => {
      const ai = a.meta.index >= 0 ? a.meta.index : a.order;
      const bi = b.meta.index >= 0 ? b.meta.index : b.order;
      return ai - bi;
    });
    const gridType = enriched[0].meta.gridType || "grid";
    enriched.forEach((item, idx) => {
      item.entry.splitGroupId = splitGroupId;
      item.entry.splitGridType = gridType;
      item.entry.splitIndex = idx;
    });
  }
}

async function archiveTabs(
  tabs,
  {
    reason = "manual",
    showToast = true,
    skipAudible = true,
    excludedDomains = [],
    excludedUrls = [],
  } = {}
) {
  const check = reason === "auto" ? tab => isAutoArchivableTabState(tab, skipAudible) : canManualArchive;
  tabs = [...new Set(tabs)].filter(tab => check(tab) && !archivingTabs.has(tab));
  if (!tabs.length) {
    return [];
  }
  for (const tab of tabs) {
    archivingTabs.add(tab);
  }
  try {
    return await archiveReservedTabs(tabs, {
      reason,
      showToast,
      skipAudible,
      excludedDomains,
      excludedUrls,
    });
  } finally {
    for (const tab of tabs) {
      archivingTabs.delete(tab);
    }
  }
}

function filterValidAutoSplitGroups(
  tabs,
  skipAudible,
  { rejectBlank = false, excludedDomains = [], excludedUrls = [], now = Date.now() } = {}
) {
  const disqualifiedGroups = new Set();
  const kept = [];
  for (const tab of tabs) {
    const groupId = getSplitGroupId(tab);
    let eligible = isAutoArchivableTabState(tab, skipAudible);
    if (eligible && (rejectBlank || excludedDomains?.length || excludedUrls?.length)) {
      const url = describeTab(tab, now, { skipAudible }).url;
      if (rejectBlank && isBlankOrInternalUrl(url)) {
        eligible = false;
      }
      if (eligible && excludedDomains?.length && isUrlExcludedByDomain(url, excludedDomains)) {
        eligible = false;
      }
      if (eligible && excludedUrls?.length && isUrlExcludedByUrlList(url, excludedUrls)) {
        eligible = false;
      }
    }
    if (!eligible) {
      if (groupId) {
        disqualifiedGroups.add(groupId);
      }
      continue;
    }
    kept.push({ tab, groupId });
  }
  return kept
    .filter(({ groupId }) => !groupId || !disqualifiedGroups.has(groupId))
    .map(({ tab }) => tab);
}

async function archiveReservedTabs(
  tabs,
  { reason, showToast, skipAudible, excludedDomains = [], excludedUrls = [] }
) {
  const closing = tabs.filter(tab => !tab.hasAttribute("zen-essential"));
  // On manual archive, respect unsaved-form prompts just like closing a tab.
  if (reason === "manual" && closing.length && (await gBrowser.runBeforeUnloadForTabs(closing))) {
    return [];
  }

  const selected = gBrowser.selectedTab;
  const now = Date.now();
  let entries;

  try {
    if (flusher) {
      await Promise.all(
        tabs.filter(canManualArchive).map(tab => flusher.flush(tab.linkedBrowser).catch(() => {}))
      );
    }
    tabs =
      reason === "auto"
        ? filterValidAutoSplitGroups(tabs, skipAudible, {
            rejectBlank: true,
            excludedDomains,
            excludedUrls,
            now,
          })
        : tabs.filter(canManualArchive);
    if (!tabs.length) {
      return [];
    }
    const built = [];
    const keptTabs = [];
    const failedGroups = new Set();
    for (const tab of tabs) {
      try {
        built.push(entryFromTab(tab, { reason, now }));
        keptTabs.push(tab);
      } catch (e) {
        console.warn("Zen Tab Archive: skipped unrestorable tab", e);
        if (reason === "auto") {
          const groupId = getSplitGroupId(tab);
          if (groupId) {
            failedGroups.add(groupId);
          }
        }
      }
    }
    if (reason === "auto" && failedGroups.size) {
      const atomicEntries = [];
      const atomicTabs = [];
      for (let i = 0; i < keptTabs.length; i++) {
        const groupId = getSplitGroupId(keptTabs[i]);
        if (groupId && failedGroups.has(groupId)) {
          continue;
        }
        atomicTabs.push(keptTabs[i]);
        atomicEntries.push(built[i]);
      }
      tabs = atomicTabs;
      entries = atomicEntries;
    } else {
      tabs = keptTabs;
      entries = built;
    }
    if (!entries.length) {
      return [];
    }
    attachSplitGroupMetadata(tabs, entries);
    await TabArchive.add(entries);
  } catch (e) {
    console.error("Zen Tab Archive: could not save, tabs stay open", e);
    if (reason === "manual") {
      toast("zen-tab-archive-toast-failed", { timeout: 4000 });
    }
    return [];
  }

  // Re-verify after async disk write so an auto-archive sweep never closes a tab
  // (or half a split group) the user just focused, pinned, or started playing audio in.
  const allowedAutoTabs =
    reason === "auto"
      ? new Set(filterValidAutoSplitGroups(tabs, skipAudible, { excludedDomains, excludedUrls, now }))
      : null;
  const canCloseNow =
    reason === "auto" ? tab => allowedAutoTabs.has(tab) : canManualArchive;
  const finalTabs = [];
  const finalEntries = [];
  const abortedIds = [];
  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    const entry = entries[i];
    if (entry.copy || canCloseNow(tab)) {
      finalTabs.push(tab);
      finalEntries.push(entry);
    } else {
      abortedIds.push(entry.id);
    }
  }
  if (abortedIds.length) {
    await TabArchive.remove(abortedIds).catch(console.error);
  }
  if (!finalEntries.length) {
    return [];
  }

  const toClose = finalTabs.filter((tab, index) => !finalEntries[index].copy && canCloseNow(tab));
  if (toClose.length) {
    for (const tab of toClose) {
      notifiedPendingTabs.delete(tab);
      seenPendingTabs.delete(tab);
    }
    gBrowser.removeTabs(toClose, {
      animate: reason === "manual",
      skipPermitUnload: true,
      skipSessionStore: true,
      closeWindowWithLastTab: false,
    });
  }

  schedulePendingBucketRefresh();

  if (showToast) {
    const selectedIndex = finalTabs.indexOf(selected);
    const selectedId = selectedIndex >= 0 ? finalEntries[selectedIndex]?.id : null;
    const copies = finalEntries.filter(entry => entry.copy).map(entry => entry.id);
    const closed = finalEntries.filter(entry => !entry.copy).map(entry => entry.id);
    const select = toClose.includes(selected);
    const toastId =
      reason === "auto" ? "zen-tab-archive-toast-auto-archived" : "zen-tab-archive-toast-archived";

    toast(toastId, {
      l10nArgs: { tabCount: finalEntries.length },
      timeout: 5000,
      button: {
        id: `zen-tab-archive-toast-undo-${reason}`,
        labelId: "zen-tab-archive-toast-undo",
        errorToastId: "zen-tab-archive-toast-restore-failed",
        command: async () => {
          if (copies.length) {
            await TabArchive.remove(copies);
          }
          if (closed.length) {
            await TabArchive.restore(closed, {
              window,
              select,
              selectedId,
              removeEntry: true,
            });
          }
        },
      },
    });
  }

  return finalEntries;
}

function computePendingCandidates({
  now = Date.now(),
  thresholdMs,
  getThresholdMs = desc => TabArchive.getEffectiveThresholdMs(desc.workspaceId),
  skipAudible = TabArchive.shouldSkipAudible(),
  excludedDomains = TabArchive.getExcludedDomains(),
  excludedUrls = TabArchive.getExcludedUrls(),
} = {}) {
  const descriptors = allWindowTabs().map(tab =>
    describeTab(tab, now, { thresholdMs, getThresholdMs, skipAudible })
  );
  return selectAutoArchiveCandidates(descriptors, {
    now,
    thresholdMs,
    getThresholdMs,
    skipAudible,
    excludedDomains,
    excludedUrls,
  });
}

function clearPendingBucketUI() {
  pendingDescriptors = [];
  window.gZenUIManager?.hideToast?.("zen-tab-archive-toast-pending");
  pendingPanelController?.close?.();
  for (const section of document.querySelectorAll(".zen-workspace-pinned-tabs-section")) {
    section.removeAttribute("zen-tab-archive-has-pending");
    const btn = section.querySelector(".zen-tab-archive-pending-button");
    if (btn) {
      btn.hidden = true;
      btn.removeAttribute("open");
    }
  }
}

function syncPendingSeparatorButtons(descriptors) {
  const countsBySpace = countPendingByWorkspace(descriptors);
  const unseenSpaces = new Set();
  for (const desc of descriptors) {
    if (desc?.tab && !seenPendingTabs.has(desc.tab)) {
      unseenSpaces.add(desc.workspaceId || "");
    }
  }
  for (const section of document.querySelectorAll(
    ".zen-workspace-pinned-tabs-section[zen-workspace-id]"
  )) {
    const wsId = section.getAttribute("zen-workspace-id") || "";
    const count = countsBySpace.get(wsId) || 0;
    const hasUnseen = unseenSpaces.has(wsId);
    const separator = section.querySelector(".pinned-tabs-container-separator");
    if (!separator) {
      continue;
    }
    let btn = separator.querySelector(".zen-tab-archive-pending-button");
    if (count > 0) {
      if (!btn) {
        const icon = el("html:img", {
          class: "zen-tab-archive-pending-icon",
          src: `${ZEN_ICONS}selectable/inbox.svg`,
          alt: "",
        });
        const iconDot = el("html:span", { class: "zen-tab-archive-pending-dot-icon" });
        const iconWrap = el("html:span", { class: "zen-tab-archive-pending-icon-wrap" }, [
          icon,
          iconDot,
        ]);
        const countEl = el("html:span", {
          class: "zen-tab-archive-pending-num",
          text: String(count),
        });
        const suffixInner = el("html:span", {
          class: "zen-tab-archive-pending-suffix-inner",
          "data-l10n-id": "zen-tab-archive-pending-button-suffix",
        });
        const suffixClip = el("html:span", { class: "zen-tab-archive-pending-suffix-clip" }, [
          suffixInner,
        ]);
        const suffixEl = el("html:span", { class: "zen-tab-archive-pending-suffix" }, [suffixClip]);
        btn = el(
          "html:button",
          {
            type: "button",
            class: "zen-tab-archive-pending-button",
            "data-l10n-id": "zen-tab-archive-pending-button",
            "data-l10n-args": JSON.stringify({ tabCount: count }),
          },
          [iconWrap, countEl, suffixEl]
        );
        btn.addEventListener("click", () => {
          pendingPanelController?.toggle(btn, btn.dataset.workspaceId || "");
        });

        let hoverTimer = null;
        const clearHoverTimer = () => {
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = null;
          }
        };
        const onSeparatorLeave = () => {
          clearHoverTimer();
          if (btn.hasAttribute("open")) {
            return;
          }
          btn.removeAttribute("expanded");
        };
        btn.addEventListener("mouseenter", () => {
          clearHoverTimer();
          if (btn.hasAttribute("expanded") || btn.hasAttribute("open")) {
            return;
          }
          const delay = Math.max(0, Services.prefs.getIntPref("ui.tooltip.delay_ms", 500));
          hoverTimer = setTimeout(() => {
            hoverTimer = null;
            if (btn.isConnected && btn.matches(":hover") && !btn.hasAttribute("open")) {
              btn.setAttribute("expanded", "true");
            }
          }, delay);
        });
        btn.addEventListener("mouseleave", event => {
          clearHoverTimer();
          if (!btn.hasAttribute("expanded") || btn.hasAttribute("open")) {
            return;
          }
          // Hold expanded state while pointer stays in the separator (e.g. moving
          // to Zen's Clear button) so Clear doesn't jump away from the cursor.
          if (event.relatedTarget && separator.contains(event.relatedTarget)) {
            return;
          }
          btn.removeAttribute("expanded");
        });
        separator.addEventListener("mouseleave", onSeparatorLeave);
        onCleanup(() => {
          clearHoverTimer();
          separator.removeEventListener("mouseleave", onSeparatorLeave);
        });

        separator.appendChild(btn);
      }
      section.setAttribute("zen-tab-archive-has-pending", "true");
      btn.hidden = false;
      btn.dataset.workspaceId = wsId;
      btn.dataset.count = String(count);
      if (hasUnseen) {
        btn.setAttribute("has-unseen", "true");
      } else {
        btn.removeAttribute("has-unseen");
      }
      const countEl = btn.querySelector(".zen-tab-archive-pending-num");
      if (countEl) {
        countEl.textContent = String(count);
      }
      document.l10n.setAttributes(btn, "zen-tab-archive-pending-button", { tabCount: count });
    } else {
      section.removeAttribute("zen-tab-archive-has-pending");
      if (btn) {
        btn.hidden = true;
        btn.removeAttribute("open");
        btn.removeAttribute("expanded");
        btn.removeAttribute("has-unseen");
      }
    }
  }
}

function showPendingReadyToast(newlyPendingTabs) {
  if (!newlyPendingTabs.length || !TabArchive.shouldShowAutoToast()) {
    return;
  }
  const batchTabs = [...newlyPendingTabs];
  toast("zen-tab-archive-toast-pending", {
    l10nArgs: { tabCount: batchTabs.length },
    timeout: 8000,
    button: {
      id: "zen-tab-archive-toast-pending-review",
      labelId: "zen-tab-archive-toast-review",
      command: () => {
        pendingPanelController?.openFromToast();
      },
    },
    extraButtons: [
      {
        id: "zen-tab-archive-toast-pending-delay",
        labelId: "zen-tab-archive-toast-delay",
        command: () => {
          snoozeTabs(batchTabs, MS.h, { showFeedback: true });
        },
      },
      {
        id: "zen-tab-archive-toast-pending-keep",
        labelId: "zen-tab-archive-toast-keep",
        command: () => {
          keepTabsOpen(batchTabs, { showFeedback: true });
        },
      },
    ],
  });
}

function refreshPendingBucket({
  notifyNew = false,
  candidates = null,
  markAllSeen = false,
} = {}) {
  if (tornDown || isPrivate) {
    return [];
  }
  if (!TabArchive.isAutoArchiveEnabled() || !TabArchive.shouldAskBeforeArchive()) {
    clearPendingBucketUI();
    return [];
  }

  const next = candidates ?? computePendingCandidates();
  const nextTabSet = new Set(next.map(desc => desc.tab));
  for (const prev of pendingDescriptors) {
    if (!nextTabSet.has(prev.tab)) {
      notifiedPendingTabs.delete(prev.tab);
      seenPendingTabs.delete(prev.tab);
    }
  }
  pendingDescriptors = next;

  if (markAllSeen) {
    for (const desc of pendingDescriptors) {
      seenPendingTabs.add(desc.tab);
    }
  }

  syncPendingSeparatorButtons(pendingDescriptors);
  pendingPanelController?.refreshIfOpen();

  if (!pendingDescriptors.length) {
    window.gZenUIManager?.hideToast?.("zen-tab-archive-toast-pending");
    return [];
  }

  if (notifyNew && !pendingPanelController?.isOpen()) {
    const newlyPending = [];
    for (const desc of pendingDescriptors) {
      if (!notifiedPendingTabs.has(desc.tab)) {
        notifiedPendingTabs.add(desc.tab);
        newlyPending.push(desc.tab);
      }
    }
    if (newlyPending.length) {
      showPendingReadyToast(newlyPending);
    }
  } else {
    for (const desc of pendingDescriptors) {
      notifiedPendingTabs.add(desc.tab);
    }
  }

  return pendingDescriptors;
}

function schedulePendingBucketRefresh(delayMs = 150) {
  if (tornDown || isPrivate) {
    return;
  }
  if (pendingRefreshTimer) {
    clearTimeout(pendingRefreshTimer);
  }
  pendingRefreshTimer = setTimeout(() => {
    pendingRefreshTimer = null;
    refreshPendingBucket({ notifyNew: false });
  }, delayMs);
}

async function scanAndArchive({
  thresholdMs,
  getThresholdMs,
  skipAudible,
  excludedDomains = [],
  excludedUrls = [],
  showToast,
  askBeforeArchive = false,
}) {
  const candidates = computePendingCandidates({
    now: Date.now(),
    thresholdMs,
    getThresholdMs,
    skipAudible,
    excludedDomains,
    excludedUrls,
  });
  if (askBeforeArchive) {
    refreshPendingBucket({ notifyNew: showToast, candidates });
    return [];
  }
  if (!TabArchive.shouldAskBeforeArchive() && pendingDescriptors.length) {
    clearPendingBucketUI();
  }
  if (!candidates.length) {
    return [];
  }
  const archived = await archiveTabs(
    candidates.map(desc => desc.tab),
    { reason: "auto", showToast, skipAudible, excludedDomains, excludedUrls }
  );
  if (TabArchive.shouldAskBeforeArchive()) {
    refreshPendingBucket({ notifyNew: false });
  }
  return archived;
}

function getTabAutoArchiveRemainingMs(tab) {
  const now = Date.now();
  const skipAudible = TabArchive.shouldSkipAudible();
  const excludedDomains = TabArchive.getExcludedDomains();
  const excludedUrls = TabArchive.getExcludedUrls();
  const getThresholdMs = desc => TabArchive.getEffectiveThresholdMs(desc.workspaceId);
  const targetDesc = describeTab(tab, now, { skipAudible });
  let peers = [targetDesc];
  if (targetDesc.splitGroupId !== null) {
    peers = allWindowTabs()
      .filter(other => other === tab || getSplitGroupId(other) === targetDesc.splitGroupId)
      .map(other => (other === tab ? targetDesc : describeTab(other, now, { skipAudible })));
  }
  return computeAutoArchiveRemainingMs(targetDesc, peers, {
    now,
    getThresholdMs,
    skipAudible,
    excludedDomains,
    excludedUrls,
  });
}

async function archiveAllUnpinnedInSpace(workspaceId) {
  const skipAudible = TabArchive.shouldSkipAudible();
  const excludedDomains = TabArchive.getExcludedDomains();
  const excludedUrls = TabArchive.getExcludedUrls();
  const now = Date.now();
  const spaceTabs = allWindowTabs().filter(tab => {
    const wsId = tab.getAttribute("zen-workspace-id") || window.gZenWorkspaces?.activeWorkspace || "";
    return wsId === workspaceId;
  });
  const eligible = filterValidAutoSplitGroups(spaceTabs, skipAudible, {
    rejectBlank: true,
    excludedDomains,
    excludedUrls,
    now,
  });
  if (!eligible.length) {
    toast("zen-tab-archive-toast-none-unpinned", { timeout: 3000 });
    return [];
  }
  return archiveTabs(eligible, {
    reason: "manual",
    showToast: true,
    skipAudible,
    excludedDomains,
    excludedUrls,
  });
}

async function ensureZenLibraryReady() {
  let Library = customElements.get("zen-library");
  if (!Library) {
    try {
      ({ ZenLibrary: Library } = ChromeUtils.importESModule(
        "moz-src:///zen/library/ZenLibrary.mjs",
        { global: "current" }
      ));
    } catch {
      try {
        ({ ZenLibrary: Library } = await import("moz-src:///zen/library/ZenLibrary.mjs"));
      } catch {
        return null;
      }
    }
  }
  if (!Library?.toggle || Library.isAvailable === false) {
    return null;
  }
  await customElements.whenDefined("zen-library");
  if (tornDown) {
    return null;
  }
  const library = Library.getInstance?.() || document.querySelector("zen-library");
  if (!library || tornDown) {
    return null;
  }
  await registerZenLibrarySection(library);
  if (!library.zenLibrarySections?.[SECTION_ID]) {
    return null;
  }
  return { Library, library };
}

async function openArchivedForSpace(workspaceId) {
  const ready = await ensureZenLibraryReady();
  if (!ready) {
    await showArchivedTabs();
    return;
  }
  const { Library, library } = ready;
  setPendingSpaceFilter(workspaceId || null);
  if (!Library.isLibraryOpen || library.activeTab !== SECTION_ID) {
    Library.toggle(SECTION_ID);
  }
  await library.updateComplete;
  const section = document.querySelector("zen-tab-archive-library-section");
  section?.applyPendingSpaceFilter?.();
}

function restoreOneEntry(entry, index, { targetWorkspaceId = null } = {}) {
  const state = structuredClone(entry.state);
  const workspaces = window.gZenWorkspaces;
  const preferredWorkspace = targetWorkspaceId || entry.workspaceId;
  const workspaceId = spaceById(preferredWorkspace)
    ? preferredWorkspace
    : workspaces?.activeWorkspace || preferredWorkspace;

  if (workspaceId) {
    state.zenWorkspace = workspaceId;
  }

  const tabGroup =
    !targetWorkspaceId && state.groupId
      ? gBrowser.tabGroups?.find(
          group => String(group.id) === String(state.groupId) && !group.hasAttribute("split-view-group")
        )
      : undefined;
  if (!tabGroup) {
    delete state.groupId;
  }

  const userContextId = state.userContextId || 0;
  state.hidden = false;
  if (state.zenEssential) {
    state.zenEssential = false;
    state.pinned = false;
  }
  delete state.zenSplitView;
  delete state.splitView;
  ensureHistory(state, entry.url, entry.title);

  const addTab = () =>
    gBrowser.addTrustedTab(null, {
      pinned: !!state.pinned,
      userContextId,
      skipLoad: true,
      skipRoute: true,
      skipAnimation: index > 0,
      tabGroup,
    });

  let tab;
  if (workspaces?.shouldForceContainerTabsToWorkspace && workspaces.getContextIdIfNeeded) {
    const original = Object.getOwnPropertyDescriptor(workspaces, "getContextIdIfNeeded");
    workspaces.getContextIdIfNeeded = () => [userContextId, false, undefined];
    try {
      tab = addTab();
    } finally {
      if (original) {
        Object.defineProperty(workspaces, "getContextIdIfNeeded", original);
      } else {
        delete workspaces.getContextIdIfNeeded;
      }
    }
  } else {
    tab = addTab();
  }

  try {
    const now = Date.now();
    // Reset lastAccessed so a background-restored or undone tab isn't immediately re-archived.
    state.lastAccessed = now;
    if (workspaceId && workspaces?.moveTabToWorkspace) {
      workspaces.moveTabToWorkspace(tab, workspaceId);
    }
    SessionStore.setTabState(tab, state);
    tab.updateLastAccessed?.();
    fallbackAccessTime.set(tab, now);
  } catch (e) {
    gBrowser.removeTab(tab, {
      animate: false,
      skipSessionStore: true,
      closeWindowWithLastTab: false,
    });
    throw e;
  }
  return tab;
}

async function selectTab(tab) {
  if (!tab?.isConnected) {
    return;
  }
  try {
    await window.gZenWorkspaces?.switchTabIfNeeded?.(tab);
  } catch (e) {
    console.error(e);
  }
  gBrowser.selectedTab = tab;
  window.focus();
}

async function restoreEntries(
  entries,
  {
    targetWorkspaceId = null,
    select = true,
    selectedId = null,
    keepLibraryOpen = false,
    restoreSplitViews = true,
  } = {}
) {
  const library = document.querySelector("zen-library");
  const restored = [];
  const openAll = () => {
    for (const [index, entry] of entries.entries()) {
      try {
        restored.push({ entry, tab: restoreOneEntry(entry, index, { targetWorkspaceId }) });
      } catch (e) {
        console.error("Zen Tab Archive: failed to restore entry", entry.url, e);
      }
    }
  };

  // ZenLibrary closes on TabOpen unless tabs are opened inside keepOpenWhile().
  if (keepLibraryOpen && library?.keepOpenWhile) {
    library.keepOpenWhile(openAll);
  } else {
    openAll();
  }

  if (!restored.length) {
    throw new Error("Could not restore any archived tabs");
  }

  const target =
    (selectedId && restored.find(item => item.entry.id === selectedId)?.tab) || restored[0].tab;

  if (select && !keepLibraryOpen) {
    const Library = customElements.get("zen-library");
    if (Library?.isLibraryOpen) {
      Library.close?.();
    }
    // Switch to the target tab's Space before splitting so restored peers in
    // that Space are unhidden (ZenViewSplitter.splitTabs ignores hidden tabs).
    try {
      await window.gZenWorkspaces?.switchTabIfNeeded?.(target);
    } catch (e) {
      console.error(e);
    }
  }

  let activatedBySplit = false;
  if (restoreSplitViews && typeof window.gZenViewSplitter?.splitTabs === "function") {
    for (const { gridType, items } of groupRestoredSplitTabs(restored)) {
      const groupTabs = items.map(item => item.tab).filter(tab => tab?.isConnected && !tab.hidden);
      if (groupTabs.length < 2) {
        continue;
      }
      const ws = groupTabs[0].getAttribute("zen-workspace-id") || "";
      if (groupTabs.some(tab => (tab.getAttribute("zen-workspace-id") || "") !== ws)) {
        continue;
      }
      const activeIdx = groupTabs.indexOf(target);
      const shouldActivate = select && !keepLibraryOpen && activeIdx >= 0;
      try {
        const splitData = window.gZenViewSplitter.splitTabs(
          groupTabs,
          gridType,
          shouldActivate ? activeIdx : -1,
          { activate: shouldActivate }
        );
        if (shouldActivate && splitData) {
          activatedBySplit = true;
        }
      } catch (e) {
        console.warn("Zen Tab Archive: could not re-create split view", e);
      }
    }
  }

  if (select && !keepLibraryOpen) {
    if (activatedBySplit) {
      window.focus();
    } else {
      await selectTab(target);
    }
  }
  return restored.map(item => item.entry);
}

function archiveSelectedTabs() {
  const tabs = gBrowser.selectedTabs?.length ? gBrowser.selectedTabs : [gBrowser.selectedTab];
  return archiveTabs(tabs, { reason: "manual", showToast: true });
}

function getLastArchivedForActiveSpace() {
  const activeSpace = window.gZenWorkspaces?.activeWorkspace || "";
  return getLastArchivedBatch(TabArchive.entries, activeSpace);
}

async function reopenLastArchivedTab() {
  await TabArchive.load().catch(() => {});
  const batch = getLastArchivedForActiveSpace();
  if (!batch.length) {
    return [];
  }
  return TabArchive.restore(
    batch.map(entry => entry.id),
    {
      window,
      select: true,
      selectedId: batch[0].id,
      restoreSplitViews: batch.length >= 2,
    }
  ).catch(e => {
    console.error("Zen Tab Archive: reopen last archived failed", e);
    toast("zen-tab-archive-toast-restore-failed", { timeout: 4000 });
    return [];
  });
}

async function showArchivedTabs() {
  setPendingSpaceFilter(null);
  const ready = await ensureZenLibraryReady();
  if (ready) {
    ready.Library.toggle(SECTION_ID);
    return;
  }
  const menu = document.getElementById("zen-tab-archive-history-menu");
  menu?.closest("menu#history-menu")?.openMenu?.(true);
}

// --- Commands, Keys & Menus --------------------------------------------------

function setupCommandsAndKeys() {
  document.getElementById("zen-tab-archive-commandset")?.remove();
  document.getElementById("zen-tab-archive-keyset")?.remove();
  const commands = el("commandset", { id: "zen-tab-archive-commandset" }, [
    el("command", { id: "cmd_zenTabArchive", oncommand: () => archiveSelectedTabs() }),
    el("command", { id: "cmd_zenTabArchiveUndo", oncommand: () => reopenLastArchivedTab() }),
    el("command", { id: "cmd_zenTabArchiveShow", oncommand: () => showArchivedTabs() }),
  ]);
  const keys = el("keyset", { id: "zen-tab-archive-keyset" }, [
    el("key", {
      id: "zen-tab-archive-key",
      key: "A",
      modifiers: "alt,shift",
      command: "cmd_zenTabArchive",
    }),
    el("key", {
      id: "zen-tab-archive-undo-key",
      command: "cmd_zenTabArchiveUndo",
    }),
    el("key", {
      id: "zen-tab-archive-show-key",
      command: "cmd_zenTabArchiveShow",
    }),
  ]);
  document.body.append(commands, keys);
  onCleanup(() => {
    commands.remove();
    keys.remove();
  });
}

function setupMenubar() {
  document.getElementById("zen-tab-archive-file-item")?.remove();
  document.getElementById("zen-tab-archive-history-menu")?.remove();

  const fileClose = document.getElementById("menu_close");
  if (fileClose) {
    const fileItem = el("menuitem", {
      id: "zen-tab-archive-file-item",
      "data-l10n-id": "zen-tab-archive-menubar-archive",
      key: "zen-tab-archive-key",
      command: "cmd_zenTabArchive",
    });
    fileClose.after(fileItem);
    onCleanup(() => fileItem.remove());
  }

  const historyPopup = document.getElementById("historyMenuPopup");
  if (!historyPopup) {
    return;
  }

  const popup = el("menupopup", { id: "zen-tab-archive-history-popup" });
  const menu = el(
    "menu",
    { id: "zen-tab-archive-history-menu", "data-l10n-id": "zen-tab-archive-menubar-list" },
    [popup]
  );

  const anchor = document.getElementById("menu_showAllHistory")?.nextElementSibling;
  if (anchor?.localName === "menuseparator") {
    anchor.after(menu);
  } else {
    historyPopup.append(menu);
  }
  onCleanup(() => menu.remove());

  const showItem = el("menuitem", {
    id: "zen-tab-archive-history-show",
    "data-l10n-id": "zen-tab-archive-menubar-show",
    key: "zen-tab-archive-show-key",
    command: "cmd_zenTabArchiveShow",
  });
  popup.append(showItem);

  popup.addEventListener("popupshowing", event => {
    if (event.target !== popup) {
      return;
    }
    popup.replaceChildren(showItem, el("menuseparator"));
    if (!TabArchive.entries.length) {
      popup.append(
        el("menuitem", { "data-l10n-id": "zen-tab-archive-menubar-empty", disabled: true })
      );
      return;
    }
    for (const entry of TabArchive.entries.slice(0, 25)) {
      const item = el("menuitem", {
        class: "menuitem-iconic",
        label: entry.title || entry.url,
        acceltext: relativeAgeText(entry.archivedAt),
        image: safeIconUrl(entry.icon, entry.url),
      });
      item.addEventListener("command", () =>
        TabArchive.restore([entry.id], { window, select: true }).catch(e => {
          console.error("Zen Tab Archive: restore failed", e);
          toast("zen-tab-archive-toast-restore-failed", { timeout: 4000 });
        })
      );
      popup.append(item);
    }
  });
}

function syncUndoArchiveMenuItem(item) {
  const batch = getLastArchivedForActiveSpace();
  item.disabled = !batch.length;
  document.l10n.setAttributes(item, "zen-tab-archive-context-undo", {
    tabCount: Math.max(1, batch.length),
  });
}

function setupTabContextMenu() {
  const contextMenu = document.getElementById("tabContextMenu");
  if (!contextMenu) {
    return;
  }

  document.getElementById("zen-tab-archive-context")?.remove();
  document.getElementById("zen-tab-archive-context-split")?.remove();
  document.getElementById("zen-tab-archive-context-exclude")?.remove();
  document.getElementById("zen-tab-archive-context-undo")?.remove();

  const item = el("menuitem", {
    id: "zen-tab-archive-context",
    "data-l10n-id": "zen-tab-archive-context-menu",
    "data-l10n-args": JSON.stringify({ tabCount: 1 }),
  });

  const splitItem = el("menuitem", {
    id: "zen-tab-archive-context-split",
    "data-l10n-id": "zen-tab-archive-context-split",
    "data-l10n-args": JSON.stringify({ tabCount: 2 }),
    hidden: true,
  });

  const excludeTabItem = el("menuitem", {
    id: "zen-tab-archive-context-exclude-tab",
    type: "checkbox",
    "data-l10n-id": "zen-tab-archive-exclude-tab",
    "data-l10n-args": JSON.stringify({ tabCount: 1 }),
  });
  const excludeUrlItem = el("menuitem", {
    id: "zen-tab-archive-context-exclude-url",
    type: "checkbox",
    "data-l10n-id": "zen-tab-archive-exclude-url",
  });
  const excludeDomainItem = el("menuitem", {
    id: "zen-tab-archive-context-exclude-domain",
    type: "checkbox",
    "data-l10n-id": "zen-tab-archive-exclude-domain",
    "data-l10n-args": JSON.stringify({ domain: "" }),
  });
  const excludePopup = el("menupopup", { id: "zen-tab-archive-context-exclude-popup" }, [
    excludeTabItem,
    excludeUrlItem,
    excludeDomainItem,
  ]);
  const excludeMenu = el(
    "menu",
    {
      id: "zen-tab-archive-context-exclude",
      "data-l10n-id": "zen-tab-archive-context-exclude",
      hidden: true,
    },
    [excludePopup]
  );

  const anchor = document.getElementById("context_unloadTab");
  if (anchor?.parentNode === contextMenu) {
    anchor.after(item, splitItem, excludeMenu);
  } else {
    contextMenu.append(item, splitItem, excludeMenu);
  }

  const undoItem = el("menuitem", {
    id: "zen-tab-archive-context-undo",
    "data-l10n-id": "zen-tab-archive-context-undo",
    "data-l10n-args": JSON.stringify({ tabCount: 1 }),
    key: "zen-tab-archive-undo-key",
    command: "cmd_zenTabArchiveUndo",
  });

  const undoAnchor = document.getElementById("context_undoCloseTab");
  if (undoAnchor?.parentNode === contextMenu) {
    undoAnchor.after(undoItem);
  } else {
    item.after(undoItem);
  }

  const contextTabs = () => {
    const tabs = window.TabContextMenu?.contextTabs ?? [
      window.TabContextMenu?.contextTab ?? gBrowser.selectedTab,
    ];
    return tabs.filter(canManualArchive);
  };

  let soonBadgeLabel = "Soon";
  let pendingBadgeLabel = "Pending";
  document.l10n
    ?.formatValues([
      "zen-tab-archive-context-badge-soon",
      "zen-tab-archive-context-badge-pending",
    ])
    .then(([soon, pending]) => {
      if (soon) {
        soonBadgeLabel = soon;
      }
      if (pending) {
        pendingBadgeLabel = pending;
      }
    })
    .catch(() => {});

  const BADGE_ICON_TIME = "chrome://browser/skin/zen-icons/selectable/time.svg";
  const BADGE_ICON_INBOX = "chrome://browser/skin/zen-icons/selectable/inbox.svg";

  const ensureBadgeNode = elNode => {
    if (!elNode.renderedOnce && typeof elNode.render === "function") {
      elNode.render();
    }
    let badge = elNode.querySelector(":scope > .zen-tab-archive-context-badge");
    if (!badge) {
      badge = el(
        "html:span",
        { class: "zen-tab-archive-context-badge", "aria-hidden": "true", hidden: true },
        [
          el("html:img", { class: "zen-tab-archive-context-badge-icon", src: BADGE_ICON_TIME }),
          el("html:span", { class: "zen-tab-archive-context-badge-label" }),
        ]
      );
      elNode.append(badge);
    }
    return badge;
  };

  const clearBadge = elNode => {
    const badge = elNode.querySelector(":scope > .zen-tab-archive-context-badge");
    if (badge) {
      badge.hidden = true;
    }
  };

  const applyBadge = (elNode, value, isPending) => {
    if (!value) {
      clearBadge(elNode);
      return;
    }
    const badge = ensureBadgeNode(elNode);
    const icon = badge.querySelector(".zen-tab-archive-context-badge-icon");
    const label = badge.querySelector(".zen-tab-archive-context-badge-label");
    if (icon) {
      icon.src = isPending ? BADGE_ICON_INBOX : BADGE_ICON_TIME;
    }
    if (label) {
      label.textContent = value;
    }
    badge.hidden = false;
  };

  const onPopupShowing = event => {
    if (event.target !== contextMenu) {
      return;
    }
    syncUndoArchiveMenuItem(undoItem);
    const tabs = contextTabs();
    const excludableTabs = tabs.filter(canExcludeTabFromAutoArchive);
    excludeMenu.hidden = !excludableTabs.length;
    if (excludableTabs.length) {
      const allTabExcluded = excludableTabs.every(isTabManuallyExcluded);
      document.l10n.setAttributes(excludeTabItem, "zen-tab-archive-exclude-tab", {
        tabCount: excludableTabs.length,
      });
      setMenuChecked(excludeTabItem, allTabExcluded);
      if (excludableTabs.length === 1) {
        syncUrlDomainExclusionItems(
          getTabUrlForExclusion(excludableTabs[0]),
          excludeUrlItem,
          excludeDomainItem
        );
      } else {
        excludeUrlItem.hidden = true;
        excludeDomainItem.hidden = true;
      }
    }

    item.hidden = !tabs.length;
    if (!tabs.length) {
      clearBadge(item);
      splitItem.hidden = true;
      clearBadge(splitItem);
      return;
    }
    document.l10n.setAttributes(item, "zen-tab-archive-context-menu", {
      tabCount: tabs.length,
    });

    const splitTabs = tabs.length === 1 ? getLiveSplitGroupTabs(tabs[0]) : [];
    const showSplit = splitTabs.length >= 2;
    splitItem.hidden = !showSplit;

    const remaining = tabs.length === 1 ? getTabAutoArchiveRemainingMs(tabs[0]) : null;
    const isPendingConfirmation =
      remaining === 0 && TabArchive.shouldAskBeforeArchive();
    const badgeValue =
      remaining !== null
        ? formatDurationShort(remaining) ||
          (isPendingConfirmation ? pendingBadgeLabel : soonBadgeLabel)
        : null;

    if (showSplit) {
      document.l10n.setAttributes(splitItem, "zen-tab-archive-context-split", {
        tabCount: splitTabs.length,
      });
      clearBadge(item);
      applyBadge(splitItem, badgeValue, isPendingConfirmation);
      return;
    }

    clearBadge(splitItem);
    applyBadge(item, badgeValue, isPendingConfirmation);
  };

  contextMenu.addEventListener("popupshowing", onPopupShowing);

  item.addEventListener("command", () => {
    const tabs = contextTabs();
    if (tabs.length) {
      archiveTabs(tabs, { reason: "manual", showToast: true });
    }
  });

  splitItem.addEventListener("command", () => {
    const tabs = contextTabs();
    const splitTabs = tabs.length ? getLiveSplitGroupTabs(tabs[0]) : [];
    if (splitTabs.length >= 2) {
      archiveTabs(splitTabs, { reason: "manual", showToast: true });
    }
  });

  excludeTabItem.addEventListener("command", () => {
    const tabs = contextTabs().filter(canExcludeTabFromAutoArchive);
    if (!tabs.length) {
      return;
    }
    const nextExcluded = !tabs.every(isTabManuallyExcluded);
    for (const tab of tabs) {
      setTabManuallyExcluded(tab, nextExcluded);
      notifiedPendingTabs.delete(tab);
      seenPendingTabs.delete(tab);
    }
    refreshPendingBucket({ notifyNew: false });
    toast(
      nextExcluded
        ? "zen-tab-archive-toast-tab-excluded"
        : "zen-tab-archive-toast-tab-unexcluded",
      { l10nArgs: { tabCount: tabs.length }, timeout: 3000 }
    );
  });

  excludeUrlItem.addEventListener("command", () => {
    const tabs = contextTabs().filter(canExcludeTabFromAutoArchive);
    if (tabs.length !== 1) {
      return;
    }
    const res = TabArchive.toggleExcludedUrl(getTabUrlForExclusion(tabs[0]));
    if (res.changed) {
      toast(
        res.excluded
          ? "zen-tab-archive-toast-url-excluded"
          : "zen-tab-archive-toast-url-unexcluded",
        { timeout: 3000 }
      );
    }
  });

  excludeDomainItem.addEventListener("command", () => {
    const tabs = contextTabs().filter(canExcludeTabFromAutoArchive);
    if (tabs.length !== 1) {
      return;
    }
    const res = TabArchive.toggleExcludedDomain(getTabUrlForExclusion(tabs[0]));
    if (res.changed && res.domain) {
      toast(
        res.excluded
          ? "zen-tab-archive-toast-domain-excluded"
          : "zen-tab-archive-toast-domain-unexcluded",
        { l10nArgs: { domain: res.domain }, timeout: 3000 }
      );
    }
  });

  onCleanup(() => {
    contextMenu.removeEventListener("popupshowing", onPopupShowing);
    item.remove();
    splitItem.remove();
    excludeMenu.remove();
    undoItem.remove();
  });

  // Also place Reopen Last Archived Tab right after Reopen Closed Tab on the
  // empty tabbar / sidebar context menu.
  const toolbarMenu = document.getElementById("toolbar-context-menu");
  const toolbarUndoAnchor = document.getElementById("toolbar-context-undoCloseTab");
  if (toolbarMenu && toolbarUndoAnchor?.parentNode === toolbarMenu) {
    document.getElementById("zen-tab-archive-toolbar-undo")?.remove();
    const toolbarUndoItem = el("menuitem", {
      id: "zen-tab-archive-toolbar-undo",
      contexttype: "tabbar",
      "data-l10n-id": "zen-tab-archive-context-undo",
      "data-l10n-args": JSON.stringify({ tabCount: 1 }),
      key: "zen-tab-archive-undo-key",
      command: "cmd_zenTabArchiveUndo",
    });
    toolbarUndoAnchor.after(toolbarUndoItem);

    const onToolbarShowing = event => {
      if (event.target !== toolbarMenu) {
        return;
      }
      toolbarUndoItem.hidden = toolbarUndoAnchor.hidden;
      if (!toolbarUndoItem.hidden) {
        syncUndoArchiveMenuItem(toolbarUndoItem);
      }
    };
    toolbarMenu.addEventListener("popupshowing", onToolbarShowing);
    onCleanup(() => {
      toolbarMenu.removeEventListener("popupshowing", onToolbarShowing);
      toolbarUndoItem.remove();
    });
  }
}

function setupWorkspaceContextMenu() {
  const workspaceMenu = document.getElementById("zenWorkspaceMoreActions");
  if (!workspaceMenu) {
    return;
  }

  document.getElementById("zen-tab-archive-workspace-menu")?.remove();

  const subpopup = el("menupopup", { id: "zen-tab-archive-workspace-popup" });
  const menu = el(
    "menu",
    {
      id: "zen-tab-archive-workspace-menu",
      "data-l10n-id": "zen-tab-archive-workspace-menu",
    },
    [subpopup]
  );

  const anchor =
    document.getElementById("context_zenUnloadAllOtherWorkspace") ||
    document.getElementById("context_zenUnloadWorkspace");
  if (anchor?.parentNode === workspaceMenu) {
    anchor.after(menu);
  } else {
    workspaceMenu.append(menu);
  }

  let contextWorkspaceId = "";

  const onWorkspaceMenuShowing = event => {
    if (event.target !== workspaceMenu) {
      return;
    }
    let target = null;
    try {
      target = (
        event.target.anchorNode ||
        workspaceMenu.triggerNode ||
        event.explicitOriginalTarget
      )?.closest?.("[zen-workspace-id]");
    } catch {}
    contextWorkspaceId =
      target?.getAttribute("zen-workspace-id") || window.gZenWorkspaces?.activeWorkspace || "";
    menu.hidden = !contextWorkspaceId;
  };

  workspaceMenu.addEventListener("popupshowing", onWorkspaceMenuShowing);

  onCleanup(() => {
    workspaceMenu.removeEventListener("popupshowing", onWorkspaceMenuShowing);
    menu.remove();
  });

  const promptCustomDuration = async wsId => {
    const current = TabArchive.getWorkspaceSetting(wsId);
    const [title, message] = await document.l10n.formatValues([
      "zen-tab-archive-workspace-custom-title",
      "zen-tab-archive-workspace-custom-prompt",
    ]);
    const input = {
      value:
        current.mode === "custom"
          ? current.archiveAfter
          : formatDurationShort(TabArchive.getThresholdMs()) || "12h",
    };
    const ok = Services.prompt.prompt(
      window,
      title || "Custom Auto-Archive Duration",
      message || "Archive inactive tabs in this Space after (e.g. 30m, 12h, 2d, 1w):",
      input,
      null,
      {}
    );
    if (!ok) {
      return;
    }
    const raw = (input.value ?? "").trim();
    const parsed = parseDuration(raw);
    if (typeof parsed !== "number" || parsed < MIN_ARCHIVE_AFTER_MS) {
      toast("zen-tab-archive-toast-invalid-duration", { timeout: 4000 });
      return;
    }
    await TabArchive.setWorkspaceSetting(wsId, { mode: "custom", archiveAfter: raw }).catch(
      saveFailed
    );
  };

  subpopup.addEventListener("popupshowing", event => {
    if (event.target !== subpopup) {
      return;
    }
    const wsId = contextWorkspaceId || window.gZenWorkspaces?.activeWorkspace || "";
    if (!wsId) {
      return;
    }
    const setting = TabArchive.getWorkspaceSetting(wsId);
    const globalEnabled = TabArchive.isAutoArchiveEnabled();
    const globalDuration = formatDurationShort(TabArchive.getThresholdMs()) || "12h";
    const activeCustom =
      setting.mode === "custom" ? (setting.archiveAfter || "").trim().toLowerCase() : "";
    const isCustomNonPreset =
      setting.mode === "custom" && !WORKSPACE_DURATION_PRESETS.includes(activeCustom);

    const nodes = [];

    const defaultItem = el("menuitem", {
      type: "radio",
      name: "zen-tab-archive-ws-policy",
      checked: setting.mode === "default",
      disabled: !globalEnabled,
      "data-l10n-id": globalEnabled
        ? "zen-tab-archive-workspace-default"
        : "zen-tab-archive-workspace-default-off",
      "data-l10n-args": globalEnabled ? JSON.stringify({ duration: globalDuration }) : undefined,
      oncommand: () =>
        TabArchive.setWorkspaceSetting(wsId, { mode: "default" }).catch(saveFailed),
    });
    nodes.push(defaultItem);

    const disabledItem = el("menuitem", {
      type: "radio",
      name: "zen-tab-archive-ws-policy",
      checked: setting.mode === "disabled",
      disabled: !globalEnabled,
      "data-l10n-id": "zen-tab-archive-workspace-disabled",
      oncommand: () =>
        TabArchive.setWorkspaceSetting(wsId, { mode: "disabled" }).catch(saveFailed),
    });
    nodes.push(disabledItem, el("menuseparator"));

    for (const preset of WORKSPACE_DURATION_PRESETS) {
      nodes.push(
        el("menuitem", {
          type: "radio",
          name: "zen-tab-archive-ws-policy",
          checked: setting.mode === "custom" && activeCustom === preset,
          disabled: !globalEnabled,
          label: preset,
          oncommand: () =>
            TabArchive.setWorkspaceSetting(wsId, { mode: "custom", archiveAfter: preset }).catch(
              saveFailed
            ),
        })
      );
    }

    nodes.push(
      el("menuitem", {
        type: "radio",
        name: "zen-tab-archive-ws-policy",
        checked: isCustomNonPreset,
        disabled: !globalEnabled,
        "data-l10n-id": isCustomNonPreset
          ? "zen-tab-archive-workspace-custom-active"
          : "zen-tab-archive-workspace-custom",
        "data-l10n-args": isCustomNonPreset
          ? JSON.stringify({ duration: setting.archiveAfter })
          : undefined,
        oncommand: () => promptCustomDuration(wsId),
      })
    );

    nodes.push(
      el("menuseparator"),
      el("menuitem", {
        class: "sine-cmi-icon",
        "data-l10n-id": "zen-tab-archive-workspace-sweep",
        oncommand: async () => {
          const count = await TabArchive.runAutoArchiveSweep({ force: true, workspaceId: wsId });
          if (!count) {
            toast("zen-tab-archive-toast-none-inactive", { timeout: 3000 });
          }
        },
      }),
      el("menuitem", {
        class: "sine-cmi-icon",
        "data-l10n-id": "zen-tab-archive-workspace-archive-all",
        oncommand: () => archiveAllUnpinnedInSpace(wsId),
      }),
      el("menuitem", {
        class: "sine-cmi-icon",
        "data-l10n-id": "zen-tab-archive-workspace-show",
        oncommand: () => openArchivedForSpace(wsId),
      })
    );

    subpopup.replaceChildren(...nodes);
  });
}

// --- Zen Library Section -----------------------------------------------------

async function loadZenLibrarySectionClass() {
  let html, repeat, ZenLibrarySearchSection;
  try {
    ({ html, repeat } = await import("chrome://global/content/vendor/lit.all.mjs"));
    ({ ZenLibrarySearchSection } = await import(
      "moz-src:///zen/library/sections/ZenLibrarySearchSection.mjs"
    ));
  } catch (e) {
    console.warn("Zen Tab Archive: this Zen build has no Library to extend", e);
    return null;
  }

  const groupKeyOf = ts => {
    const d = startOfDay(ts);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  };

  class ZenTabArchiveLibrarySection extends ZenLibrarySearchSection {
    static id = SECTION_ID;
    static label = "zen-tab-archive-library-title";

    static render(library) {
      return html`
        <zen-tab-archive-library-section
          class="zen-library-section"
          data-section=${SECTION_ID}
          .library=${library}
        ></zen-tab-archive-library-section>
      `;
    }

    static get tabMenu() {
      const items = [
        {
          l10nId: "zen-tab-archive-library-sweep-now",
          command: async () => {
            const count = await TabArchive.runAutoArchiveSweep({ force: true });
            if (!count) {
              toast("zen-tab-archive-toast-none-inactive", { timeout: 3000 });
            }
          },
        },
      ];
      const section = document.querySelector("zen-tab-archive-library-section");
      const isShowing = section?.hasAttribute("showing") ?? false;
      const filtered = isShowing && (section?.hasActiveFilters?.() ?? false);
      const targetEntries = filtered ? section.getVisibleEntries() : TabArchive.entries;

      if (targetEntries.length) {
        items.push({
          l10nId: filtered
            ? "zen-tab-archive-library-restore-matching"
            : "zen-tab-archive-library-restore-all",
          separatorBefore: true,
          command: async () => {
            const ids = targetEntries.map(entry => entry.id);
            await TabArchive.restore(ids, {
              window,
              select: false,
              keepLibraryOpen: true,
            }).catch(e => {
              console.error("Zen Tab Archive: bulk restore failed", e);
              toast("zen-tab-archive-toast-restore-failed", { timeout: 4000 });
            });
          },
        });
        items.push({
          l10nId: filtered
            ? "zen-tab-archive-library-clear-matching"
            : "zen-tab-archive-library-clear-all",
          command: async () => {
            const ids = targetEntries.map(entry => entry.id);
            const removed = await (filtered ? TabArchive.remove(ids) : TabArchive.clear()).catch(
              () => {
                saveFailed();
                return [];
              }
            );
            if (!removed.length) {
              return;
            }
            toast("zen-tab-archive-toast-cleared", {
              l10nArgs: { tabCount: removed.length },
              timeout: 5000,
              button: {
                id: "zen-tab-archive-toast-undo-clear",
                labelId: "zen-tab-archive-toast-undo",
                command: () => TabArchive.add(removed),
              },
            });
          },
        });
      }
      return items;
    }

    #observer = {
      observe: () => {
        if (
          this.library?.activeTab === SECTION_ID &&
          customElements.get("zen-library")?.isLibraryOpen
        ) {
          this.requestUpdate();
        }
      },
    };
    #ticker = null;
    #menu = null;
    #menuEntry = null;
    #menuRow = null;

    connectedCallback() {
      super.connectedCallback();
      Services.obs.addObserver(this.#observer, TabArchive.changedTopic);
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      Services.obs.removeObserver(this.#observer, TabArchive.changedTopic);
      clearInterval(this.#ticker);
      this.#menu?.hidePopup?.();
      this.#menu?.remove();
      this.#menu = null;
      this.#menuEntry = null;
      this.#menuRow = null;
    }

    #startTicker() {
      Services.prefs.setBoolPref(PREF + "library-active", true);
      this.requestUpdate();
      clearInterval(this.#ticker);
      this.#ticker = setInterval(() => this.requestUpdate(), 60_000);
    }

    firstUpdated(changedProperties) {
      super.firstUpdated?.(changedProperties);
      this.applyPendingSpaceFilter();
    }

    onShown() {
      super.onShown?.();
      this.applyPendingSpaceFilter();
      this.#startTicker();
    }

    onLibraryOpened() {
      super.onLibraryOpened?.();
      this.applyPendingSpaceFilter();
      this.#startTicker();
    }

    onLibraryClosing() {
      super.onLibraryClosing?.();
      clearInterval(this.#ticker);
    }

    onHidden() {
      super.onHidden?.();
      Services.prefs.clearUserPref(PREF + "library-active");
      clearInterval(this.#ticker);
    }

    get searchPlaceholderL10nId() {
      return "zen-tab-archive-library-search";
    }

    get filterTitleL10nId() {
      return "zen-tab-archive-library-filter-title";
    }

    get filterGroups() {
      const groups = [];
      const list = spaces();
      if (list.length > 1) {
        groups.push({
          id: "space",
          titleL10nId: "zen-tab-archive-library-filter-space",
          options: list.map(space => ({
            id: space.uuid,
            label: `${space.icon && !space.icon.includes("/") ? `${space.icon} ` : ""}${space.name}`,
          })),
        });
      }
      groups.push({
        id: "reason",
        titleL10nId: "zen-tab-archive-library-filter-reason",
        exclusive: true,
        options: [
          { id: "auto", l10nId: "zen-tab-archive-library-filter-auto" },
          { id: "manual", l10nId: "zen-tab-archive-library-filter-manual" },
        ],
      });
      return groups;
    }

    #pruneStaleSpaceFilters(list = spaces()) {
      const validIds = list.length > 1 ? new Set(list.map(space => space.uuid)) : null;
      let changed = false;
      for (const key of [...this.activeFilters]) {
        if (key.startsWith("space:")) {
          const wsId = key.slice(6);
          if (!validIds || !validIds.has(wsId)) {
            this.activeFilters.delete(key);
            changed = true;
          }
        }
      }
      return changed;
    }

    applyPendingSpaceFilter() {
      const wsId = getPendingSpaceFilter();
      if (!wsId) {
        return;
      }
      setPendingSpaceFilter(null);
      this.filterBySpace(wsId);
    }

    filterBySpace(workspaceId) {
      if (!workspaceId) {
        return;
      }
      const list = spaces();
      for (const key of [...this.activeFilters]) {
        if (key.startsWith("space:")) {
          this.activeFilters.delete(key);
        }
      }
      if (list.length > 1 && list.some(space => space.uuid === workspaceId)) {
        this.activeFilters.add(`space:${workspaceId}`);
      }
      this.requestUpdate();
    }

    hasActiveFilters() {
      this.#pruneStaleSpaceFilters();
      return Boolean(this.searchQuery?.trim()) || this.activeFilters.size > 0;
    }

    getVisibleEntries() {
      return this.#entries(spaces());
    }

    #entries(list) {
      this.#pruneStaleSpaceFilters(list);
      const query = this.searchQuery.toLowerCase();
      const spaceFilter = list
        .filter(space => this.isFilterActive("space", space.uuid))
        .map(space => space.uuid);
      const reasonFilter = ["auto", "manual"].filter(r => this.isFilterActive("reason", r));

      return TabArchive.entries.filter(entry => {
        if (query && !`${entry.title ?? ""} ${entry.url}`.toLowerCase().includes(query)) {
          return false;
        }
        if (spaceFilter.length && !spaceFilter.includes(entry.workspaceId)) {
          return false;
        }
        if (reasonFilter.length && !reasonFilter.includes(entry.reason || "auto")) {
          return false;
        }
        return true;
      });
    }

    // --- Row Actions ---------------------------------------------------------

    #restore(
      entry,
      {
        background = false,
        currentSpace = false,
        targetWorkspaceId = null,
        removeEntry = undefined,
        splitView = false,
      } = {}
    ) {
      const resolvedWorkspace =
        targetWorkspaceId ||
        (currentSpace ? window.gZenWorkspaces?.activeWorkspace || null : null);
      const select = background ? false : TabArchive.shouldSelectOnRestore();
      const ids = splitView
        ? getSplitGroupPeers(TabArchive.entries, entry).map(peer => peer.id)
        : [entry.id];
      TabArchive.restore(ids, {
        window,
        targetWorkspaceId: resolvedWorkspace,
        select,
        selectedId: entry.id,
        keepLibraryOpen: background || !select,
        removeEntry,
        restoreSplitViews: splitView,
      }).catch(e => {
        console.error("Zen Tab Archive: restore failed", e);
        toast("zen-tab-archive-toast-restore-failed", { timeout: 4000 });
      });
    }

    async #remove(entry) {
      const [removed] = await TabArchive.remove([entry.id]).catch(() => {
        saveFailed();
        return [];
      });
      if (!removed) {
        return;
      }
      toast("zen-tab-archive-toast-removed", {
        timeout: 4000,
        button: {
          id: "zen-tab-archive-toast-undo-remove",
          labelId: "zen-tab-archive-toast-undo",
          command: () => TabArchive.add([removed]),
        },
      });
    }

    #copy(entry) {
      Cc["@mozilla.org/widget/clipboardhelper;1"]
        .getService(Ci.nsIClipboardHelper)
        .copyString(entry.url);
    }

    // --- Context Menu --------------------------------------------------------

    #buildMenu() {
      const spacePopup = el("menupopup", { class: "zen-tab-archive-space-menu" });
      const excludePopup = el("menupopup", { class: "zen-tab-archive-exclude-menu" }, [
        el("menuitem", {
          "data-action": "exclude-url",
          type: "checkbox",
          "data-l10n-id": "zen-tab-archive-exclude-url",
        }),
        el("menuitem", {
          "data-action": "exclude-domain",
          type: "checkbox",
          "data-l10n-id": "zen-tab-archive-exclude-domain",
          "data-l10n-args": JSON.stringify({ domain: "" }),
        }),
      ]);
      const menu = el("menupopup", { class: "zen-tab-archive-row-menu" }, [
        el("menuitem", {
          "data-action": "restore-split",
          "data-l10n-id": "zen-tab-archive-row-menu-restore-split",
          "data-l10n-args": JSON.stringify({ tabCount: 2 }),
        }),
        el("menuitem", {
          "data-action": "restore",
          "data-l10n-id": "zen-tab-archive-row-menu-restore",
        }),
        el("menuitem", {
          "data-action": "background",
          "data-l10n-id": "zen-tab-archive-row-menu-restore-background",
        }),
        el("menuitem", {
          "data-action": "current-space",
          "data-l10n-id": "zen-tab-archive-row-menu-restore-current-space",
        }),
        el(
          "menu",
          {
            "data-action": "restore-to-space",
            "data-l10n-id": "zen-tab-archive-row-menu-restore-to-space",
          },
          [spacePopup]
        ),
        el("menuitem", {
          "data-action": "restore-alt-clear",
          "data-l10n-id": "zen-tab-archive-row-menu-restore-keep",
        }),
        el("menuseparator"),
        el("menuitem", {
          "data-action": "copy",
          "data-l10n-id": "zen-tab-archive-row-menu-copy",
        }),
        el(
          "menu",
          {
            "data-action": "exclude-menu",
            "data-l10n-id": "zen-tab-archive-context-exclude",
          },
          [excludePopup]
        ),
        el("menuseparator"),
        el("menuitem", {
          "data-action": "remove",
          "data-l10n-id": "zen-tab-archive-row-menu-remove",
        }),
      ]);

      menu.addEventListener("command", event => {
        const entry = this.#menuEntry;
        if (!entry) {
          return;
        }
        const spaceTarget = event.target.dataset.spaceId;
        if (spaceTarget) {
          this.#restore(entry, { targetWorkspaceId: spaceTarget });
          return;
        }
        switch (event.target.dataset.action) {
          case "restore-split":
            this.#restore(entry, { splitView: true });
            break;
          case "restore":
            this.#restore(entry);
            break;
          case "background":
            this.#restore(entry, { background: true });
            break;
          case "current-space":
            this.#restore(entry, { currentSpace: true });
            break;
          case "restore-alt-clear":
            this.#restore(entry, { removeEntry: !TabArchive.shouldRemoveOnRestore() });
            break;
          case "copy":
            this.#copy(entry);
            break;
          case "exclude-url": {
            const res = TabArchive.toggleExcludedUrl(entry.url);
            if (res.changed) {
              toast(
                res.excluded
                  ? "zen-tab-archive-toast-url-excluded"
                  : "zen-tab-archive-toast-url-unexcluded",
                { timeout: 3000 }
              );
            }
            break;
          }
          case "exclude-domain": {
            const res = TabArchive.toggleExcludedDomain(entry.url);
            if (res.changed && res.domain) {
              toast(
                res.excluded
                  ? "zen-tab-archive-toast-domain-excluded"
                  : "zen-tab-archive-toast-domain-unexcluded",
                { l10nArgs: { domain: res.domain }, timeout: 3000 }
              );
            }
            break;
          }
          case "remove":
            this.#remove(entry);
            break;
        }
      });

      menu.addEventListener("popuphidden", event => {
        if (event.target !== menu) {
          return;
        }
        this.#menuRow?.removeAttribute("menu-open");
        this.#menuRow = null;
        this.#menuEntry = null;
      });

      document.getElementById("mainPopupSet").appendChild(menu);
      return menu;
    }

    #openMenu(entry, row, event) {
      this.#menu ??= this.#buildMenu();
      this.#menuRow?.removeAttribute("menu-open");
      this.#menuEntry = entry;
      this.#menuRow = row;
      row.setAttribute("menu-open", "true");

      const splitPeers = getSplitGroupPeers(TabArchive.entries, entry);
      const splitItem = this.#menu.querySelector('[data-action="restore-split"]');
      if (splitItem) {
        splitItem.hidden = splitPeers.length < 2;
        if (!splitItem.hidden) {
          document.l10n.setAttributes(splitItem, "zen-tab-archive-row-menu-restore-split", {
            tabCount: splitPeers.length,
          });
        }
      }

      const activeSpace = window.gZenWorkspaces?.activeWorkspace || "";
      const currentSpaceItem = this.#menu.querySelector('[data-action="current-space"]');
      if (currentSpaceItem) {
        currentSpaceItem.hidden = !activeSpace || !entry.workspaceId || entry.workspaceId === activeSpace;
      }

      const spaceMenu = this.#menu.querySelector('[data-action="restore-to-space"]');
      const spacePopup = spaceMenu?.querySelector("menupopup");
      const allSpaces = spaces();
      if (spaceMenu && spacePopup) {
        spaceMenu.hidden = allSpaces.length < 2;
        if (!spaceMenu.hidden) {
          spacePopup.replaceChildren(
            ...allSpaces.map(space => {
              const icon = space.icon && !space.icon.includes("/") ? `${space.icon} ` : "";
              return el("menuitem", {
                label: `${icon}${space.name}`,
                "data-space-id": space.uuid,
              });
            })
          );
        }
      }

      const altClearItem = this.#menu.querySelector('[data-action="restore-alt-clear"]');
      if (altClearItem) {
        document.l10n.setAttributes(
          altClearItem,
          TabArchive.shouldRemoveOnRestore()
            ? "zen-tab-archive-row-menu-restore-keep"
            : "zen-tab-archive-row-menu-restore-remove"
        );
      }

      const excludeMenu = this.#menu.querySelector('[data-action="exclude-menu"]');
      if (excludeMenu) {
        const { urlState, domainState } = syncUrlDomainExclusionItems(
          entry.url,
          excludeMenu.querySelector('[data-action="exclude-url"]'),
          excludeMenu.querySelector('[data-action="exclude-domain"]')
        );
        excludeMenu.hidden = !urlState.url && !domainState.domain;
      }

      if (event.screenX || event.screenY) {
        this.#menu.openPopupAtScreen(event.screenX, event.screenY, true, event);
      } else {
        this.#menu.openPopup(row, { position: "after_start" });
      }
    }

    #onDragStart(event, entry) {
      const { dataTransfer } = event;
      dataTransfer.setData("text/x-moz-url", `${entry.url}\n${entry.title || entry.url}`);
      dataTransfer.setData("text/uri-list", entry.url);
      dataTransfer.setData("text/plain", entry.url);
      dataTransfer.effectAllowed = "copyLink";
    }

    // --- Rendering -----------------------------------------------------------

    #rowAction(name, icon, run) {
      return html`
        <toolbarbutton
          class="toolbarbutton-1"
          data-l10n-id=${`zen-tab-archive-row-${name}`}
          @click=${event => {
            event.stopPropagation();
            run(event.currentTarget);
          }}
        >
          <img class="toolbarbutton-icon" src=${`${ZEN_ICONS}${icon}.svg`} alt="" />
        </toolbarbutton>
      `;
    }

    #renderEntry(entry, space, splitCount = 0) {
      const spaceIcon = space?.icon && !space.icon.includes("/") ? `${space.icon} ` : "";
      const sep = html`<span class="zen-tab-archive-sep">·</span>`;
      return html`
        <div
          class="zen-library-row zen-tab-archive-row"
          draggable="true"
          tabindex="0"
          role="button"
          aria-label=${entry.title || entry.url}
          title=${entry.title || entry.url}
          @click=${event =>
            this.#restore(entry, { background: event.ctrlKey || event.metaKey || event.shiftKey })}
          @keydown=${event => {
            if (event.target !== event.currentTarget) {
              return;
            }
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              this.#restore(entry, { background: event.altKey || event.ctrlKey || event.metaKey });
            } else if (event.key === "Delete" || event.key === "Backspace") {
              event.preventDefault();
              this.#remove(entry);
            }
          }}
          @auxclick=${event => {
            if (event.button === 1) {
              event.preventDefault();
              this.#restore(entry, { background: true });
            }
          }}
          @dragstart=${event => this.#onDragStart(event, entry)}
          @contextmenu=${event => {
            event.preventDefault();
            this.#openMenu(entry, event.currentTarget, event);
          }}
        >
          <div class="zen-tab-archive-row-icon">
            <img
              class="zen-library-row-icon"
              src=${safeIconUrl(entry.icon, entry.url)}
              decoding="async"
              alt=""
              @error=${event => {
                const fallback = `${ZEN_ICONS}selectable/globe.svg`;
                if (event.target.src !== fallback) {
                  event.target.src = fallback;
                }
              }}
            />
            ${entry.pinned ? html`<span class="zen-tab-archive-row-pin"></span>` : ""}
          </div>
          <div class="zen-library-row-text">
            <span class="zen-library-row-title">${entry.title || entry.url}</span>
            <span class="zen-library-row-subtitle">
              <span class="zen-tab-archive-when">${fmt.time.format(entry.archivedAt)}</span>${sep}
              <span class="zen-tab-archive-host">${hostOf(entry.url)}</span>
              <span class="zen-tab-archive-age">${relativeAgeText(entry.archivedAt)}</span>
              ${
                splitCount >= 2
                  ? html`${sep}<span
                      class="zen-tab-archive-split"
                      data-l10n-id="zen-tab-archive-library-split-badge"
                      data-l10n-args=${JSON.stringify({ count: splitCount })}
                    ></span>`
                  : ""
              }
              ${space ? html`${sep}<span class="zen-tab-archive-space">${spaceIcon}${space.name}</span>` : ""}
            </span>
          </div>
          <div class="zen-library-row-actions">
            ${this.#rowAction("remove", "trash", () => this.#remove(entry))}
            ${this.#rowAction("restore", "u-turn-to-left", () => this.#restore(entry))}
          </div>
        </div>
      `;
    }

    #renderEmpty() {
      return html`
        <div
          class="zen-library-empty"
          data-l10n-id=${
            TabArchive.entries.length
              ? "zen-tab-archive-library-no-results"
              : "zen-tab-archive-library-empty"
          }
        ></div>
      `;
    }

    renderItems() {
      const list = spaces();
      const byId = new Map(list.map(space => [space.uuid, space]));
      const entries = this.#entries(list);
      if (!entries.length) {
        return this.#renderEmpty();
      }
      const splitCounts = new Map();
      for (const entry of TabArchive.entries) {
        if (entry.splitGroupId) {
          splitCounts.set(entry.splitGroupId, (splitCounts.get(entry.splitGroupId) || 0) + 1);
        }
      }
      const groups = new Map();
      for (const entry of entries) {
        const key = groupKeyOf(entry.archivedAt);
        if (!groups.has(key)) {
          groups.set(key, {
            title: archivedDayTitle(entry.archivedAt),
            entries: [],
          });
        }
        groups.get(key).entries.push(entry);
      }
      return repeat(
        [...groups],
        ([key]) => key,
        ([, group]) => html`
          <div class="zen-library-group">
            <h3>${group.title}</h3>
            ${repeat(
              group.entries,
              entry => entry.id,
              entry =>
                this.#renderEntry(
                  entry,
                  byId.size > 1 && byId.get(entry.workspaceId),
                  entry.splitGroupId ? splitCounts.get(entry.splitGroupId) || 0 : 0
                )
            )}
          </div>
        `
      );
    }
  }

  if (tornDown) {
    return null;
  }
  if (!customElements.get("zen-tab-archive-library-section")) {
    customElements.define("zen-tab-archive-library-section", ZenTabArchiveLibrarySection);
  }
  return customElements.get("zen-tab-archive-library-section") || ZenTabArchiveLibrarySection;
}

function removeZenLibrarySection() {
  const library = document.querySelector("zen-library");
  if (!library?.zenLibrarySections?.[SECTION_ID]) {
    return;
  }
  const next = { ...library.zenLibrarySections };
  delete next[SECTION_ID];
  library.zenLibrarySections = next;
  if (library.activeTab === SECTION_ID) {
    library.activeTab = Object.keys(next)[0] || "history";
  }
  library.requestUpdate?.();
}

async function registerZenLibrarySection(library) {
  if (tornDown || !library?.zenLibrarySections) {
    return false;
  }
  if (library.zenLibrarySections[SECTION_ID]) {
    return true;
  }
  if (!librarySectionClassPromise) {
    librarySectionClassPromise = loadZenLibrarySectionClass();
  }
  const SectionClass = await librarySectionClassPromise;
  if (!SectionClass || tornDown || !library.isConnected || !library.zenLibrarySections) {
    return false;
  }
  if (library.zenLibrarySections[SECTION_ID]) {
    return true;
  }
  const sections = {};
  for (const [id, Section] of Object.entries(library.zenLibrarySections)) {
    if (id === "history") {
      sections[SECTION_ID] = SectionClass;
    }
    sections[id] = Section;
  }
  sections[SECTION_ID] ??= SectionClass;
  library.zenLibrarySections = sections;

  const lastTab = Services.prefs.getStringPref("zen.library.last-tab", "");
  const hidden = Services.prefs.getStringPref("zen.library.hidden-tabs", "").split(",");
  if (
    !hidden.includes(SECTION_ID) &&
    (lastTab === SECTION_ID ||
      (lastTab === "history" && Services.prefs.getBoolPref(PREF + "library-active", false)))
  ) {
    library.activeTab = SECTION_ID;
  }
  library.requestUpdate();
  return true;
}

async function setupLibrarySection() {
  onCleanup(() => {
    librarySectionClassPromise = null;
    removeZenLibrarySection();
  });

  await customElements.whenDefined("zen-library");
  if (tornDown) {
    return;
  }
  const library = document.querySelector("zen-library");
  if (library) {
    await registerZenLibrarySection(library);
    return;
  }
  const observer = new MutationObserver(() => {
    const found = document.querySelector("zen-library");
    if (found) {
      observer.disconnect();
      registerZenLibrarySection(found).catch(console.error);
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  onCleanup(() => observer.disconnect());
}

// --- Bootstrapping -----------------------------------------------------------

function loadStyles() {
  const uri = Services.io.newURI(`${RES}zen-tab-archive.css`);
  // nsIDOMWindowUtils has no isSheetRegistered(); remove any existing sheet
  // first so hot-reloading in Sine never throws NS_ERROR_ILLEGAL_VALUE.
  try {
    window.windowUtils.removeSheet(uri, window.windowUtils.AUTHOR_SHEET);
  } catch {}
  window.windowUtils.loadSheet(uri, window.windowUtils.AUTHOR_SHEET);
  onCleanup(() => {
    try {
      window.windowUtils.removeSheet(uri, window.windowUtils.AUTHOR_SHEET);
    } catch {}
  });
}

function setupPendingReviewPanel() {
  const popupSet = document.getElementById("mainPopupSet");
  if (!popupSet) {
    return;
  }

  document.getElementById("zen-tab-archive-pending-panel")?.remove();
  document.getElementById("zen-tab-archive-pending-delay-menu")?.remove();
  document.getElementById("zen-tab-archive-pending-sort-menu")?.remove();
  document.getElementById("zen-tab-archive-pending-row-menu")?.remove();

  let scopeMode = "space"; // "space" | "all"
  let scopeWorkspaceId = "";
  let currentAnchor = null;
  let delayTargets = [];
  let rowMenuItem = null;
  let rowMenuRow = null;
  const selectedTabs = new Set();
  const panelUnseenTabs = new Set();
  const collapsedSpaces = new Set();
  let lastSelectedIndex = -1;

  const readSortPref = () => {
    const raw = Services.prefs.getStringPref(PREF + "pending-sort", "newest");
    return PENDING_SORT_MODES.includes(raw) ? raw : "newest";
  };
  let sortMode = readSortPref();

  const titleEl = el("html:span", {
    class: "zen-tab-archive-pending-title",
    "data-l10n-id": "zen-tab-archive-pending-panel-title",
  });
  const countBadgeEl = el("html:span", { class: "zen-tab-archive-pending-count" });

  const sortLabelEl = el("html:span", {
    class: "zen-tab-archive-pending-sort-label",
    "data-l10n-id": `zen-tab-archive-pending-sort-${sortMode}`,
  });
  const sortBtn = el(
    "html:button",
    {
      type: "button",
      class: "zen-tab-archive-pending-sort-btn",
      "data-l10n-id": "zen-tab-archive-pending-sort-tooltip",
      hidden: true,
    },
    [
      el("html:img", {
        class: "zen-tab-archive-pending-sort-icon",
        src: `${ZEN_ICONS}circle-bars-filter.svg`,
        alt: "",
      }),
      sortLabelEl,
    ]
  );

  const scopeSpaceBtn = el("html:button", {
    type: "button",
    class: "zen-tab-archive-pending-scope-btn",
  });
  const scopeAllBtn = el("html:button", {
    type: "button",
    class: "zen-tab-archive-pending-scope-btn",
  });
  const scopeBar = el("html:div", { class: "zen-tab-archive-pending-scope", hidden: true }, [
    scopeSpaceBtn,
    scopeAllBtn,
  ]);

  const header = el("html:div", { class: "zen-tab-archive-pending-header" }, [
    el("html:div", { class: "zen-tab-archive-pending-heading" }, [
      el("html:div", { class: "zen-tab-archive-pending-heading-left" }, [titleEl, countBadgeEl]),
      sortBtn,
    ]),
    scopeBar,
  ]);

  const selectAllCheck = el("html:input", {
    type: "checkbox",
    class: "zen-tab-archive-pending-check zen-tab-archive-pending-select-all",
  });
  const selectAllLabel = el("html:span", {
    class: "zen-tab-archive-pending-select-all-label",
    "data-l10n-id": "zen-tab-archive-pending-select-all-label",
  });
  const selectAllWrap = el(
    "html:label",
    {
      class: "zen-tab-archive-pending-select-all-wrap",
      "data-l10n-id": "zen-tab-archive-pending-select-all",
    },
    [selectAllCheck, selectAllLabel]
  );
  const selectedStatusEl = el("html:span", {
    class: "zen-tab-archive-pending-selected-status",
    hidden: true,
  });
  const listBar = el("html:div", { class: "zen-tab-archive-pending-list-bar" }, [
    selectAllWrap,
    selectedStatusEl,
  ]);

  const listEl = el("html:div", { class: "zen-tab-archive-pending-list" });

  const keepAllBtn = el("html:button", {
    type: "button",
    class: "zen-tab-archive-pending-footer-btn",
    "data-l10n-id": "zen-tab-archive-pending-keep-all",
  });
  const delayAllBtn = el(
    "html:button",
    {
      type: "button",
      class: "zen-tab-archive-pending-footer-btn zen-tab-archive-pending-delay-btn",
      "data-l10n-id": "zen-tab-archive-pending-delay-all",
    },
    [
      el("html:span", { "data-l10n-id": "zen-tab-archive-pending-delay-all-label" }),
      el("html:img", {
        class: "zen-tab-archive-pending-btn-chevron",
        src: `${ZEN_ICONS}arrow-down.svg`,
        alt: "",
      }),
    ]
  );
  const archiveAllBtn = el("html:button", {
    type: "button",
    class: "zen-tab-archive-pending-footer-btn primary",
    "data-l10n-id": "zen-tab-archive-pending-archive-all",
    "data-l10n-args": JSON.stringify({ tabCount: 0 }),
  });

  const footer = el("html:div", { class: "zen-tab-archive-pending-footer" }, [
    el("html:div", { class: "zen-tab-archive-pending-footer-left" }, [keepAllBtn, delayAllBtn]),
    archiveAllBtn,
  ]);

  const container = el("html:div", { class: "zen-tab-archive-pending-container" }, [
    header,
    listBar,
    listEl,
    footer,
  ]);

  const panel = el(
    "panel",
    {
      id: "zen-tab-archive-pending-panel",
      type: "arrow",
      flip: "slide",
      noautofocus: "true",
      norolluponanchor: "true",
    },
    [container]
  );

  const buildDelayMenuItems = () => [
    ...SNOOZE_DURATION_PRESETS.map(preset =>
      el("menuitem", {
        label: formatDurationShort(parseDuration(preset)) || preset,
        "data-delay-preset": preset,
      })
    ),
    el("menuseparator"),
    el("menuitem", {
      "data-delay-custom": "true",
      "data-l10n-id": "zen-tab-archive-workspace-custom",
    }),
  ];

  const delayMenu = el(
    "menupopup",
    { id: "zen-tab-archive-pending-delay-menu" },
    buildDelayMenuItems()
  );

  const sortMenu = el(
    "menupopup",
    { id: "zen-tab-archive-pending-sort-menu" },
    PENDING_SORT_MODES.map(mode =>
      el("menuitem", {
        type: "radio",
        name: "zen-tab-archive-pending-sort",
        "data-sort-mode": mode,
        "data-l10n-id": `zen-tab-archive-pending-sort-item-${mode}`,
        checked: mode === sortMode,
      })
    )
  );

  const rowDelayPopup = el("menupopup", {}, buildDelayMenuItems());
  const rowMenu = el("menupopup", { id: "zen-tab-archive-pending-row-menu" }, [
    el("menuitem", {
      "data-action": "archive-now",
      "data-l10n-id": "zen-tab-archive-pending-row-archive-now",
    }),
    el("menuitem", {
      "data-action": "keep",
      "data-l10n-id": "zen-tab-archive-pending-row-keep",
      "data-l10n-args": JSON.stringify({ tabCount: 1 }),
    }),
    el(
      "menu",
      {
        "data-action": "delay-submenu",
        "data-l10n-id": "zen-tab-archive-pending-row-delay",
      },
      [rowDelayPopup]
    ),
    el("menuitem", {
      "data-action": "pin",
      "data-l10n-id": "zen-tab-archive-pending-row-pin",
    }),
    el("menuseparator"),
    el("menuitem", {
      "data-action": "exclude-tab",
      "data-l10n-id": "zen-tab-archive-pending-row-exclude-tab",
      "data-l10n-args": JSON.stringify({ tabCount: 1 }),
    }),
    el("menuitem", {
      "data-action": "exclude-url",
      "data-l10n-id": "zen-tab-archive-pending-row-exclude-url",
    }),
    el("menuitem", {
      "data-action": "exclude-domain",
      "data-l10n-id": "zen-tab-archive-pending-row-exclude-domain",
      "data-l10n-args": JSON.stringify({ domain: "" }),
    }),
  ]);

  popupSet.append(panel, delayMenu, sortMenu, rowMenu);

  sortBtn.addEventListener("click", () => {
    for (const mi of sortMenu.querySelectorAll("menuitem[data-sort-mode]")) {
      setMenuChecked(mi, mi.dataset.sortMode === sortMode);
    }
    sortMenu.openPopup(sortBtn, "after_end", 0, 4, false, false);
  });

  sortMenu.addEventListener("command", event => {
    const mode = event.target.dataset.sortMode;
    if (!mode || !PENDING_SORT_MODES.includes(mode) || mode === sortMode) {
      return;
    }
    sortMode = mode;
    try {
      Services.prefs.setStringPref(PREF + "pending-sort", mode);
    } catch {}
    lastSelectedIndex = -1;
    renderPanel();
  });

  const visibleDescriptors = () => {
    if (scopeMode === "all" || !scopeWorkspaceId) {
      return pendingDescriptors;
    }
    return pendingDescriptors.filter(desc => desc.workspaceId === scopeWorkspaceId);
  };

  const activeTargetTabs = () => {
    const shownTabs = visibleDescriptors().map(d => d.tab);
    const chosen = shownTabs.filter(tab => selectedTabs.has(tab));
    return chosen.length ? chosen : shownTabs;
  };

  const handleDelayCommand = event => {
    const preset = event.target.dataset.delayPreset;
    if (preset) {
      const ms = parseDuration(preset);
      if (ms && delayTargets.length) {
        snoozeTabs(delayTargets, ms, { showFeedback: true });
      }
      return true;
    }
    if (event.target.dataset.delayCustom) {
      if (delayTargets.length) {
        const targets = [...delayTargets];
        panel.hidePopup();
        promptCustomDelay(targets);
      }
      return true;
    }
    return false;
  };

  delayMenu.addEventListener("command", handleDelayCommand);

  const pinPendingTab = tab => {
    if (!tab?.isConnected || tab.pinned) {
      return;
    }
    const workspaces = window.gZenWorkspaces;
    const activeWs = workspaces?.activeWorkspace || "";
    const origWs = tab.getAttribute("zen-workspace-id") || "";
    gBrowser.pinTab(tab);
    if (origWs && activeWs && origWs !== activeWs && workspaces?.moveTabToWorkspace) {
      const prevLastSelected = workspaces.lastSelectedWorkspaceTabs?.[origWs];
      workspaces.moveTabToWorkspace(tab, origWs);
      if (prevLastSelected === tab && workspaces.lastSelectedWorkspaceTabs) {
        workspaces.lastSelectedWorkspaceTabs[origWs] = tab;
      }
      workspaces.workspaceElement?.(activeWs)?.checkPinsExistence?.();
      workspaces.workspaceElement?.(origWs)?.checkPinsExistence?.();
    }
    schedulePendingBucketRefresh(50);
  };

  rowMenu.addEventListener("command", event => {
    if (!rowMenuItem) {
      return;
    }
    const tabs = rowMenuItem.descriptors.map(d => d.tab);
    delayTargets = tabs;
    if (handleDelayCommand(event)) {
      return;
    }
    switch (event.target.dataset.action) {
      case "archive-now":
        archiveTabs(tabs, { reason: "manual", showToast: true });
        break;
      case "keep":
        keepTabsOpen(tabs);
        break;
      case "pin":
        if (tabs.length === 1) {
          pinPendingTab(tabs[0]);
        }
        break;
      case "exclude-tab":
        for (const tab of tabs) {
          setTabManuallyExcluded(tab, true);
          notifiedPendingTabs.delete(tab);
        }
        refreshPendingBucket({ notifyNew: false });
        toast("zen-tab-archive-toast-tab-excluded", {
          l10nArgs: { tabCount: tabs.length },
          timeout: 3000,
        });
        break;
      case "exclude-url":
        if (tabs.length === 1) {
          const res = TabArchive.toggleExcludedUrl(getTabUrlForExclusion(tabs[0]), "add");
          if (res.changed) {
            toast("zen-tab-archive-toast-url-excluded", { timeout: 3000 });
          }
        }
        break;
      case "exclude-domain":
        if (tabs.length === 1) {
          const res = TabArchive.toggleExcludedDomain(getTabUrlForExclusion(tabs[0]), "add");
          if (res.changed && res.domain) {
            toast("zen-tab-archive-toast-domain-excluded", {
              l10nArgs: { domain: res.domain },
              timeout: 3000,
            });
          }
        }
        break;
    }
  });

  rowMenu.addEventListener("popuphidden", event => {
    if (event.target === rowMenu) {
      rowMenuRow?.removeAttribute("menu-open");
      rowMenuRow = null;
      rowMenuItem = null;
    }
  });

  selectAllCheck.addEventListener("change", () => {
    const shownTabs = visibleDescriptors().map(d => d.tab);
    const allSelected = shownTabs.length > 0 && shownTabs.every(tab => selectedTabs.has(tab));
    selectedTabs.clear();
    if (!allSelected) {
      for (const tab of shownTabs) {
        selectedTabs.add(tab);
      }
    }
    lastSelectedIndex = -1;
    renderPanel();
  });

  const markVisiblePendingSeen = () => {
    let changed = false;
    for (const desc of visibleDescriptors()) {
      if (desc?.tab && !seenPendingTabs.has(desc.tab)) {
        seenPendingTabs.add(desc.tab);
        changed = true;
      }
    }
    if (changed) {
      syncPendingSeparatorButtons(pendingDescriptors);
    }
  };

  const captureUnseenForPanel = () => {
    for (const desc of pendingDescriptors) {
      if (desc?.tab && !seenPendingTabs.has(desc.tab)) {
        panelUnseenTabs.add(desc.tab);
      }
    }
    markVisiblePendingSeen();
  };

  const makeSpaceIconNode = space => {
    const icon = space?.icon;
    if (typeof icon !== "string" || !icon) {
      return null;
    }
    if (icon.includes("/") || icon.endsWith(".svg") || icon.startsWith("data:")) {
      const img = el("html:img", {
        class: "zen-tab-archive-pending-space-icon",
        src: icon,
        alt: "",
      });
      img.addEventListener("error", () => img.remove());
      return img;
    }
    return el("html:span", {
      class: "zen-tab-archive-pending-space-emoji",
      text: icon,
    });
  };

  scopeSpaceBtn.addEventListener("click", () => {
    scopeMode = "space";
    selectedTabs.clear();
    lastSelectedIndex = -1;
    markVisiblePendingSeen();
    renderPanel();
  });
  scopeAllBtn.addEventListener("click", () => {
    scopeMode = "all";
    selectedTabs.clear();
    lastSelectedIndex = -1;
    markVisiblePendingSeen();
    renderPanel();
  });

  keepAllBtn.addEventListener("click", () => {
    const tabs = activeTargetTabs();
    if (tabs.length) {
      selectedTabs.clear();
      lastSelectedIndex = -1;
      keepTabsOpen(tabs, { showFeedback: true });
    }
  });

  delayAllBtn.addEventListener("click", () => {
    const tabs = activeTargetTabs();
    if (!tabs.length) {
      return;
    }
    delayTargets = tabs;
    delayMenu.openPopup(delayAllBtn, "before_start", 0, -4, false, false);
  });

  archiveAllBtn.addEventListener("click", async () => {
    const tabs = activeTargetTabs();
    if (!tabs.length) {
      return;
    }
    selectedTabs.clear();
    lastSelectedIndex = -1;
    await archiveTabs(tabs, { reason: "manual", showToast: true });
    refreshPendingBucket({ notifyNew: false });
  });

  panel.addEventListener("popuphidden", event => {
    if (event.target !== panel) {
      return;
    }
    const prevAnchor = currentAnchor;
    const separatorHovered = !!prevAnchor?.closest?.(".pinned-tabs-container-separator")?.matches?.(":hover");
    prevAnchor?.removeAttribute("open");
    if (!separatorHovered) {
      prevAnchor?.removeAttribute("expanded");
    }
    currentAnchor = null;
    selectedTabs.clear();
    panelUnseenTabs.clear();
    lastSelectedIndex = -1;
  });

  const makeIconBtn = (icon, l10nId, onClick) => {
    const btn = el(
      "html:button",
      {
        type: "button",
        class: "zen-tab-archive-pending-icon-btn",
        "data-l10n-id": l10nId,
      },
      [el("html:img", { src: `${ZEN_ICONS}${icon}.svg`, alt: "" })]
    );
    btn.addEventListener("click", event => {
      event.stopPropagation();
      onClick(btn, event);
    });
    return btn;
  };

  function openRowMenu(item, row, anchorBtn) {
    rowMenuRow?.removeAttribute("menu-open");
    rowMenuRow = row;
    rowMenuItem = item;
    row.setAttribute("menu-open", "true");
    const tabCount = item.descriptors.length;
    const isSingle = tabCount === 1;
    const keepItem = rowMenu.querySelector('[data-action="keep"]');
    if (keepItem) {
      document.l10n.setAttributes(keepItem, "zen-tab-archive-pending-row-keep", { tabCount });
    }
    const excludeTabItem = rowMenu.querySelector('[data-action="exclude-tab"]');
    if (excludeTabItem) {
      document.l10n.setAttributes(excludeTabItem, "zen-tab-archive-pending-row-exclude-tab", {
        tabCount,
      });
    }
    const pinItem = rowMenu.querySelector('[data-action="pin"]');
    if (pinItem) {
      pinItem.hidden = !isSingle;
    }
    const urlItem = rowMenu.querySelector('[data-action="exclude-url"]');
    const domainItem = rowMenu.querySelector('[data-action="exclude-domain"]');
    if (isSingle) {
      const url = getTabUrlForExclusion(item.descriptors[0].tab);
      const urlState = TabArchive.getUrlExclusionState(url);
      const domainState = TabArchive.getDomainExclusionState(url);
      if (urlItem) {
        urlItem.hidden = !urlState.url || urlState.matched;
      }
      if (domainItem) {
        domainItem.hidden = !domainState.domain || domainState.matched;
        if (!domainItem.hidden) {
          document.l10n.setAttributes(domainItem, "zen-tab-archive-pending-row-exclude-domain", {
            domain: domainState.domain,
          });
        }
      }
    } else {
      if (urlItem) {
        urlItem.hidden = true;
      }
      if (domainItem) {
        domainItem.hidden = true;
      }
    }
    rowMenu.openPopup(anchorBtn, "after_end", 0, 2, false, false);
  }

  function renderPanel() {
    if (!pendingDescriptors.length) {
      panel.hidePopup();
      return;
    }
    const countsBySpace = countPendingByWorkspace(pendingDescriptors);
    const spaceCount = scopeWorkspaceId ? countsBySpace.get(scopeWorkspaceId) || 0 : 0;
    const totalCount = pendingDescriptors.length;
    const hasOtherSpaces = totalCount > spaceCount;

    if (scopeMode === "space" && spaceCount === 0 && totalCount > 0) {
      scopeMode = "all";
    }

    scopeBar.hidden = !scopeWorkspaceId || !hasOtherSpaces || spaceCount === 0;
    if (!scopeBar.hidden) {
      document.l10n.setAttributes(scopeSpaceBtn, "zen-tab-archive-pending-scope-space", {
        count: spaceCount,
      });
      document.l10n.setAttributes(scopeAllBtn, "zen-tab-archive-pending-scope-all", {
        count: totalCount,
      });
      scopeSpaceBtn.classList.toggle("active", scopeMode === "space");
      scopeAllBtn.classList.toggle("active", scopeMode === "all");
    }

    const shown = visibleDescriptors();
    const shownTabSet = new Set(shown.map(d => d.tab));
    for (const tab of [...selectedTabs]) {
      if (!shownTabSet.has(tab)) {
        selectedTabs.delete(tab);
      }
    }

    const rawGroups = groupPendingDescriptors(shown);
    const sortedGroups = sortPendingItems(rawGroups, sortMode);
    const canMultiSelect = sortedGroups.length >= 2;
    if (!canMultiSelect && selectedTabs.size) {
      selectedTabs.clear();
      lastSelectedIndex = -1;
    }
    const selectedCount = selectedTabs.size;
    const hasSelection = canMultiSelect && selectedCount > 0;
    const hasItems = shown.length > 0;

    container.classList.toggle("has-selection", hasSelection);
    container.classList.toggle("single-entry", !canMultiSelect);
    listBar.hidden = !canMultiSelect;
    sortBtn.hidden = sortedGroups.length < 2;
    document.l10n.setAttributes(sortLabelEl, `zen-tab-archive-pending-sort-${sortMode}`);
    countBadgeEl.hidden = !scopeBar.hidden;
    countBadgeEl.textContent = String(shown.length);

    selectAllCheck.disabled = !hasItems;
    selectAllCheck.checked = hasItems && selectedCount === shown.length;
    selectAllCheck.indeterminate = hasSelection && selectedCount < shown.length;

    selectedStatusEl.hidden = !hasSelection;
    if (hasSelection) {
      document.l10n.setAttributes(selectedStatusEl, "zen-tab-archive-pending-selected-count", {
        count: selectedCount,
      });
    }

    if (hasSelection) {
      document.l10n.setAttributes(keepAllBtn, "zen-tab-archive-pending-keep-selected", {
        tabCount: selectedCount,
      });
      document.l10n.setAttributes(archiveAllBtn, "zen-tab-archive-pending-archive-selected", {
        tabCount: selectedCount,
      });
    } else {
      document.l10n.setAttributes(keepAllBtn, "zen-tab-archive-pending-keep-all");
      document.l10n.setAttributes(archiveAllBtn, "zen-tab-archive-pending-archive-all", {
        tabCount: shown.length,
      });
    }

    keepAllBtn.disabled = !hasItems;
    delayAllBtn.disabled = !hasItems;
    archiveAllBtn.disabled = !hasItems;

    const spaceList = spaces();
    const allSpaces = new Map(spaceList.map(space => [space.uuid, space]));
    const activeWs = scopeWorkspaceId || window.gZenWorkspaces?.activeWorkspace || "";
    const spaceSections =
      scopeMode === "all"
        ? groupPendingBySpace(
            sortedGroups,
            spaceList.map(space => space.uuid),
            activeWs
          )
        : [{ workspaceId: activeWs, items: sortedGroups, tabCount: shown.length }];
    const showSpaceHeaders = scopeMode === "all" && spaceSections.length > 1;
    const displayGroups = spaceSections.flatMap(section => section.items);

    const toggleRowSelection = (index, { range = false } = {}) => {
      const targetItem = displayGroups[index];
      if (!targetItem) {
        return;
      }
      const targetTabs = targetItem.descriptors.map(d => d.tab);
      const shouldSelect = !targetTabs.every(tab => selectedTabs.has(tab));
      if (range && lastSelectedIndex >= 0 && lastSelectedIndex < displayGroups.length) {
        const start = Math.min(lastSelectedIndex, index);
        const end = Math.max(lastSelectedIndex, index);
        for (let idx = start; idx <= end; idx++) {
          for (const d of displayGroups[idx].descriptors) {
            if (shouldSelect) {
              selectedTabs.add(d.tab);
            } else {
              selectedTabs.delete(d.tab);
            }
          }
        }
      } else {
        for (const tab of targetTabs) {
          if (shouldSelect) {
            selectedTabs.add(tab);
          } else {
            selectedTabs.delete(tab);
          }
        }
      }
      lastSelectedIndex = index;
      renderPanel();
    };

    const buildRow = (item, rowIndex) => {
      const lead = item.descriptors[0];
      const tabs = item.descriptors.map(d => d.tab);
      const isSelected = tabs.every(tab => selectedTabs.has(tab));
      const isUnseen = tabs.some(tab => panelUnseenTabs.has(tab));
      const isSplit = item.type === "split";
      const titleText = isSplit
        ? item.descriptors.map(d => d.tab.zenStaticLabel || d.tab.label || d.url).join(" · ")
        : lead.tab.zenStaticLabel || lead.tab.label || lead.url;
      const image = lead.tab.getAttribute("image") || "";
      const iconEl = el("html:img", {
        class: "zen-tab-archive-pending-favicon",
        src: safeIconUrl(image, lead.url),
        alt: "",
      });
      iconEl.addEventListener("error", () => {
        const fallback = `${ZEN_ICONS}selectable/globe.svg`;
        if (iconEl.src !== fallback) {
          iconEl.src = fallback;
        }
      });

      const subParts = [];
      subParts.push(el("html:span", { class: "zen-tab-archive-pending-host", text: hostOf(lead.url) }));
      const idleAge = relativeAgeText(item.latestLastAccessed);
      if (idleAge) {
        subParts.push(el("html:span", { class: "zen-tab-archive-pending-sep", text: "·" }));
        subParts.push(el("html:span", { class: "zen-tab-archive-pending-idle", text: idleAge }));
      }
      if (isSplit) {
        subParts.push(el("html:span", { class: "zen-tab-archive-pending-sep", text: "·" }));
        subParts.push(
          el("html:span", {
            class: "zen-tab-archive-split",
            "data-l10n-id": "zen-tab-archive-library-split-badge",
            "data-l10n-args": JSON.stringify({ count: item.descriptors.length }),
          })
        );
      }
      if (!showSpaceHeaders && scopeMode === "all" && allSpaces.size > 1) {
        const sp = allSpaces.get(item.workspaceId);
        if (sp) {
          const spIcon = sp.icon && !sp.icon.includes("/") ? `${sp.icon} ` : "";
          subParts.push(el("html:span", { class: "zen-tab-archive-pending-sep", text: "·" }));
          subParts.push(
            el("html:span", {
              class: "zen-tab-archive-pending-space",
              text: `${spIcon}${sp.name}`,
            })
          );
        }
      }

      const checkbox = el("html:input", {
        type: "checkbox",
        class: "zen-tab-archive-pending-check",
        "data-l10n-id": "zen-tab-archive-pending-row-check",
        checked: isSelected,
      });
      checkbox.addEventListener("click", event => {
        event.stopPropagation();
        toggleRowSelection(rowIndex, { range: event.shiftKey });
      });

      const rowTooltip = isSplit
        ? item.descriptors
            .map(d => {
              const t = d.tab.zenStaticLabel || d.tab.label || d.url;
              return t && t !== d.url ? `${t}\n${d.url}` : d.url;
            })
            .join("\n\n")
        : titleText && titleText !== lead.url
          ? `${titleText}\n${lead.url}`
          : lead.url;

      let row;
      const actions = [
        makeIconBtn("check", "zen-tab-archive-pending-row-keep-tooltip", () => {
          keepTabsOpen(tabs);
        }),
      ];
      if (!isSplit) {
        actions.push(
          makeIconBtn("pin", "zen-tab-archive-pending-row-pin-tooltip", () => {
            pinPendingTab(lead.tab);
          })
        );
      }
      actions.push(
        makeIconBtn("menu", "zen-tab-archive-pending-row-more-tooltip", btn => {
          openRowMenu(item, row, btn);
        })
      );

      const titleRow = el("html:div", { class: "zen-tab-archive-pending-row-title-wrap" }, [
        ...(isUnseen
          ? [
              el("html:span", {
                class: "zen-tab-archive-pending-row-dot",
                "data-l10n-id": "zen-tab-archive-pending-row-new",
              }),
            ]
          : []),
        el("html:div", { class: "zen-tab-archive-pending-row-title", text: titleText }),
      ]);

      row = el(
        "html:div",
        {
          class: `zen-tab-archive-pending-row${isSelected ? " selected" : ""}${isUnseen ? " unseen" : ""}`,
          "data-item-key": item.key,
          tabindex: "0",
        },
        [
          checkbox,
          iconEl,
          el("html:div", { class: "zen-tab-archive-pending-row-text", title: rowTooltip }, [
            titleRow,
            el("html:div", { class: "zen-tab-archive-pending-row-sub" }, subParts),
          ]),
          el("html:div", { class: "zen-tab-archive-pending-row-actions" }, actions),
        ]
      );

      row.addEventListener("click", event => {
        if (
          canMultiSelect &&
          (event.ctrlKey || event.metaKey || event.shiftKey || selectedTabs.size > 0)
        ) {
          event.preventDefault();
          toggleRowSelection(rowIndex, { range: event.shiftKey });
          return;
        }
        panel.hidePopup();
        selectTab(lead.tab);
      });
      row.addEventListener("keydown", event => {
        if (event.key === " " && canMultiSelect) {
          event.preventDefault();
          toggleRowSelection(rowIndex, { range: event.shiftKey });
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          panel.hidePopup();
          selectTab(lead.tab);
        }
      });

      return row;
    };

    const listNodes = [];
    let flatIndex = 0;
    for (const section of spaceSections) {
      if (showSpaceHeaders) {
        const wsKey = section.workspaceId || "";
        const isCollapsed = collapsedSpaces.has(wsKey);
        const sp = allSpaces.get(section.workspaceId);
        const iconNode = makeSpaceIconNode(sp);
        const chevronEl = el("html:img", {
          class: "zen-tab-archive-pending-space-chevron",
          src: `${ZEN_ICONS}arrow-down.svg`,
          alt: "",
        });
        const leadingSlot = el(
          "html:span",
          {
            class: `zen-tab-archive-pending-space-leading${iconNode ? " has-icon" : ""}`,
          },
          [...(iconNode ? [iconNode] : []), chevronEl]
        );
        const nameWrap = el("html:span", { class: "zen-tab-archive-pending-space-name-wrap" }, [
          leadingSlot,
          el("html:span", {
            class: "zen-tab-archive-pending-space-name",
            text: sp?.name || section.workspaceId || "Space",
          }),
        ]);
        const sectionTabs = section.items.flatMap(item => item.descriptors.map(d => d.tab));
        const sectionSelectedCount = sectionTabs.filter(tab => selectedTabs.has(tab)).length;
        const sectionHasUnseen = sectionTabs.some(tab => panelUnseenTabs.has(tab));
        const countText =
          sectionSelectedCount > 0
            ? `${sectionSelectedCount} / ${section.tabCount}`
            : String(section.tabCount);
        const headerBtn = el(
          "html:button",
          {
            type: "button",
            class: "zen-tab-archive-pending-space-header",
            "aria-expanded": String(!isCollapsed),
          },
          [
            nameWrap,
            el("html:span", { class: "zen-tab-archive-pending-space-meta" }, [
              ...(sectionHasUnseen
                ? [el("html:span", { class: "zen-tab-archive-pending-space-dot" })]
                : []),
              el("html:span", {
                class: "zen-tab-archive-pending-space-count",
                text: countText,
              }),
            ]),
          ]
        );
        const bodyInner = el(
          "html:div",
          { class: "zen-tab-archive-pending-space-body-inner" },
          section.items.map(item => buildRow(item, flatIndex++))
        );
        const bodyEl = el("html:div", { class: "zen-tab-archive-pending-space-body" }, [bodyInner]);
        bodyEl.inert = isCollapsed;
        const groupEl = el(
          "html:div",
          {
            class: `zen-tab-archive-pending-space-group${isCollapsed ? " collapsed" : ""}`,
          },
          [headerBtn, bodyEl]
        );
        headerBtn.addEventListener("click", () => {
          const nextCollapsed = !groupEl.classList.contains("collapsed");
          if (nextCollapsed) {
            collapsedSpaces.add(wsKey);
          } else {
            collapsedSpaces.delete(wsKey);
          }
          bodyEl.inert = nextCollapsed;
          groupEl.classList.toggle("collapsed", nextCollapsed);
          headerBtn.setAttribute("aria-expanded", String(!nextCollapsed));
        });
        listNodes.push(groupEl);
      } else {
        for (const item of section.items) {
          listNodes.push(buildRow(item, flatIndex++));
        }
      }
    }

    const activeEl = document.activeElement;
    const focusedRow = activeEl && listEl.contains(activeEl)
      ? activeEl.closest(".zen-tab-archive-pending-row")
      : null;
    const focusKey = focusedRow?.dataset.itemKey || null;
    const focusWasCheck = !!activeEl?.matches?.(".zen-tab-archive-pending-check");

    listEl.replaceChildren(...listNodes);

    if (focusKey) {
      const nextRow = listEl.querySelector(
        `.zen-tab-archive-pending-row[data-item-key="${CSS.escape(focusKey)}"]`
      );
      const focusTarget = focusWasCheck
        ? nextRow?.querySelector(".zen-tab-archive-pending-check") || nextRow
        : nextRow;
      focusTarget?.focus?.({ preventScroll: true });
    }
  }

  function isVisibleAnchor(node) {
    if (!node?.isConnected || node.hidden || node.closest?.("zen-workspace:not([active])")) {
      return false;
    }
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findActiveSeparatorButton() {
    const activeWs = window.gZenWorkspaces?.activeWorkspace || "";
    if (activeWs) {
      const btn = document.querySelector(
        `.zen-workspace-pinned-tabs-section[zen-workspace-id="${CSS.escape(activeWs)}"] .zen-tab-archive-pending-button:not([hidden])`
      );
      if (isVisibleAnchor(btn)) {
        return { btn, wsId: activeWs };
      }
    }
    return null;
  }

  function findFallbackAnchor() {
    const activeWs = window.gZenWorkspaces?.activeWorkspace || "";
    const candidates = [
      activeWs
        ? document.querySelector(
            `zen-workspace[id="${CSS.escape(activeWs)}"] .zen-current-workspace-indicator`
          )
        : null,
      document.querySelector("zen-workspace[active] .zen-current-workspace-indicator:not([hidden])"),
      document.getElementById("zen-workspaces-button"),
      document.getElementById("navigator-toolbox"),
      document.documentElement,
    ];
    return candidates.find(isVisibleAnchor) || document.documentElement;
  }

  function open(anchor, workspaceId, { preferAll = false } = {}) {
    refreshPendingBucket({ notifyNew: false });
    if (!pendingDescriptors.length) {
      return;
    }
    sortMode = readSortPref();
    window.gZenUIManager?.hideToast?.("zen-tab-archive-toast-pending");
    scopeWorkspaceId = workspaceId || window.gZenWorkspaces?.activeWorkspace || "";
    const countsBySpace = countPendingByWorkspace(pendingDescriptors);
    scopeMode =
      preferAll || !scopeWorkspaceId || !(countsBySpace.get(scopeWorkspaceId) > 0)
        ? "all"
        : "space";
    panelUnseenTabs.clear();
    captureUnseenForPanel();
    renderPanel();

    currentAnchor?.removeAttribute("open");
    currentAnchor = isVisibleAnchor(anchor) ? anchor : null;
    currentAnchor?.setAttribute("open", "true");

    const target = currentAnchor || findFallbackAnchor();
    panel.openPopup(target, "after_start", 0, 4, false, false);
  }

  pendingPanelController = {
    isOpen() {
      return panel.state === "open" || panel.state === "showing";
    },
    toggle(anchor, workspaceId) {
      if (panel.state === "open" || panel.state === "showing") {
        const sameAnchor = currentAnchor === anchor;
        panel.hidePopup();
        if (sameAnchor) {
          return;
        }
      }
      open(anchor, workspaceId);
    },
    openFromToast() {
      const activeWs = window.gZenWorkspaces?.activeWorkspace || "";
      const found = findActiveSeparatorButton();
      const activeHasPending = pendingDescriptors.some(d => d.workspaceId === activeWs);
      open(found?.btn ?? null, activeWs || found?.wsId || "", {
        preferAll: !activeHasPending,
      });
    },
    refreshIfOpen() {
      if (panel.state === "open" || panel.state === "showing") {
        captureUnseenForPanel();
        renderPanel();
      }
    },
    close() {
      if (panel.state === "open" || panel.state === "showing") {
        panel.hidePopup();
      }
    },
  };

  onCleanup(() => {
    if (pendingRefreshTimer) {
      clearTimeout(pendingRefreshTimer);
      pendingRefreshTimer = null;
    }
    clearPendingBucketUI();
    for (const btn of document.querySelectorAll(".zen-tab-archive-pending-button")) {
      btn.remove();
    }
    pendingPanelController = null;
    panel.remove();
    delayMenu.remove();
    sortMenu.remove();
    rowMenu.remove();
  });
}

function trackTabActivity() {
  const PENDING_RELEVANT_ATTRS = new Set([
    "soundplaying",
    "pictureinpicture",
    "zen-workspace-id",
    "zen-essential",
    "zen-live-folder-item-id",
    "zen-glance-tab",
    "glance-id",
  ]);

  const touch = event => {
    const tab = event.target;
    if (tab?.localName === "tab") {
      const now = Date.now();
      fallbackAccessTime.set(tab, now);
      const snoozed = getTabSnoozedUntil(tab);
      if (snoozed > 0) {
        const wsId =
          tab.getAttribute("zen-workspace-id") || window.gZenWorkspaces?.activeWorkspace || "";
        const threshold = TabArchive.getEffectiveThresholdMs(wsId);
        if (threshold === null || snoozed <= now + threshold) {
          setTabSnoozedUntil(tab, 0);
        }
      }
      notifiedPendingTabs.delete(tab);
      seenPendingTabs.delete(tab);
      if (TabArchive.shouldAskBeforeArchive()) {
        schedulePendingBucketRefresh();
      }
    }
  };
  const onTabStateChange = event => {
    const tab = event.target;
    if (tab?.localName === "tab") {
      notifiedPendingTabs.delete(tab);
      seenPendingTabs.delete(tab);
      if (TabArchive.shouldAskBeforeArchive()) {
        schedulePendingBucketRefresh();
      }
    }
  };
  const onPendingStructureChange = () => {
    if (TabArchive.shouldAskBeforeArchive()) {
      schedulePendingBucketRefresh();
    }
  };
  const onTabAttrModified = event => {
    if (!TabArchive.shouldAskBeforeArchive()) {
      return;
    }
    const changed = event.detail?.changed;
    if (Array.isArray(changed) && changed.some(attr => PENDING_RELEVANT_ATTRS.has(attr))) {
      schedulePendingBucketRefresh();
    }
  };
  const tc = gBrowser.tabContainer;
  tc?.addEventListener("TabSelect", touch);
  tc?.addEventListener("TabClose", onTabStateChange);
  tc?.addEventListener("TabPinned", onTabStateChange);
  tc?.addEventListener("TabUnpinned", onTabStateChange);
  tc?.addEventListener("TabMove", onPendingStructureChange);
  tc?.addEventListener("TabGrouped", onPendingStructureChange);
  tc?.addEventListener("TabUngrouped", onPendingStructureChange);
  tc?.addEventListener("TabAttrModified", onTabAttrModified);
  window.addEventListener("TabAddedToEssentials", onPendingStructureChange);
  window.addEventListener("TabRemovedFromEssentials", onPendingStructureChange);
  window.addEventListener("ZenViewSplitter:SplitViewActivated", onPendingStructureChange);
  window.addEventListener("ZenViewSplitter:SplitViewDeactivated", onPendingStructureChange);
  onCleanup(() => {
    tc?.removeEventListener("TabSelect", touch);
    tc?.removeEventListener("TabClose", onTabStateChange);
    tc?.removeEventListener("TabPinned", onTabStateChange);
    tc?.removeEventListener("TabUnpinned", onTabStateChange);
    tc?.removeEventListener("TabMove", onPendingStructureChange);
    tc?.removeEventListener("TabGrouped", onPendingStructureChange);
    tc?.removeEventListener("TabUngrouped", onPendingStructureChange);
    tc?.removeEventListener("TabAttrModified", onTabAttrModified);
    window.removeEventListener("TabAddedToEssentials", onPendingStructureChange);
    window.removeEventListener("TabRemovedFromEssentials", onPendingStructureChange);
    window.removeEventListener("ZenViewSplitter:SplitViewActivated", onPendingStructureChange);
    window.removeEventListener("ZenViewSplitter:SplitViewDeactivated", onPendingStructureChange);
  });
}

function step(name, fn) {
  try {
    const result = fn();
    result?.catch?.(e => console.error(`Zen Tab Archive: ${name} failed`, e));
  } catch (e) {
    console.error(`Zen Tab Archive: ${name} failed`, e);
  }
}

async function setupUrlbarSearchMode() {
  try {
    const { UrlbarShared } = await import("chrome://browser/content/urlbar/UrlbarShared.mjs");
    if (tornDown) {
      return;
    }
    onCleanup(patchUrlbarShared(UrlbarShared, () => TabArchive.shouldSuggestInUrlbar()));
    const urlbar = window.gURLBar;

    const patchOneOffButton = () => {
      const btn = document.getElementById("urlbar-engine-one-off-item-archived");
      if (btn) {
        document.l10n.setAttributes(btn, "zen-tab-archive-one-off", {
          restrict: ARCHIVE_RESTRICT_TOKEN,
        });
      }
    };

    const oneOffs = urlbar?.view?.oneOffSearchButtons;
    if (typeof oneOffs?._rebuildEngineList === "function") {
      const origRebuild = oneOffs._rebuildEngineList;
      oneOffs._rebuildEngineList = async function (...args) {
        const res = await origRebuild.apply(this, args);
        patchOneOffButton();
        return res;
      };
      onCleanup(() => {
        oneOffs._rebuildEngineList = origRebuild;
      });
    }
    patchOneOffButton();

    const view = urlbar?.view;
    if (typeof view?.on_SelectedOneOffButtonChanged === "function") {
      const origOneOffChanged = view.on_SelectedOneOffButtonChanged;
      view.on_SelectedOneOffButtonChanged = function (...args) {
        const res = origOneOffChanged.apply(this, args);
        if (this.oneOffSearchButtons?.selectedButton?.source === ARCHIVE_RESULT_SOURCE) {
          const action = this.selectedElement
            ?.closest?.(".urlbarView-row")
            ?.querySelector?.(".urlbarView-action");
          if (action) {
            document.l10n.setAttributes(action, "zen-tab-archive-urlbar-action-search");
          }
        }
        return res;
      };
      onCleanup(() => {
        view.on_SelectedOneOffButtonChanged = origOneOffChanged;
      });
    }

    const onSearchModeChanged = () => {
      if (urlbar?.searchMode?.source !== ARCHIVE_RESULT_SOURCE) {
        return;
      }
      // Overwrites the unset `messageIDs["archived"]` placeholder synchronously
      // in the same turn as UrlbarInputBase._updateSearchModeUI.
      if (urlbar.inputField) {
        document.l10n.setAttributes(urlbar.inputField, "zen-tab-archive-urlbar-placeholder");
      }
      const switcherTitle = urlbar.querySelector?.(".searchmode-switcher-title");
      if (switcherTitle) {
        document.l10n.setAttributes(switcherTitle, "urlbar-search-mode-archived");
      }
    };
    urlbar?.addEventListener("searchmodechanged", onSearchModeChanged);
    onCleanup(() => {
      urlbar?.removeEventListener("searchmodechanged", onSearchModeChanged);
      if (urlbar?.searchMode?.source === ARCHIVE_RESULT_SOURCE) {
        urlbar.searchMode = null;
      }
      document.getElementById("urlbar-engine-one-off-item-archived")?.remove();
    });

    const switcherPopup = document.getElementById("searchmode-switcher-popup");
    if (switcherPopup) {
      const onSwitcherPopup = () => {
        const item = switcherPopup.querySelector(".search-button-archived");
        if (item) {
          document.l10n.setAttributes(item, "urlbar-search-mode-archived");
        }
      };
      switcherPopup.addEventListener("popupshowing", onSwitcherPopup);
      onCleanup(() => switcherPopup.removeEventListener("popupshowing", onSwitcherPopup));
    }
  } catch (e) {
    console.warn("Zen Tab Archive: could not register window URL bar search mode", e);
  }
}

async function init() {
  if (tornDown) {
    return;
  }
  // Mark as optional so missing translations in non-en-US app locales fall back
  // per-key to en-US without rejecting the browser's primary locale bundle.
  document.l10n?.addResourceIds([{ path: "zen-tab-archive.ftl", optional: true }]);
  step("styles", loadStyles);
  step("activity tracking", trackTabActivity);
  step("pending review panel", setupPendingReviewPanel);
  step("library", setupLibrarySection);
  step("urlbar search mode", setupUrlbarSearchMode);
  step("keys", setupCommandsAndKeys);
  step("menu bar", setupMenubar);
  step("tab context menu", setupTabContextMenu);
  step("workspace context menu", setupWorkspaceContextMenu);

  await TabArchive.load().catch(() =>
    toast("zen-tab-archive-toast-load-failed", { timeout: 4000 })
  );
  await Promise.all([
    SessionStore.promiseAllWindowsRestored,
    window.gZenWorkspaces?.promiseInitialized,
  ]).catch(console.error);

  if (tornDown || window.closed) {
    return;
  }

  const currentSpaces = spaces();
  if (currentSpaces.length) {
    TabArchive.pruneWorkspaceSettings(currentSpaces.map(space => space.uuid)).catch(console.error);
  }

  TabArchive.registerWindow(window, {
    scanAndArchive,
    restoreEntries,
    refreshPendingBucket,
  });
  TabArchive.startupDone();
  if (TabArchive.isAutoArchiveEnabled() && TabArchive.shouldAskBeforeArchive()) {
    // Stay calm on startup: pre-existing pending tabs don't light up the new-item dot.
    refreshPendingBucket({ notifyNew: false, markAllSeen: true });
  }
}

if (!isUnsupportedWindow) {
  // Tear down any previous instance in this window first so toggling/reloading
  // the mod in Sine never leaves duplicate menus, listeners, or wrappers behind.
  try {
    window.gZenTabArchive?.teardown?.();
  } catch {}

  // Exposed for Browser Console debugging, scripting, and clean hot-reload teardown.
  windowApi = {
    archiveTabs,
    archiveSelectedTabs,
    archiveAllUnpinnedInSpace,
    reopenLastArchivedTab,
    showArchivedTabs,
    openArchivedForSpace,
    refreshPendingBucket,
    openPendingReview: () => pendingPanelController?.openFromToast(),
    showRestoreFailedToast: () => toast("zen-tab-archive-toast-restore-failed", { timeout: 4000 }),
    sweepNow: (opts = { force: true }) => TabArchive.runAutoArchiveSweep(opts),
    teardown,
    store: TabArchive,
  };
  window.gZenTabArchive = windowApi;

  window.addUnloadListener?.(teardown);
  window.addEventListener("unload", teardown, { once: true });

  if (gBrowserInit.delayedStartupFinished) {
    init();
  } else {
    const observer = subject => {
      if (subject !== window) {
        return;
      }
      Services.obs.removeObserver(observer, "browser-delayed-startup-finished");
      init();
    };
    Services.obs.addObserver(observer, "browser-delayed-startup-finished");
    onCleanup(() => {
      try {
        Services.obs.removeObserver(observer, "browser-delayed-startup-finished");
      } catch {}
    });
  }
}
