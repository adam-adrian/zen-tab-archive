# Zen Tab Archive (ru)

zen-tab-archive-library-title = Архивированные вкладки
zen-tab-archive-library-search =
    .placeholder = Поиск в архиве…
zen-tab-archive-library-filter-title = Фильтр
zen-tab-archive-library-filter-space = Пространство
zen-tab-archive-library-filter-when = Когда архивировано?
zen-tab-archive-library-filter-reason = Источник
zen-tab-archive-library-filter-auto = Автоархивация
zen-tab-archive-library-filter-manual = Вручную
zen-tab-archive-library-filter-clear = Сбросить
zen-tab-archive-library-empty = Архив пока пуст
zen-tab-archive-library-no-results = Подходящих вкладок не найдено
zen-tab-archive-library-sweep-now =
    .label = Архивировать неактивные вкладки
zen-tab-archive-library-restore-all =
    .label = Восстановить все
zen-tab-archive-library-restore-matching =
    .label = Восстановить найденные
zen-tab-archive-library-clear-all =
    .label = Очистить всё
zen-tab-archive-library-clear-matching =
    .label = Очистить найденные
zen-tab-archive-clear-all-prompt-title = Очистить все архивированные вкладки?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [one] Из архива будет удалена { $tabCount } вкладка.
    [few] Из архива будут удалены { $tabCount } вкладки.
    [many] Из архива будут удалены { $tabCount } вкладок.
   *[other] Из архива будут удалены { $tabCount } вкладки.
}
zen-tab-archive-clear-matching-prompt-title = Очистить найденные архивированные вкладки?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [one] Из архива будет удалена { $tabCount } найденная вкладка.
    [few] Из архива будут удалены { $tabCount } найденные вкладки.
    [many] Из архива будут удалены { $tabCount } найденных вкладок.
   *[other] Из архива будут удалены { $tabCount } найденной вкладки.
}
zen-tab-archive-clear-prompt-accept = Очистить архив
zen-tab-archive-library-split-badge = Разделение ({ $count })
zen-tab-archive-library-group-restore = Восстановить ({ $tabCount })
zen-tab-archive-library-group-confirm = Подтвердить ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [1] Архивировать вкладку
       *[other] Архивировать вкладки ({ $tabCount })
    }
zen-tab-archive-context-split =
    .label = Архивировать разделённый вид ({ $tabCount })
zen-tab-archive-context-exclude =
    .label = Исключить из автоархивации
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [1] Эту вкладку
       *[other] Эти вкладки ({ $tabCount })
    }
zen-tab-archive-exclude-url =
    .label = Этот URL
zen-tab-archive-exclude-domain =
    .label = Домен ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Восстановить последнюю архивную вкладку
       *[other] Восстановить последний разделённый вид ({ $tabCount })
    }
zen-tab-archive-context-badge-soon = Скоро
zen-tab-archive-context-badge-pending = Ожидает

zen-tab-archive-workspace-menu =
    .label = Архив вкладок
zen-tab-archive-workspace-default =
    .label = По умолчанию ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = По умолчанию (Выкл.)
zen-tab-archive-workspace-disabled =
    .label = Отключить автоархивацию
zen-tab-archive-workspace-custom =
    .label = Своё значение…
zen-tab-archive-workspace-custom-active =
    .label = Своё ({ $duration })…
