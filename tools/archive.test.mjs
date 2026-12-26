import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  ARCHIVE_RESTRICT_TOKEN,
  ARCHIVE_RESULT_SOURCE,
  DEFAULT_ARCHIVE_AFTER_MS,
  DEFAULT_RETENTION_MS,
  MIN_ARCHIVE_AFTER_MS,
  MS,
  byArchivedAtDesc,
  computeAutoArchiveRemainingMs,
  countPendingByWorkspace,
  dedupeArchiveEntries,
  extractDomainForExclusion,
  extractUrlForExclusion,
  formatDurationShort,
  getLastArchivedBatch,
  getSplitGroupPeers,
  groupPendingBySpace,
  groupPendingDescriptors,
  groupRestoredSplitTabs,
  isBlankOrInternalUrl,
  isHttpUrl,
  isSafeIcon,
  isTabEligibleForAutoArchive,
  isUrlExcludedByDomain,
  isUrlExcludedByUrlList,
  matchArchivedEntriesForUrlbar,
  normalizeExclusionUrl,
  parseDomainExclusionList,
  parseDuration,
  parseUrlExclusionList,
  parseUrlbarArchiveQuery,
  patchUrlbarShared,
  pruneEntries,
  resolveDurationMs,
  resolveSpaceThresholdMs,
  safeIconUrl,
  selectAutoArchiveCandidates,
  sortPendingItems,
  updateExclusionList,
  validEntry,
  validWorkspaceSetting,
  validWorkspaceSettings,
} from "../src/resources/zen-tab-archive/ArchiveLogic.mjs";

// --- Pure logic tests --------------------------------------------------------

test("parseDuration handles presets, decimals, numbers, never/none, and invalid inputs", () => {
  assert.equal(parseDuration("30m"), 30 * MS.m);
  assert.equal(parseDuration("12h"), 12 * MS.h);
  assert.equal(parseDuration("1.5h"), 90 * MS.m);
  assert.equal(parseDuration("7d"), 7 * MS.d);
  assert.equal(parseDuration("2w"), 2 * MS.w);
  assert.equal(parseDuration(" 45D "), 45 * MS.d);
  assert.equal(parseDuration(120_000), 120_000);
  assert.equal(parseDuration(0), null);
  assert.equal(parseDuration(-1000), undefined);
  assert.equal(parseDuration("never"), null);
  assert.equal(parseDuration("off"), null);
  assert.equal(parseDuration("none"), null);
  assert.equal(parseDuration("0"), null);
  assert.equal(parseDuration(""), undefined);
  assert.equal(parseDuration("-5h"), undefined);
  assert.equal(parseDuration("12x"), undefined);
  assert.equal(parseDuration(null), undefined);
});

test("resolveDurationMs resolves presets, custom strings, never, and min clamping", () => {
  assert.equal(
    resolveDurationMs("12h", "30m", DEFAULT_ARCHIVE_AFTER_MS, { minMs: MIN_ARCHIVE_AFTER_MS }),
    12 * MS.h
  );
  assert.equal(
    resolveDurationMs("custom", "30m", DEFAULT_ARCHIVE_AFTER_MS, { minMs: MIN_ARCHIVE_AFTER_MS }),
    30 * MS.m
  );
  assert.equal(
    resolveDurationMs("custom", "0.1m", DEFAULT_ARCHIVE_AFTER_MS, { minMs: MIN_ARCHIVE_AFTER_MS }),
    MIN_ARCHIVE_AFTER_MS
  );
  assert.equal(
    resolveDurationMs("custom", "invalid", DEFAULT_ARCHIVE_AFTER_MS, { minMs: MIN_ARCHIVE_AFTER_MS }),
    DEFAULT_ARCHIVE_AFTER_MS
  );
  assert.equal(
    resolveDurationMs("never", "30d", DEFAULT_RETENTION_MS, { allowNever: true }),
    null
  );
  assert.equal(
    resolveDurationMs("custom", "never", DEFAULT_RETENTION_MS, { allowNever: true }),
    null
  );
  assert.equal(
    resolveDurationMs("never", "12h", DEFAULT_ARCHIVE_AFTER_MS, { allowNever: false }),
    DEFAULT_ARCHIVE_AFTER_MS
  );
});

test("validEntry and byArchivedAtDesc validate and order entries including ties", () => {
  const valid = {
    id: "abc-b",
    url: "https://example.com",
    title: "Example",
    archivedAt: 2000,
    reason: "auto",
    state: { entries: [{ url: "https://example.com" }], index: 1 },
  };
  assert.equal(validEntry(valid), true);
  assert.equal(validEntry({ ...valid, id: "" }), false);
  assert.equal(validEntry({ ...valid, state: [] }), false);
  assert.equal(validEntry({ ...valid, reason: "bogus" }), false);
  assert.equal(validEntry({ ...valid, archivedAt: NaN }), false);

  const older = { ...valid, id: "abc-0", archivedAt: 1000 };
  const tieA = { ...valid, id: "abc-a", archivedAt: 2000 };
  const newer = { ...valid, id: "abc-z", archivedAt: 3000 };
  const sorted = [older, valid, tieA, newer].sort(byArchivedAtDesc);
  assert.deepEqual(
    sorted.map(e => e.id),
    ["abc-z", "abc-a", "abc-b", "abc-0"]
  );
});

test("pruneEntries respects retention duration and never mode", () => {
  const now = 100 * MS.d;
  const entries = [
    { id: "recent", archivedAt: now - 5 * MS.d },
    { id: "edge", archivedAt: now - 30 * MS.d },
    { id: "old", archivedAt: now - 45 * MS.d },
  ];

  const pruned30 = pruneEntries(entries, 30 * MS.d, now);
  assert.deepEqual(
    pruned30.kept.map(e => e.id),
    ["recent"]
  );
  assert.deepEqual(
    pruned30.pruned.map(e => e.id),
    ["edge", "old"]
  );

  const neverPruned = pruneEntries(entries, null, now);
  assert.equal(neverPruned.kept.length, 3);
  assert.equal(neverPruned.pruned.length, 0);
});

test("isBlankOrInternalUrl identifies empty/newtab pages", () => {
  assert.equal(isBlankOrInternalUrl(""), true);
  assert.equal(isBlankOrInternalUrl("about:blank"), true);
  assert.equal(isBlankOrInternalUrl("about:newtab"), true);
  assert.equal(isBlankOrInternalUrl("about:home"), true);
  assert.equal(isBlankOrInternalUrl("https://zen-browser.app"), false);
  assert.equal(isBlankOrInternalUrl("about:config"), false);
});

function makeTabDesc(overrides = {}) {
  const now = 1_700_000_000_000;
  return {
    id: "t1",
    isPrivate: false,
    isConnected: true,
    closing: false,
    hasBrowser: true,
    selected: false,
    pinned: false,
    isEssential: false,
    inFolder: false,
    isEmptyTab: false,
    isGlance: false,
    isLiveFolderItem: false,
    undiscardable: false,
    zenModeActive: false,
    soundPlaying: false,
    pictureInPicture: false,
    url: "https://example.com/page",
    lastAccessed: now - 13 * MS.h,
    splitGroupId: null,
    ...overrides,
  };
}

test("isTabEligibleForAutoArchive enforces exclusions and exact threshold boundary", () => {
  const now = 1_700_000_000_000;
  const opts = { now, thresholdMs: 12 * MS.h, skipAudible: true };

  assert.equal(isTabEligibleForAutoArchive(makeTabDesc(), opts), true);
  assert.equal(
    isTabEligibleForAutoArchive(makeTabDesc({ lastAccessed: now - 12 * MS.h }), opts),
    true
  );
  assert.equal(
    isTabEligibleForAutoArchive(makeTabDesc({ lastAccessed: now - 12 * MS.h + 1 }), opts),
    false
  );
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ isConnected: false }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ closing: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ hasBrowser: false }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ selected: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ pinned: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ isEssential: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ inFolder: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ isEmptyTab: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ isGlance: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ isLiveFolderItem: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ undiscardable: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ zenModeActive: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ isPrivate: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ url: "about:newtab" }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ lastAccessed: 0 }), opts), false);

  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ soundPlaying: true }), opts), false);
  assert.equal(isTabEligibleForAutoArchive(makeTabDesc({ pictureInPicture: true }), opts), false);
  assert.equal(
    isTabEligibleForAutoArchive(makeTabDesc({ soundPlaying: true }), {
      ...opts,
      skipAudible: false,
    }),
    true
  );
});

test("selectAutoArchiveCandidates handles Arc-style split views atomically including numeric IDs", () => {
  const now = 1_700_000_000_000;
  const opts = { now, thresholdMs: 12 * MS.h, skipAudible: true };

  const descriptors = [
    makeTabDesc({ id: "solo-idle", lastAccessed: now - 15 * MS.h }),
    makeTabDesc({ id: "solo-recent", lastAccessed: now - 2 * MS.h }),
    // Split group 0 (numeric falsy ID) with one pinned tab -> skip BOTH
    makeTabDesc({ id: "split0-a", splitGroupId: 0, lastAccessed: now - 20 * MS.h }),
    makeTabDesc({ id: "split0-b", splitGroupId: 0, lastAccessed: now - 20 * MS.h, pinned: true }),
    // Split group 1: one recently accessed -> skip BOTH
    makeTabDesc({ id: "split1-a", splitGroupId: "g1", lastAccessed: now - 20 * MS.h }),
    makeTabDesc({ id: "split1-b", splitGroupId: "g1", lastAccessed: now - 1 * MS.h }),
    // Split group 2: one playing audio -> skip BOTH
    makeTabDesc({ id: "split2-a", splitGroupId: "g2", lastAccessed: now - 20 * MS.h }),
    makeTabDesc({
      id: "split2-b",
      splitGroupId: "g2",
      lastAccessed: now - 20 * MS.h,
      soundPlaying: true,
    }),
    // Split group 3: one selected -> skip BOTH
    makeTabDesc({ id: "split3-a", splitGroupId: "g3", lastAccessed: now - 20 * MS.h }),
    makeTabDesc({
      id: "split3-b",
      splitGroupId: "g3",
      lastAccessed: now - 20 * MS.h,
      selected: true,
    }),
    // Split group 4: ALL tabs idle & eligible -> archive BOTH
    makeTabDesc({ id: "split4-a", splitGroupId: "g4", lastAccessed: now - 14 * MS.h }),
    makeTabDesc({ id: "split4-b", splitGroupId: "g4", lastAccessed: now - 13 * MS.h }),
  ];

  const picked = selectAutoArchiveCandidates(descriptors, opts);
  assert.deepEqual(
    picked.map(d => d.id),
    ["solo-idle", "split4-a", "split4-b"]
  );
});

