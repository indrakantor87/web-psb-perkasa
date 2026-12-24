# Rencana: Menambah Kategori **Trouble Jalur (TJ)**

Menu Trouble Ticket saat ini punya 2 kategori: **Trouble Ticket (TT)** dan **Preventive (PV)**.
Rencana ini menambahkan kategori ke-3: **Trouble Jalur (TJ)**.

## 1. Keputusan desain (terkunci)

| Aspek | Keputusan |
| --- | --- |
| Type tiket | **Satu type: `JALUR`** (seperti PV → `PREVENTIVE`). Dropdown Type otomatis terkunci. |
| Perhitungan dashboard | **Digabung ke Trouble** (non-PV). Tidak ada kartu/angka baru; TJ ikut terhitung sebagai Trouble Open/Close. |
| SLA | **Diatur manual via Settings** (halaman SLA sudah generik). Tetap perlu nilai fallback agar overdue tidak salah sebelum diatur. |
| Field tambahan | **Tidak perlu** kolom baru — memakai field yang sudah ada (User, WA, Maps, Paket, ONT, Jenis Gangguan, ODP, dsb). |
| Prefix ID default | `TJ/PKN/` (seri & nomor tiket terpisah sendiri, seperti PV). |

**Nilai fallback SLA yang diusulkan:** `JALUR = 3 hari` (bisa diubah di Settings → Trouble Ticket Durasi).

## 2. Kondisi saat ini (ringkas)

- Tabel `TroubleTicket` kolom `category` bertipe `TEXT` (sudah ada) → menambah nilai `'TJ'` **tidak butuh ALTER TABLE**.
- `type` disimpan sebagai teks; SLA per `type` di tabel `TroubleTicketSla`.
- ID tiket per kategori & periode: tabel `TroubleTicketIdConfigV2` (PK `id`+`category`), prefix default `TT/PKN/`, `PV/PKN/`.
- Klasifikasi "Trouble vs Preventive" di banyak tempat memakai pola **"bukan PV" → Trouble**; artinya TJ otomatis masuk Trouble (sesuai keputusan).
- Seri waktu khusus "TT" di Dashboard Manager memfilter `category = 'TT'` sehingga TJ belum ikut → perlu diselaraskan.

## 3. Perubahan per berkas

### Tahap 1 — Backend (API)

**a. [`src/app/api/trouble-tickets/route.ts`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/trouble-tickets/route.ts)**
- `type TicketCategory = 'TT' | 'PV'` → `'TT' | 'PV' | 'TJ'`.
- `normalizeCategory()`: tambah `if (raw === 'TJ') return 'TJ'`.
- `defaultPrefixForCategory()`: tambah `TJ → 'TJ/PKN/'`.
- Validasi kategori↔type (sekitar baris 723–727):
  - `category === 'TJ'` → `type` wajib `JALUR` (paksa/validasi).
  - `category === 'TT'` → `type` tidak boleh `PREVENTIVE` **dan tidak boleh `JALUR`**.
- `DEFAULT_SLA_DAYS` (baris 220): tambah `JALUR: 3`.
- `defaultSlaDaysExpr` (SQL CASE, baris 447–452): tambah `WHEN 'JALUR' THEN 3`.
- Ringkasan (`isPreventive`): **tidak perlu diubah** — TJ otomatis dihitung sebagai Trouble.

**b. [`src/app/api/trouble-tickets/import/route.ts`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/trouble-tickets/import/route.ts)**
- Samakan `TicketCategory`, `normalizeCategory`, `defaultPrefixForCategory` (TJ/PKN/).
- `parseCategoryFromCode()` (baris ~130): kenali prefix `TJ/` → kategori `TJ` (sebelumnya hanya PV/TT).

**c. [`src/app/api/trouble-ticket-id/route.ts`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/trouble-ticket-id/route.ts)**
- Tambah `'TJ'` di daftar kategori yang valid + default prefix `TJ/PKN/`.
- Baris ID untuk TJ akan dibuat otomatis saat pertama kali (`ensurePeriodIdRow`) memakai default prefix.

**d. [`src/app/api/cron/trouble-ticket-wa-reminder/route.ts`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/cron/trouble-ticket-wa-reminder/route.ts)**
- `SLA_DAYS` (baris 9): tambah `JALUR: 3` (atau selaras dengan fallback).

**e. Dashboard Manager — [`src/app/(dashboard)/page.tsx`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/(dashboard)/page.tsx)**
- `trouble_open` / `preventive_open` (baris 741–754): **sudah benar** (TJ non-PV → Trouble). Tidak diubah.
- Seri waktu `category = 'TT'` (baris 784 & 808): ubah menjadi `category <> 'PV'`
  (atau `category IN ('TT','TJ')`) agar TJ ikut dalam deret "Trouble".

