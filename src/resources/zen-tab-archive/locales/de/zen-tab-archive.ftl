# Zen Tab Archive (de)

zen-tab-archive-library-title = Archivierte Tabs
zen-tab-archive-library-search =
    .placeholder = Archiv durchsuchen…
zen-tab-archive-library-filter-title = Filter
zen-tab-archive-library-filter-space = Bereich
zen-tab-archive-library-filter-when = Wann archiviert?
zen-tab-archive-library-filter-reason = Quelle
zen-tab-archive-library-filter-auto = Automatisch archiviert
zen-tab-archive-library-filter-manual = Manuell archiviert
zen-tab-archive-library-filter-clear = Zurücksetzen
zen-tab-archive-library-empty = Noch keine archivierten Tabs
zen-tab-archive-library-no-results = Keine passenden archivierten Tabs
zen-tab-archive-library-sweep-now =
    .label = Inaktive Tabs jetzt archivieren
zen-tab-archive-library-restore-all =
    .label = Alle wiederherstellen
zen-tab-archive-library-restore-matching =
    .label = Treffer wiederherstellen
zen-tab-archive-library-clear-all =
    .label = Alle löschen
zen-tab-archive-library-clear-matching =
    .label = Treffer löschen
zen-tab-archive-clear-all-prompt-title = Alle archivierten Tabs löschen?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [one] 1 archivierter Tab wird aus dem Archiv entfernt.
   *[other] Alle { $tabCount } archivierten Tabs werden aus dem Archiv entfernt.
}
zen-tab-archive-clear-matching-prompt-title = Passende archivierte Tabs löschen?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [one] 1 passender archivierter Tab wird aus dem Archiv entfernt.
   *[other] { $tabCount } passende archivierte Tabs werden aus dem Archiv entfernt.
}
zen-tab-archive-clear-prompt-accept = Archiv leeren
zen-tab-archive-library-split-badge = Geteilt ({ $count })
zen-tab-archive-library-group-restore = Wiederherstellen ({ $tabCount })
zen-tab-archive-library-group-confirm = Bestätigen ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [one] Tab archivieren
       *[other] { $tabCount } Tabs archivieren
    }
zen-tab-archive-context-split =
    .label = Geteilte Ansicht archivieren ({ $tabCount } Tabs)
zen-tab-archive-context-exclude =
    .label = Von Auto-Archivierung ausschließen
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [one] Dieser Tab
       *[other] Diese { $tabCount } Tabs
    }
zen-tab-archive-exclude-url =
    .label = Diese URL
zen-tab-archive-exclude-domain =
    .label = Domain ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Zuletzt archivierten Tab wieder öffnen
       *[other] Zuletzt archivierte geteilte Ansicht öffnen ({ $tabCount } Tabs)
    }
zen-tab-archive-context-badge-soon = Bald
zen-tab-archive-context-badge-pending = Ausstehend

zen-tab-archive-workspace-menu =
    .label = Tab-Archiv
zen-tab-archive-workspace-default =
    .label = Standard verwenden ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Standard verwenden (Aus)
zen-tab-archive-workspace-disabled =
    .label = Auto-Archivierung deaktivieren
zen-tab-archive-workspace-custom =
    .label = Benutzerdefiniert…
zen-tab-archive-workspace-custom-active =
    .label = Benutzerdefiniert ({ $duration })…
