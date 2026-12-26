<div align="center">

![Zen Tab Archive](assets/icon.svg)

# Zen Tab Archive

Arc-style auto-archiving for inactive unpinned tabs in [Zen Browser](https://zen-browser.app/).

<a href="https://zen-browser.app/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/heyitszenithyt/zen-browser-badges/fb14dcd72694b7176d141c774629df76af87514e/light/zen-badge-light.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/heyitszenithyt/zen-browser-badges/0f5b49cb097c80a21607c90b97cbca2752182c5b/dark/zen-badge-dark.png" />
    <img alt="Made for Zen Browser" src="https://raw.githubusercontent.com/heyitszenithyt/zen-browser-badges/0f5b49cb097c80a21607c90b97cbca2752182c5b/dark/zen-badge-dark.png" width="150" />
  </picture>
</a>

<p>
  <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Install%20With-Sine-f76f53?style=flat-square&labelColor=18181b" alt="Install With Sine" /></a>
  <a href="https://github.com/adam-adrian/zen-tab-archive/blob/main/LICENSE"><img src="https://img.shields.io/github/license/adam-adrian/zen-tab-archive?style=flat-square&color=f4f4f5&labelColor=18181b" alt="MIT License" /></a>
</p>

<p>
  <a href="#install">Install</a> ·
  <a href="#overview">Overview</a> ·
  <a href="#shortcuts-and-lookup">Shortcuts</a> ·
  <a href="#settings">Settings</a> ·
  <a href="#data-and-uninstall">Data</a>
</p>

</div>

---

Unpinned tabs you haven't touched in 12 hours move to Zen Library with their history, container, Space, and split layout intact. Turn on Ask before archiving if you prefer to approve them first.

> [!WARNING]
> **Coded by AI.** All of the code in this repo is written by AI. So far I only manually review the design, behavior, UI, and UX.
>
> If you want to be careful with your tabs, keep a backup of your profile. You're welcome to read the source yourself, open an issue if something breaks, or send a PR if you spot a better fix.

## Install

1. Install [Sine](https://github.com/CosmoCreeper/Sine).
2. Open Settings > Sine Mods and turn on "Enable installing JS from unofficial sources" (required by Sine for JS mods outside its official marketplace).
3. Paste this into the install textbox:
   ```text
   adam-adrian/zen-tab-archive
   ```
4. Restart Zen, then open Settings > Sine Mods > Zen Tab Archive to adjust options.

> Tip: Want to test it without tabs moving automatically? Turn on Ask before archiving in Settings > Sine Mods > Zen Tab Archive right after installing.

## Overview

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Auto-archiving</strong><br /><br />
      Unpinned tabs archive after 12 hours of wall-clock inactivity (sleep and restarts count). Presets run from <code>1h</code> to <code>30d</code>, or set a custom duration like <code>30m</code> or <code>2d</code>. Duplicate URLs in the same Space replace older copies by default, and entries are permanently deleted after 30 days unless changed.
    </td>
    <td width="50%" valign="top">
      <strong>Split views</strong><br /><br />
      Splits move as one unit. If any tab inside a split is active, pinned, playing audio, excluded, or recently used, the whole split stays open. Once every tab qualifies, they archive together and restore back into the same split layout.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Ask before archiving</strong><br /><br />
      Off by default. When enabled, due tabs wait behind a small count button on the pinned-tabs separator (hover shows text like <code>3 to archive</code>). A quiet-on-startup dot marks newly added tabs, and each new batch shows Review, Delay 1h, and Keep. With Ask mode off, you get an Undo popup after archiving instead.
    </td>
    <td width="50%" valign="top">
      <strong>Exclusions and Space rules</strong><br /><br />
      Skips active, pinned, Essentials, Zen Folders, live folder items, Glance, private windows, blank/new-tab pages, and audio/PiP tabs (by default). Right-click a tab, a Pending Review row, or a Library row to exclude URLs or domains; single-tab exclusions work from tabs and Pending Review. Right-click a Space > Tab Archive for per-Space rules.
    </td>
  </tr>
</table>

## Shortcuts and lookup

| Action | How |
| --- | --- |
| Archive now | Right-click tab(s) > Archive Tab, or `Alt+Shift+A` (`Option+Shift+A` on macOS) |
| Archive split view | Right-click a split tab > Archive Split View |
| Reopen last archived | Right-click a tab or tab bar > Reopen Last Archived Tab (or Split) |
| See remaining time | Right-click an eligible tab (countdown badge, or Pending in Ask mode) |
| Browse all archived | Open Zen Library > Archived |
| Search from URL bar | Current Space only, off in private windows. 2+ chars (3 results), `arc` + space (8), or `@` / `@ar` / `@archived` (15) |

<details>
<summary><strong>Pending Review actions and sorting</strong></summary>

Click the separator count button or Review to open Pending Review. Switch between This Space and All Spaces (collapsible Space headers with your active Space on top). Sort by Most recent (default), Longest inactive, Domain (A-Z), or Title (A-Z).

Use checkboxes and Shift+click to act on multiple tabs with Keep, Delay (`1h`, `3h`, `6h`, `1d`, or custom), or Archive. Each row also has Pin and a menu for Archive Now, Keep, Delay, and exclusions.

- Keep resets the timer for another full cycle (for example, 12 hours or that Space's custom duration).
- Delay pauses auto-archiving for a shorter or custom window.
- Pin pins the tab in Zen as usual.
- Exclude stops auto-archiving that tab, URL, or domain until you re-enable it.

</details>

<details>
<summary><strong>How exclusions and Zen Library work</strong></summary>

Exclusion rules:
- This Tab keeps just that tab or selection open across restarts while the tab remains open.
- This URL matches an exact URL, or a prefix ending in `*` (like `https://docs.google.com/spreadsheets/*`). Without `#`, it ignores `#section`.
- Domain matches exact and subdomains, so `figma.com` covers `app.figma.com`. Full `https://...` addresses are cleaned up automatically.

Zen Library > Archived includes search, Space and Source (auto-archived vs manual) filters, date groups, copy URL, Restore to Space, Restore Split View, URL/domain exclusions, and bulk Restore or Clear (Clear removes right away with a 5-second Undo popup). Middle-click or Ctrl/Cmd-click restores in the background.

Shortcuts can be edited in `about:keyboard` (undo and open-archive commands are unbound by default).

</details>

<details id="settings">
<summary><strong>Settings (Settings &gt; Sine Mods &gt; Zen Tab Archive)</strong></summary>

| Setting | Default | `about:config` |
| --- | --- | --- |
| Automatically archive inactive unpinned tabs | `true` | `zen.tab-archive.enabled` |
| Archive tabs inactive for | `12h` | `zen.tab-archive.archive-after` |
| Custom inactivity duration | `12h` | `zen.tab-archive.custom-archive-after` |
| Ask before archiving | `false` | `zen.tab-archive.ask-before-archive` |
| Show toast notifications for auto-archive | `true` | `zen.tab-archive.show-auto-toast` |
| Don't auto-archive tabs playing audio or Picture-in-Picture | `true` | `zen.tab-archive.skip-audible` |
| Never auto-archive domains | `""` | `zen.tab-archive.excluded-domains` |
| Never auto-archive URLs | `""` | `zen.tab-archive.excluded-urls` |
| Remove entry from Archive when restored | `true` | `zen.tab-archive.remove-on-restore` |
| Replace older archived entry when archiving the same URL in a Space | `true` | `zen.tab-archive.deduplicate` |
| Switch to tab when restored from Zen Library | `true` | `zen.tab-archive.select-on-restore` |
| Suggest archived tabs from the current Space in the URL bar | `true` | `zen.tab-archive.urlbar-suggestions` |
| Auto-prune archived entries older than | `30d` | `zen.tab-archive.retention` |
| Custom retention period | `30d` | `zen.tab-archive.custom-retention` |

Separate URL exclusions containing commas with spaces.

</details>

## Data and uninstall

Archived tabs live locally in `zen-tab-archive.json` inside your Zen profile folder (open it from `about:support`). Disabling or uninstalling the mod leaves that file untouched, so you can back it up, delete it, or reinstall later with everything intact. To pause without uninstalling, uncheck "Automatically archive inactive unpinned tabs" in Settings > Sine Mods > Zen Tab Archive.

<details>
<summary><strong>Development</strong></summary>

Also works with `fx-autoconfig`. For local Sine testing, copy or symlink this folder to `<your-zen-profile>/chrome/sine-mods/zen-tab-archive`, register the entry from `theme.json` in `chrome/sine-mods/mods.json`, and restart Zen.

Browser Console exposes `window.gZenTabArchive` (`sweepNow()`, `openPendingReview()`, `store`).

```bash
npm test
```

</details>

## License

MIT. See [LICENSE](LICENSE).