**f. Dashboard NOC — [`src/app/api/noc-dashboard/route.ts`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/noc-dashboard/route.ts)**
- `trouble_active` (baris 97–100) memakai "bukan PV" → TJ otomatis ikut. **Tidak diubah.**

### Tahap 2 — Frontend (UI)

**[`src/components/TroubleTicketView.tsx`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TroubleTicketView.tsx)**
- Tipe union kategori: baris 18, 55, dan state `form.category` (438), `editingCategory` (454) → tambah `'TJ'`.
- `normalizeCategory()` lokal (baris 107): kenali `'TJ'`.
- Dropdown **Kategori** (baris 2206–2213): tambah `<option value="TJ">Trouble Jalur (TJ)</option>`.
- Dropdown **Type** (baris 2250–2265):
  - `disabled` juga saat `form.category === 'TJ'`.
  - Opsi: `category === 'TJ' ? ['JALUR'] : ...`.
  - Efek auto-set (baris 730–737): set `type='JALUR'` saat kategori jadi TJ, dan reset saat keluar.
- Dropdown type pada modal **Edit** (baris 2443–2448): perlakuan sama.
- Validasi submit (baris 769–774 & 867–874): pastikan TJ memakai type `JALUR` (bukan PREVENTIVE / bukan type TT).
- Label/badge kategori (baris 839–850, `inferredCategory`): tambah inferensi TJ.
- `getTroubleshootsTypeMeta()` (baris 300–307): tambah `JALUR → { label: 'TJ', ... }`.
- `DEFAULT_SLA_DAYS` (baris 103): tambah `JALUR: 3`.
- (Opsional) Ringkasan kartu dapat menambah chip kecil "TJ" bila ingin, tapi **tidak wajib** karena keputusan = gabung ke Trouble.

**[`src/components/TroubleTicketIdManager.tsx`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TroubleTicketIdManager.tsx)** (Settings → format ID)
- `type TicketCategory` + `defaultPrefixForCategory()` → tambah `TJ`/`TJ/PKN/`.
- Dropdown Kategori (baris ~113–121): tambah opsi `Trouble Jalur (TJ)`.

**[`src/components/TroubleTicketSlaManager.tsx`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TroubleTicketSlaManager.tsx)** (Settings → SLA)
- Tidak wajib diubah (generik). Opsional: `normalizeTypeLabel()` tambah `JALUR → 'Jalur'`.
- SLA `JALUR` ditambahkan/diatur manual oleh admin di halaman ini.

### Tahap 3 — Data & rilis

- **Tanpa migrasi tabel** (kolom `category` sudah TEXT).
- Update `CHANGELOG.md`.
- Jalankan: `npx tsc --noEmit`, `npx eslint`, `npm run build`.
- Uji manual:
  1. Buat tiket kategori **TJ** → ID terbentuk `TJ/PKN/<nn>.MM.YYYY/..` (prefix benar), type terkunci `JALUR`.
  2. Tiket TJ muncul di daftar & ikut terhitung "Open/Trouble" (bukan Preventive).
  3. Dashboard Manager & NOC: jumlah Trouble bertambah sesuai tiket TJ.
  4. Overdue TJ memakai SLA fallback 3 hari; setelah diatur di Settings, mengikuti nilai baru.
  5. Import/Export Excel memuat kolom kategori TJ dengan benar.

## 4. Risiko & catatan

- **Fallback SLA** default `ELSE 1` di SQL akan membuat TJ overdue dalam 1 hari bila tidak diubah → wajib menambah `WHEN 'JALUR' THEN 3`.
- Prefix TJ dibuat otomatis; admin bisa menyesuaikan lewat Settings.
- Data lama tidak terpengaruh (kategori lama tetap TT/PV).

## 5. Berkas yang tersentuh (ringkas)

1. `src/app/api/trouble-tickets/route.ts`
2. `src/app/api/trouble-tickets/import/route.ts`
3. `src/app/api/trouble-ticket-id/route.ts`
4. `src/app/api/cron/trouble-ticket-wa-reminder/route.ts`
5. `src/app/(dashboard)/page.tsx`
6. `src/components/TroubleTicketView.tsx`
7. `src/components/TroubleTicketIdManager.tsx`
8. (Opsional) `src/components/TroubleTicketSlaManager.tsx`
9. `CHANGELOG.md`