// --- Helper harness for TabArchive.sys.mjs integration tests -----------------

async function createStoreHarness(initialPrefs = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "zen-tab-archive-test-"));
  const prefs = new Map([
    ["zen.tab-archive.enabled", true],
    ["zen.tab-archive.archive-after", "12h"],
    ["zen.tab-archive.custom-archive-after", "12h"],
    ["zen.tab-archive.retention", "30d"],
    ["zen.tab-archive.custom-retention", "30d"],
    ["zen.tab-archive.remove-on-restore", true],
    ["zen.tab-archive.skip-audible", true],
    ["zen.tab-archive.select-on-restore", true],
    ["zen.tab-archive.show-auto-toast", true],
    ...Object.entries(initialPrefs),
  ]);

  const notifications = [];
  const timers = [];
  const obsObservers = [];
  const prefObservers = [];
  const shutdownBlockers = [];
  let failNextWrite = false;
  let topWindow = null;

  globalThis.PathUtils = {
    profileDir: tmpDir,
    join: (...parts) => path.join(...parts),
  };
  globalThis.IOUtils = {
    async readJSON(filePath) {
      try {
        return JSON.parse(await fs.readFile(filePath, "utf8"));
      } catch (e) {
        if (e.code === "ENOENT") {
          const err = new Error("Not found");
          err.name = "NotFoundError";
          throw err;
        }
        throw e;
      }
    },
    async writeJSON(filePath, data, { tmpPath } = {}) {
      if (failNextWrite) {
        failNextWrite = false;
        throw new Error("Simulated disk write failure");
      }
      const target = tmpPath || filePath;
      await fs.writeFile(target, JSON.stringify(data), "utf8");
      if (tmpPath) {
        await fs.rename(tmpPath, filePath);
      }
    },
  };
  globalThis.ChromeUtils = {
    defineESModuleGetters(obj) {
      obj.AsyncShutdown = {
        profileBeforeChange: {
          addBlocker(name, fn) {
            shutdownBlockers.push({ name, fn });
          },
        },
      };
      obj.BrowserWindowTracker = { getTopWindow: () => topWindow };
      obj.PrivateBrowsingUtils = { isWindowPrivate: win => !!win?.isPrivate };
    },
  };
  globalThis.Ci = {
    nsITimer: { TYPE_ONE_SHOT: 0, TYPE_REPEATING_SLACK: 1 },
  };
  globalThis.Cc = {
    "@mozilla.org/timer;1": {
      createInstance() {
        const timer = {
          callback: null,
          delay: null,
          type: null,
          cancelled: 0,
          initWithCallback(cb, delay, type) {
            this.callback = cb;
            this.delay = delay;
            this.type = type;
          },
          cancel() {
            this.cancelled++;
            this.callback = null;
          },
        };
        timers.push(timer);
        return timer;
      },
    },
  };
  const l10nSources = new Map();

  globalThis.L10nRegistry = {
    getInstance: () => ({
      hasSource: name => l10nSources.has(name),
      registerSources(sources) {
        for (const s of sources) {
          l10nSources.set(s.name, s);
        }
      },
    }),
  };
  globalThis.L10nFileSource = class {
    constructor(name, metaSource, locales, prePath, options, index) {
      this.name = name;
      this.metaSource = metaSource;
      this.locales = locales;
      this.prePath = prePath;
      this.options = options;
      this.index = index;
    }
  };
  globalThis.Services = {
    obs: {
      addObserver(obs, topic) {
        obsObservers.push({ obs, topic });
      },
      removeObserver(obs, topic) {
        const idx = obsObservers.findIndex(item => item.obs === obs && item.topic === topic);
        if (idx >= 0) {
          obsObservers.splice(idx, 1);
        }
      },
      notifyObservers(_subj, topic) {
        notifications.push(topic);
      },
    },
    prefs: {
      addObserver(branch, obs) {
        prefObservers.push({ branch, obs });
      },
      removeObserver(branch, obs) {
        const idx = prefObservers.findIndex(item => item.branch === branch && item.obs === obs);
        if (idx >= 0) {
          prefObservers.splice(idx, 1);
        }
      },
      getBoolPref: (k, fb) => (prefs.has(k) ? Boolean(prefs.get(k)) : fb),
      getStringPref: (k, fb) => (prefs.has(k) ? String(prefs.get(k)) : fb),
      setBoolPref: (k, v) => {
        prefs.set(k, Boolean(v));
      },
      setStringPref: (k, v) => {
        prefs.set(k, String(v));
      },
    },
  };

  const mod = await import(
    `../src/resources/zen-tab-archive/TabArchive.sys.mjs?test=${Date.now()}-${Math.random()}`
  );

  return {
    TabArchive: mod.TabArchive,
    tmpDir,
    archivePath: path.join(tmpDir, "zen-tab-archive.json"),
    prefs,
    notifications,
    timers,
    obsObservers,
    prefObservers,
    shutdownBlockers,
    setFailNextWrite: v => {
      failNextWrite = v;
    },
    setTopWindow: w => {
      topWindow = w;
    },
    l10nSources,
    cleanup: () => fs.rm(tmpDir, { recursive: true, force: true }),
  };
}

function makeEntry(id, overrides = {}) {
  return {
    id,
    url: `https://example.com/${id}`,
    title: `Title ${id}`,
    archivedAt: Date.now(),
    reason: "auto",
    state: { entries: [{ url: `https://example.com/${id}` }], index: 1 },
    ...overrides,
  };
}

// --- TabArchive.sys.mjs integration tests ------------------------------------

test("TabArchive persists, prunes, respects remove-on-restore, and sweeps without deadlock", async () => {
  const h = await createStoreHarness();
  try {
    const { TabArchive, prefs, archivePath, notifications } = h;
    await TabArchive.load();
    assert.equal(TabArchive.entries.length, 0);

    const now = Date.now();
    const entry1 = makeEntry("e1", { archivedAt: now - 2 * MS.h });
    const entry2 = makeEntry("e2", { archivedAt: now - 1 * MS.h, reason: "manual" });
    const expired = makeEntry("e-old", { archivedAt: now - 40 * MS.d });

    await TabArchive.add([entry1, entry2, expired]);
    assert.deepEqual(
      TabArchive.entries.map(e => e.id),
      ["e2", "e1"]
    );

    const saved = JSON.parse(await fs.readFile(archivePath, "utf8"));
    assert.equal(saved.version, 1);
    assert.equal(saved.entries.length, 2);

    const restoredLog = [];
    const fakeWin = { closed: false };
    TabArchive.registerWindow(fakeWin, {
      async scanAndArchive() {
        const swept = makeEntry("e-swept");
        await TabArchive.add([swept]);
        return [swept];
      },
      async restoreEntries(entries, opts) {
        restoredLog.push({ ids: entries.map(e => e.id), opts });
        return entries;
      },
    });
    TabArchive.startupDone();

    const sweptCount = await TabArchive.runAutoArchiveSweep();
    assert.equal(sweptCount, 1);
    assert.equal(TabArchive.get("e-swept")?.url, "https://example.com/e-swept");

    // Restore with remove-on-restore = true removes entry
    await TabArchive.restore(["e1"], { window: fakeWin, selectedId: "e1" });
    assert.equal(TabArchive.get("e1"), null);
    assert.equal(restoredLog.at(-1).opts.selectedId, "e1");

    // Restore with remove-on-restore = false keeps entry
    prefs.set("zen.tab-archive.remove-on-restore", false);
    await TabArchive.restore(["e2"], { window: fakeWin });
    assert.ok(TabArchive.get("e2"));

    const cleared = await TabArchive.clear();
    assert.equal(cleared.length, 2);
    assert.equal(TabArchive.entries.length, 0);
    assert.ok(notifications.includes("zen-tab-archive-changed"));
  } finally {
    await h.cleanup();
  }
});

test("TabArchive rejects corrupt/future files without overwriting and recovers once fixed", async () => {
  const h = await createStoreHarness();
  try {
    const { TabArchive, archivePath } = h;
    await fs.writeFile(archivePath, "{ not valid json", "utf8");
    await assert.rejects(() => TabArchive.load());
    assert.equal(await fs.readFile(archivePath, "utf8"), "{ not valid json");

    await fs.writeFile(archivePath, JSON.stringify({ version: 99, entries: [] }), "utf8");
    await assert.rejects(() => TabArchive.load(), /Invalid or unsupported/);

    // Once valid again, load() succeeds because #loaded was reset
    const valid = makeEntry("recovered");
    await fs.writeFile(archivePath, JSON.stringify({ version: 1, entries: [valid] }), "utf8");
    await TabArchive.load();
    assert.deepEqual(
      TabArchive.entries.map(e => e.id),
      ["recovered"]
    );
  } finally {
    await h.cleanup();
  }
});

