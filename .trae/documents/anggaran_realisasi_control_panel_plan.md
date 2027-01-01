# Anggaran di Control Panel — Rencana vs Realisasi (Plan Eksekusi)

> Status: **DRAFT / menunggu persetujuan**. Belum ada kode yang diubah.
> Sumber: `C:\Users\user\Downloads\Anggaran Master_Plan_Eksekusi_2027_Perkasa_Networks.xlsx`
> Keputusan user:
> 1. **Rancangan dulu, belum coding.**
> 2. Sumber realisasi = **Import Excel**.
> 3. Kolom realisasi = **uang (Rp) DAN volume (QTT/Volume realisasi)**.
> 4. **Satu file** memuat rencana + realisasi (digabung).
> 5. Dasar status "Sesuai/tidak" = realisasi **s.d. bulan berjalan** vs rencana periode sama.
> 6. Pengisian realisasi hanya **Manager Pemasaran & Pelayanan**.

## 1. Masalah (kenapa terasa "beda")

Di web, tab **Control Panel → Rincian Bulanan** memakai judul kolom yang mencampur dua hal berbeda:

| Kolom di web sekarang | Sebenarnya artinya |
|---|---|
| Target | Rencana **KPI** (jumlah, mis. pelanggan) |
| **Realisasi** | Realisasi **KPI** (jumlah) — **bukan uang** |
| **Anggaran** | **Rencana** anggaran (Rp) — **bukan realisasi uang** |
| Selisih / Capaian | Selisih & capaian **KPI** |
| Status | Status **KPI** |

Akibatnya:
- Anggaran hanya punya **rencana** (dari Rincian Anggaran), **tidak ada realisasi uang**.
- Jadi pertanyaan "anggaran sudah terpakai berapa, sesuai atau tidak?" **tidak bisa dijawab**.
- Satu tabel memuat KPI dan Anggaran sekaligus → membingungkan.

Ekspektasi user (dan yang benar secara akuntansi):

1. **Plan** → rencana anggaran tahunan.
2. **Rincian anggaran untuk apa** → program/kegiatan.
3. **Quantity** → QTT/Volume.
4. **Realisasi** → realisasi uang per program, lalu dinilai **sesuai / tidak**.

Nomor 1–3 **sudah ada** di `AnnualPlanBudgetPanel` (persis mengikuti struktur Excel: `# | Program/Kegiatan | QTT/Volume | Jan–Des | Total`). Yang **belum ada hanya nomor 4**: realisasi uang.

## 2. Kondisi kode saat ini (temuan)

- **Rencana** tersimpan di 2 tabel: `psb_plan_budget_items` (program, volume) + `psb_plan_budget_item_months` (`itemId, month, amount`). Anggaran tahunan/bulanan divisi **diturunkan otomatis** dari total rincian (`syncDivisionBudgetFromItems`).
- **Impor rencana Excel** sudah ada: `src/app/api/annual-plan/budget-import/route.ts` → mengenali blok **RINCIAN**, kolom `SUB DIVISI / PROGRAM / QTT-VOLUME / Jan–Des`.
- **Realisasi yang ada saat ini hanya KPI**: `getAnnualPlanRealization()` (aktivasi PSB / restorasi isolir / ticket close / konten publish). **Tidak ada realisasi anggaran (uang).**
- `src/app/api/annual-plan/monitoring/route.ts` mengirim `months[] = { month, target, actual, budget, status }` — `budget` = rencana, `actual` = KPI. Tidak ada realisasi uang.
- `src/components/AnnualPlanControlPanel.tsx` hanya menampilkan KPI + rencana anggaran.
- Pemetaan sub-divisi: `resolveAnnualPlanDivisionFromLabel()` (Penjualan/Pemasaran→PENJUALAN, CS→CS_ADMIN, NOC/Trouble→NOC_TROUBLESHOOTS, Digital/Creator→CREATOR_DIGITAL).

**Kesimpulan:** solusi = **tambahkan Realisasi Anggaran (uang + volume) per item per bulan**, sumbernya **impor 1 file Excel (rencana + realisasi)**, lalu tampilkan **Control Panel Anggaran** dengan status sesuai/tidak. Blok KPI dipisah tegas dari blok Anggaran.

