# Zen Tab Archive (fr)

zen-tab-archive-library-title = Onglets archivés
zen-tab-archive-library-search =
    .placeholder = Rechercher dans les archives…
zen-tab-archive-library-filter-title = Filtrer
zen-tab-archive-library-filter-space = Espace
zen-tab-archive-library-filter-when = Date d’archivage
zen-tab-archive-library-filter-reason = Source
zen-tab-archive-library-filter-auto = Archivage auto
zen-tab-archive-library-filter-manual = Archivage manuel
zen-tab-archive-library-filter-clear = Effacer
zen-tab-archive-library-empty = Aucun onglet archivé pour l’instant
zen-tab-archive-library-no-results = Aucun onglet archivé correspondant
zen-tab-archive-library-sweep-now =
    .label = Archiver les onglets inactifs maintenant
zen-tab-archive-library-restore-all =
    .label = Tout restaurer
zen-tab-archive-library-restore-matching =
    .label = Restaurer les correspondances
zen-tab-archive-library-clear-all =
    .label = Tout effacer
zen-tab-archive-library-clear-matching =
    .label = Effacer les correspondances
zen-tab-archive-clear-all-prompt-title = Effacer tous les onglets archivés ?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [one] 1 onglet archivé sera supprimé de vos archives.
   *[other] Les { $tabCount } onglets archivés seront supprimés de vos archives.
}
zen-tab-archive-clear-matching-prompt-title = Effacer les onglets archivés correspondants ?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [one] 1 onglet archivé correspondant sera supprimé de vos archives.
   *[other] { $tabCount } onglets archivés correspondants seront supprimés de vos archives.
}
zen-tab-archive-clear-prompt-accept = Vider les archives
zen-tab-archive-library-split-badge = Scindé ({ $count })
zen-tab-archive-library-group-restore = Restaurer ({ $tabCount })
zen-tab-archive-library-group-confirm = Confirmer ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [one] Archiver l’onglet
       *[other] Archiver { $tabCount } onglets
    }
zen-tab-archive-context-split =
    .label = Archiver la vue scindée ({ $tabCount } onglets)
zen-tab-archive-context-exclude =
    .label = Exclure de l’archivage auto
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [one] Cet onglet
       *[other] Ces { $tabCount } onglets
    }
zen-tab-archive-exclude-url =
    .label = Cette adresse
zen-tab-archive-exclude-domain =
    .label = Domaine ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Rouvrir le dernier onglet archivé
       *[other] Rouvrir la dernière vue scindée archivée ({ $tabCount } onglets)
    }
zen-tab-archive-context-badge-soon = Bientôt
zen-tab-archive-context-badge-pending = En attente

zen-tab-archive-workspace-menu =
    .label = Archivage d’onglets
zen-tab-archive-workspace-default =
    .label = Valeur par défaut ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Valeur par défaut (Désactivé)
zen-tab-archive-workspace-disabled =
    .label = Désactiver l’archivage auto
zen-tab-archive-workspace-custom =
    .label = Personnalisé…
zen-tab-archive-workspace-custom-active =
    .label = Personnalisé ({ $duration })…
zen-tab-archive-workspace-custom-title = Durée d’archivage auto personnalisée
zen-tab-archive-workspace-custom-prompt = Archiver les onglets inactifs de cet espace après (ex. : 30m, 12h, 2d, 1w) :
zen-tab-archive-workspace-sweep =
    .label = Archiver les onglets inactifs de l’espace
zen-tab-archive-workspace-archive-all =
    .label = Archiver les onglets non épinglés de l’espace
zen-tab-archive-workspace-show =
    .label = Afficher les onglets archivés de l’espace

zen-tab-archive-menubar-archive =
    .label = Archiver l’onglet
zen-tab-archive-menubar-list =
    .label = Onglets archivés
zen-tab-archive-menubar-show =
    .label = Ouvrir les archives
zen-tab-archive-menubar-empty =
    .label = Aucun onglet archivé

zen-tab-archive-row-restore =
    .title = Restaurer l’onglet
zen-tab-archive-row-remove =
    .title = Supprimer des archives

zen-tab-archive-row-menu-restore-split =
    .label = Restaurer la vue scindée ({ $tabCount } onglets)
zen-tab-archive-row-menu-restore =
    .label = Restaurer l’onglet
zen-tab-archive-row-menu-restore-background =
    .label = Restaurer en arrière-plan
zen-tab-archive-row-menu-restore-current-space =
    .label = Restaurer dans l’espace actuel
zen-tab-archive-row-menu-restore-to-space =
    .label = Restaurer dans l’espace
zen-tab-archive-row-menu-restore-keep =
    .label = Restaurer et garder dans les archives
zen-tab-archive-row-menu-restore-remove =
    .label = Restaurer et retirer des archives
zen-tab-archive-row-menu-copy =
    .label = Copier l’adresse
zen-tab-archive-row-menu-remove =
    .label = Supprimer

zen-tab-archive-toast-undo =
    .label = Annuler
zen-tab-archive-toast-review =
    .label = Examiner
zen-tab-archive-toast-delay =
    .label = Reporter d’1 h
zen-tab-archive-toast-keep =
    .label = Conserver
