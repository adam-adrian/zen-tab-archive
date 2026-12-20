# Zen Tab Archive

Arc-style auto-archiving for inactive tabs in [Zen Browser](https://zen-browser.app/), with a native **Archived** section in Zen Library.

Built for [Sine](https://github.com/CosmoCreeper/Sine) (and compatible with `fx-autoconfig`).

## Features

- **Automatic archiving**: Inactive unpinned tabs are automatically archived after a configurable duration (default **12 hours**, matching Arc).
- **Safe exclusions & domain allowlist**: Never auto-archives the active tab, pinned tabs, Essentials, tabs inside Zen Folders, live folder items, Glance tabs, private windows, blank/newtab pages, (by default) tabs playing audio / Picture-in-Picture, or any domain listed in `zen.tab-archive.excluded-domains` (e.g. `localhost, mail.google.com, figma.com`).
- **Arc-style split view handling & intact restore**: A split view is treated as one unit—none of its tabs are auto-archived while any tab in the split is active, pinned, audible, on an excluded domain, or recently accessed. Once eligible, all tabs in the split are archived together with their split layout metadata so they can be restored back into an intact split view (via **Restore Split View** in Library, Undo toast, or bulk restore).
- **Full SessionStore state & deduplication**: Saves full tab state (including back/forward history, container, and Space) in `<profile>/zen-tab-archive.json` so restored tabs come back intact across restarts, optionally replacing older archived copies of the same URL in the same Space (`zen.tab-archive.deduplicate`).
- **Per-workspace policies**: Right-click any Space → **Tab Archive** to use the global default, disable auto-archiving for that Space, pick a custom inactivity duration (presets or custom prompt), sweep inactive tabs, archive all unpinned tabs, or open Zen Library pre-filtered to that Space.
- **Native Zen Library tab**: Adds an **Archived** section to Zen Library with search, Space & Source (auto/manual) filters, date grouping, middle-click/Ctrl-click background restore, rich row actions (including **Restore to Space**), and bulk **Restore / Clear** matching tabs.
- **URL bar suggestions & native `@archived` Search Mode (Space-scoped)**: Archived tabs from the active Space appear automatically in the URL bar while typing (2+ characters, up to 3 results). Type `@` (or `@ar` / `@archived`) to enter native Zen Search Mode with the **Archived** pill to browse and filter up to 15 archived tabs in the current Space (or use the `arc ` prefix for up to 8) and restore them with full SessionStore state.
- **Manual archiving & countdown**: Right-click any tab (or multi-selection) and choose **Archive Tab** (showing remaining auto-archive time in a right-aligned badge when eligible), or press `Alt+Shift+A` (customizable in `about:keyboard`). Both manual and auto-archiving offer an Undo toast.
- **Configurable in Sine Settings**:
  - Enable/disable auto-archive
  - Inactivity threshold (`1h` to `30d`, or custom duration like `30m` / `2d`)
  - Remove entry on restore (auto-clear on/off)
  - Retention auto-prune period (`7d` to `365d`, `never`, or custom)
  - Skip audible/PiP tabs, switch to restored tab, auto-archive toast toggle

## Installation

### With Sine

1. In Sine settings, enable **Enable installing JS from unofficial sources**.
2. Install this repository from Sine (via GitHub repository URL) and restart Zen.
3. Configure options directly in **Settings > Sine > Zen Tab Archive** (all preferences also live under `zen.tab-archive.*` in `about:config`).

### Local Development / Testing in Sine

Copy or symlink this folder into `<your-zen-profile>/chrome/sine-mods/zen-tab-archive`, register the mod entry from `theme.json` in `chrome/sine-mods/mods.json`, and restart Zen.

In Browser Console, `window.gZenTabArchive` exposes helpers including `gZenTabArchive.sweepNow()` and `gZenTabArchive.store`.

## Preferences (`about:config`)

| Preference | Default | Description |
| --- | --- | --- |
| `zen.tab-archive.enabled` | `true` | Enable background auto-archiving |
| `zen.tab-archive.archive-after` | `12h` | Preset inactivity threshold (`1h`, `3h`, `6h`, `12h`, `24h`, `3d`, `7d`, `14d`, `30d`, `custom`) |
| `zen.tab-archive.custom-archive-after` | `12h` | Custom duration when `archive-after` is `custom` (e.g. `30m`, `2d`) |
| `zen.tab-archive.remove-on-restore` | `true` | Remove archived entry automatically when restored |
| `zen.tab-archive.deduplicate` | `true` | Replace older archived entry when archiving the same URL in the same Space |
| `zen.tab-archive.retention` | `30d` | Auto-prune entries older than this (`7d`, `14d`, `30d`, `90d`, `180d`, `365d`, `never`, `custom`) |
| `zen.tab-archive.custom-retention` | `30d` | Custom retention period when `retention` is `custom` |
| `zen.tab-archive.skip-audible` | `true` | Skip tabs playing audio or Picture-in-Picture during auto-archive |
| `zen.tab-archive.excluded-domains` | `""` | Comma-separated domains that are never auto-archived (e.g. `localhost, mail.google.com, figma.com`) |
| `zen.tab-archive.select-on-restore` | `true` | Switch focus to the tab when restored from Library |
| `zen.tab-archive.urlbar-suggestions` | `true` | Suggest archived tabs from the current Space in the URL bar |
| `zen.tab-archive.show-auto-toast` | `true` | Show a toast with Undo when tabs are auto-archived |

## Development

```bash
npm test # Run unit tests (Node built-in test runner)
```

## License

MIT — see [LICENSE](LICENSE).