## 3. Keputusan desain

| Aspek | Keputusan | Alasan |
|---|---|---|
| Sumber realisasi | **Import 1 file Excel (rencana + realisasi sekaligus)** + **edit manual** | Sesuai keputusan user; satu berkas memuat semua |
| Kunci pencocokan realisasi | **`year + division + program`** (bukan `itemId`) | Tahan terhadap re-impor rencana yang mengganti id item (mode "Ganti semua") |
| Kolom realisasi | `actualAmount` (Rp) **dan** `actualVolume` (teks QTT/Volume realisasi) | Menjawab "quantity realisasi sesuai atau tidak" |
| Pemisahan tampilan | Blok **KPI** dan blok **Anggaran** dipisah tegas (judul + tabel sendiri) | Menghilangkan kebingungan "Realisasi vs Anggaran" |
| Dasar penilaian status | Realisasi **s.d. bulan berjalan** vs **Rencana periode yang sama** | "Sesuai/tidak" adil secara waktu |
| Wewenang | **Hanya Manager Pemasaran & Pelayanan** yang boleh mengisi/impor | Konsisten dengan `ensureMenuMutation(session, 'annual-plan')` |

## 4. Perubahan skema (DDL runtime, mengikuti `ensureAnnualPlanTables`)

Tabel baru **terpisah** dari rincian rencana, agar perubahan/re-impor rencana tidak menghapus realisasi:

```sql
CREATE TABLE IF NOT EXISTS psb_plan_budget_actuals (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL,
  division VARCHAR(40) NOT NULL,
  program VARCHAR(250) NOT NULL,
  month INTEGER NOT NULL,
  "actualAmount" BIGINT NOT NULL DEFAULT 0,
  "actualVolume" VARCHAR(150),          -- QTT/Volume realisasi (teks)
  note TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (year, division, program, month)
);
CREATE INDEX IF NOT EXISTS idx_psb_plan_budget_actuals_year_div
  ON psb_plan_budget_actuals (year, division);
```

- Ditambahkan di `ensureAnnualPlanTables()` (idempotent, tanpa migrasi manual — sesuai pola repo).
- Baris realisasi **dibuat saat impor** (bukan saat rencana disimpan). Item rencana tanpa baris realisasi → dianggap `0`.

### Kenapa kunci `(year, division, program)`, bukan `itemId`?

`upsertAnnualPlanBudgetItem()` melakukan `DELETE` lalu `INSERT` ulang `psb_plan_budget_item_months`, dan mode **"Ganti semua"** menghapus `psb_plan_budget_items` (id item berubah). Bila realisasi disimpan dengan `itemId`, realisasi akan **hilang** setiap kali rencana di-impor ulang. Dengan kunci `(year, division, program)`, realisasi tetap aman dan hanya dicocokkan berdasarkan nama program.

## 5. Template Excel (1 file: Rencana + Realisasi)

**Satu file** memuat rencana **dan** realisasi (mis. `Anggaran_Realisasi_2027_Perkasa.xlsx`).

**Header kolom yang dikenali:**

| Kelompok | Kolom | Alias yang diterima |
|---|---|---|
| Identitas | Sub-divisi | `SUB DIVISI`, `SUB-DIVISI`, `DIVISI`, `SUB DIV` |
| Identitas | Program/Kegiatan | `PROGRAM / KEGIATAN`, `PROGRAM`, `KEGIATAN` |
| Rencana | Volume (QTT/Volume) | `QTT / VOLUME`, `QTT`, `VOLUME`, `QTY`, `KUANTITAS` |
| Rencana | Anggaran Jan–Des | `Jan`…`Des`, atau `Rencana Jan`…, `Anggaran Jan`…, `Plan Jan`… |
| Realisasi | Volume realisasi | `QTT / VOLUME REALISASI`, `VOLUME REALISASI`, `QTT REALISASI` |
| Realisasi | Realisasi uang Jan–Des | `Realisasi Jan`…`Des`, `Actual Jan`…, `AKTUAL Jan`… |
| — | Total | `TOTAL`, `TOTAL ANGGARAN`, `TOTAL REALISASI` (diabaikan saat impor — dihitung otomatis) |

