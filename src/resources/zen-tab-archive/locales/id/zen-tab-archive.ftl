# Zen Tab Archive (id)

zen-tab-archive-library-title = Tab Arsip
zen-tab-archive-library-search =
    .placeholder = Cari Arsip…
zen-tab-archive-library-filter-title = Filter
zen-tab-archive-library-filter-space = Ruang
zen-tab-archive-library-filter-when = Kapan diarsipkan?
zen-tab-archive-library-filter-reason = Sumber
zen-tab-archive-library-filter-auto = Auto-arsip
zen-tab-archive-library-filter-manual = Diarsipkan manual
zen-tab-archive-library-filter-clear = Bersihkan
zen-tab-archive-library-empty = Belum ada tab yang diarsipkan
zen-tab-archive-library-no-results = Tidak ada tab arsip yang cocok
zen-tab-archive-library-sweep-now =
    .label = Arsipkan tab inaktif sekarang
zen-tab-archive-library-restore-all =
    .label = Pulihkan semua tab yang diarsipkan
zen-tab-archive-library-restore-matching =
    .label = Pulihkan tab yang cocok
zen-tab-archive-library-clear-all =
    .label = Bersihkan semua tab yang diarsipkan
zen-tab-archive-library-clear-matching =
    .label = Bersihkan tab yang cocok
zen-tab-archive-clear-all-prompt-title = Bersihkan semua tab yang diarsipkan?
zen-tab-archive-clear-all-prompt-message = { $tabCount ->
    [1] 1 tab arsip akan dihapus dari arsip Anda.
   *[other] Semua { $tabCount } tab arsip akan dihapus dari arsip Anda.
}
zen-tab-archive-clear-matching-prompt-title = Bersihkan tab arsip yang cocok?
zen-tab-archive-clear-matching-prompt-message = { $tabCount ->
    [1] 1 tab arsip yang cocok akan dihapus dari arsip Anda.
   *[other] { $tabCount } tab arsip yang cocok akan dihapus dari arsip Anda.
}
zen-tab-archive-clear-prompt-accept = Bersihkan Arsip
zen-tab-archive-library-split-badge = Split ({ $count })
zen-tab-archive-library-group-restore = Pulihkan ({ $tabCount })
zen-tab-archive-library-group-confirm = Konfirmasi ({ $tabCount })

zen-tab-archive-context-menu =
    .label = { $tabCount ->
        [1] Arsipkan Tab
       *[other] Arsipkan { $tabCount } Tab
    }
zen-tab-archive-context-split =
    .label = Arsipkan Split View ({ $tabCount } Tab)
zen-tab-archive-context-exclude =
    .label = Kecualikan dari Auto-arsip
zen-tab-archive-exclude-tab =
    .label = { $tabCount ->
        [1] Tab Ini
       *[other] { $tabCount } Tab Ini
    }
zen-tab-archive-exclude-url =
    .label = URL Ini
zen-tab-archive-exclude-domain =
    .label = Domain ({ $domain })
zen-tab-archive-context-undo =
    .label = { $tabCount ->
        [1] Buka Kembali Tab Arsip Terakhir
       *[other] Buka Kembali Split Arsip Terakhir ({ $tabCount } Tab)
    }
zen-tab-archive-context-badge-soon = Segera
zen-tab-archive-context-badge-pending = Menunggu

zen-tab-archive-workspace-menu =
    .label = Tab Arsip
zen-tab-archive-workspace-default =
    .label = Ikuti Pengaturan Global ({ $duration })
zen-tab-archive-workspace-default-off =
    .label = Ikuti Pengaturan Global (Nonaktif)
zen-tab-archive-workspace-disabled =
    .label = Nonaktifkan Auto-arsip
zen-tab-archive-workspace-custom =
    .label = Kustom…
zen-tab-archive-workspace-custom-active =
    .label = Kustom ({ $duration })…
zen-tab-archive-workspace-custom-title = Durasi Auto-arsip Kustom
zen-tab-archive-workspace-custom-prompt = Arsipkan tab inaktif di Ruang ini setelah (mis. 30m, 12h, 2d, 1w):
zen-tab-archive-workspace-sweep =
    .label = Arsipkan Tab Inaktif di Ruang Ini
zen-tab-archive-workspace-archive-all =
    .label = Arsipkan Semua Tab Non-Sematan di Ruang Ini
zen-tab-archive-workspace-show =
    .label = Tampilkan Tab Arsip untuk Ruang Ini

zen-tab-archive-menubar-archive =
    .label = Arsipkan Tab
