# Zen Tab Archive (pt-BR)

zen-tab-archive-library-title = Abas arquivadas
zen-tab-archive-library-search =
    .placeholder = Pesquisar no arquivo…
zen-tab-archive-library-filter-title = Filtrar
zen-tab-archive-library-filter-space = Espaço
zen-tab-archive-library-filter-when = Quando foi arquivada?
zen-tab-archive-library-filter-reason = Origem
zen-tab-archive-library-filter-auto = Arquivada automaticamente
zen-tab-archive-library-filter-manual = Arquivada manualmente
zen-tab-archive-library-filter-clear = Limpar
zen-tab-archive-library-empty = Nenhuma aba arquivada ainda
zen-tab-archive-library-no-results = Nenhuma aba arquivada correspondente
zen-tab-archive-library-sweep-now =
    .label = Arquivar abas inativas agora
zen-tab-archive-library-restore-all =
    .label = Restaurar todas
zen-tab-archive-library-restore-matching =
    .label = Restaurar correspondências
zen-tab-archive-library-clear-all =
    .label = Limpar tudo
zen-tab-archive-library-clear-matching =
    .label = Limpar correspondências
zen-tab-archive-clear-all-prompt-title = Limpar todas as abas arquivadas?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [one] 1 aba arquivada será removida do seu arquivo.
   *[other] Todas as { $tabCount } abas arquivadas serão removidas do seu arquivo.
}
zen-tab-archive-clear-matching-prompt-title = Limpar abas arquivadas correspondentes?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [one] 1 aba arquivada correspondente será removida do seu arquivo.
   *[other] { $tabCount } abas arquivadas correspondentes serão removidas do seu arquivo.
}
zen-tab-archive-clear-prompt-accept = Limpar arquivo
zen-tab-archive-library-split-badge = Dividida ({ $count })
zen-tab-archive-library-group-restore = Restaurar ({ $tabCount })
zen-tab-archive-library-group-confirm = Confirmar ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [one] Arquivar aba
       *[other] Arquivar { $tabCount } abas
    }
zen-tab-archive-context-split =
    .label = Arquivar visualização dividida ({ $tabCount } abas)
zen-tab-archive-context-exclude =
    .label = Excluir do arquivamento automático
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [one] Esta aba
       *[other] Estas { $tabCount } abas
    }
zen-tab-archive-exclude-url =
    .label = Este URL
zen-tab-archive-exclude-domain =
    .label = Domínio ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [one] Reabrir última aba arquivada
       *[other] Reabrir última visualização dividida arquivada ({ $tabCount } abas)
    }
zen-tab-archive-context-badge-soon = Em breve
zen-tab-archive-context-badge-pending = Pendente

zen-tab-archive-workspace-menu =
    .label = Arquivo de abas
zen-tab-archive-workspace-default =
    .label = Usar padrão global ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Usar padrão global (Desativado)
zen-tab-archive-workspace-disabled =
    .label = Desativar arquivamento automático
zen-tab-archive-workspace-custom =
    .label = Personalizado…
zen-tab-archive-workspace-custom-active =
    .label = Personalizado ({ $duration })…
zen-tab-archive-workspace-custom-title = Duração personalizada de arquivamento automático
zen-tab-archive-workspace-custom-prompt = Arquivar abas inativas neste espaço após (ex.: 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Arquivar abas inativas no espaço
zen-tab-archive-workspace-archive-all =
    .label = Arquivar abas não fixadas no espaço
zen-tab-archive-workspace-show =
    .label = Mostrar abas arquivadas do espaço

zen-tab-archive-menubar-archive =
    .label = Arquivar aba
zen-tab-archive-menubar-list =
    .label = Abas arquivadas
zen-tab-archive-menubar-show =
    .label = Abrir biblioteca de arquivo
zen-tab-archive-menubar-empty =
    .label = Nenhuma aba arquivada

zen-tab-archive-row-restore =
    .title = Restaurar aba
zen-tab-archive-row-remove =
    .title = Excluir do arquivo

zen-tab-archive-row-menu-restore-split =
    .label = Restaurar visualização dividida ({ $tabCount } abas)
zen-tab-archive-row-menu-restore =
    .label = Restaurar aba
zen-tab-archive-row-menu-restore-background =
    .label = Restaurar em segundo plano
zen-tab-archive-row-menu-restore-current-space =
    .label = Restaurar no espaço atual
zen-tab-archive-row-menu-restore-to-space =
    .label = Restaurar no espaço
zen-tab-archive-row-menu-restore-keep =
    .label = Restaurar e manter no arquivo
zen-tab-archive-row-menu-restore-remove =
    .label = Restaurar e remover do arquivo
zen-tab-archive-row-menu-copy =
    .label = Copiar URL
zen-tab-archive-row-menu-remove =
    .label = Excluir

zen-tab-archive-toast-undo =
    .label = Desfazer
zen-tab-archive-toast-review =
    .label = Revisar
zen-tab-archive-toast-delay =
    .label = Adiar 1 h
zen-tab-archive-toast-keep =
    .label = Manter
zen-tab-archive-toast-pending = { $tabCount ->
    [one] 1 aba aguardando arquivamento
   *[other] { $tabCount } abas aguardando arquivamento
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [one] Arquivamento automático adiado em { $duration }
   *[other] Arquivamento automático adiado em { $duration } para { $tabCount } abas
}
zen-tab-archive-toast-kept = { $tabCount ->
    [one] Aba mantida aberta
   *[other] { $tabCount } abas mantidas abertas
}
zen-tab-archive-toast-archived = { $tabCount ->
    [one] Aba arquivada
   *[other] { $tabCount } abas arquivadas
}
zen-tab-archive-toast-restored = { $tabCount ->
    [one] 1 aba restaurada
   *[other] { $tabCount } abas restauradas
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [one] 1 aba inativa arquivada automaticamente
   *[other] { $tabCount } abas inativas arquivadas automaticamente
}
zen-tab-archive-toast-removed = Aba arquivada excluída
zen-tab-archive-toast-cleared = { $tabCount ->
    [one] 1 aba arquivada limpa
   *[other] { $tabCount } abas arquivadas limpas
}
zen-tab-archive-toast-none-inactive = Nenhuma aba inativa para arquivar
zen-tab-archive-toast-none-unpinned = Nenhuma aba não fixada neste espaço
zen-tab-archive-toast-invalid-duration = Duração inválida (use ex.: 30m, 12h, 2d)
zen-tab-archive-toast-failed = Não foi possível salvar as abas arquivadas
zen-tab-archive-toast-restore-failed = Não foi possível restaurar a aba arquivada
zen-tab-archive-toast-save-failed = Não foi possível salvar as alterações do arquivo
zen-tab-archive-toast-load-failed = Não foi possível carregar as abas arquivadas
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [one] Aba excluída do arquivamento automático
   *[other] { $tabCount } abas excluídas do arquivamento automático
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [one] Arquivamento automático reativado para a aba
   *[other] Arquivamento automático reativado para { $tabCount } abas
}
zen-tab-archive-toast-url-excluded = URL excluído do arquivamento automático
zen-tab-archive-toast-url-unexcluded = URL removido da lista de exclusão
zen-tab-archive-toast-domain-excluded = { $domain } excluído do arquivamento automático
zen-tab-archive-toast-domain-unexcluded = { $domain } removido da lista de exclusão

