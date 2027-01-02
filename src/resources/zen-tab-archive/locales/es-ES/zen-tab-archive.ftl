# Zen Tab Archive (es-ES)

zen-tab-archive-library-title = Pestañas archivadas
zen-tab-archive-library-search =
    .placeholder = Buscar en el archivo…
zen-tab-archive-library-filter-title = Filtrar
zen-tab-archive-library-filter-space = Espacio
zen-tab-archive-library-filter-when = ¿Cuándo se archivó?
zen-tab-archive-library-filter-reason = Origen
zen-tab-archive-library-filter-auto = Archivado automático
zen-tab-archive-library-filter-manual = Archivado manualmente
zen-tab-archive-library-filter-clear = Limpiar
zen-tab-archive-library-empty = Aún no hay pestañas archivadas
zen-tab-archive-library-no-results = No hay pestañas archivadas que coincidan
zen-tab-archive-library-sweep-now =
    .label = Archivar pestañas inactivas ahora
zen-tab-archive-library-restore-all =
    .label = Restaurar todas
zen-tab-archive-library-restore-matching =
    .label = Restaurar coincidencias
zen-tab-archive-library-clear-all =
    .label = Limpiar todo
zen-tab-archive-library-clear-matching =
    .label = Limpiar coincidencias
zen-tab-archive-clear-all-prompt-title = ¿Limpiar todas las pestañas archivadas?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [one] Se eliminará 1 pestaña archivada de tu archivo.
   *[other] Se eliminarán las { $tabCount } pestañas archivadas de tu archivo.
}
zen-tab-archive-clear-matching-prompt-title = ¿Limpiar las pestañas archivadas coincidentes?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [one] Se eliminará 1 pestaña archivada coincidente de tu archivo.
   *[other] Se eliminarán { $tabCount } pestañas archivadas coincidentes de tu archivo.
}
zen-tab-archive-clear-prompt-accept = Limpiar archivo
zen-tab-archive-library-split-badge = Dividida ({ $count })
zen-tab-archive-library-group-restore = Restaurar ({ $tabCount })
zen-tab-archive-library-group-confirm = Confirmar ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [one] Archivar pestaña
       *[other] Archivar { $tabCount } pestañas
    }
zen-tab-archive-context-split =
    .label = Archivar vista dividida ({ $tabCount } pestañas)
zen-tab-archive-context-exclude =
    .label = Excluir del archivo automático
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [one] Esta pestaña
       *[other] Estas { $tabCount } pestañas
    }
zen-tab-archive-exclude-url =
    .label = Esta URL
zen-tab-archive-exclude-domain =
    .label = Dominio ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Reabrir la última pestaña archivada
       *[other] Reabrir la última vista dividida archivada ({ $tabCount } pestañas)
    }
zen-tab-archive-context-badge-soon = Pronto
zen-tab-archive-context-badge-pending = Pendiente

zen-tab-archive-workspace-menu =
    .label = Archivo de pestañas
zen-tab-archive-workspace-default =
    .label = Usar valor global ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Usar valor global (Desactivado)
zen-tab-archive-workspace-disabled =
    .label = Desactivar archivo automático
zen-tab-archive-workspace-custom =
    .label = Personalizado…
zen-tab-archive-workspace-custom-active =
    .label = Personalizado ({ $duration })…
