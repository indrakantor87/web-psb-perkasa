# Rencana: Penghitungan **Kinerja Teknisi** (bersumber dari Ticket PSB)

Menyiapkan **fondasi data** di Ticket PSB sekarang, supaya fitur **Laporan Kinerja Teknisi** bisa dijalankan nanti **tanpa mengubah alur close** yang sudah berjalan.

> Status dokumen: **KEPUTUSAN FINAL — persiapan Ticket PSB sudah dieksekusi (G2+G3).**
> Ruang lingkup TAHAP INI: **hanya persiapan di Ticket PSB** (bukan membangun halaman laporan).
> Latar belakang: 1 PSB dikerjakan sampai **3 teknisi** (mis. `"A, B, C"`), termasuk teknisi **training/PKL** yang tidak ada di data karyawan → pencatatan berbasis **nama teks**.
> Keputusan pengguna: **tiap orang dapat 1 kredit**, **pakai kolom yang sudah ada (tanpa kolom baru)**, **rentang bebas**, **metrik = jumlah PSB selesai**, **saran nama (datalist) ya**, **tanpa penanda karyawan/non-karyawan**, **laporan sementara diakses CS**.

---

## 1. Tujuan

1. **Fondasi** mencatat "siapa mengerjakan PSB ini" secara rapi & konsisten, langsung dari alur close teknisi.
2. **Kinerja teknisi** dihitung dari data Ticket PSB (proxy: jumlah PSB selesai per nama teknisi).
3. **Minim perubahan di masa depan**: saat halaman laporan dibuat, tidak perlu mengubah skema/form/alur close lagi.

---

## 2. Konsep penghitungan

```
[Teknisi close PSB]  →  isi "Teknisi Pengerjaan" (1 wajib + 2 opsional)  →  tersimpan di Ticket
        │
        ▼
[Laporan Kinerja Teknisi]  →  ambil tiket status CLOSE pada periode
        │   pecah daftar nama teknisi  →  hitung jumlah PSB per nama (normalisasi nama)
        ▼
Tabel: Nama Teknisi | Jumlah PSB | (opsional: hari aktif, penanda karyawan/training/PKL)
```

**Metrik dasar:** jumlah PSB selesai per nama teknisi.
**Catatan penting:** `closedById` **tidak** dipakai untuk kinerja — kolom itu hanya mencatat **akun yang menutup**, bukan yang mengerjakan.

---

## 3. Kondisi saat ini (hasil riset kode)