zen-tab-archive-workspace-custom-title = Eigene Dauer für Auto-Archivierung
zen-tab-archive-workspace-custom-prompt = Inaktive Tabs in diesem Bereich archivieren nach (z. B. 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Inaktive Tabs im Bereich archivieren
zen-tab-archive-workspace-archive-all =
    .label = Nicht angeheftete Tabs im Bereich archivieren
zen-tab-archive-workspace-show =
    .label = Archivierte Tabs für Bereich anzeigen

zen-tab-archive-menubar-archive =
    .label = Tab archivieren
zen-tab-archive-menubar-list =
    .label = Archivierte Tabs
zen-tab-archive-menubar-show =
    .label = Archiv-Bibliothek öffnen
zen-tab-archive-menubar-empty =
    .label = Keine archivierten Tabs

zen-tab-archive-row-restore =
    .title = Tab wiederherstellen
zen-tab-archive-row-remove =
    .title = Aus dem Archiv löschen

zen-tab-archive-row-menu-restore-split =
    .label = Geteilte Ansicht wiederherstellen ({ $tabCount } Tabs)
zen-tab-archive-row-menu-restore =
    .label = Tab wiederherstellen
zen-tab-archive-row-menu-restore-background =
    .label = Im Hintergrund wiederherstellen
zen-tab-archive-row-menu-restore-current-space =
    .label = Im aktuellen Bereich wiederherstellen
zen-tab-archive-row-menu-restore-to-space =
    .label = In Bereich wiederherstellen
zen-tab-archive-row-menu-restore-keep =
    .label = Wiederherstellen & im Archiv behalten
zen-tab-archive-row-menu-restore-remove =
    .label = Wiederherstellen & aus Archiv entfernen
zen-tab-archive-row-menu-copy =
    .label = URL kopieren
zen-tab-archive-row-menu-remove =
    .label = Löschen

zen-tab-archive-toast-undo =
    .label = Rückgängig
zen-tab-archive-toast-review =
    .label = Prüfen
zen-tab-archive-toast-delay =
    .label = 1 Std. aufschieben
zen-tab-archive-toast-keep =
    .label = Behalten
zen-tab-archive-toast-pending = { $tabCount ->
    [one] 1 Tab wartet auf Archivierung
   *[other] { $tabCount } Tabs warten auf Archivierung
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Auto-Archivierung um { $duration } verschoben
   *[other] Auto-Archivierung für { $tabCount } Tabs um { $duration } verschoben
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Tab bleibt geöffnet
   *[other] { $tabCount } Tabs bleiben geöffnet
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Tab archiviert
   *[other] { $tabCount } Tabs archiviert
}
zen-tab-archive-toast-restored = { $tabCount ->
    [one] 1 Tab wiederhergestellt
   *[other] { $tabCount } Tabs wiederhergestellt
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] 1 inaktiver Tab automatisch archiviert
   *[other] { $tabCount } inaktive Tabs automatisch archiviert
}
zen-tab-archive-toast-removed = Archivierter Tab gelöscht
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] 1 archivierter Tab gelöscht
   *[other] { $tabCount } archivierte Tabs gelöscht
}
zen-tab-archive-toast-none-inactive = Keine inaktiven Tabs zum Archivieren
zen-tab-archive-toast-none-unpinned = Keine nicht angehefteten Tabs in diesem Bereich
zen-tab-archive-toast-invalid-duration = Ungültige Dauer (z. B. 30m, 12h, 2d)
zen-tab-archive-toast-failed = Archivierte Tabs konnten nicht gespeichert werden
zen-tab-archive-toast-restore-failed = Archivierter Tab konnte nicht wiederhergestellt werden
zen-tab-archive-toast-save-failed = Archivänderungen konnten nicht gespeichert werden
zen-tab-archive-toast-load-failed = Archivierte Tabs konnten nicht geladen werden
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [one] Tab von Auto-Archivierung ausgeschlossen
   *[other] { $tabCount } Tabs von Auto-Archivierung ausgeschlossen
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [one] Auto-Archivierung für Tab wieder aktiviert
   *[other] Auto-Archivierung für { $tabCount } Tabs wieder aktiviert
}
zen-tab-archive-toast-url-excluded = URL von Auto-Archivierung ausgeschlossen
zen-tab-archive-toast-url-unexcluded = URL aus Ausschlussliste entfernt
zen-tab-archive-toast-domain-excluded = { $domain } von Auto-Archivierung ausgeschlossen
zen-tab-archive-toast-domain-unexcluded = { $domain } aus Ausschlussliste entfernt

urlbar-search-mode-archived = Archiviert
zen-tab-archive-urlbar-placeholder =
    .placeholder = Archivierte Tabs in diesem Bereich suchen
    .aria-label = Archivierte Tabs in diesem Bereich suchen