zen-tab-archive-workspace-custom-title = Duración personalizada de archivo automático
zen-tab-archive-workspace-custom-prompt = Archivar pestañas inactivas de este espacio después de (ej.: 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Archivar pestañas inactivas del espacio
zen-tab-archive-workspace-archive-all =
    .label = Archivar todas las pestañas no fijadas del espacio
zen-tab-archive-workspace-show =
    .label = Mostrar pestañas archivadas del espacio

zen-tab-archive-menubar-archive =
    .label = Archivar pestaña
zen-tab-archive-menubar-list =
    .label = Pestañas archivadas
zen-tab-archive-menubar-show =
    .label = Abrir biblioteca de archivo
zen-tab-archive-menubar-empty =
    .label = No hay pestañas archivadas

zen-tab-archive-row-restore =
    .title = Restaurar pestaña
zen-tab-archive-row-remove =
    .title = Eliminar del archivo

zen-tab-archive-row-menu-restore-split =
    .label = Restaurar vista dividida ({ $tabCount } pestañas)
zen-tab-archive-row-menu-restore =
    .label = Restaurar pestaña
zen-tab-archive-row-menu-restore-background =
    .label = Restaurar en segundo plano
zen-tab-archive-row-menu-restore-current-space =
    .label = Restaurar en el espacio actual
zen-tab-archive-row-menu-restore-to-space =
    .label = Restaurar en el espacio
zen-tab-archive-row-menu-restore-keep =
    .label = Restaurar y mantener en el archivo
zen-tab-archive-row-menu-restore-remove =
    .label = Restaurar y quitar del archivo
zen-tab-archive-row-menu-copy =
    .label = Copiar URL
zen-tab-archive-row-menu-remove =
    .label = Eliminar

zen-tab-archive-toast-undo =
    .label = Deshacer
zen-tab-archive-toast-review =
    .label = Revisar
zen-tab-archive-toast-delay =
    .label = Posponer 1 h
zen-tab-archive-toast-keep =
    .label = Mantener
zen-tab-archive-toast-pending = { $tabCount ->
    [one] 1 pestaña pendiente de archivo
   *[other] { $tabCount } pestañas pendientes de archivo
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Archivo automático pospuesto { $duration }
   *[other] Archivo automático pospuesto { $duration } para { $tabCount } pestañas
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Pestaña mantenida abierta
   *[other] { $tabCount } pestañas mantenidas abiertas
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Pestaña archivada
   *[other] { $tabCount } pestañas archivadas
}
zen-tab-archive-toast-restored = { $tabCount ->
    [one] Se restauró 1 pestaña
   *[other] Se restauraron { $tabCount } pestañas
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] 1 pestaña inactiva archivada automáticamente
   *[other] { $tabCount } pestañas inactivas archivadas automáticamente
}
zen-tab-archive-toast-removed = Pestaña archivada eliminada
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] Se eliminó 1 pestaña archivada
   *[other] Se eliminaron { $tabCount } pestañas archivadas
}
zen-tab-archive-toast-none-inactive = No hay pestañas inactivas para archivar
zen-tab-archive-toast-none-unpinned = No hay pestañas no fijadas para archivar en este espacio
zen-tab-archive-toast-invalid-duration = Duración no válida (usa ej.: 30m, 12h, 2d)
zen-tab-archive-toast-failed = No se pudieron guardar las pestañas archivadas
zen-tab-archive-toast-restore-failed = No se pudo restaurar la pestaña archivada
zen-tab-archive-toast-save-failed = No se pudieron guardar los cambios del archivo
zen-tab-archive-toast-load-failed = No se pudieron cargar las pestañas archivadas
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [one] Pestaña excluida del archivo automático
   *[other] { $tabCount } pestañas excluidas del archivo automático
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [one] Archivo automático reactivado para la pestaña
   *[other] Archivo automático reactivado para { $tabCount } pestañas
}
zen-tab-archive-toast-url-excluded = URL excluida del archivo automático
zen-tab-archive-toast-url-unexcluded = URL eliminada de la lista de exclusión
zen-tab-archive-toast-domain-excluded = { $domain } excluido del archivo automático
zen-tab-archive-toast-domain-unexcluded = { $domain } eliminado de la lista de exclusión

urlbar-search-mode-archived = Archivadas
zen-tab-archive-urlbar-placeholder =
    .placeholder = Buscar pestañas archivadas en este espacio
    .aria-label = Buscar pestañas archivadas en este espacio
