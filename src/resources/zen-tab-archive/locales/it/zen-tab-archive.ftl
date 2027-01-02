# Zen Tab Archive (it)

zen-tab-archive-library-title = Schede archiviate
zen-tab-archive-library-search =
    .placeholder = Cerca nell’archivio…
zen-tab-archive-library-filter-title = Filtra
zen-tab-archive-library-filter-space = Spazio
zen-tab-archive-library-filter-when = Quando è stata archiviata?
zen-tab-archive-library-filter-reason = Origine
zen-tab-archive-library-filter-auto = Archiviazione automatica
zen-tab-archive-library-filter-manual = Archiviazione manuale
zen-tab-archive-library-filter-clear = Cancella
zen-tab-archive-library-empty = Nessuna scheda archiviata
zen-tab-archive-library-no-results = Nessuna scheda archiviata corrispondente
zen-tab-archive-library-sweep-now =
    .label = Archivia schede inattive ora
zen-tab-archive-library-restore-all =
    .label = Ripristina tutte
zen-tab-archive-library-restore-matching =
    .label = Ripristina corrispondenze
zen-tab-archive-library-clear-all =
    .label = Cancella tutte
zen-tab-archive-library-clear-matching =
    .label = Cancella corrispondenze
zen-tab-archive-clear-all-prompt-title = Cancellare tutte le schede archiviate?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [one] 1 scheda archiviata verrà rimossa dall’archivio.
   *[other] Tutte le { $tabCount } schede archiviate verranno rimosse dall’archivio.
}
zen-tab-archive-clear-matching-prompt-title = Cancellare le schede archiviate corrispondenti?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [one] 1 scheda archiviata corrispondente verrà rimossa dall’archivio.
   *[other] { $tabCount } schede archiviate corrispondenti verranno rimosse dall’archivio.
}
zen-tab-archive-clear-prompt-accept = Svuota archivio
zen-tab-archive-library-split-badge = Divisa ({ $count })
zen-tab-archive-library-group-restore = Ripristina ({ $tabCount })
zen-tab-archive-library-group-confirm = Conferma ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [one] Archivia scheda
       *[other] Archivia { $tabCount } schede
    }
zen-tab-archive-context-split =
    .label = Archivia vista divisa ({ $tabCount } schede)
zen-tab-archive-context-exclude =
    .label = Escludi dall’archiviazione automatica
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [one] Questa scheda
       *[other] Queste { $tabCount } schede
    }
zen-tab-archive-exclude-url =
    .label = Questo URL
zen-tab-archive-exclude-domain =
    .label = Dominio ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Riapri ultima scheda archiviata
       *[other] Riapri ultima vista divisa archiviata ({ $tabCount } schede)
    }
zen-tab-archive-context-badge-soon = Presto
zen-tab-archive-context-badge-pending = In attesa

zen-tab-archive-workspace-menu =
    .label = Archivio schede
zen-tab-archive-workspace-default =
    .label = Usa predefinito ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Usa predefinito (Disattivato)
zen-tab-archive-workspace-disabled =
    .label = Disattiva archiviazione automatica
zen-tab-archive-workspace-custom =
    .label = Personalizzato…
zen-tab-archive-workspace-custom-active =
    .label = Personalizzato ({ $duration })…
zen-tab-archive-workspace-custom-title = Durata personalizzata archiviazione automatica
zen-tab-archive-workspace-custom-prompt = Archivia le schede inattive in questo spazio dopo (es.: 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Archivia schede inattive nello spazio
zen-tab-archive-workspace-archive-all =
    .label = Archivia schede non bloccate nello spazio
zen-tab-archive-workspace-show =
    .label = Mostra schede archiviate per lo spazio

zen-tab-archive-menubar-archive =
    .label = Archivia scheda
zen-tab-archive-menubar-list =
    .label = Schede archiviate
zen-tab-archive-menubar-show =
    .label = Apri libreria archivio
zen-tab-archive-menubar-empty =
    .label = Nessuna scheda archiviata

zen-tab-archive-row-restore =
    .title = Ripristina scheda
zen-tab-archive-row-remove =
    .title = Elimina dall’archivio

zen-tab-archive-row-menu-restore-split =
    .label = Ripristina vista divisa ({ $tabCount } schede)
zen-tab-archive-row-menu-restore =
    .label = Ripristina scheda
zen-tab-archive-row-menu-restore-background =
    .label = Ripristina in secondo piano
zen-tab-archive-row-menu-restore-current-space =
    .label = Ripristina nello spazio corrente
zen-tab-archive-row-menu-restore-to-space =
    .label = Ripristina nello spazio
zen-tab-archive-row-menu-restore-keep =
    .label = Ripristina e mantieni in archivio
zen-tab-archive-row-menu-restore-remove =
    .label = Ripristina e rimuovi dall’archivio
zen-tab-archive-row-menu-copy =
    .label = Copia URL
zen-tab-archive-row-menu-remove =
    .label = Elimina

zen-tab-archive-toast-undo =
    .label = Annulla
zen-tab-archive-toast-review =
    .label = Esamina
zen-tab-archive-toast-delay =
    .label = Rimanda 1 h
zen-tab-archive-toast-keep =
    .label = Mantieni
zen-tab-archive-toast-pending = { $tabCount ->
    [one] 1 scheda in attesa di archiviazione
   *[other] { $tabCount } schede in attesa di archiviazione
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Archiviazione automatica rimandata di { $duration }
   *[other] Archiviazione automatica rimandata di { $duration } per { $tabCount } schede
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Scheda mantenuta aperta
   *[other] { $tabCount } schede mantenute aperte
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Scheda archiviata
   *[other] { $tabCount } schede archiviate
}
zen-tab-archive-toast-restored = { $tabCount ->
    [one] 1 scheda ripristinata
   *[other] { $tabCount } schede ripristinate
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] 1 scheda inattiva archiviata automaticamente
   *[other] { $tabCount } schede inattive archiviate automaticamente
}
zen-tab-archive-toast-removed = Scheda archiviata eliminata
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] 1 scheda archiviata cancellata
   *[other] { $tabCount } schede archiviate cancellate
}
zen-tab-archive-toast-none-inactive = Nessuna scheda inattiva da archiviare
zen-tab-archive-toast-none-unpinned = Nessuna scheda non bloccata in questo spazio
zen-tab-archive-toast-invalid-duration = Durata non valida (usa es.: 30m, 12h, 2d)
zen-tab-archive-toast-failed = Impossibile salvare le schede archiviate
zen-tab-archive-toast-restore-failed = Impossibile ripristinare la scheda archiviata
zen-tab-archive-toast-save-failed = Impossibile salvare le modifiche dell’archivio
zen-tab-archive-toast-load-failed = Impossibile caricare le schede archiviate
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [one] Scheda esclusa dall’archiviazione automatica
   *[other] { $tabCount } schede escluse dall’archiviazione automatica
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [one] Archiviazione automatica riattivata per la scheda
   *[other] Archiviazione automatica riattivata per { $tabCount } schede
}
zen-tab-archive-toast-url-excluded = URL escluso dall’archiviazione automatica
zen-tab-archive-toast-url-unexcluded = URL rimosso dall’elenco di esclusione
zen-tab-archive-toast-domain-excluded = { $domain } escluso dall’archiviazione automatica
zen-tab-archive-toast-domain-unexcluded = { $domain } rimosso dall’elenco di esclusione