| Aspek | Temuan | Implikasi |
| --- | --- | --- |
| Kolom teknisi | `Ticket.teknisi String?` menyimpan gabungan `"A, B, C"` saat close ([close/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/%5Bid%5D/close/route.ts)) | Data nama sudah tertampung, tetapi **format teks**, belum terstruktur |
| Form close | 3 input **teks bebas** (1 wajib + 2 opsional), boleh nama training/PKL ([PsbTicketCloseForm.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketCloseForm.tsx#L435-L458)) | Sudah benar; tinggal tambah **saran nama** agar konsisten |
| Kolom array | **Belum ada** kolom array nama teknisi | Kandidat persiapan utama (lihat G1) |
| Menu laporan | `REPORT_MENU_KEYS = ['cs-report','noc-report','laporan','sales-report']` ([access.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/access.ts#L32)) | Menu "Kinerja Teknisi" nanti ditempatkan di ekosistem ini |
| Data karyawan | `Employee` (name, position, subdivision, userId) — training/PKL **tidak ada** | Rekap harus jalan tanpa id karyawan; cukup nama |
| Evolusi skema | Pola `db-init.ts`: `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` + naikkan `DB_INIT_VERSION` ([db-init.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/db-init.ts#L18-L53)) | Menambah kolom baru murah & aman (tanpa migrasi formal) |
| Tabel | Model `Ticket` tanpa `@@map` → tabel fisik `"Ticket"` | Referensi SQL memakai `"Ticket"` |

---

## 4. Persiapan sekarang di Ticket PSB

> **Status eksekusi:** G2 & G3 **sudah diterapkan**. G1 **dibatalkan** (keputusan: pakai kolom yang sudah ada).

### ~~G1 — Kolom array `teknisiNames`~~ (DIBATALKAN)
Keputusan pengguna: **pakai kolom yang sudah ada** (`Ticket.teknisi`) → **tanpa kolom baru**.
- Nama teknisi tetap disimpan sebagai `"A, B, C"` di `Ticket.teknisi`.
- Laporan nanti mem-`split(',')` kolom ini (didukung **normalisasi** pada G3 agar konsisten).

### G2 — **Saran nama** di form close (datalist) ✅ DITERAPKAN
3 input nama teknisi kini memakai `<datalist>` berisi nama yang dikenal:
- Sumber: akun ber-role TEKNISI + nama yang pernah muncul di tiket sebelumnya.
- Endpoint baru: `GET /api/psb-tickets/technician-names` (bisa diakses teknisi & CS — `/api/users` tidak).
- Tetap **boleh ketik nama baru** (untuk training/PKL).
- **Alasan:** konsistensi nama = kunci akurasi kinerja.

### G3 — **Normalisasi nama** saat menyimpan ✅ DITERAPKAN
Di route close: `trim`, rapikan spasi ganda, buang duplikat (case-insensitive), batasi maks 3.
- Menjaga rekap kinerja stabil tanpa ketergantungan perilaku pengetikan pengguna.

> Tidak ada perubahan pada tampilan/kolom yang sudah ada. Persiapan ini **aditif**.

---

## 5. Rancangan fitur (dijalankan NANTI, bukan sekarang)

- **Menu** "Kinerja Teknisi" → grup **Operasional**, sejajar `cs-report` ([mobile-nav.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/mobile-nav.ts#L52)). Butuh: menu key baru + aturan akses di [access.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/access.ts). **Akses sementara: role CS.**
- **API** `GET /api/technician-reports?from=&to=` → agregasi per nama dengan **parsing kolom `teknisi`** (split koma + normalisasi). Pola mengikuti modul laporan yang ada (mis. `cs-report`).
- **UI** tabel: **Nama Teknisi · Jumlah PSB Selesai**. Filter **rentang tanggal bebas**. (Opsional ekspor.)
- **Kredit**: tiap teknisi yang ikut mengerjakan mendapat **1** (bukan ⅓).
- **Tanpa penanda** karyawan/training/PKL (keputusan pengguna).

---

## 6. Keputusan final (dari pengguna)

| # | Aspek | Keputusan |
| --- | --- | --- |
| D1 | Kredit untuk 3 teknisi | **Tiap orang dapat 1** |
| D2 | Penyimpanan | **Pakai kolom yang sudah ada** (`Ticket.teknisi`) — tanpa kolom baru |
| D3 | Periode laporan | **Rentang bebas** |
| D4 | Metrik | **Cukup jumlah PSB selesai** |
| D5 | Saran nama (datalist) | **Ya** |
| D6 | Penanda karyawan/non-karyawan | **Tidak perlu** |
| D7 | Hak akses laporan | **Sementara di CS dulu** |

---

## 7. Verifikasi setelah implementasi
- `npx tsc --noEmit` & `npm run lint` bersih; `npm test` hijau.
- Close 1 tiket dengan 3 nama → `teknisi = "A, B, C"` **dan** `teknisiNames = ["A","B","C"]`.
- Simulasi query agregasi: nama muncul 3× jika ikut di 3 tiket berbeda (atau sesuai D1).
- Uji normalisasi: `" budi "`, `"BUDI"`, `"Budi"` terhitung sebagai 1 orang.
- Data lama (sebelum perubahan) tetap tampil lewat kolom `teknisi`.

---

## 8. Yang TIDAK berubah
- Tampilan list/detail Ticket PSB (tetap membaca `teknisi`).
- Alur close & kolom existing (`closedById`, `installSn`, redaman, foto, ODP, `kmz`).
- Wajib isi minimal 1 nama teknisi (sudah diterapkan).
- Belum ada halaman/menu laporan pada tahap ini.
