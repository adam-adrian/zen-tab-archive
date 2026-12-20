import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  DEFAULT_ARCHIVE_AFTER_MS,
  DEFAULT_RETENTION_MS,
  MIN_ARCHIVE_AFTER_MS,
  MS,
  byArchivedAtDesc,
  isBlankOrInternalUrl,
  isTabEligibleForAutoArchive,
  parseDuration,
  pruneEntries,
  resolveDurationMs,
  selectAutoArchiveCandidates,
  validEntry,
} from "../src/resources/zen-tab-archive/ArchiveLogic.mjs";

// --- Pure logic tests --------------------------------------------------------

test("parseDuration handles presets, decimals, never, and invalid inputs", () => {
  assert.equal(parseDuration("30m"), 30 * MS.m);
  assert.equal(parseDuration("12h"), 12 * MS.h);
  assert.equal(parseDuration("1.5h"), 90 * MS.m);
  assert.equal(parseDuration("7d"), 7 * MS.d);
  assert.equal(parseDuration("2w"), 2 * MS.w);
  assert.equal(parseDuration(" 45D "), 45 * MS.d);
  assert.equal(parseDuration("never"), null);
  assert.equal(parseDuration("off"), null);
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

test("validEntry and byArchivedAtDesc validate and order entries", () => {
  const valid = {
    id: "abc-1",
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
  const newer = { ...valid, id: "abc-2", archivedAt: 3000 };
  const sorted = [older, valid, newer].sort(byArchivedAtDesc);
  assert.deepEqual(
    sorted.map(e => e.id),
    ["abc-2", "abc-1", "abc-0"]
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

test("isTabEligibleForAutoArchive enforces all Arc-style exclusions", () => {
  const now = 1_700_000_000_000;
  const opts = { now, thresholdMs: 12 * MS.h, skipAudible: true };

  assert.equal(isTabEligibleForAutoArchive(makeTabDesc(), opts), true);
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
  assert.equal(
    isTabEligibleForAutoArchive(makeTabDesc({ lastAccessed: now - 11 * MS.h }), opts),
    false
  );

  // Audio / PiP respects skipAudible preference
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

test("selectAutoArchiveCandidates handles Arc-style split views atomically", () => {
  const now = 1_700_000_000_000;
  const opts = { now, thresholdMs: 12 * MS.h, skipAudible: true };

  const descriptors = [
    // Standalone idle tab -> archive
    makeTabDesc({ id: "solo-idle", lastAccessed: now - 15 * MS.h }),
    // Standalone active tab -> skip
    makeTabDesc({ id: "solo-recent", lastAccessed: now - 2 * MS.h }),
    // Split group 1: one tab is idle, the other was recently accessed -> skip BOTH
    makeTabDesc({ id: "split1-a", splitGroupId: "g1", lastAccessed: now - 20 * MS.h }),
    makeTabDesc({ id: "split1-b", splitGroupId: "g1", lastAccessed: now - 1 * MS.h }),
    // Split group 2: one tab is playing audio -> skip BOTH
    makeTabDesc({ id: "split2-a", splitGroupId: "g2", lastAccessed: now - 20 * MS.h }),
    makeTabDesc({
      id: "split2-b",
      splitGroupId: "g2",
      lastAccessed: now - 20 * MS.h,
      soundPlaying: true,
    }),
    // Split group 3: ALL tabs are idle & eligible -> archive BOTH
    makeTabDesc({ id: "split3-a", splitGroupId: "g3", lastAccessed: now - 14 * MS.h }),
    makeTabDesc({ id: "split3-b", splitGroupId: "g3", lastAccessed: now - 13 * MS.h }),
  ];

  const picked = selectAutoArchiveCandidates(descriptors, opts);
  assert.deepEqual(
    picked.map(d => d.id),
    ["solo-idle", "split3-a", "split3-b"]
  );
});

// --- TabArchiveStore (.sys.mjs) integration tests with mocked Mozilla APIs ---

test("TabArchive.sys.mjs persists, prunes, respects remove-on-restore, and sweeps without deadlock", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "zen-tab-archive-test-"));
  const prefs = new Map([
    ["zen.tab-archive.enabled", true],
    ["zen.tab-archive.archive-after", "12h"],
    ["zen.tab-archive.retention", "30d"],
    ["zen.tab-archive.remove-on-restore", true],
    ["zen.tab-archive.skip-audible", true],
    ["zen.tab-archive.select-on-restore", true],
    ["zen.tab-archive.show-auto-toast", true],
  ]);
  const notifications = [];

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
      const target = tmpPath || filePath;
      await fs.writeFile(target, JSON.stringify(data), "utf8");
      if (tmpPath) {
        await fs.rename(tmpPath, filePath);
      }
    },
  };
  globalThis.ChromeUtils = {
    defineESModuleGetters(obj) {
      obj.BrowserWindowTracker = { getTopWindow: () => null };
      obj.PrivateBrowsingUtils = { isWindowPrivate: () => false };
    },
  };
  globalThis.Ci = {
    nsITimer: { TYPE_ONE_SHOT: 0, TYPE_REPEATING_SLACK: 1 },
  };
  globalThis.Cc = {
    "@mozilla.org/timer;1": {
      createInstance() {
        return {
          initWithCallback() {},
          cancel() {},
        };
      },
    },
  };
  globalThis.L10nRegistry = {
    getInstance: () => ({
      hasSource: () => true,
      registerSources() {},
    }),
  };
  globalThis.L10nFileSource = class {};
  globalThis.Services = {
    obs: {
      addObserver() {},
      removeObserver() {},
      notifyObservers(_subj, topic) {
        notifications.push(topic);
      },
    },
    prefs: {
      addObserver() {},
      removeObserver() {},
      getBoolPref: (k, fb) => (prefs.has(k) ? Boolean(prefs.get(k)) : fb),
      getStringPref: (k, fb) => (prefs.has(k) ? String(prefs.get(k)) : fb),
    },
  };

  try {
    const { TabArchive } = await import(
      `../src/resources/zen-tab-archive/TabArchive.sys.mjs?test=${Date.now()}`
    );

    await TabArchive.load();
    assert.equal(TabArchive.entries.length, 0);

    const now = Date.now();
    const entry1 = {
      id: "e1",
      url: "https://example.com/1",
      title: "One",
      archivedAt: now - 2 * MS.h,
      reason: "auto",
      state: { entries: [{ url: "https://example.com/1" }], index: 1 },
    };
    const entry2 = {
      id: "e2",
      url: "https://example.com/2",
      title: "Two",
      archivedAt: now - 1 * MS.h,
      reason: "manual",
      state: { entries: [{ url: "https://example.com/2" }], index: 1 },
    };
    const expired = {
      id: "e-old",
      url: "https://example.com/old",
      title: "Old",
      archivedAt: now - 40 * MS.d,
      reason: "auto",
      state: { entries: [{ url: "https://example.com/old" }], index: 1 },
    };

    // Adding automatically prunes expired entries under 30d retention
    await TabArchive.add([entry1, entry2, expired]);
    assert.deepEqual(
      TabArchive.entries.map(e => e.id),
      ["e2", "e1"]
    );

    // File was written to disk
    const saved = JSON.parse(await fs.readFile(path.join(tmpDir, "zen-tab-archive.json"), "utf8"));
    assert.equal(saved.version, 1);
    assert.equal(saved.entries.length, 2);

    const restoredLog = [];
    const fakeWin = { closed: false };
    TabArchive.registerWindow(fakeWin, {
      async scanAndArchive() {
        const swept = {
          id: "e-swept",
          url: "https://example.com/swept",
          title: "Swept",
          archivedAt: Date.now(),
          reason: "auto",
          state: { entries: [{ url: "https://example.com/swept" }], index: 1 },
        };
        // Verify calling TabArchive.add inside scanAndArchive does NOT deadlock!
        await TabArchive.add([swept]);
        return [swept];
      },
      async restoreEntries(entries, opts) {
        restoredLog.push({ ids: entries.map(e => e.id), opts });
      },
    });
    TabArchive.startupDone();

    // Auto-archive sweep succeeds cleanly without deadlocking the queue
    const sweptCount = await TabArchive.runAutoArchiveSweep();
    assert.equal(sweptCount, 1);
    assert.equal(TabArchive.get("e-swept")?.url, "https://example.com/swept");

    // Restore with remove-on-restore = true removes the entry
    await TabArchive.restore(["e1"], { window: fakeWin });
    assert.equal(TabArchive.get("e1"), null);
    assert.equal(restoredLog.at(-1).ids[0], "e1");

    // Restore with remove-on-restore = false keeps the entry in archive
    prefs.set("zen.tab-archive.remove-on-restore", false);
    await TabArchive.restore(["e2"], { window: fakeWin });
    assert.ok(TabArchive.get("e2"));

    // Clear returns previous entries (for Undo)
    const cleared = await TabArchive.clear();
    assert.equal(cleared.length, 2);
    assert.equal(TabArchive.entries.length, 0);
    assert.ok(notifications.includes("zen-tab-archive-changed"));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