urlbar-search-mode-archived = Archiviate
zen-tab-archive-urlbar-placeholder =
    .placeholder = Cerca schede archiviate in questo spazio
    .aria-label = Cerca schede archiviate in questo spazio
zen-tab-archive-urlbar-badge = Archiviata
zen-tab-archive-urlbar-badge-age = Archiviata · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Cerca schede archiviate
    .aria-label = Cerca schede archiviate
zen-tab-archive-urlbar-action-search = Cerca schede archiviate

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] Esamina 1 scheda in attesa di archiviazione
       *[other] Esamina { $tabCount } schede in attesa di archiviazione
    }
    .aria-label = { $tabCount ->
        [one] 1 scheda in attesa di archiviazione
       *[other] { $tabCount } schede in attesa di archiviazione
    }
zen-tab-archive-pending-button-suffix = da archiviare
zen-tab-archive-pending-panel-title = In attesa di revisione
zen-tab-archive-pending-sort-tooltip =
    .title = Ordina schede in attesa
zen-tab-archive-pending-sort-oldest = Inattive da più tempo
zen-tab-archive-pending-sort-newest = Più recenti
zen-tab-archive-pending-sort-domain = Dominio (A–Z)
zen-tab-archive-pending-sort-title = Titolo (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Inattive da più tempo
zen-tab-archive-pending-sort-item-newest =
    .label = Più recenti
zen-tab-archive-pending-sort-item-domain =
    .label = Dominio (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Titolo (A–Z)
zen-tab-archive-pending-select-all =
    .title = Seleziona o deseleziona tutte le schede elencate
zen-tab-archive-pending-select-all-label = Seleziona tutto
zen-tab-archive-pending-selected-count = { $count } selezionate
zen-tab-archive-pending-row-check =
    .title = Seleziona scheda (Maiusc+clic per un intervallo)
zen-tab-archive-pending-row-new =
    .title = Aggiunta dall’ultima revisione
zen-tab-archive-pending-scope-space = Questo spazio ({ $count })
    .title = Mostra schede in attesa nello spazio corrente
zen-tab-archive-pending-scope-all = Tutti gli spazi ({ $count })
    .title = Mostra schede in attesa in tutti gli spazi
zen-tab-archive-pending-keep-all = Mantieni tutte
    .title = Azzera il timer di inattività per tenere aperte tutte le schede
zen-tab-archive-pending-keep-selected = Mantieni ({ $tabCount })
    .title = Azzera il timer di inattività per le schede selezionate
zen-tab-archive-pending-delay-all =
    .title = Posticipa l’archiviazione automatica per la durata scelta
zen-tab-archive-pending-delay-all-label = Rimanda
zen-tab-archive-pending-archive-all = { $tabCount ->
    [one] Archivia (1)
   *[other] Archivia tutte ({ $tabCount })
}
    .title = Sposta le schede elencate in archivio ora (annullabile)
zen-tab-archive-pending-archive-selected = Archivia ({ $tabCount })
    .title = Sposta le schede selezionate in archivio ora (annullabile)
zen-tab-archive-pending-row-archive-now =
    .label = Archivia ora
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [one] Mantieni scheda aperta
       *[other] Mantieni vista divisa aperta
    }
zen-tab-archive-pending-row-delay =
    .label = Rimanda archiviazione automatica
zen-tab-archive-pending-row-pin =
    .label = Blocca scheda
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [one] Non archiviare mai questa scheda
       *[other] Non archiviare mai questa vista divisa
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Non archiviare mai questo URL
zen-tab-archive-pending-row-exclude-domain =
    .label = Non archiviare mai il dominio ({ $domain })
zen-tab-archive-pending-row-keep-tooltip =
    .title = Mantieni scheda aperta (azzera timer)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Blocca scheda
zen-tab-archive-pending-row-more-tooltip =
    .title = Altre azioni
zen-tab-archive-delay-custom-title = Rimanda archiviazione automatica
zen-tab-archive-delay-custom-prompt = Rimanda l’archiviazione automatica di (es.: 30m, 2h, 1d):