test("TabArchive enforces rollback on write failure, partial restore safety, and dirty retry", async () => {
  const h = await createStoreHarness();
  try {
    const { TabArchive, archivePath, setFailNextWrite, shutdownBlockers } = h;
    const e1 = makeEntry("e1");
    const e2 = makeEntry("e2");
    await TabArchive.add([e1, e2]);

    // Duplicate & invalid entries rejected without changing state
    await assert.rejects(() => TabArchive.add([e1]), /Invalid or duplicate/);
    await assert.rejects(() => TabArchive.add([{ id: "", url: "x", archivedAt: 1, state: {} }]));
    assert.equal(TabArchive.entries.length, 2);

    // Write failure during add() leaves in-memory state unchanged
    setFailNextWrite(true);
    await assert.rejects(() => TabArchive.add([makeEntry("e3")]), /Simulated disk write failure/);
    assert.equal(TabArchive.get("e3"), null);
    assert.equal(TabArchive.entries.length, 2);

    // Restoring with no open normal window throws and preserves entries
    await assert.rejects(() => TabArchive.restore(["e1"]), /No available browser window/);
    assert.ok(TabArchive.get("e1"));

    // Partial restore failure: only e1 succeeds, e2 fails -> ONLY e1 is removed!
    const fakeWin = { closed: false };
    TabArchive.registerWindow(fakeWin, {
      async restoreEntries(entries) {
        return entries.filter(e => e.id === "e1");
      },
    });
    const restored = await TabArchive.restore(["e1", "e2"], { window: fakeWin });
    assert.deepEqual(
      restored.map(e => e.id),
      ["e1"]
    );
    assert.equal(TabArchive.get("e1"), null);
    assert.ok(TabArchive.get("e2"));

    // Write failure during restore sets #dirty, which shutdown blocker flushes to disk
    TabArchive.registerWindow(fakeWin, {
      async restoreEntries(entries) {
        return entries;
      },
    });
    setFailNextWrite(true);
    await TabArchive.restore(["e2"], { window: fakeWin });
    assert.equal(TabArchive.entries.length, 0);
    // Disk still had e2 before flush
    const beforeFlush = JSON.parse(await fs.readFile(archivePath, "utf8"));
    assert.equal(beforeFlush.entries.length, 1);
    assert.equal(shutdownBlockers.length, 1);
    await shutdownBlockers[0].fn();
    const afterFlush = JSON.parse(await fs.readFile(archivePath, "utf8"));
    assert.equal(afterFlush.entries.length, 0);
  } finally {
    await h.cleanup();
  }
});

test("TabArchive custom dropdown guard prevents premature prune/sweep, force sweep works, multi-window isolated", async () => {
  const h = await createStoreHarness({
    "zen.tab-archive.retention": "365d",
    "zen.tab-archive.custom-retention": "30d",
    "zen.tab-archive.archive-after": "7d",
    "zen.tab-archive.custom-archive-after": "12h",
  });
  try {
    const { TabArchive, prefs, timers, obsObservers, prefObservers, setTopWindow } = h;
    const now = Date.now();
    // 60-day-old entry is valid under 365d retention, would be deleted if 30d ran prematurely
    await TabArchive.add([makeEntry("old-60d", { archivedAt: now - 60 * MS.d })]);
    assert.ok(TabArchive.get("old-60d"));

    let win1Sweeps = 0;
    let win2Sweeps = 0;
    const win1 = { closed: false };
    const win2 = { closed: false };
    const privateWin = { closed: false, isPrivate: true };

    TabArchive.registerWindow(privateWin, {
      scanAndArchive() {
        throw new Error("Private window should never be registered");
      },
    });
    TabArchive.registerWindow(win1, {
      async scanAndArchive() {
        win1Sweeps++;
        throw new Error("Window 1 boom");
      },
      async restoreEntries(entries) {
        return entries;
      },
    });
    TabArchive.registerWindow(win2, {
      async scanAndArchive() {
        win2Sweeps++;
        return [makeEntry("from-win2")];
      },
      async restoreEntries(entries) {
        return entries;
      },
    });
    TabArchive.startupDone();

    // Switching retention dropdown to "custom" must NOT prune 60d entry with stale default 30d!
    prefs.set("zen.tab-archive.retention", "custom");
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.retention");
    await TabArchive.load();
    assert.ok(TabArchive.get("old-60d"));

    // Updating custom-retention to "45d" DOES prune the 60d entry
    prefs.set("zen.tab-archive.custom-retention", "45d");
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.custom-retention");
    await TabArchive.prune();
    assert.equal(TabArchive.get("old-60d"), null);

    // Switching archive-after dropdown to "custom" reschedules timer WITHOUT sweeping immediately
    prefs.set("zen.tab-archive.archive-after", "custom");
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.archive-after");
    assert.equal(win2Sweeps, 0);

    // Timer interval clamps to 30s..5m
    prefs.set("zen.tab-archive.custom-archive-after", "1m");
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.custom-archive-after");
    // Wait for async sweep triggered by custom-archive-after
    await new Promise(r => setTimeout(r, 10));
    assert.equal(timers[0].delay, 30_000);
    // Win1 threw, Win2 still succeeded
    assert.equal(win1Sweeps, 1);
    assert.equal(win2Sweeps, 1);

    // Force sweep runs even when auto-archive is disabled
    prefs.set("zen.tab-archive.enabled", false);
    assert.equal(await TabArchive.runAutoArchiveSweep(), 0);
    assert.equal(await TabArchive.runAutoArchiveSweep({ force: true }), 1);

    // #pickWindow falls back from closed preferred window to topWindow
    await TabArchive.add([makeEntry("fallback-test")]);
    win1.closed = true;
    setTopWindow(win2);
    const restored = await TabArchive.restore(["fallback-test"], { window: win1 });
    assert.equal(restored.length, 1);

    TabArchive.unregisterWindow(win1);
    TabArchive.unregisterWindow(win2);

    // quit-application-granted cleans up observers & cancels timers
    TabArchive.observe(null, "quit-application-granted", "");
    assert.equal(obsObservers.length, 0);
    assert.equal(prefObservers.length, 0);
    assert.ok(timers[0].cancelled > 0);
  } finally {
    await h.cleanup();
  }
});

test("formatDurationShort, workspace policy resolution, and countdown calculation", () => {
  assert.equal(formatDurationShort(0), null);
  assert.equal(formatDurationShort(-5), null);
  assert.equal(formatDurationShort(15_000), "< 1m");
  assert.equal(formatDurationShort(42 * MS.m), "42m");
  assert.equal(formatDurationShort(4 * MS.h), "4h");
  assert.equal(formatDurationShort(4 * MS.h + 20 * MS.m), "4h 20m");
  assert.equal(formatDurationShort(2 * MS.d), "2d");
  assert.equal(formatDurationShort(2 * MS.d + 5 * MS.h), "2d 5h");

  assert.equal(validWorkspaceSetting({ mode: "default" }), true);
  assert.equal(validWorkspaceSetting({ mode: "disabled" }), true);
  assert.equal(validWorkspaceSetting({ mode: "custom", archiveAfter: "2h" }), true);
  assert.equal(validWorkspaceSetting({ mode: "custom", archiveAfter: 120_000 }), false);
  assert.equal(validWorkspaceSetting({ mode: "custom", archiveAfter: "bogus" }), false);
  assert.equal(validWorkspaceSettings({ ws1: { mode: "disabled" } }), true);
  assert.equal(validWorkspaceSettings({ ws1: { mode: "default" } }), false);
  assert.equal(validWorkspaceSettings({ ws1: { mode: "custom", archiveAfter: 120_000 } }), false);
  assert.equal(validWorkspaceSettings({ "": { mode: "disabled" } }), false);

  const wsSettings = {
    wsDisabled: { mode: "disabled" },
    wsFast: { mode: "custom", archiveAfter: "2h" },
  };
  assert.equal(
    resolveSpaceThresholdMs("wsOther", wsSettings, { globalEnabled: true, globalThresholdMs: 12 * MS.h }),
    12 * MS.h
  );
  assert.equal(
    resolveSpaceThresholdMs("wsDisabled", wsSettings, { globalEnabled: true, globalThresholdMs: 12 * MS.h }),
    null
  );
  assert.equal(
    resolveSpaceThresholdMs("wsDisabled", wsSettings, {
      globalEnabled: false,
      globalThresholdMs: 12 * MS.h,
      ignoreGlobalEnabled: true,
      ignoreSpaceDisabled: true,
    }),
    12 * MS.h
  );
  assert.equal(
    resolveSpaceThresholdMs("wsFast", wsSettings, { globalEnabled: true, globalThresholdMs: 12 * MS.h }),
    2 * MS.h
  );
  assert.equal(
    resolveSpaceThresholdMs("wsFast", wsSettings, { globalEnabled: false, globalThresholdMs: 12 * MS.h }),
    null
  );

  // Countdown with per-workspace thresholds & split-view peers
  const now = 1_700_000_000_000;
  const getThresholdMs = d =>
    resolveSpaceThresholdMs(d.workspaceId, wsSettings, {
      globalEnabled: true,
      globalThresholdMs: 12 * MS.h,
    });

  const soloFast = makeTabDesc({ id: "solo", workspaceId: "wsFast", lastAccessed: now - 30 * MS.m });
  assert.equal(
    computeAutoArchiveRemainingMs(soloFast, [soloFast], { now, getThresholdMs }),
    90 * MS.m
  );

  const dueTab = makeTabDesc({ id: "due", workspaceId: "wsFast", lastAccessed: now - 3 * MS.h });
  assert.equal(computeAutoArchiveRemainingMs(dueTab, [dueTab], { now, getThresholdMs }), 0);

  const disabledTab = makeTabDesc({ id: "dis", workspaceId: "wsDisabled", lastAccessed: now - 5 * MS.d });
  assert.equal(computeAutoArchiveRemainingMs(disabledTab, [disabledTab], { now, getThresholdMs }), null);

  // Split view: countdown uses the LATER of the two peers' archive times
  const splitA = makeTabDesc({
    id: "sa",
    workspaceId: "wsFast",
    splitGroupId: "sg1",
    lastAccessed: now - 90 * MS.m, // due in 30m
  });
  const splitB = makeTabDesc({
    id: "sb",
    workspaceId: "wsFast",
    splitGroupId: "sg1",
    lastAccessed: now - 10 * MS.m, // due in 110m
  });
  assert.equal(
    computeAutoArchiveRemainingMs(splitA, [splitA, splitB], { now, getThresholdMs }),
    110 * MS.m
  );

  // Split view with one pinned peer -> null (excluded)
  const splitPinned = makeTabDesc({ ...splitB, pinned: true });
  assert.equal(
    computeAutoArchiveRemainingMs(splitA, [splitA, splitPinned], { now, getThresholdMs }),
    null
  );

  // Split view with mixed-workspace peers uses each peer's own space threshold
  const splitSlowSpace = makeTabDesc({
    id: "ss",
    workspaceId: "wsOther",
    splitGroupId: "sg1",
    lastAccessed: now - 3 * MS.h, // 9h left in 12h space vs 30m left for splitA in 2h space
  });
  assert.equal(
    computeAutoArchiveRemainingMs(splitA, [splitA, splitSlowSpace], { now, getThresholdMs }),
    9 * MS.h
  );
  const splitDisabledSpace = makeTabDesc({
    id: "sd",
    workspaceId: "wsDisabled",
    splitGroupId: "sg1",
    lastAccessed: now - 5 * MS.d,
  });
  assert.equal(
    computeAutoArchiveRemainingMs(splitA, [splitA, splitDisabledSpace], { now, getThresholdMs }),
    null
  );
});