**Aturan pembacaan kolom bulan:** header berisi kata `REALISASI`/`ACTUAL`/`AKTUAL` → masuk kelompok **realisasi**; selain itu (termasuk `Jan` polos tanpa awalan) → kelompok **rencana**. Ini menjaga kompatibilitas dengan file rencana yang sudah dipakai sekarang.

**Contoh isi (mengikuti 22 item rincian Anda):**

| SUB DIVISI | PROGRAM / KEGIATAN | QTT / VOLUME | Jan | Feb | … | Des | QTT / VOLUME REALISASI | Realisasi Jan | Realisasi Feb | … | Realisasi Des |
|---|---|---|---|---:|---:|---|---:|---|---:|---:|---|---:|
| Penjualan-Pemasaran | Event Mingguan (CFD) | 4x/bulan | 400.000 | 400.000 | … | 0 | 3x/bln | 300.000 | 300.000 | … | 0 |
| Penjualan-Pemasaran | Iklan Berbayar (Meta Ads) | 16 hari/4 minggu | 1.500.000 | 1.800.000 | … | 0 | 14 hari | 1.300.000 | 1.500.000 | … | 0 |
| CS | … | … | … | … | … | … | … | … | … | … | … |
| NOC & Troubleshoots | … | … | … | … | … | … | … | … | … | … | … |
| Digital Creator | … | … | … | … | … | … | … | … | … | … | … |

**Aturan impor:**
- **Mode Gabung** → hanya baris di file yang diperbarui (rencana & realisasi); baris lain dibiarkan.
- **Mode Ganti semua** → seluruh rencana **dan** realisasi tahun terkait dikosongkan dulu, lalu impor.
- **Header valid** bila ada kolom Program + minimal 8 kolom bulan rencana **atau** 8 kolom bulan realisasi (mendukung file rencana-saja, realisasi-saja, maupun gabungan).
- **Pencocokan**: baris dicocokkan ke item rencana lewat `division + program` (trim, case-insensitive).
  - Cocok → rencana (bila ada) & realisasi (bila ada) disimpan.
  - Ada realisasi tapi **tidak ada** item rencana yang cocok → baris **dilewati** untuk bagian realisasi dan dilaporkan (`skipped`), agar realisasi tidak "yatim". *(Bila file sekaligus memuat kolom rencana, item rencana akan dibuat lebih dulu sehingga realisasi tetap bisa masuk.)*
- Angka negatif/tanggal di sel → dinormalkan ke `0` (pakai `toCellAmount` yang sudah ada).
- Blok **REKAP** di atas judul "RINCIAN" tetap diabaikan (mencegah nilai ganda).
- Deteksi tahun dari nama file/sheet/judul memakai `detectAnnualPlanYear()` yang sudah ada.

## 6. Perubahan API / service

1. **Ubah** — `src/app/api/annual-plan/budget-import/route.ts` (bukan route baru)
   - Ekstrak logika parser ke util bersama `src/lib/annual-plan-excel.ts` (mis. `parseAnnualPlanBudgetSheet(aoa)` → `{ planColumns, actualColumns, rows }`).
   - `buildColumnMap` menghasilkan **dua** peta bulan: `planMonths` & `actualMonths`, plus peta kolom `volume` (rencana) & `actualVolume`.
   - `isBudgetHeader` menjadi valid bila ada kolom program **dan** (`planMonths` ≥ 8 **atau** `actualMonths` ≥ 8).
   - Hasil impor mengirim ringkasan: `{ ok, skipped, fail, year, detectedYear }` (bagian skema tetap mendukung rencana-saja).

2. `src/lib/annual-plan-service.ts`
   - `upsertAnnualPlanBudgetItem()` **dikembalikan id-nya** agar realisasi bisa ditautkan setelah item dibuat.
   - `importAnnualPlanBudget()` diperluas: setelah item rencana di-upsert, bila baris punya data realisasi → `saveAnnualPlanBudgetRealisasi()`.
   - `listAnnualPlanBudgetActuals(year, division)` → peta `program → { month → { amount, volume } }`.
   - `saveAnnualPlanBudgetRealisasi({ year, division, program, actualVolume, months })` (untuk impor & edit manual).
   - `getAnnualPlanBudgetSummary(year, division)` → total `plan`, `actual`, `remaining`, `absorptionPct` (setahun & per bulan).

