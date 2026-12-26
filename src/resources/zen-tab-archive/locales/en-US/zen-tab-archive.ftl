# Zen Tab Archive (en-US)

zen-tab-archive-library-title = Archived
zen-tab-archive-library-search =
    .placeholder = Search archived tabs
zen-tab-archive-library-filter-title = Filter
zen-tab-archive-library-filter-space = Space
zen-tab-archive-library-filter-reason = Source
zen-tab-archive-library-filter-auto = Auto-archived
zen-tab-archive-library-filter-manual = Archived manually
zen-tab-archive-library-empty = No archived tabs yet
zen-tab-archive-library-no-results = No matching archived tabs
zen-tab-archive-library-sweep-now =
    .label = Archive inactive tabs now
zen-tab-archive-library-restore-all =
    .label = Restore all archived tabs
zen-tab-archive-library-restore-matching =
    .label = Restore matching tabs
zen-tab-archive-library-clear-all =
    .label = Clear all archived tabs
zen-tab-archive-library-clear-matching =
    .label = Clear matching tabs
zen-tab-archive-library-split-badge = Split ({ $count })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [one] Archive Tab
       *[other] Archive { $tabCount } Tabs
    }
zen-tab-archive-context-split =
    .label = Archive Split View ({ $tabCount } Tabs)
zen-tab-archive-context-exclude =
    .label = Exclude from Auto-Archive
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [one] This Tab
       *[other] These { $tabCount } Tabs
    }
zen-tab-archive-exclude-url =
    .label = This URL
zen-tab-archive-exclude-domain =
    .label = Domain ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Reopen Last Archived Tab
       *[other] Reopen Last Archived Split ({ $tabCount } Tabs)
    }
zen-tab-archive-context-badge-soon = Soon
zen-tab-archive-context-badge-pending = Pending

zen-tab-archive-workspace-menu =
    .label = Tab Archive
zen-tab-archive-workspace-default =
    .label = Use Global Default ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Use Global Default (Off)
zen-tab-archive-workspace-disabled =
    .label = Disable Auto-Archive
zen-tab-archive-workspace-custom =
    .label = Custom…
zen-tab-archive-workspace-custom-active =
    .label = Custom ({ $duration })…
zen-tab-archive-workspace-custom-title = Custom Auto-Archive Duration
zen-tab-archive-workspace-custom-prompt = Archive inactive tabs in this Space after (e.g. 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Archive Inactive Tabs in Space
zen-tab-archive-workspace-archive-all =
    .label = Archive All Unpinned Tabs in Space
zen-tab-archive-workspace-show =
    .label = Show Archived Tabs for Space

zen-tab-archive-menubar-archive =
    .label = Archive Tab
zen-tab-archive-menubar-list =
    .label = Archived Tabs
zen-tab-archive-menubar-show =
    .label = Open Archived Library
zen-tab-archive-menubar-empty =
    .label = No archived tabs

zen-tab-archive-row-restore =
    .tooltiptext = Restore tab
zen-tab-archive-row-remove =
    .tooltiptext = Delete from archive

zen-tab-archive-row-menu-restore-split =
    .label = Restore Split View ({ $tabCount } tabs)
zen-tab-archive-row-menu-restore =
    .label = Restore Tab
zen-tab-archive-row-menu-restore-background =
    .label = Restore in Background
zen-tab-archive-row-menu-restore-current-space =
    .label = Restore in Current Space
zen-tab-archive-row-menu-restore-to-space =
    .label = Restore to Space
zen-tab-archive-row-menu-restore-keep =
    .label = Restore & Keep in Archive
zen-tab-archive-row-menu-restore-remove =
    .label = Restore & Remove from Archive
zen-tab-archive-row-menu-copy =
    .label = Copy URL
zen-tab-archive-row-menu-remove =
    .label = Delete

zen-tab-archive-toast-undo =
    .label = Undo
zen-tab-archive-toast-review =
    .label = Review
zen-tab-archive-toast-delay =
    .label = Delay 1h
zen-tab-archive-toast-keep =
    .label = Keep
zen-tab-archive-toast-pending = { $tabCount ->
    [one] 1 tab waiting to archive
   *[other] { $tabCount } tabs waiting to archive
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Auto-archive delayed by { $duration }
   *[other] Auto-archive delayed for { $tabCount } tabs by { $duration }
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Tab kept open
   *[other] { $tabCount } tabs kept open
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Tab archived
   *[other] { $tabCount } tabs archived
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] 1 inactive tab auto-archived
   *[other] { $tabCount } inactive tabs auto-archived
}
zen-tab-archive-toast-removed = Archived tab deleted
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] Cleared 1 archived tab
   *[other] Cleared { $tabCount } archived tabs
}
zen-tab-archive-toast-none-inactive = No inactive tabs to archive
zen-tab-archive-toast-none-unpinned = No unpinned tabs to archive in this Space
zen-tab-archive-toast-invalid-duration = Invalid duration (use e.g. 30m, 12h, 2d)
zen-tab-archive-toast-failed = Could not save archived tabs
zen-tab-archive-toast-restore-failed = Could not restore archived tab
zen-tab-archive-toast-save-failed = Could not save archive changes
zen-tab-archive-toast-load-failed = Could not load archived tabs
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [one] Tab excluded from auto-archive
   *[other] { $tabCount } tabs excluded from auto-archive
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [one] Auto-archive re-enabled for tab
   *[other] Auto-archive re-enabled for { $tabCount } tabs
}
zen-tab-archive-toast-url-excluded = URL excluded from auto-archive
zen-tab-archive-toast-url-unexcluded = URL removed from exclusion list
zen-tab-archive-toast-domain-excluded = { $domain } excluded from auto-archive
zen-tab-archive-toast-domain-unexcluded = { $domain } removed from exclusion list