urlbar-search-mode-archived = Arquivadas
zen-tab-archive-urlbar-placeholder =
    .placeholder = Pesquisar abas arquivadas neste espaço
    .aria-label = Pesquisar abas arquivadas neste espaço
zen-tab-archive-urlbar-badge = Arquivada
zen-tab-archive-urlbar-badge-age = Arquivada · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Pesquisar abas arquivadas
    .aria-label = Pesquisar abas arquivadas
zen-tab-archive-urlbar-action-search = Pesquisar abas arquivadas

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [one] Revisar 1 aba aguardando arquivamento
       *[other] Revisar { $tabCount } abas aguardando arquivamento
    }
    .aria-label = { $tabCount ->
        [one] 1 aba aguardando arquivamento
       *[other] { $tabCount } abas aguardando arquivamento
    }
zen-tab-archive-pending-button-suffix = para arquivar
zen-tab-archive-pending-panel-title = Revisão pendente
zen-tab-archive-pending-sort-tooltip =
    .title = Ordenar abas pendentes
zen-tab-archive-pending-sort-oldest = Inativas há mais tempo
zen-tab-archive-pending-sort-newest = Mais recentes
zen-tab-archive-pending-sort-domain = Domínio (A–Z)
zen-tab-archive-pending-sort-title = Título (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Inativas há mais tempo
zen-tab-archive-pending-sort-item-newest =
    .label = Mais recentes
zen-tab-archive-pending-sort-item-domain =
    .label = Domínio (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Título (A–Z)
zen-tab-archive-pending-select-all =
    .title = Selecionar ou desmarcar todas as abas listadas
zen-tab-archive-pending-select-all-label = Selecionar todas
zen-tab-archive-pending-selected-count = { $count } selecionadas
zen-tab-archive-pending-row-check =
    .title = Selecionar aba (Shift+clique para intervalo)
zen-tab-archive-pending-row-new =
    .title = Adicionada desde a última revisão
zen-tab-archive-pending-scope-space = Este espaço ({ $count })
    .title = Mostrar abas pendentes no espaço atual
zen-tab-archive-pending-scope-all = Todos os espaços ({ $count })
    .title = Mostrar abas pendentes em todos os espaços
zen-tab-archive-pending-keep-all = Manter todas
    .title = Redefinir o cronômetro de inatividade para manter todas abertas
zen-tab-archive-pending-keep-selected = Manter ({ $tabCount })
    .title = Redefinir o cronômetro de inatividade para as abas selecionadas
zen-tab-archive-pending-delay-all =
    .title = Adiar o arquivamento automático pela duração escolhida
zen-tab-archive-pending-delay-all-label = Adiar
zen-tab-archive-pending-archive-all = { $tabCount ->
    [one] Arquivar (1)
   *[other] Arquivar todas ({ $tabCount })
}
    .title = Mover abas listadas para o arquivo agora (pode ser desfeito)
zen-tab-archive-pending-archive-selected = Arquivar ({ $tabCount })
    .title = Mover abas selecionadas para o arquivo agora (pode ser desfeito)
zen-tab-archive-pending-row-archive-now =
    .label = Arquivar agora
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [one] Manter aba aberta
       *[other] Manter visualização dividida aberta
    }
zen-tab-archive-pending-row-delay =
    .label = Adiar arquivamento automático
zen-tab-archive-pending-row-pin =
    .label = Fixar aba
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [one] Nunca arquivar esta aba
       *[other] Nunca arquivar visualização dividida
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Nunca arquivar este URL
zen-tab-archive-pending-row-exclude-domain =
    .label = Nunca arquivar domínio ({ $domain })
zen-tab-archive-pending-row-keep-tooltip =
    .title = Manter aba aberta (redefinir cronômetro)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Fixar aba
zen-tab-archive-pending-row-more-tooltip =
    .title = Mais ações
zen-tab-archive-delay-custom-title = Adiar arquivamento automático
zen-tab-archive-delay-custom-prompt = Adiar o arquivamento automático em (ex.: 30m, 2h, 1d):