test("TabArchive persists workspaceSettings, adjusts timer interval, and scopes per-workspace sweeps", async () => {
  const h = await createStoreHarness({
    "zen.tab-archive.archive-after": "12h",
  });
  try {
    const { TabArchive, archivePath, timers } = h;
    await TabArchive.load();

    // Setting a 2m custom policy on ws-fast shrinks the sweep timer to 30s
    await TabArchive.setWorkspaceSetting("ws-fast", { mode: "custom", archiveAfter: "2m" });
    await TabArchive.setWorkspaceSetting("ws-off", { mode: "disabled" });
    assert.equal(timers[0].delay, 30_000);
    assert.equal(TabArchive.getEffectiveThresholdMs("ws-fast"), 2 * MS.m);
    assert.equal(TabArchive.getEffectiveThresholdMs("ws-off"), null);
    assert.equal(TabArchive.getEffectiveThresholdMs("ws-default"), 12 * MS.h);

    const disk = JSON.parse(await fs.readFile(archivePath, "utf8"));
    assert.deepEqual(disk.workspaceSettings, {
      "ws-fast": { mode: "custom", archiveAfter: "2m" },
      "ws-off": { mode: "disabled" },
    });

    // Scoped sweep checks getThresholdMs behavior per workspace
    let seenThresholds = {};
    const fakeWin = { closed: false };
    TabArchive.registerWindow(fakeWin, {
      async scanAndArchive({ getThresholdMs }) {
        seenThresholds = {
          fast: getThresholdMs({ workspaceId: "ws-fast" }),
          off: getThresholdMs({ workspaceId: "ws-off" }),
          def: getThresholdMs({ workspaceId: "ws-default" }),
        };
        return [];
      },
    });
    TabArchive.startupDone();

    // Normal sweep respects disabled space
    await TabArchive.runAutoArchiveSweep();
    assert.deepEqual(seenThresholds, {
      fast: 2 * MS.m,
      off: null,
      def: 12 * MS.h,
    });

    // Forced sweep scoped to ws-off uses global threshold for ws-off and skips other spaces
    await TabArchive.runAutoArchiveSweep({ force: true, workspaceId: "ws-off" });
    assert.deepEqual(seenThresholds, {
      fast: null,
      off: 12 * MS.h,
      def: null,
    });

    // Resetting ws-fast back to default deletes its key and restores 5m timer
    await TabArchive.setWorkspaceSetting("ws-fast", { mode: "default" });
    assert.deepEqual(TabArchive.getWorkspaceSetting("ws-fast"), { mode: "default" });
    assert.equal(timers[0].delay, 5 * MS.m);
  } finally {
    await h.cleanup();
  }
});

test("TabArchive enforces global master switch timer, forced sweep queueing, workspace pruning, and wake", async () => {
  const h = await createStoreHarness({
    "zen.tab-archive.archive-after": "12h",
  });
  try {
    const { TabArchive, prefs, timers } = h;
    await TabArchive.load();

    // Numeric archiveAfter is rejected cleanly instead of throwing TypeError on .trim()
    await assert.rejects(
      () => TabArchive.setWorkspaceSetting("ws-num", { mode: "custom", archiveAfter: 120_000 }),
      /Invalid workspace setting/
    );

    // Master switch off keeps repeating sweep timer at 5m despite short per-Space override
    await TabArchive.setWorkspaceSetting("ws-fast", { mode: "custom", archiveAfter: "2m" });
    await TabArchive.setWorkspaceSetting("ws-gone", { mode: "custom", archiveAfter: "1m" });
    assert.equal(timers[0].delay, 30_000);

    prefs.set("zen.tab-archive.enabled", false);
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.enabled");
    assert.equal(timers[0].delay, 5 * MS.m);

    prefs.set("zen.tab-archive.enabled", true);
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.enabled");
    assert.equal(timers[0].delay, 30_000);

    // Pruning deleted workspaces no-ops on empty list and removes stale keys otherwise
    assert.deepEqual(await TabArchive.pruneWorkspaceSettings([]), []);
    assert.ok(TabArchive.workspaceSettings["ws-gone"]);
    assert.deepEqual(await TabArchive.pruneWorkspaceSettings(["ws-fast"]), ["ws-gone"]);
    assert.equal(TabArchive.workspaceSettings["ws-gone"], undefined);
    assert.deepEqual(TabArchive.workspaceSettings["ws-fast"], {
      mode: "custom",
      archiveAfter: "2m",
    });

    // Forced sweep awaits an in-flight background sweep instead of silently returning 0
    let releaseFirst;
    let calls = 0;
    const fakeWin = { closed: false };
    TabArchive.registerWindow(fakeWin, {
      async scanAndArchive() {
        calls++;
        if (calls === 1) {
          await new Promise(resolve => {
            releaseFirst = resolve;
          });
          return [makeEntry("bg-1")];
        }
        return [makeEntry(`forced-${calls}`)];
      },
    });
    TabArchive.startupDone();

    const bgSweep = TabArchive.runAutoArchiveSweep();
    // Wait a tick so bgSweep enters scanAndArchive
    await new Promise(r => setTimeout(r, 5));
    // Non-forced sweep while busy bails immediately
    assert.equal(await TabArchive.runAutoArchiveSweep(), 0);
    // Forced sweep queues behind bgSweep and runs right after
    const forcedSweep = TabArchive.runAutoArchiveSweep({ force: true });
    releaseFirst();
    assert.equal(await bgSweep, 1);
    assert.equal(await forcedSweep, 1);
    assert.equal(calls, 2);

    // wake_notification triggers another sweep
    TabArchive.observe(null, "wake_notification", "");
    await new Promise(r => setTimeout(r, 10));
    assert.equal(calls, 3);

    // L10nFileSource registers only real locales with an explicit file index so it
    // composes cleanly with optional ResourceId fallback in browser.xhtml.
    const l10nSource = h.l10nSources.get("zen-tab-archive");
    assert.ok(l10nSource);
    assert.equal(l10nSource.metaSource, "app");
    assert.deepEqual(l10nSource.locales, ["en-US"]);
    assert.ok(l10nSource.prePath.endsWith("/locales/{locale}/"));
    assert.deepEqual(l10nSource.index, [
      `${l10nSource.prePath.replace("{locale}", "en-US")}zen-tab-archive.ftl`,
    ]);
  } finally {
    await h.cleanup();
  }
});