zen-tab-archive-workspace-custom-title = Свой интервал автоархивации
zen-tab-archive-workspace-custom-prompt = Архивировать неактивные вкладки в этом пространстве через (напр.: 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Архивировать неактивные в пространстве
zen-tab-archive-workspace-archive-all =
    .label = Архивировать незакреплённые в пространстве
zen-tab-archive-workspace-show =
    .label = Показать архив пространства

zen-tab-archive-menubar-archive =
    .label = Архивировать вкладку
zen-tab-archive-menubar-list =
    .label = Архивированные вкладки
zen-tab-archive-menubar-show =
    .label = Открыть библиотеку архива
zen-tab-archive-menubar-empty =
    .label = Нет архивированных вкладок

zen-tab-archive-row-restore =
    .title = Восстановить вкладку
zen-tab-archive-row-remove =
    .title = Удалить из архива

zen-tab-archive-row-menu-restore-split =
    .label = Восстановить разделённый вид ({ $tabCount })
zen-tab-archive-row-menu-restore =
    .label = Восстановить вкладку
zen-tab-archive-row-menu-restore-background =
    .label = Восстановить в фоне
zen-tab-archive-row-menu-restore-current-space =
    .label = Восстановить в текущем пространстве
zen-tab-archive-row-menu-restore-to-space =
    .label = Восстановить в пространство
zen-tab-archive-row-menu-restore-keep =
    .label = Восстановить и оставить в архиве
zen-tab-archive-row-menu-restore-remove =
    .label = Восстановить и удалить из архива
zen-tab-archive-row-menu-copy =
    .label = Копировать URL
zen-tab-archive-row-menu-remove =
    .label = Удалить

zen-tab-archive-toast-undo =
    .label = Отменить
zen-tab-archive-toast-review =
    .label = Просмотреть
zen-tab-archive-toast-delay =
    .label = Отложить на 1 ч
zen-tab-archive-toast-keep =
    .label = Оставить
zen-tab-archive-toast-pending = { $tabCount ->
    [one] { $tabCount } вкладка ожидает архивации
    [few] { $tabCount } вкладки ожидают архивации
    [many] { $tabCount } вкладок ожидают архивации
   *[other] { $tabCount } вкладки ожидают архивации
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Автоархивация отложена на { $duration }
   *[other] Автоархивация отложена на { $duration } для вкладок: { $tabCount }
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Вкладка оставлена открытой
   *[other] Оставлено открытыми вкладок: { $tabCount }
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Вкладка архивирована
   *[other] Архивировано вкладок: { $tabCount }
}
zen-tab-archive-toast-restored = { $tabCount ->
    [one] Восстановлена { $tabCount } вкладка
    [few] Восстановлены { $tabCount } вкладки
    [many] Восстановлено { $tabCount } вкладок
   *[other] Восстановлено { $tabCount } вкладки
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] Автоархивирована { $tabCount } неактивная вкладка
    [few] Автоархивированы { $tabCount } неактивные вкладки
    [many] Автоархивировано { $tabCount } неактивных вкладок
   *[other] Автоархивировано { $tabCount } неактивной вкладки
}
zen-tab-archive-toast-removed = Архивированная вкладка удалена
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] Удалена { $tabCount } архивированная вкладка
    [few] Удалены { $tabCount } архивированные вкладки
    [many] Удалено { $tabCount } архивированных вкладок
   *[other] Удалено { $tabCount } архивированной вкладки
}
zen-tab-archive-toast-none-inactive = Нет неактивных вкладок для архивации
zen-tab-archive-toast-none-unpinned = В этом пространстве нет незакреплённых вкладок
zen-tab-archive-toast-invalid-duration = Неверный интервал (напр.: 30m, 12h, 2d)
zen-tab-archive-toast-failed = Не удалось сохранить архив вкладок
zen-tab-archive-toast-restore-failed = Не удалось восстановить вкладку из архива
zen-tab-archive-toast-save-failed = Не удалось сохранить изменения в архиве
zen-tab-archive-toast-load-failed = Не удалось загрузить архив вкладок
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [1] Вкладка исключена из автоархивации
   *[other] Исключено вкладок из автоархивации: { $tabCount }
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [1] Автоархивация снова включена для вкладки
   *[other] Автоархивация включена для вкладок: { $tabCount }
}
zen-tab-archive-toast-url-excluded = URL исключён из автоархивации
zen-tab-archive-toast-url-unexcluded = URL удалён из списка исключений
zen-tab-archive-toast-domain-excluded = { $domain } исключён из автоархивации
zen-tab-archive-toast-domain-unexcluded = { $domain } удалён из списка исключений

urlbar-search-mode-archived = Архив
zen-tab-archive-urlbar-placeholder =
    .placeholder = Поиск архивированных вкладок в этом пространстве
    .aria-label = Поиск архивированных вкладок в этом пространстве