urlbar-search-mode-archived = Archived
zen-tab-archive-urlbar-placeholder =
    .placeholder = Search archived tabs in this Space
    .aria-label = Search archived tabs in this Space
zen-tab-archive-urlbar-badge = Archived
zen-tab-archive-urlbar-badge-age = Archived · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Search archived tabs ({ $restrict })
    .aria-label = Search archived tabs ({ $restrict })
zen-tab-archive-urlbar-action-search = Search archived tabs

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] Review 1 tab waiting to archive
       *[other] Review { $tabCount } tabs waiting to archive
    }
    .aria-label = { $tabCount ->
        [one] 1 tab waiting to archive
       *[other] { $tabCount } tabs waiting to archive
    }
zen-tab-archive-pending-button-suffix = to archive
zen-tab-archive-pending-panel-title = Pending Review
zen-tab-archive-pending-sort-tooltip =
    .title = Sort pending tabs
zen-tab-archive-pending-sort-oldest = Longest inactive
zen-tab-archive-pending-sort-newest = Most recent
zen-tab-archive-pending-sort-domain = Domain (A–Z)
zen-tab-archive-pending-sort-title = Title (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Longest inactive
zen-tab-archive-pending-sort-item-newest =
    .label = Most recent
zen-tab-archive-pending-sort-item-domain =
    .label = Domain (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Title (A–Z)
zen-tab-archive-pending-select-all =
    .title = Select or deselect all listed tabs
zen-tab-archive-pending-select-all-label = Select all
zen-tab-archive-pending-selected-count = { $count } selected
zen-tab-archive-pending-row-check =
    .title = Select tab (Shift+click for range)
zen-tab-archive-pending-row-new =
    .title = Added since last review
zen-tab-archive-pending-scope-space = This Space ({ $count })
    .title = Show pending tabs in the current Space
zen-tab-archive-pending-scope-all = All Spaces ({ $count })
    .title = Show pending tabs across all Spaces
zen-tab-archive-pending-keep-all = Keep All
    .title = Reset inactivity timer so all listed tabs stay open
zen-tab-archive-pending-keep-selected = Keep ({ $tabCount })
    .title = Reset inactivity timer for selected tabs
zen-tab-archive-pending-delay-all =
    .title = Postpone auto-archiving for a chosen duration
zen-tab-archive-pending-delay-all-label = Delay
zen-tab-archive-pending-archive-all = { $tabCount ->
    [one] Archive (1)
   *[other] Archive All ({ $tabCount })
}
    .title = Move listed tabs to Archive now (can be undone)
zen-tab-archive-pending-archive-selected = Archive ({ $tabCount })
    .title = Move selected tabs to Archive now (can be undone)
zen-tab-archive-pending-row-archive-now =
    .label = Archive Now
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [one] Keep Tab Open
       *[other] Keep Split Open
    }
zen-tab-archive-pending-row-delay =
    .label = Delay Auto-Archive
zen-tab-archive-pending-row-pin =
    .label = Pin Tab
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [one] Never Auto-Archive This Tab
       *[other] Never Auto-Archive Split View
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Never Auto-Archive This URL
zen-tab-archive-pending-row-exclude-domain =
    .label = Never Auto-Archive Domain ({ $domain })
zen-tab-archive-pending-row-keep-tooltip =
    .title = Keep tab open (reset timer)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Pin tab
zen-tab-archive-pending-row-more-tooltip =
    .title = More actions
zen-tab-archive-delay-custom-title = Delay Auto-Archive
zen-tab-archive-delay-custom-prompt = Delay auto-archiving by (e.g. 30m, 2h, 1d):