test("parseUrlbarArchiveQuery and matchArchivedEntriesForUrlbar enforce prefixes, ranking, and Space scoping", () => {
  // Invalid / ignored inputs
  assert.equal(parseUrlbarArchiveQuery(""), null);
  assert.equal(parseUrlbarArchiveQuery("   "), null);
  assert.equal(parseUrlbarArchiveQuery("a"), null);
  assert.equal(parseUrlbarArchiveQuery("https://example.com"), null);
  assert.equal(parseUrlbarArchiveQuery("about:config"), null);

  // Normal 2+ char queries
  assert.deepEqual(parseUrlbarArchiveQuery("gh"), {
    isPrefixed: false,
    query: "gh",
    tokens: ["gh"],
  });
  assert.deepEqual(parseUrlbarArchiveQuery("Zen Docs"), {
    isPrefixed: false,
    query: "zen docs",
    tokens: ["zen", "docs"],
  });
  // "arcade" must NOT be mistaken for the "arc " prefix
  assert.deepEqual(parseUrlbarArchiveQuery("arcade"), {
    isPrefixed: false,
    query: "arcade",
    tokens: ["arcade"],
  });

  // `@...` outside search mode is deferred to native restrict-keyword dropdown & autofill
  assert.equal(parseUrlbarArchiveQuery("@"), null);
  assert.equal(parseUrlbarArchiveQuery("@archive"), null);
  assert.equal(parseUrlbarArchiveQuery("@archived git"), null);

  // Native Archived search mode accepts empty and 1+ char queries
  assert.deepEqual(parseUrlbarArchiveQuery("", { inSearchMode: true }), {
    isPrefixed: true,
    query: "",
    tokens: [],
  });
  assert.deepEqual(parseUrlbarArchiveQuery("g", { inSearchMode: true }), {
    isPrefixed: true,
    query: "g",
    tokens: ["g"],
  });

  // Explicit `arc ` prefix also works outside search mode
  assert.deepEqual(parseUrlbarArchiveQuery("arc "), {
    isPrefixed: true,
    query: "",
    tokens: [],
  });
  assert.deepEqual(parseUrlbarArchiveQuery("ARC react hooks"), {
    isPrefixed: true,
    query: "react hooks",
    tokens: ["react", "hooks"],
  });

  const now = 1_700_000_000_000;
  const entries = [
    makeEntry("other-space", {
      workspaceId: "ws-other",
      title: "GitHub Dashboard",
      url: "https://github.com/dashboard",
      archivedAt: now - 1000,
    }),
    makeEntry("url-only", {
      workspaceId: "ws-active",
      title: "Pull Requests",
      url: "https://github.com/org/repo/pulls",
      archivedAt: now - 2000,
    }),
    makeEntry("exact-title", {
      workspaceId: "ws-active",
      title: "GitHub",
      url: "https://github.com/",
      archivedAt: now - 5000,
    }),
    makeEntry("prefix-title", {
      workspaceId: "ws-active",
      title: "GitHub Docs",
      url: "https://docs.github.com/",
      archivedAt: now - 3000,
    }),
    makeEntry("extra-1", {
      workspaceId: "ws-active",
      title: "GitHub Issues",
      url: "https://github.com/issues",
      archivedAt: now - 4000,
    }),
  ];

  // Strictly scoped to activeWorkspaceId; exact/prefix rank above URL-only; capped at 3 normally
  const normal = matchArchivedEntriesForUrlbar(entries, {
    activeWorkspaceId: "ws-active",
    searchString: "github",
  });
  assert.equal(normal.isPrefixed, false);
  assert.equal(normal.entries.length, 3);
  assert.ok(normal.entries.every(e => e.workspaceId === "ws-active"));
  assert.equal(normal.entries[0].id, "exact-title");
  assert.equal(normal.entries[1].id, "prefix-title");

  // Native Search Mode with empty query returns all matching entries in active Space (up to 8) newest-first
  const prefixedAll = matchArchivedEntriesForUrlbar(entries, {
    activeWorkspaceId: "ws-active",
    searchString: "",
    inSearchMode: true,
  });
  assert.equal(prefixedAll.isPrefixed, true);
  assert.deepEqual(
    prefixedAll.entries.map(e => e.id),
    ["url-only", "prefix-title", "extra-1", "exact-title"]
  );

  // Native Search Mode with query returns up to 8 (all 4 matching in ws-active, excluding ws-other)
  const prefixedQuery = matchArchivedEntriesForUrlbar(entries, {
    activeWorkspaceId: "ws-active",
    searchString: "github",
    inSearchMode: true,
  });
  assert.equal(prefixedQuery.entries.length, 4);
  assert.ok(!prefixedQuery.entries.some(e => e.id === "other-space"));

  // Native Search Mode allows up to 15 results; `arc ` prefix stays at 8
  const manyEntries = Array.from({ length: 20 }, (_, i) =>
    makeEntry(`many-${i}`, {
      workspaceId: "ws-many",
      title: `Archived Page ${i}`,
      url: `https://example.com/page/${i}`,
      archivedAt: now - i * 1000,
    })
  );
  assert.equal(
    matchArchivedEntriesForUrlbar(manyEntries, {
      activeWorkspaceId: "ws-many",
      searchString: "",
      inSearchMode: true,
    }).entries.length,
    15
  );
  assert.equal(
    matchArchivedEntriesForUrlbar(manyEntries, {
      activeWorkspaceId: "ws-many",
      searchString: "arc ",
      inSearchMode: false,
    }).entries.length,
    8
  );

  // Missing activeWorkspaceId returns nothing
  assert.deepEqual(
    matchArchivedEntriesForUrlbar(entries, {
      activeWorkspaceId: "",
      searchString: "",
      inSearchMode: true,
    }).entries,
    []
  );

  // Strict icon sanitization shared across Library and URL bar
  assert.equal(isHttpUrl("https://example.com/a"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeIcon("data:image/png;base64,AAAA"), true);
  assert.equal(isSafeIcon("chrome://browser/skin/zen-icons/save.svg"), true);
  assert.equal(isSafeIcon("page-icon:https://example.com/"), true);
  assert.equal(isSafeIcon("https://evil.example/tracker.png"), false);
  assert.equal(isSafeIcon("http://evil.example/tracker.png"), false);
  assert.equal(isSafeIcon("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isSafeIcon("chrome://browser/skin/../secret.svg"), false);
  assert.equal(isSafeIcon("page-icon:javascript:alert(1)"), false);
  assert.equal(isSafeIcon(`data:image/png;base64,${"A".repeat(100_000)}`), false);
  assert.equal(
    safeIconUrl("https://evil.example/icon.png", "https://docs.zen-browser.app/"),
    "page-icon:https://docs.zen-browser.app/"
  );
  assert.equal(
    safeIconUrl("data:image/svg+xml;base64,PHN2Zz4=", "about:config"),
    "chrome://browser/skin/zen-icons/selectable/globe.svg"
  );
});

test("TabArchive registers native @archived Search Mode and UrlbarProvider, restores on engagement, and cleans up on quit", async () => {
  const registered = new Map();
  let unregistered = 0;

  class MockUrlbarProvider {}
  class MockUrlbarResult {
    constructor(opts) {
      if (!Object.values(MockUrlbarShared.RESULT_SOURCE).includes(opts.source)) {
        throw new Error(`Invalid result source: ${opts.source}`);
      }
      Object.assign(this, opts);
    }
  }
  const baseLocalModes = [{ source: 4, restrict: "%", icon: "tabs.svg" }];
  const MockUrlbarShared = {
    PROVIDER_TYPE: { PROFILE: 2 },
    RESULT_TYPE: { DYNAMIC: 8 },
    RESULT_SOURCE: Object.freeze({ TABS: 4, OTHER_LOCAL: 7 }),
    HIGHLIGHT: { TYPED: 1 },
    MAX_TEXT_LENGTH: 255,
    _resultSourceNamesBySource: null,
    get LOCAL_SEARCH_MODES() {
      return baseLocalModes;
    },
    getResultSourceName(source) {
      if (!this._resultSourceNamesBySource) {
        this._resultSourceNamesBySource = new Map(
          Object.entries(this.RESULT_SOURCE).map(([k, v]) => [v, k.toLowerCase()])
        );
      }
      return this._resultSourceNamesBySource.get(source);
    },
    prepareUrlForDisplay: url => url.replace(/^https?:\/\//, ""),
    getIconForUrl: url => `page-icon:${url}`,
    getTokenMatches: (tokens, str) => {
      const idx = str.toLowerCase().indexOf(tokens[0]?.lowerCaseValue || "");
      return idx >= 0 ? [[idx, tokens[0].lowerCaseValue.length]] : [];
    },
  };
  const tokenizerMap = new Map([
    ["%", ["Tabs"]],
    [">", ["Actions"]],
  ]);
  const MockUrlbarTokenizer = {
    async getL10nRestrictKeywords() {
      return tokenizerMap;
    },
  };
  const mockRestrictProvider = {
    name: "UrlbarProviderRestrictKeywords",
    async startQuery(_ctx, addCallback) {
      const map = await MockUrlbarTokenizer.getL10nRestrictKeywords();
      for (const [token, kws] of map.entries()) {
        addCallback(this, { payload: { keyword: token, l10nRestrictKeywords: kws } });
      }
    },
  };
  const mockAutofillProvider = {
    name: "UrlbarProviderRestrictKeywordsAutofill",
    async isActive(ctx) {
      const map = await MockUrlbarTokenizer.getL10nRestrictKeywords();
      const trimmed = ctx.searchString.trim().toLowerCase();
      return [...map.values()].flat().some(k => `@${k.toLowerCase()}`.startsWith(trimmed));
    },
    async startQuery(ctx, addCallback) {
      const map = await MockUrlbarTokenizer.getL10nRestrictKeywords();
      const trimmed = ctx.searchString.trim().toLowerCase();
      for (const [token, kws] of map.entries()) {
        if (kws.some(k => `@${k.toLowerCase()}`.startsWith(trimmed))) {
          addCallback(this, { payload: { keyword: token } });
          return;
        }
      }
    },
  };
  registered.set(mockRestrictProvider.name, mockRestrictProvider);
  registered.set(mockAutofillProvider.name, mockAutofillProvider);
  const mockManager = {
    getProvider: name => registered.get(name),
    registerProvider(p) {
      registered.set(p.name, p);
    },
    unregisterProvider(p) {
      if (registered.delete(p.name)) {
        unregistered++;
      }
    },
  };

  const h = await createStoreHarness({});
  try {
    const prevImport = globalThis.ChromeUtils.importESModule;
    globalThis.ChromeUtils.importESModule = uri => {
      if (uri.includes("UrlbarProvidersManager")) {
        return { ProvidersManager: { getInstanceForSap: () => mockManager } };
      }
      if (uri.includes("UrlbarUtils")) {
        return { UrlbarProvider: MockUrlbarProvider };
      }
      if (uri.includes("UrlbarShared")) {
        return { UrlbarShared: MockUrlbarShared };
      }
      if (uri.includes("UrlbarResult")) {
        return { UrlbarResult: MockUrlbarResult };
      }
      if (uri.includes("UrlbarTokenizer")) {
        return { UrlbarTokenizer: MockUrlbarTokenizer };
      }
      throw new Error(`Unexpected module: ${uri}`);
    };

    try {
      const sweepTimerIndex = h.timers.length;
      const mod = await import(
        `../src/resources/zen-tab-archive/TabArchive.sys.mjs?urlbar=${Date.now()}-${Math.random()}`
      );
      const { TabArchive } = mod;
      const sweepTimer = h.timers[sweepTimerIndex];
      const provider = registered.get("ZenTabArchiveUrlbarProvider");
      assert.ok(provider, "Urlbar provider should be registered");

      // Native Search Mode registration on UrlbarShared + UrlbarTokenizer
      assert.equal(MockUrlbarShared.RESULT_SOURCE.ARCHIVED, ARCHIVE_RESULT_SOURCE);
      assert.equal(MockUrlbarShared.getResultSourceName(ARCHIVE_RESULT_SOURCE), "archived");
      assert.ok(
        MockUrlbarShared.LOCAL_SEARCH_MODES.some(
          m => m.source === ARCHIVE_RESULT_SOURCE && m.restrict === ARCHIVE_RESTRICT_TOKEN
        )
      );
      const kwMap = await MockUrlbarTokenizer.getL10nRestrictKeywords();
      assert.deepEqual(kwMap.get(ARCHIVE_RESTRICT_TOKEN), ["Archived"]);
      // Must NOT mutate UrlbarTokenizer's underlying cached Map
      assert.equal(tokenizerMap.has(ARCHIVE_RESTRICT_TOKEN), false);

      // Private windows suppress `@Archived` in restrict dropdown & `@ar` autofill,
      // while preserving built-in `@a` (`@Actions`)
      const normalRestrict = [];
      await mockRestrictProvider.startQuery({ isPrivate: false }, (_p, r) => normalRestrict.push(r));
      assert.ok(normalRestrict.some(r => r.payload.keyword === ARCHIVE_RESTRICT_TOKEN));

      const privateRestrict = [];
      await mockRestrictProvider.startQuery({ isPrivate: true }, (_p, r) => privateRestrict.push(r));
      assert.ok(!privateRestrict.some(r => r.payload.keyword === ARCHIVE_RESTRICT_TOKEN));
      assert.ok(privateRestrict.some(r => r.payload.keyword === "%"));

      assert.equal(
        await mockAutofillProvider.isActive({ isPrivate: true, searchString: "@ar" }),
        false
      );
      assert.equal(
        await mockAutofillProvider.isActive({ isPrivate: true, searchString: "@a" }),
        true
      );
      assert.equal(
        await mockAutofillProvider.isActive({ isPrivate: false, searchString: "@ar" }),
        true
      );

      // Window-realm patchUrlbarShared + unpatch sanity check
      const windowShared = {
        RESULT_SOURCE: Object.freeze({ TABS: 4 }),
        get LOCAL_SEARCH_MODES() {
          return baseLocalModes;
        },
      };
      const unpatchWindow = patchUrlbarShared(windowShared, () => true);
      assert.equal(windowShared.RESULT_SOURCE.ARCHIVED, ARCHIVE_RESULT_SOURCE);
      assert.equal(windowShared.LOCAL_SEARCH_MODES.length, 2);
      unpatchWindow();
      assert.equal(windowShared.RESULT_SOURCE.ARCHIVED, undefined);
      assert.equal(windowShared.LOCAL_SEARCH_MODES.length, 1);

      // isActive checks
      assert.equal(await provider.isActive({ isPrivate: false, searchString: "zen" }), true);
      assert.equal(await provider.isActive({ isPrivate: false, searchString: "@archived" }), false);
      assert.equal(
        await provider.isActive({
          isPrivate: false,
          searchMode: { source: ARCHIVE_RESULT_SOURCE },
          searchString: "",
        }),
        true
      );
      assert.equal(
        await provider.isActive({
          isPrivate: true,
          searchMode: { source: ARCHIVE_RESULT_SOURCE },
          searchString: "",
        }),
        false
      );
      assert.equal(
        await provider.isActive({ isPrivate: false, searchMode: { source: 1 }, searchString: "zen" }),
        false
      );
      assert.equal(
        await provider.isActive({ isPrivate: false, restrictSource: 1, searchString: "* zen" }),
        false
      );
      h.prefs.set("zen.tab-archive.urlbar-suggestions", false);
      assert.equal(
        await provider.isActive({
          isPrivate: false,
          searchMode: { source: ARCHIVE_RESULT_SOURCE },
          searchString: "",
        }),
        false
      );
      assert.equal(MockUrlbarShared.LOCAL_SEARCH_MODES.length, 1);
      assert.equal((await MockUrlbarTokenizer.getL10nRestrictKeywords()).has(ARCHIVE_RESTRICT_TOKEN), false);
      h.prefs.set("zen.tab-archive.urlbar-suggestions", true);
      assert.equal((await MockUrlbarTokenizer.getL10nRestrictKeywords()).has(ARCHIVE_RESTRICT_TOKEN), true);

      // Populate entries across two Spaces
      const restoredCalls = [];
      let focusCalls = 0;
      let restoreFailedToasts = 0;
      let shouldFailRestore = false;
      const win = {
        closed: false,
        gZenWorkspaces: { activeWorkspace: "ws-1" },
        gBrowser: {
          selectedBrowser: {
            focus() {
              focusCalls++;
            },
          },
        },
        gZenTabArchive: {
          showRestoreFailedToast() {
            restoreFailedToasts++;
          },
        },
      };
      TabArchive.registerWindow(win, {
        async restoreEntries(entries, opts) {
          if (shouldFailRestore) {
            throw new Error("boom");
          }
          restoredCalls.push({ ids: entries.map(e => e.id), opts });
          return entries;
        },
      });
      await TabArchive.add([
        makeEntry("in-ws1", {
          workspaceId: "ws-1",
          title: "Zen Docs",
          url: "https://docs.zen-browser.app/",
          icon: "https://evil.example/tracker.png",
        }),
        makeEntry("in-ws1-svg", {
          workspaceId: "ws-1",
          title: "Zen Guide",
          url: "https://docs.zen-browser.app/guide",
          icon: "data:image/svg+xml;base64,PHN2Zz4=",
        }),
        makeEntry("in-ws2", {
          workspaceId: "ws-2",
          title: "Zen Other Space",
          url: "https://zen-browser.app/other",
        }),
      ]);

      // Query in native Archived Search Mode: bumps maxResults to 15, uses ARCHIVE_RESULT_SOURCE,
      // and keeps results non-heuristic so UrlbarProvidersManager does not drop the top match.
      const emitted = [];
      const searchModeContext = {
        isPrivate: false,
        canceled: false,
        maxResults: 10,
        searchMode: { source: ARCHIVE_RESULT_SOURCE },
        searchString: "zen",
      };
      assert.equal(await provider.isActive(searchModeContext), true);
      assert.equal(searchModeContext.maxResults, 15);
      await provider.startQuery(
        searchModeContext,
        (_prov, result) => emitted.push(result),
        { browserWindow: win }
      );
      assert.equal(emitted.length, 2);
      assert.equal(emitted[0].source, ARCHIVE_RESULT_SOURCE);
      assert.equal(emitted[0].heuristic, false);
      assert.equal(emitted[0].suggestedIndex, 0);
      assert.equal(emitted[0].payload.archiveId, "in-ws1");
      // Remote http(s) and SVG icons are rejected and fall back to page-icon:
      assert.equal(emitted[0].payload.icon, "page-icon:https://docs.zen-browser.app/");
      assert.equal(emitted[1].payload.icon, "page-icon:https://docs.zen-browser.app/guide");
      assert.deepEqual(emitted[0].payload.titleHighlights, [[0, 3]]);

      // Explicit `arc ` prefix uses OTHER_LOCAL so disabling suggest.openpage does not suppress it
      const arcEmitted = [];
      await provider.startQuery(
        { isPrivate: false, canceled: false, searchString: "arc zen" },
        (_prov, result) => arcEmitted.push(result),
        { browserWindow: win }
      );
      assert.equal(arcEmitted.length, 2);
      assert.equal(arcEmitted[0].source, MockUrlbarShared.RESULT_SOURCE.OTHER_LOCAL);

      const template = provider.getViewTemplate();
      assert.equal(template.attributes.selectable, true);
      const update = provider.getViewUpdate(emitted[0]);
      assert.equal(update.title.textContent, "Zen Docs");
      assert.equal(update.url.attributes.hidden, false);
      assert.ok(
        update.badgeText.l10n.id === "zen-tab-archive-urlbar-badge" ||
          update.badgeText.l10n.id === "zen-tab-archive-urlbar-badge-age"
      );

      // Middle-click / Ctrl-click (`tabshifted`) restores in background without stealing focus
      provider.onEngagement(
        {},
        { browserWindow: win, whereToOpen: () => "tabshifted" },
        {
          event: { button: 1 },
          result: emitted[1],
          element: { documentGlobal: win },
        }
      );
      await new Promise(r => setTimeout(r, 20));
      assert.equal(restoredCalls.length, 1);
      assert.deepEqual(restoredCalls[0].ids, ["in-ws1-svg"]);
      assert.equal(restoredCalls[0].opts.select, false);
      assert.equal(focusCalls, 0);

      // Normal click/Enter focuses browser and restores in foreground
      provider.onEngagement(
        {},
        { browserWindow: win, whereToOpen: () => "current" },
        {
          event: { button: 0 },
          result: emitted[0],
          element: { documentGlobal: win },
        }
      );
      await new Promise(r => setTimeout(r, 20));
      assert.equal(restoredCalls.length, 2);
      assert.deepEqual(restoredCalls[1].ids, ["in-ws1"]);
      assert.equal(restoredCalls[1].opts.select, true);
      assert.equal(focusCalls, 1);
      assert.equal(TabArchive.get("in-ws1"), null);

      // Restore failure surfaces restore-failed toast
      await TabArchive.add([makeEntry("will-fail", { workspaceId: "ws-1" })]);
      shouldFailRestore = true;
      provider.onEngagement(
        {},
        { browserWindow: win, whereToOpen: () => "current" },
        {
          event: { button: 0 },
          result: { payload: { archiveId: "will-fail" } },
          element: { documentGlobal: win },
        }
      );
      await new Promise(r => setTimeout(r, 20));
      assert.equal(restoreFailedToasts, 1);

      // Toggling the mod off in Sine tears down all windows -> unregisters URL bar provider,
      // keeps pref/wake observers dormant while deactivated, and re-registering cleanly restores it.
      TabArchive.unregisterWindow(win, { deactivateIfEmpty: true });
      assert.equal(unregistered, 1);
      assert.equal(registered.has("ZenTabArchiveUrlbarProvider"), false);
      assert.equal(MockUrlbarShared.RESULT_SOURCE.ARCHIVED, undefined);
      assert.equal(sweepTimer.callback, null);
      h.prefs.set("zen.tab-archive.archive-after", "1h");
      TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.archive-after");
      assert.equal(sweepTimer.callback, null);
      TabArchive.observe(null, "wake_notification", "");
      assert.equal(sweepTimer.callback, null);
      TabArchive.registerWindow(win, {
        async restoreEntries(entries) {
          return entries;
        },
      });
      assert.equal(registered.has("ZenTabArchiveUrlbarProvider"), true);
      assert.equal(MockUrlbarShared.RESULT_SOURCE.ARCHIVED, ARCHIVE_RESULT_SOURCE);
      assert.ok(sweepTimer.callback);

      // quit-application-granted unregisters provider and restores UrlbarShared + UrlbarTokenizer
      TabArchive.observe(null, "quit-application-granted", "");
      assert.equal(unregistered, 2);
      assert.equal(MockUrlbarShared.RESULT_SOURCE.ARCHIVED, undefined);
      assert.equal(MockUrlbarShared.LOCAL_SEARCH_MODES.length, 1);
    } finally {
      globalThis.ChromeUtils.importESModule = prevImport;
    }
  } finally {
    await h.cleanup();
  }
});

test("domain exclusions normalize pasted patterns and protect tabs and split views atomically", () => {
  const domains = parseDomainExclusionList(
    "localhost:3000, https://mail.google.com/mail/u/0/#inbox, *.figma.com\nLOCALHOST, ;"
  );
  assert.deepEqual(domains, ["localhost", "mail.google.com", "figma.com"]);

  assert.equal(isUrlExcludedByDomain("http://localhost:8080/app", domains), true);
  assert.equal(isUrlExcludedByDomain("https://mail.google.com/mail", domains), true);
  assert.equal(isUrlExcludedByDomain("https://docs.google.com/document", domains), false);
  assert.equal(isUrlExcludedByDomain("https://www.figma.com/file/123", domains), true);
  assert.equal(isUrlExcludedByDomain("https://figma.com/", domains), true);
  assert.equal(isUrlExcludedByDomain("https://notfigma.com/", domains), false);
  assert.equal(isUrlExcludedByDomain("about:config", domains), false);

  const now = 1_700_000_000_000;
  const old = now - 24 * MS.h;
  const excludedTab = makeTabDesc({
    id: "ex",
    url: "https://mail.google.com/mail",
    lastAccessed: old,
  });
  const normalTab = makeTabDesc({
    id: "ok",
    url: "https://example.com/article",
    lastAccessed: old,
  });
  const splitExcluded = makeTabDesc({
    id: "sp-ex",
    url: "https://www.figma.com/design/abc",
    splitGroupId: "sg-1",
    lastAccessed: old,
  });
  const splitPeer = makeTabDesc({
    id: "sp-ok",
    url: "https://example.com/spec",
    splitGroupId: "sg-1",
    lastAccessed: old,
  });

  const candidates = selectAutoArchiveCandidates(
    [excludedTab, normalTab, splitExcluded, splitPeer],
    { now, thresholdMs: 12 * MS.h, excludedDomains: domains }
  );
  assert.deepEqual(
    candidates.map(d => d.id),
    ["ok"]
  );
  assert.equal(
    computeAutoArchiveRemainingMs(excludedTab, [excludedTab], {
      now,
      thresholdMs: 12 * MS.h,
      excludedDomains: domains,
    }),
    null
  );
  assert.equal(
    computeAutoArchiveRemainingMs(splitPeer, [splitExcluded, splitPeer], {
      now,
      thresholdMs: 12 * MS.h,
      excludedDomains: domains,
    }),
    null
  );
});

test("deduplication, split-view metadata validation/grouping, and TabArchive store integration", async () => {
  const now = Date.now();
  // Split-view entry schema validation
  assert.equal(
    validEntry(makeEntry("sp-1", { splitGroupId: "sg-a", splitGridType: "vsep", splitIndex: 0 })),
    true
  );
  assert.equal(validEntry(makeEntry("sp-bad-grid", { splitGridType: "diagonal" })), false);
  assert.equal(validEntry(makeEntry("sp-bad-idx", { splitIndex: -1 })), false);
  assert.equal(validEntry(makeEntry("sp-bad-id", { splitGroupId: "" })), false);

  // Deduplication keeps same URL across different Spaces and preserves same-URL split view peers
  const existing = [
    makeEntry("old-ws1", { workspaceId: "ws-1", url: "https://example.com/a", archivedAt: now - 5000 }),
    makeEntry("old-ws2", { workspaceId: "ws-2", url: "https://example.com/a", archivedAt: now - 4000 }),
    makeEntry("other", { workspaceId: "ws-1", url: "https://example.com/b", archivedAt: now - 3000 }),
  ];
  const incoming = [
    makeEntry("new-ws1", { workspaceId: "ws-1", url: "https://example.com/a", archivedAt: now }),
    makeEntry("split-a", {
      workspaceId: "ws-1",
      url: "https://same.example/",
      splitGroupId: "sg-same",
      splitGridType: "hsep",
      splitIndex: 0,
      archivedAt: now,
    }),
    makeEntry("split-b", {
      workspaceId: "ws-1",
      url: "https://same.example/",
      splitGroupId: "sg-same",
      splitGridType: "hsep",
      splitIndex: 1,
      archivedAt: now,
    }),
  ];
  const deduped = dedupeArchiveEntries(incoming, existing);
  assert.deepEqual(
    deduped.entries.map(e => e.id),
    ["new-ws1", "split-a", "split-b", "old-ws2", "other"]
  );
  assert.deepEqual(
    deduped.replaced.map(e => e.id),
    ["old-ws1"]
  );

  // Split group peer lookup and restore grouping order
  const peers = getSplitGroupPeers(deduped.entries, incoming[2]);
  assert.deepEqual(
    peers.map(e => e.id),
    ["split-a", "split-b"]
  );
  assert.deepEqual(
    getSplitGroupPeers([incoming[1]], incoming[1]).map(e => e.id),
    ["split-a"]
  );

  // Reopen Last Archived Tab: strictly active Space, returns split batch if latest is a split
  assert.deepEqual(
    getLastArchivedBatch(
      [
        makeEntry("ws1-older", { workspaceId: "ws-1", archivedAt: now - 5000 }),
        makeEntry("ws1-split-2", {
          workspaceId: "ws-1",
          splitGroupId: "sg-latest",
          splitIndex: 1,
          archivedAt: now - 1000,
        }),
        makeEntry("ws1-split-1", {
          workspaceId: "ws-1",
          splitGroupId: "sg-latest",
          splitIndex: 0,
          archivedAt: now - 1000,
        }),
        makeEntry("ws2-newer", { workspaceId: "ws-2", archivedAt: now }),
      ],
      "ws-1"
    ).map(e => e.id),
    ["ws1-split-1", "ws1-split-2"]
  );
  assert.deepEqual(
    getLastArchivedBatch([makeEntry("ws2-only", { workspaceId: "ws-2", archivedAt: now })], "ws-1"),
    []
  );
  const grouped = groupRestoredSplitTabs([
    { entry: incoming[2], tab: "tab-b" },
    { entry: incoming[0], tab: "tab-solo" },
    { entry: incoming[1], tab: "tab-a" },
  ]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].gridType, "hsep");
  assert.deepEqual(
    grouped[0].items.map(i => i.tab),
    ["tab-a", "tab-b"]
  );

  // Store integration: deduplicate pref + excludedDomains passed to sweep + restoreSplitViews option
  const h = await createStoreHarness({
    "zen.tab-archive.deduplicate": true,
    "zen.tab-archive.excluded-domains": "localhost, mail.google.com",
  });
  try {
    const { TabArchive } = h;
    await TabArchive.add([
      makeEntry("v1", { workspaceId: "ws-1", url: "https://docs.zen-browser.app/", archivedAt: now - 2000 }),
    ]);
    await TabArchive.add([
      makeEntry("v2", { workspaceId: "ws-1", url: "https://docs.zen-browser.app/", archivedAt: now }),
    ]);
    assert.deepEqual(
      TabArchive.entries.map(e => e.id),
      ["v2"]
    );

    // When deduplicate is false, both copies remain
    h.prefs.set("zen.tab-archive.deduplicate", false);
    await TabArchive.add([
      makeEntry("v3", { workspaceId: "ws-1", url: "https://docs.zen-browser.app/", archivedAt: now + 1000 }),
    ]);
    assert.deepEqual(
      TabArchive.entries.map(e => e.id),
      ["v3", "v2"]
    );

    let receivedDomains = null;
    let receivedUrls = null;
    let receivedRestoreOpts = null;
    const win = { closed: false };
    TabArchive.registerWindow(win, {
      async scanAndArchive(opts) {
        receivedDomains = opts.excludedDomains;
        receivedUrls = opts.excludedUrls;
        return [];
      },
      async restoreEntries(entries, opts) {
        receivedRestoreOpts = opts;
        return entries;
      },
    });
    await TabArchive.runAutoArchiveSweep({ force: true });
    assert.deepEqual(receivedDomains, ["localhost", "mail.google.com"]);
    assert.deepEqual(receivedUrls, []);

    await TabArchive.restore(["v3"], { window: win, restoreSplitViews: false });
    assert.equal(receivedRestoreOpts.restoreSplitViews, false);
    await TabArchive.restore(["v2"], { window: win });
    assert.equal(receivedRestoreOpts.restoreSplitViews, true);
  } finally {
    await h.cleanup();
  }
});

test("URL and per-tab exclusions handle wildcards, hashes, internal commas, split views, and store toggles", async () => {
  // Domain extraction strips www. only on multi-label hosts
  assert.equal(extractDomainForExclusion("https://www.figma.com/file/123"), "figma.com");
  assert.equal(extractDomainForExclusion("https://mail.google.com/mail/u/0/"), "mail.google.com");
  assert.equal(extractDomainForExclusion("https://www.com/"), "www.com");
  assert.equal(extractDomainForExclusion("about:config"), null);

  // URL normalization & parsing preserve internal commas (e.g. Google Maps) and wildcards
  assert.equal(
    normalizeExclusionUrl("github.com/adam-adrian/zen-tab-archive"),
    "https://github.com/adam-adrian/zen-tab-archive"
  );
  assert.equal(
    extractUrlForExclusion("https://example.com/docs/intro#section-2"),
    "https://example.com/docs/intro"
  );
  assert.equal(normalizeExclusionUrl("not-a-domain"), null);
  assert.equal(normalizeExclusionUrl("about:config"), null);

  const parsedUrls = parseUrlExclusionList(
    "https://www.google.com/maps/@-6.2,106.8,15z, https://docs.google.com/spreadsheets/*\n" +
      "https://example.com/page,https://example.com/exact#tab2, https://example.com/page\n" +
      "docs.google.com/spreadsheets/*,github.com/org/repo,localhost:3000/app\n" +
      "https://example.com/search?tags=foo,bar,baz\n" +
      "https://example.com/files/a.pdf,b.pdf https://example.com/api?files=report.csv,summary.txt"
  );
  assert.deepEqual(parsedUrls, [
    "https://www.google.com/maps/@-6.2,106.8,15z",
    "https://docs.google.com/spreadsheets/*",
    "https://example.com/page",
    "https://example.com/exact#tab2",
    "https://github.com/org/repo",
    "https://localhost:3000/app",
    "https://example.com/search?tags=foo,bar,baz",
    "https://example.com/files/a.pdf,b.pdf",
    "https://example.com/api?files=report.csv,summary.txt",
  ]);

  assert.equal(
    isUrlExcludedByUrlList("https://www.google.com/maps/@-6.2,106.8,15z", parsedUrls),
    true
  );
  assert.equal(
    isUrlExcludedByUrlList("https://docs.google.com/spreadsheets/d/abc/edit#gid=0", parsedUrls),
    true
  );
  assert.equal(isUrlExcludedByUrlList("https://example.com/page#heading", parsedUrls), true);
  assert.equal(isUrlExcludedByUrlList("https://example.com/page?x=1", parsedUrls), false);
  assert.equal(isUrlExcludedByUrlList("https://example.com/exact#tab2", parsedUrls), true);
  assert.equal(isUrlExcludedByUrlList("https://example.com/exact#tab1", parsedUrls), false);

  // updateExclusionList toggle/add/remove
  const added = updateExclusionList("", "https://example.com/a", {
    parse: parseUrlExclusionList,
    action: "toggle",
  });
  assert.equal(added.present, true);
  assert.equal(added.changed, true);
  assert.equal(added.serialized, "https://example.com/a");
  const removed = updateExclusionList(added.serialized, "https://example.com/a", {
    parse: parseUrlExclusionList,
    action: "toggle",
  });
  assert.equal(removed.present, false);
  assert.equal(removed.changed, true);
  assert.equal(removed.serialized, "");

  // Eligibility & split-view atomicity for per-tab exclusion and URL exclusion
  const now = 1_700_000_000_000;
  const old = now - 24 * MS.h;
  const tabExcluded = makeTabDesc({ id: "tab-ex", excluded: true, lastAccessed: old });
  const urlExcluded = makeTabDesc({
    id: "url-ex",
    url: "https://docs.google.com/spreadsheets/d/999/edit",
    lastAccessed: old,
  });
  const normal = makeTabDesc({ id: "ok", url: "https://example.com/other", lastAccessed: old });
  const splitProtected = makeTabDesc({
    id: "sp-prot",
    splitGroupId: "sg-prot",
    excluded: true,
    lastAccessed: old,
  });
  const splitPeer = makeTabDesc({
    id: "sp-peer",
    splitGroupId: "sg-prot",
    url: "https://example.com/other-2",
    lastAccessed: old,
  });

  const candidates = selectAutoArchiveCandidates(
    [tabExcluded, urlExcluded, normal, splitProtected, splitPeer],
    { now, thresholdMs: 12 * MS.h, excludedUrls: parsedUrls }
  );
  assert.deepEqual(
    candidates.map(d => d.id),
    ["ok"]
  );
  assert.equal(
    computeAutoArchiveRemainingMs(splitPeer, [splitProtected, splitPeer], {
      now,
      thresholdMs: 12 * MS.h,
      excludedUrls: parsedUrls,
    }),
    null
  );

  // Store integration: state helpers, toggles, and sweep forwarding
  const h = await createStoreHarness({
    "zen.tab-archive.excluded-domains": "google.com",
    "zen.tab-archive.excluded-urls": "https://docs.google.com/spreadsheets/*",
  });
  try {
    const { TabArchive } = h;
    // Parent domain match vs exact domain match
    assert.deepEqual(TabArchive.getDomainExclusionState("https://mail.google.com/mail"), {
      domain: "mail.google.com",
      exact: false,
      matched: true,
    });
    assert.deepEqual(TabArchive.getDomainExclusionState("https://www.google.com/search"), {
      domain: "google.com",
      exact: true,
      matched: true,
    });
    // Wildcard URL match vs exact URL match
    assert.deepEqual(
      TabArchive.getUrlExclusionState("https://docs.google.com/spreadsheets/d/1/edit"),
      {
        url: "https://docs.google.com/spreadsheets/d/1/edit",
        exact: false,
        matched: true,
      }
    );

    const toggledUrl = TabArchive.toggleExcludedUrl("https://example.com/keep#anchor");
    assert.deepEqual(toggledUrl, {
      url: "https://example.com/keep",
      excluded: true,
      changed: true,
    });
    assert.deepEqual(TabArchive.getUrlExclusionState("https://example.com/keep#other"), {
      url: "https://example.com/keep",
      exact: true,
      matched: true,
    });

    const toggledDomain = TabArchive.toggleExcludedDomain("https://www.figma.com/design/1");
    assert.deepEqual(toggledDomain, { domain: "figma.com", excluded: true, changed: true });
    assert.deepEqual(TabArchive.getExcludedDomains(), ["google.com", "figma.com"]);

    let sweptUrls = null;
    const win = { closed: false };
    TabArchive.registerWindow(win, {
      async scanAndArchive(opts) {
        sweptUrls = opts.excludedUrls;
        return [];
      },
    });
    await TabArchive.runAutoArchiveSweep({ force: true });
    assert.deepEqual(sweptUrls, [
      "https://docs.google.com/spreadsheets/*",
      "https://example.com/keep",
    ]);

    // Toggle off removes cleanly
    assert.equal(TabArchive.toggleExcludedUrl("https://example.com/keep").excluded, false);
    assert.equal(TabArchive.toggleExcludedDomain("https://www.figma.com/").excluded, false);
  } finally {
    await h.cleanup();
  }
});

test("snooze deadlines, pending bucket grouping, and ask-before-archive store orchestration", async () => {
  const now = 1_700_000_000_000;
  const old = now - 20 * MS.h;

  // Snooze postpones eligibility and extends countdown, including atomically for split views
  const snoozed = makeTabDesc({
    id: "snz",
    workspaceId: "ws-1",
    lastAccessed: old,
    snoozedUntil: now + 2 * MS.h,
  });
  const expiredSnooze = makeTabDesc({
    id: "snz-done",
    workspaceId: "ws-1",
    lastAccessed: old,
    snoozedUntil: now - 1000,
  });
  const splitSnoozed = makeTabDesc({
    id: "sp-snz",
    workspaceId: "ws-1",
    splitGroupId: "sg-snz",
    lastAccessed: old,
    snoozedUntil: now + 3 * MS.h,
  });
  const splitPeer = makeTabDesc({
    id: "sp-peer",
    workspaceId: "ws-1",
    splitGroupId: "sg-snz",
    lastAccessed: old,
  });

  const picked = selectAutoArchiveCandidates([snoozed, expiredSnooze, splitSnoozed, splitPeer], {
    now,
    thresholdMs: 12 * MS.h,
  });
  assert.deepEqual(
    picked.map(d => d.id),
    ["snz-done"]
  );
  assert.equal(
    computeAutoArchiveRemainingMs(snoozed, [snoozed], { now, thresholdMs: 12 * MS.h }),
    2 * MS.h
  );
  assert.equal(
    computeAutoArchiveRemainingMs(splitPeer, [splitSnoozed, splitPeer], {
      now,
      thresholdMs: 12 * MS.h,
    }),
    3 * MS.h
  );

  // Pending grouping merges split views atomically and sorts oldest-activity first
  const grouped = groupPendingDescriptors([
    makeTabDesc({
      id: "newer",
      workspaceId: "ws-1",
      title: "Alpha Docs",
      url: "https://zeta.example/docs",
      lastAccessed: now - 13 * MS.h,
    }),
    makeTabDesc({
      id: "sp-a",
      workspaceId: "ws-2",
      title: "Mid Split",
      url: "https://beta.example/a",
      splitGroupId: "sg-1",
      lastAccessed: now - 24 * MS.h,
    }),
    makeTabDesc({
      id: "sp-b",
      workspaceId: "ws-2",
      title: "Mid Split B",
      url: "https://beta.example/b",
      splitGroupId: "sg-1",
      lastAccessed: now - 18 * MS.h,
    }),
    makeTabDesc({
      id: "oldest",
      workspaceId: "ws-1",
      title: "Zulu Notes",
      url: "https://alpha.example/notes",
      lastAccessed: now - 30 * MS.h,
    }),
  ]);
  assert.deepEqual(
    grouped.map(g => ({ type: g.type, ids: g.descriptors.map(d => d.id), ws: g.workspaceId })),
    [
      { type: "tab", ids: ["oldest"], ws: "ws-1" },
      { type: "split", ids: ["sp-a", "sp-b"], ws: "ws-2" },
      { type: "tab", ids: ["newer"], ws: "ws-1" },
    ]
  );

  // Pending sorting modes (default newest, oldest, domain, title)
  assert.deepEqual(
    sortPendingItems(grouped).map(g => g.descriptors[0].id),
    ["newer", "sp-a", "oldest"]
  );
  assert.deepEqual(
    sortPendingItems(grouped, "oldest").map(g => g.descriptors[0].id),
    ["oldest", "sp-a", "newer"]
  );
  assert.deepEqual(
    sortPendingItems(grouped, "domain").map(g => g.descriptors[0].id),
    ["oldest", "sp-a", "newer"]
  );
  assert.deepEqual(
    sortPendingItems(grouped, "title").map(g => g.descriptors[0].id),
    ["newer", "sp-a", "oldest"]
  );

  // Per-Space grouping puts active Space first, then follows Zen workspace order
  const bySpace = groupPendingBySpace(grouped, ["ws-1", "ws-2"], "ws-2");
  assert.deepEqual(
    bySpace.map(s => ({ ws: s.workspaceId, tabCount: s.tabCount, items: s.items.length })),
    [
      { ws: "ws-2", tabCount: 2, items: 1 },
      { ws: "ws-1", tabCount: 2, items: 2 },
    ]
  );

  const counts = countPendingByWorkspace([
    makeTabDesc({ workspaceId: "ws-1" }),
    makeTabDesc({ workspaceId: "ws-2" }),
    makeTabDesc({ workspaceId: "ws-2" }),
  ]);
  assert.equal(counts.get("ws-1"), 1);
  assert.equal(counts.get("ws-2"), 2);

  // Store integration: ask-before-archive passed on auto sweep, bypassed on forced manual sweep
  const h = await createStoreHarness({
    "zen.tab-archive.ask-before-archive": true,
  });
  try {
    const { TabArchive } = h;
    assert.equal(TabArchive.shouldAskBeforeArchive(), true);

    const sweepCalls = [];
    let refreshCount = 0;
    const win = { closed: false };
    TabArchive.registerWindow(win, {
      async scanAndArchive(opts) {
        sweepCalls.push({ askBeforeArchive: opts.askBeforeArchive, showToast: opts.showToast });
        return [];
      },
      refreshPendingBucket() {
        refreshCount++;
      },
    });
    TabArchive.startupDone();
    // Flush startup timer immediately via direct sweep calls
    await TabArchive.runAutoArchiveSweep({ force: false });
    await TabArchive.runAutoArchiveSweep({ force: true });
    assert.deepEqual(sweepCalls, [
      { askBeforeArchive: true, showToast: true },
      { askBeforeArchive: false, showToast: true },
    ]);

    // Pref & workspace setting changes trigger pending bucket refreshes
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.ask-before-archive");
    TabArchive.observe(null, "nsPref:changed", "zen.tab-archive.excluded-urls");
    await TabArchive.setWorkspaceSetting("ws-1", { mode: "disabled" });
    assert.equal(refreshCount, 3);
  } finally {
    await h.cleanup();
  }
});