zen-tab-archive-urlbar-badge = Archiviert
zen-tab-archive-urlbar-badge-age = Archiviert · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Archivierte Tabs durchsuchen
    .aria-label = Archivierte Tabs durchsuchen
zen-tab-archive-urlbar-action-search = Archivierte Tabs durchsuchen

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] 1 Tab zur Archivierung prüfen
       *[other] { $tabCount } Tabs zur Archivierung prüfen
    }
    .aria-label = { $tabCount ->
        [one] 1 Tab wartet auf Archivierung
       *[other] { $tabCount } Tabs warten auf Archivierung
    }
zen-tab-archive-pending-button-suffix = zum Archivieren
zen-tab-archive-pending-panel-title = Ausstehende Prüfung
zen-tab-archive-pending-sort-tooltip =
    .title = Ausstehende Tabs sortieren
zen-tab-archive-pending-sort-oldest = Am längsten inaktiv
zen-tab-archive-pending-sort-newest = Neueste
zen-tab-archive-pending-sort-domain = Domain (A–Z)
zen-tab-archive-pending-sort-title = Titel (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Am längsten inaktiv
zen-tab-archive-pending-sort-item-newest =
    .label = Neueste
zen-tab-archive-pending-sort-item-domain =
    .label = Domain (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Titel (A–Z)
zen-tab-archive-pending-select-all =
    .title = Alle angezeigten Tabs auswählen oder abwählen
zen-tab-archive-pending-select-all-label = Alle auswählen
zen-tab-archive-pending-selected-count = { $count } ausgewählt
zen-tab-archive-pending-row-check =
    .title = Tab auswählen (Umschalt+Klick für Bereich)
zen-tab-archive-pending-row-new =
    .title = Seit letzter Prüfung hinzugefügt
zen-tab-archive-pending-scope-space = Dieser Bereich ({ $count })
    .title = Ausstehende Tabs im aktuellen Bereich anzeigen
zen-tab-archive-pending-scope-all = Alle Bereiche ({ $count })
    .title = Ausstehende Tabs in allen Bereichen anzeigen
zen-tab-archive-pending-keep-all = Alle behalten
    .title = Inaktivitäts-Timer zurücksetzen, um alle Tabs geöffnet zu halten
zen-tab-archive-pending-keep-selected = Behalten ({ $tabCount })
    .title = Inaktivitäts-Timer für ausgewählte Tabs zurücksetzen
zen-tab-archive-pending-delay-all =
    .title = Auto-Archivierung für eine gewählte Dauer verschieben
zen-tab-archive-pending-delay-all-label = Aufschieben
zen-tab-archive-pending-archive-all = { $tabCount ->
    [one] Archivieren (1)
   *[other] Alle archivieren ({ $tabCount })
}
    .title = Angezeigte Tabs jetzt archivieren (rückgängig machbar)
zen-tab-archive-pending-archive-selected = Archivieren ({ $tabCount })
    .title = Ausgewählte Tabs jetzt archivieren (rückgängig machbar)
zen-tab-archive-pending-row-archive-now =
    .label = Jetzt archivieren
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [one] Tab geöffnet lassen
       *[other] Geteilte Ansicht geöffnet lassen
    }
zen-tab-archive-pending-row-delay =
    .label = Auto-Archivierung aufschieben
zen-tab-archive-pending-row-pin =
    .label = Tab anheften
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [one] Diesen Tab nie archivieren
       *[other] Geteilte Ansicht nie archivieren
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Diese URL nie archivieren
zen-tab-archive-pending-row-exclude-domain =
    .label = Domain ({ $domain }) nie archivieren
zen-tab-archive-pending-row-keep-tooltip =
    .title = Tab geöffnet lassen (Timer zurücksetzen)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Tab anheften
zen-tab-archive-pending-row-more-tooltip =
    .title = Weitere Aktionen
zen-tab-archive-delay-custom-title = Auto-Archivierung aufschieben
zen-tab-archive-delay-custom-prompt = Auto-Archivierung verschieben um (z. B. 30m, 2h, 1d):