zen-tab-archive-toast-pending = { $tabCount ->
    [one] 1 onglet en attente d’archivage
   *[other] { $tabCount } onglets en attente d’archivage
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Archivage auto reporté de { $duration }
   *[other] Archivage auto reporté de { $duration } pour { $tabCount } onglets
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Onglet conservé ouvert
   *[other] { $tabCount } onglets conservés ouverts
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Onglet archivé
   *[other] { $tabCount } onglets archivés
}
zen-tab-archive-toast-restored = { $tabCount ->
    [one] 1 onglet restauré
   *[other] { $tabCount } onglets restaurés
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] 1 onglet inactif archivé automatiquement
   *[other] { $tabCount } onglets inactifs archivés automatiquement
}
zen-tab-archive-toast-removed = Onglet archivé supprimé
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] 1 onglet archivé effacé
   *[other] { $tabCount } onglets archivés effacés
}
zen-tab-archive-toast-none-inactive = Aucun onglet inactif à archiver
zen-tab-archive-toast-none-unpinned = Aucun onglet non épinglé à archiver dans cet espace
zen-tab-archive-toast-invalid-duration = Durée invalide (ex. : 30m, 12h, 2d)
zen-tab-archive-toast-failed = Impossible d’enregistrer les onglets archivés
zen-tab-archive-toast-restore-failed = Impossible de restaurer l’onglet archivé
zen-tab-archive-toast-save-failed = Impossible d’enregistrer les modifications des archives
zen-tab-archive-toast-load-failed = Impossible de charger les onglets archivés
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [one] Onglet exclu de l’archivage auto
   *[other] { $tabCount } onglets exclus de l’archivage auto
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [one] Archivage auto réactivé pour l’onglet
   *[other] Archivage auto réactivé pour { $tabCount } onglets
}
zen-tab-archive-toast-url-excluded = Adresse exclue de l’archivage auto
zen-tab-archive-toast-url-unexcluded = Adresse retirée de la liste d’exclusion
zen-tab-archive-toast-domain-excluded = { $domain } exclu de l’archivage auto
zen-tab-archive-toast-domain-unexcluded = { $domain } retiré de la liste d’exclusion

urlbar-search-mode-archived = Archivés
zen-tab-archive-urlbar-placeholder =
    .placeholder = Rechercher dans les onglets archivés de cet espace
    .aria-label = Rechercher dans les onglets archivés de cet espace
zen-tab-archive-urlbar-badge = Archivé
zen-tab-archive-urlbar-badge-age = Archivé · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Rechercher dans les onglets archivés
    .aria-label = Rechercher dans les onglets archivés
zen-tab-archive-urlbar-action-search = Rechercher dans les onglets archivés

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] Examiner 1 onglet en attente d’archivage
       *[other] Examiner { $tabCount } onglets en attente d’archivage
    }
    .aria-label = { $tabCount ->
        [one] 1 onglet en attente d’archivage
       *[other] { $tabCount } onglets en attente d’archivage
    }
zen-tab-archive-pending-button-suffix = à archiver
zen-tab-archive-pending-panel-title = À examiner
zen-tab-archive-pending-sort-tooltip =
    .title = Trier les onglets en attente
zen-tab-archive-pending-sort-oldest = Inactifs depuis plus longtemps
zen-tab-archive-pending-sort-newest = Plus récents
zen-tab-archive-pending-sort-domain = Domaine (A–Z)
zen-tab-archive-pending-sort-title = Titre (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Inactifs depuis plus longtemps
zen-tab-archive-pending-sort-item-newest =
    .label = Plus récents
zen-tab-archive-pending-sort-item-domain =
    .label = Domaine (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Titre (A–Z)
zen-tab-archive-pending-select-all =
    .title = Tout sélectionner ou désélectionner
zen-tab-archive-pending-select-all-label = Tout sélectionner
zen-tab-archive-pending-selected-count = { $count } sélectionné(s)
zen-tab-archive-pending-row-check =
    .title = Sélectionner l’onglet (Maj+clic pour une plage)
zen-tab-archive-pending-row-new =
    .title = Ajouté depuis le dernier examen
zen-tab-archive-pending-scope-space = Cet espace ({ $count })
    .title = Afficher les onglets en attente dans l’espace actuel
zen-tab-archive-pending-scope-all = Tous les espaces ({ $count })
    .title = Afficher les onglets en attente dans tous les espaces
zen-tab-archive-pending-keep-all = Tout conserver
    .title = Réinitialiser le minuteur d’inactivité pour garder tous les onglets ouverts
zen-tab-archive-pending-keep-selected = Conserver ({ $tabCount })
    .title = Réinitialiser le minuteur d’inactivité pour les onglets sélectionnés
zen-tab-archive-pending-delay-all =
    .title = Reporter l’archivage auto de la durée choisie
zen-tab-archive-pending-delay-all-label = Reporter
zen-tab-archive-pending-archive-all = { $tabCount ->
    [one] Archiver (1)
   *[other] Tout archiver ({ $tabCount })
}
    .title = Déplacer les onglets listés vers les archives maintenant (annulable)
zen-tab-archive-pending-archive-selected = Archiver ({ $tabCount })
    .title = Déplacer les onglets sélectionnés vers les archives maintenant (annulable)
zen-tab-archive-pending-row-archive-now =
    .label = Archiver maintenant
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [one] Garder l’onglet ouvert
       *[other] Garder la vue scindée ouverte
    }
zen-tab-archive-pending-row-delay =
    .label = Reporter l’archivage auto
zen-tab-archive-pending-row-pin =
    .label = Épingler l’onglet
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [one] Ne jamais archiver cet onglet auto.
       *[other] Ne jamais archiver cette vue scindée auto.
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Ne jamais archiver cette adresse auto.
zen-tab-archive-pending-row-exclude-domain =
    .label = Ne jamais archiver le domaine ({ $domain }) auto.
zen-tab-archive-pending-row-keep-tooltip =
    .title = Garder l’onglet ouvert (réinitialiser le minuteur)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Épingler l’onglet
zen-tab-archive-pending-row-more-tooltip =
    .title = Plus d’actions
zen-tab-archive-delay-custom-title = Reporter l’archivage auto
zen-tab-archive-delay-custom-prompt = Reporter l’archivage auto de (ex. : 30m, 2h, 1d) :