3. `src/app/api/annual-plan/monitoring/route.ts`
   - Tambahkan realisasi anggaran per bulan + totals: `{ budgetPlan, budgetActual, budgetRemaining, absorptionPct }`.
   - (Opsional) endpoint `budget-monitoring` bila ingin tabel per-item terpisah.

4. `src/app/api/annual-plan/budget-items/route.ts` (opsional)
   - Bila edit realisasi manual di form item: terima `months[].actualAmount` + `actualVolume`, simpan ke `psb_plan_budget_actuals`.

## 7. Mockup UI

### 7.1 Tab Control Panel — struktur setelah perubahan

```
Tab: [ Peta Target Desa ] [ Control Panel ]

Section A — KPI (sudah ada, diberi judul tegas)
  Kartu: Total Target Bulanan | Realisasi <KPI> | Pencapaian | Sisa Target
  Grafik: Target (bar) vs Realisasi KPI (line)
  Tabel Rincian Bulanan KPI: Bulan | Target | Realisasi KPI | Selisih | Capaian | Status
  ⚠ hapus kolom "Anggaran" dari tabel KPI (dipindah ke Section B)

Section B — Anggaran (BARU)
  A. Kartu ringkasan anggaran:
     [ Total Rencana ]  [ Total Realisasi ]  [ % Serap ]  [ Sisa Anggaran ]
  B. Tabel per Program (baru):
     # | Program/Kegiatan | QTT/Volume (rencana→realisasi) | Rencana (Rp) | Realisasi (Rp) | Sisa (Rp) | %Serap | Status | Aksi
     Baris TOTAL di footer.
  C. Tabel realisasi per Bulan (WAJIB — dikonfirmasi user):
     Bulan | Rencana | Realisasi | Selisih | %Serap | Status
  D. Tombol: [ Impor Excel (Rencana + Realisasi) ]  (mode Gabung/Ganti semua)
  E. Edit manual realisasi (WAJIB — dikonfirmasi user):
     - Form per item: input QTT/Volume realisasi (teks) + nominal realisasi Jan–Des (Rp)
     - Tombol "Isi/Edit Realisasi" pada baris item (ikon pensil), tersimpan ke psb_plan_budget_actuals
```

### 7.2 Contoh tampilan Tabel per Program

Kolom **volume** menampilkan "rencana → realisasi" agar langsung terlihat sesuai/tidak:

| # | Program/Kegiatan | QTT/Volume (rencana → realisasi) | Rencana (Rp) | Realisasi (Rp) | Sisa (Rp) | %Serap | Status |
|---:|---|---|---:|---:|---:|---:|---|
| 1 | Event Mingguan (CFD) | 4x/bulan → 3x/bulan | 4.800.000 | 3.200.000 | 1.600.000 | 67% | Di bawah |
| 2 | Iklan Berbayar (Meta Ads) | 16 hari → 14 hari | 13.000.000 | 9.500.000 | 3.500.000 | 73% | Di bawah |
| 3 | … | … | … | … | … | … | Sesuai |
| | **TOTAL** | | **423.260.000** | **…** | **…** | **…%** | |

### 7.3 Aturan Status (sesuai/tidak)

Dibandingkan terhadap **Rencana periode berjalan** (bukan rencana setahun penuh), agar adil di bulan awal:

- `expected = Rencana bulan 1 … s.d. bulan berjalan`.
- `rasio = Realisasi s.d. sekarang / expected`.
- **Sesuai** → `rasio` 90–110%.
- **Mendekati** → `rasio` 70–90%.
- **Di bawah** → `rasio` < 70%.
- **Over anggaran** → Realisasi (setahun) > Rencana setahun (beri warna mencolok / merah).
- Bila `expected = 0` → **Belum berjalan**.