zen-tab-archive-urlbar-badge = В архиве
zen-tab-archive-urlbar-badge-age = В архиве · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Поиск в архивированных вкладках
    .aria-label = Поиск в архивированных вкладках
zen-tab-archive-urlbar-action-search = Поиск в архивированных вкладках

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] Просмотреть { $tabCount } вкладку, ожидающую архивации
        [few] Просмотреть { $tabCount } вкладки, ожидающие архивации
        [many] Просмотреть { $tabCount } вкладок, ожидающих архивации
       *[other] Просмотреть { $tabCount } вкладки, ожидающей архивации
    }
    .aria-label = { $tabCount ->
        [one] { $tabCount } вкладка ожидает архивации
        [few] { $tabCount } вкладки ожидают архивации
        [many] { $tabCount } вкладок ожидают архивации
       *[other] { $tabCount } вкладки ожидают архивации
    }
zen-tab-archive-pending-button-suffix = в архив
zen-tab-archive-pending-panel-title = Ожидают проверки
zen-tab-archive-pending-sort-tooltip =
    .title = Сортировать ожидающие вкладки
zen-tab-archive-pending-sort-oldest = Дольше неактивны
zen-tab-archive-pending-sort-newest = Самые новые
zen-tab-archive-pending-sort-domain = Домен (А–Я)
zen-tab-archive-pending-sort-title = Заголовок (А–Я)
zen-tab-archive-pending-sort-item-oldest =
    .label = Дольше неактивны
zen-tab-archive-pending-sort-item-newest =
    .label = Самые новые
zen-tab-archive-pending-sort-item-domain =
    .label = Домен (А–Я)
zen-tab-archive-pending-sort-item-title =
    .label = Заголовок (А–Я)
zen-tab-archive-pending-select-all =
    .title = Выбрать или снять выделение со всех вкладок
zen-tab-archive-pending-select-all-label = Выбрать все
zen-tab-archive-pending-selected-count = Выбрано: { $count }
zen-tab-archive-pending-row-check =
    .title = Выбрать вкладку (Shift+клик для диапазона)
zen-tab-archive-pending-row-new =
    .title = Добавлено с последней проверки
zen-tab-archive-pending-scope-space = Это пространство ({ $count })
    .title = Показать ожидающие вкладки в текущем пространстве
zen-tab-archive-pending-scope-all = Все пространства ({ $count })
    .title = Показать ожидающие вкладки во всех пространствах
zen-tab-archive-pending-keep-all = Оставить все
    .title = Сбросить таймер неактивности для всех вкладок
zen-tab-archive-pending-keep-selected = Оставить ({ $tabCount })
    .title = Сбросить таймер неактивности для выбранных вкладок
zen-tab-archive-pending-delay-all =
    .title = Отложить автоархивацию на выбранное время
zen-tab-archive-pending-delay-all-label = Отложить
zen-tab-archive-pending-archive-all = { $tabCount ->
    [1] Архивировать (1)
   *[other] Архивировать все ({ $tabCount })
}
    .title = Переместить указанные вкладки в архив (можно отменить)
zen-tab-archive-pending-archive-selected = Архивировать ({ $tabCount })
    .title = Переместить выбранные вкладки в архив (можно отменить)
zen-tab-archive-pending-row-archive-now =
    .label = Архивировать сейчас
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [1] Оставить вкладку открытой
       *[other] Оставить разделённый вид открытым
    }
zen-tab-archive-pending-row-delay =
    .label = Отложить автоархивацию
zen-tab-archive-pending-row-pin =
    .label = Закрепить вкладку
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [1] Никогда не архивировать эту вкладку
       *[other] Никогда не архивировать разделённый вид
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Никогда не архивировать этот URL
zen-tab-archive-pending-row-exclude-domain =
    .label = Никогда не архивировать домен ({ $domain })
zen-tab-archive-pending-row-keep-tooltip =
    .title = Оставить вкладку открытой (сбросить таймер)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Закрепить вкладку
zen-tab-archive-pending-row-more-tooltip =
    .title = Другие действия
zen-tab-archive-delay-custom-title = Отложить автоархивацию
zen-tab-archive-delay-custom-prompt = Отложить автоархивацию на (напр.: 30m, 2h, 1d):