zen-tab-archive-menubar-list =
    .label = Tab Arsip
zen-tab-archive-menubar-show =
    .label = Buka Pustaka Arsip
zen-tab-archive-menubar-empty =
    .label = Tidak ada tab arsip

zen-tab-archive-row-restore =
    .title = Pulihkan tab
zen-tab-archive-row-remove =
    .title = Hapus dari arsip

zen-tab-archive-row-menu-restore-split =
    .label = Pulihkan Split View ({ $tabCount } tab)
zen-tab-archive-row-menu-restore =
    .label = Pulihkan Tab
zen-tab-archive-row-menu-restore-background =
    .label = Pulihkan di Latar Belakang
zen-tab-archive-row-menu-restore-current-space =
    .label = Pulihkan di Ruang Saat Ini
zen-tab-archive-row-menu-restore-to-space =
    .label = Pulihkan ke Ruang
zen-tab-archive-row-menu-restore-keep =
    .label = Pulihkan & Simpan di Arsip
zen-tab-archive-row-menu-restore-remove =
    .label = Pulihkan & Hapus dari Arsip
zen-tab-archive-row-menu-copy =
    .label = Salin URL
zen-tab-archive-row-menu-remove =
    .label = Hapus

zen-tab-archive-toast-undo =
    .label = Urungkan
zen-tab-archive-toast-review =
    .label = Review
zen-tab-archive-toast-delay =
    .label = Tunda 1 jam
zen-tab-archive-toast-keep =
    .label = Pertahankan
zen-tab-archive-toast-pending = { $tabCount ->
    [1] 1 tab menunggu diarsipkan
   *[other] { $tabCount } tab menunggu diarsipkan
}
zen-tab-archive-toast-delayed = { $tabCount ->
    [1] Auto-arsip ditunda selama { $duration }
   *[other] Auto-arsip untuk { $tabCount } tab ditunda selama { $duration }
}
zen-tab-archive-toast-kept = { $tabCount ->
    [1] Tab dipertahankan tetap terbuka
   *[other] { $tabCount } tab dipertahankan tetap terbuka
}
zen-tab-archive-toast-archived = { $tabCount ->
    [1] Tab diarsipkan
   *[other] { $tabCount } tab diarsipkan
}
zen-tab-archive-toast-restored = { $tabCount ->
    [1] 1 tab dipulihkan
   *[other] { $tabCount } tab dipulihkan
}
zen-tab-archive-toast-auto-archived = { $tabCount ->
    [1] 1 tab inaktif diarsipkan otomatis
   *[other] { $tabCount } tab inaktif diarsipkan otomatis
}
zen-tab-archive-toast-removed = Tab arsip dihapus
zen-tab-archive-toast-cleared = { $tabCount ->
    [1] 1 tab arsip dibersihkan
   *[other] { $tabCount } tab arsip dibersihkan
}
zen-tab-archive-toast-none-inactive = Tidak ada tab inaktif untuk diarsipkan
zen-tab-archive-toast-none-unpinned = Tidak ada tab non-sematan di Ruang ini
zen-tab-archive-toast-invalid-duration = Durasi tidak valid (gunakan mis. 30m, 12h, 2d)
zen-tab-archive-toast-failed = Gagal menyimpan tab arsip
zen-tab-archive-toast-restore-failed = Gagal memulihkan tab arsip
zen-tab-archive-toast-save-failed = Gagal menyimpan perubahan arsip
zen-tab-archive-toast-load-failed = Gagal memuat tab arsip
zen-tab-archive-toast-tab-excluded = { $tabCount ->
    [1] Tab dikecualikan dari auto-arsip
   *[other] { $tabCount } tab dikecualikan dari auto-arsip
}
zen-tab-archive-toast-tab-unexcluded = { $tabCount ->
    [1] Auto-arsip diaktifkan kembali untuk tab ini
   *[other] Auto-arsip diaktifkan kembali untuk { $tabCount } tab
}
zen-tab-archive-toast-url-excluded = URL dikecualikan dari auto-arsip
zen-tab-archive-toast-url-unexcluded = URL dihapus dari daftar pengecualian
zen-tab-archive-toast-domain-excluded = { $domain } dikecualikan dari auto-arsip
zen-tab-archive-toast-domain-unexcluded = { $domain } dihapus dari daftar pengecualian

urlbar-search-mode-archived = Arsip
zen-tab-archive-urlbar-placeholder =
    .placeholder = Cari tab arsip di Ruang ini
    .aria-label = Cari tab arsip di Ruang ini