zen-tab-archive-urlbar-badge = Archivada
zen-tab-archive-urlbar-badge-age = Archivada · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Buscar pestañas archivadas
    .aria-label = Buscar pestañas archivadas
zen-tab-archive-urlbar-action-search = Buscar pestañas archivadas

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] Revisar 1 pestaña pendiente de archivo
       *[other] Revisar { $tabCount } pestañas pendientes de archivo
    }
    .aria-label = { $tabCount ->
        [one] 1 pestaña pendiente de archivo
       *[other] { $tabCount } pestañas pendientes de archivo
    }
zen-tab-archive-pending-button-suffix = por archivar
zen-tab-archive-pending-panel-title = Revisión pendiente
zen-tab-archive-pending-sort-tooltip =
    .title = Ordenar pestañas pendientes
zen-tab-archive-pending-sort-oldest = Más tiempo inactivas
zen-tab-archive-pending-sort-newest = Más recientes
zen-tab-archive-pending-sort-domain = Dominio (A–Z)
zen-tab-archive-pending-sort-title = Título (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Más tiempo inactivas
zen-tab-archive-pending-sort-item-newest =
    .label = Más recientes
zen-tab-archive-pending-sort-item-domain =
    .label = Dominio (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Título (A–Z)
zen-tab-archive-pending-select-all =
    .title = Seleccionar o deseleccionar todas las pestañas listadas
zen-tab-archive-pending-select-all-label = Seleccionar todo
zen-tab-archive-pending-selected-count = { $count } seleccionadas
zen-tab-archive-pending-row-check =
    .title = Seleccionar pestaña (Mayús+clic para un rango)
zen-tab-archive-pending-row-new =
    .title = Añadida desde la última revisión
zen-tab-archive-pending-scope-space = Este espacio ({ $count })
    .title = Mostrar pestañas pendientes en el espacio actual
zen-tab-archive-pending-scope-all = Todos los espacios ({ $count })
    .title = Mostrar pestañas pendientes en todos los espacios
zen-tab-archive-pending-keep-all = Mantener todas
    .title = Restablecer el temporizador de inactividad para mantener abiertas todas las pestañas
zen-tab-archive-pending-keep-selected = Mantener ({ $tabCount })
    .title = Restablecer el temporizador de inactividad para las pestañas seleccionadas
zen-tab-archive-pending-delay-all =
    .title = Posponer el archivo automático durante el tiempo elegido
zen-tab-archive-pending-delay-all-label = Posponer
zen-tab-archive-pending-archive-all = { $tabCount ->
    [one] Archivar (1)
   *[other] Archivar todas ({ $tabCount })
}
    .title = Mover las pestañas listadas al archivo ahora (se puede deshacer)
zen-tab-archive-pending-archive-selected = Archivar ({ $tabCount })
    .title = Mover las pestañas seleccionadas al archivo ahora (se puede deshacer)
zen-tab-archive-pending-row-archive-now =
    .label = Archivar ahora
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [one] Mantener pestaña abierta
       *[other] Mantener vista dividida abierta
    }
zen-tab-archive-pending-row-delay =
    .label = Posponer archivo automático
zen-tab-archive-pending-row-pin =
    .label = Fijar pestaña
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [one] No archivar nunca esta pestaña
       *[other] No archivar nunca esta vista dividida
    }
zen-tab-archive-pending-row-exclude-url =
    .label = No archivar nunca esta URL
zen-tab-archive-pending-row-exclude-domain =
    .label = No archivar nunca el dominio ({ $domain })
zen-tab-archive-pending-row-keep-tooltip =
    .title = Mantener pestaña abierta (restablecer temporizador)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Fijar pestaña
zen-tab-archive-pending-row-more-tooltip =
    .title = Más acciones
zen-tab-archive-delay-custom-title = Posponer archivo automático
zen-tab-archive-delay-custom-prompt = Posponer el archivo automático por (ej.: 30m, 2h, 1d):