> Sama seperti blok KPI yang sudah membedakan bulan "sudah berjalan", anggaran pun hanya dinilai untuk bulan yang sudah lewat.

### 7.4 Contoh tampilan Tabel Realisasi per Bulan

Hanya bulan **s.d. berjalan** yang bernilai; bulan belum berjalan kosong (—).

| Bulan | Rencana (Rp) | Realisasi (Rp) | Selisih (Rp) | %Serap | Status |
|---|---:|---:|---:|---:|---|
| Jan | 35.000.000 | 32.500.000 | -2.500.000 | 93% | Sesuai |
| Feb | 35.000.000 | 30.000.000 | -5.000.000 | 86% | Mendekati |
| Mar | 36.000.000 | 20.000.000 | -16.000.000 | 56% | Di bawah |
| Apr | 36.000.000 | — | — | — | Belum berjalan |
| … | … | … | … | … | … |
| **Total** | **423.260.000** | **82.500.000** | **-23.500.000** | **…%** | |

## 8. File yang akan disentuh (saat implementasi)

| File | Perubahan |
|---|---|
| `src/lib/annual-plan-schema.ts` | Tambah tabel `psb_plan_budget_actuals` + index |
| `src/lib/annual-plan-service.ts` | List/save realisasi + perluas `importAnnualPlanBudget` + ringkasan anggaran |
| `src/lib/annual-plan-excel.ts` *(baru)* | Utama: parser Excel dengan peta kolom **rencana + realisasi** |
| `src/app/api/annual-plan/budget-import/route.ts` | Baca kolom realisasi & volume realisasi (1 file) |
| `src/app/api/annual-plan/monitoring/route.ts` | Kirim realisasi anggaran per bulan & totals |
| `src/app/api/annual-plan/budget-items/route.ts` | Terima & simpan realisasi manual (`months[].actualAmount`, `actualVolume`) |
| `src/components/AnnualPlanControlPanel.tsx` | Pisah blok KPI vs blok Anggaran; tabel per program + Tabel Realisasi per Bulan |
| `src/components/AnnualPlanBudgetPanel.tsx` | Tombol Impor 1 file (rencana + realisasi) + form **edit realisasi manual** |
| `src/components/AnnualPlanView.tsx` | Sesuaikan teks judul "Rincian Bulanan" → "Rincian Bulanan KPI" |
| `CHANGELOG.md` | Catatan fitur |

## 9. Rencana implementasi bertahap

1. **Tahap 1 — Skema & service**: tabel `psb_plan_budget_actuals`, fungsi list/save/summary; perluas `importAnnualPlanBudget` agar menampung realisasi.
2. **Tahap 2 — Parser & impor 1 file**: ekstrak `annual-plan-excel.ts`, perbarui `budget-import` (dua peta kolom bulan + volume realisasi).
3. **Tahap 3 — Control Panel Anggaran**: kartu ringkasan + Tabel per Program + **Tabel Realisasi per Bulan** + status; pisahkan dari blok KPI.
4. **Tahap 4 — Edit manual realisasi** (form per item: volume realisasi + nominal Jan–Des) via `budget-items`.
5. **Tahap 5 — Verifikasi**: `npx tsc --noEmit`, `npm run lint`, `npm test`.

## 10. Keputusan akhir (sudah dikonfirmasi user)

| Pertanyaan | Keputusan |
|---|---|
| Realisasi QTT/Volume | **Ya** — tambah `actualVolume` |
| File Excel | **Digabung 1 file** (rencana + realisasi) |
| Dasar status "Sesuai" | **S.d. bulan berjalan** vs rencana periode sama |
| Wewenang mengisi | **Hanya Manager Pemasaran & Pelayanan** |
| Tabel Realisasi per Bulan | **Ya, ditampilkan** (§7.1-C, §7.4) |
| Edit manual realisasi | **Ya, diaktifkan** (§7.1-E, §9 Tahap 4) |
| Ambang status | **Disetujui** — 90–110% Sesuai, 70–90% Mendekati, <70% Di bawah (§7.3) |

> **Status: RANCANGAN FINAL — siap dieksekusi. Menunggu perintah "mulai implementasi" (belum ada kode yang diubah).**