zen-tab-archive-urlbar-badge = Arsip
zen-tab-archive-urlbar-badge-age = Arsip · { $age }
zen-tab-archive-one-off =
    .tooltiptext = Cari tab arsip
    .aria-label = Cari tab arsip
zen-tab-archive-urlbar-action-search = Cari tab arsip

zen-tab-archive-pending-button =
    .title = { $tabCount ->
        [1] Review 1 tab yang menunggu diarsipkan
       *[other] Review { $tabCount } tab yang menunggu diarsipkan
    }
    .aria-label = { $tabCount ->
        [1] 1 tab menunggu diarsipkan
       *[other] { $tabCount } tab menunggu diarsipkan
    }
zen-tab-archive-pending-button-suffix = utk diarsipkan
zen-tab-archive-pending-panel-title = Menunggu Review
zen-tab-archive-pending-sort-tooltip =
    .title = Urutkan tab tertunda
zen-tab-archive-pending-sort-oldest = Terlama
zen-tab-archive-pending-sort-newest = Terbaru
zen-tab-archive-pending-sort-domain = Domain (A–Z)
zen-tab-archive-pending-sort-title = Judul (A–Z)
zen-tab-archive-pending-sort-item-oldest =
    .label = Terlama
zen-tab-archive-pending-sort-item-newest =
    .label = Terbaru
zen-tab-archive-pending-sort-item-domain =
    .label = Domain (A–Z)
zen-tab-archive-pending-sort-item-title =
    .label = Judul (A–Z)
zen-tab-archive-pending-select-all =
    .title = Pilih atau batalkan semua tab di daftar
zen-tab-archive-pending-select-all-label = Pilih semua
zen-tab-archive-pending-selected-count = { $count } dipilih
zen-tab-archive-pending-row-check =
    .title = Pilih tab (Shift+klik untuk rentang)
zen-tab-archive-pending-row-new =
    .title = Ditambahkan sejak review terakhir
zen-tab-archive-pending-scope-space = Ruang Ini ({ $count })
    .title = Tampilkan tab tertunda di Ruang saat ini
zen-tab-archive-pending-scope-all = Semua Ruang ({ $count })
    .title = Tampilkan tab tertunda di semua Ruang
zen-tab-archive-pending-keep-all = Pertahankan Semua
    .title = Atur ulang pewaktu inaktif agar semua tab tetap terbuka
zen-tab-archive-pending-keep-selected = Pertahankan ({ $tabCount })
    .title = Atur ulang pewaktu inaktif untuk tab terpilih
zen-tab-archive-pending-delay-all =
    .title = Tunda auto-arsip selama durasi tertentu
zen-tab-archive-pending-delay-all-label = Tunda
zen-tab-archive-pending-archive-all = { $tabCount ->
    [1] Arsipkan (1)
   *[other] Arsipkan Semua ({ $tabCount })
}
    .title = Pindahkan tab di daftar ke Arsip sekarang (dapat diurungkan)
zen-tab-archive-pending-archive-selected = Arsipkan ({ $tabCount })
    .title = Pindahkan tab terpilih ke Arsip sekarang (dapat diurungkan)
zen-tab-archive-pending-row-archive-now =
    .label = Arsipkan Sekarang
zen-tab-archive-pending-row-keep =
    .label = { $tabCount ->
        [1] Pertahankan Tab Terbuka
       *[other] Pertahankan Split Terbuka
    }
zen-tab-archive-pending-row-delay =
    .label = Tunda Auto-arsip
zen-tab-archive-pending-row-pin =
    .label = Sematkan Tab
zen-tab-archive-pending-row-exclude-tab =
    .label = { $tabCount ->
        [1] Jangan Auto-arsipkan Tab Ini
       *[other] Jangan Auto-arsipkan Split View Ini
    }
zen-tab-archive-pending-row-exclude-url =
    .label = Jangan Auto-arsipkan URL Ini
zen-tab-archive-pending-row-exclude-domain =
    .label = Jangan Auto-arsipkan Domain ({ $domain })
zen-tab-archive-pending-row-keep-tooltip =
    .title = Pertahankan tab tetap terbuka (reset pewaktu)
zen-tab-archive-pending-row-pin-tooltip =
    .title = Sematkan tab
zen-tab-archive-pending-row-more-tooltip =
    .title = Tindakan lainnya
zen-tab-archive-delay-custom-title = Tunda Auto-arsip
zen-tab-archive-delay-custom-prompt = Tunda auto-arsip selama (mis. 30m, 2h, 1d):
