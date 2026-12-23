# Master Plan & Monitoring — Manager Pemasaran & Pelayanan (Plan Eksekusi)

> Status: **DRAFT / menunggu perintah eksekusi**. Dokumen ini adalah rancangan lengkap supaya saat dieksekusi, langkah-langkahnya sudah jelas. Belum ada kode yang diubah.

## 1. Permintaan (Request Summary)

Manager Pemasaran & Pelayanan perlu:
1. **Memasukkan plan tahunan** (contoh: `Master_Plan_Eksekusi_2027_Perkasa_Networks.xlsx`, 6 sheet).
2. **Pemantauan progress per bulan** (target vs realisasi).
3. **Peringatan otomatis** bila ada yang tidak sesuai.

## 2. Keputusan Desain (sudah disepakati)

| Aspek | Keputusan |
|---|---|
| Cara input plan | **Import Excel + edit manual** (upload `.xlsx` lalu bisa dilengkapi/diedit di web) |
| Cakupan | **Semua 6 sheet** (Control Panel, Target & Perijinan, Kalender Event, Baliho, Pasukan, Anggaran) |
| Sumber realisasi | **Hybrid**: default otomatis dari data PSB sistem, bisa **dikoreksi** manual |
| Basis realisasi | **Semua PSB perusahaan** (semua `Ticket` terpasang, tak pandang marketing) |
| Jenis peringatan | (a) realisasi < target bulanan, (b) desa/event belum siap, (c) anggaran over, (d) progress belum diisi |
| Akses | Hanya **Manager Pemasaran & Pelayanan** yang bisa input; ADMIN/DEVELOPER lihat-saja |

## 3. Repository Research (temuan kode saat ini)

- **Identifikasi role manager** sudah ada: `isMarketingServiceManager(role, position, division)` di `src/lib/access.ts` (role ∈ MARKETING/CS/ADMIN_CS/NOC/CREATOR_DIGITAL + position `manager` + divisi `Pemasaran dan Pelayanan`).
- **Menu/link navigasi** dipusatkan di `src/lib/access.ts` (`AppMenuKey`, `getAccessibleMenus`, `getMenuHref`, `canAccessMenu`, `canShowMenuInNavigation`, `canMutateMenu`) lalu dirender di `src/components/Sidebar.tsx` dan `src/lib/mobile-nav.ts`.
- **Halaman role** dibuat sebagai server component yang cek `getSession()` + `canAccessMenu()` lalu render komponen client, contoh `src/app/(dashboard)/manager-reports/page.tsx`.
- **API route** pakai pola: `export const runtime = 'nodejs'`, `getSession()`, helper `ensureMenuAccess/ensureMenuMutation` dari `src/lib/access-server.ts`, dan `prisma` dari `src/lib/prisma`.
- **Tidak ada folder `prisma/migrations`** & script `dev`/`build` hanya `prisma generate` → pembuatan tabel dilakukan lewat **DDL runtime** (`CREATE TABLE IF NOT EXISTS`), lihat pola `src/lib/field-checkpoint-schema.ts` (fungsi `ensureFieldCheckpointTablesOnce`).
- **Sumber realisasi otomatis** sudah tersedia & teruji: `Ticket.installedDate` dipakai dashboard untuk rekap aktivasi bulanan (`src/app/(dashboard)/page.tsx` baris ~557) dan `division-performance`. Definisi = `COUNT(*)` tiket dengan `installedDate` pada bulan tsb (pakai offset Jakarta).
- **Excel parser** sudah tersedia: dependency `xlsx` (0.18.5) dan `exceljs`, dipakai di modul impor lain.

## 4. Struktur Data (Prisma + DDL runtime)

Tambah 7 model ke `prisma/schema.prisma` **dan** fungsi `ensureMasterPlanTablesOnce()` (DDL `CREATE TABLE IF NOT EXISTS`) mengikuti pola `field-checkpoint-schema.ts`.

### 4.1 `MasterPlan` (header)
```
id, year (Int), division (default "Pemasaran dan Pelayanan"), title?, totalTargetUser (Int),
notes?, createdById?, createdAt, updatedAt
@@unique([year, division])
```

### 4.2 `MasterPlanMonthlyTarget` — Sheet 1 (Control Panel)
```
id, planId, month (1..12),
targetUser Int,            // Target Wajib Perusahaan (User)
plannedUser Int,           // Rencana Terpetakan di Desa (User)
systemActualUser Int?,     // dihitung otomatis dari Ticket (tidak disimpan permanen / cache)
overrideActualUser Int?,   // koreksi manual manager
note String?
@@unique([planId, month])
```
> Realisasi efektif = `overrideActualUser ?? systemActualUser ?? 0`. Gap = realisasi − targetUser.

### 4.3 `MasterPlanVillage` — Sheet 2 (Target & Perijinan)
```
id, planId, no Int, kecamatan, villageName,
statusArea?, permitStatus?, permitPic?, permitDeadline DateTime?, networkStatus?,
openSalesTarget String? (mis. "Mei 2027"),
monthlyTarget Int[] (12 angka Jan..Des), totalTarget Int, potentialKK Int?, notes?
```

### 4.4 `MasterPlanEvent` — Sheet 3 (Kalender Event & Logistik)
```
id, planId, no Int, monthLabel?, month Int?, weekLabel?, category?, name?, location?, purpose?,
cost Int, logistics?, targetLeads Int, targetClosing Int,
actualLeads Int?, actualClosing Int?, pic?, prepStatus?, eventDate DateTime?
```

### 4.5 `MasterPlanBillboard` — Sheet 4 (Peta Baliho & Atribut)
```
id, planId, no Int, code?, kecamatan?, village?, location?, mediaType?, purpose?,
installSchedule?, duration?, permitStatus?, estimatedCost Int?, installStatus?
```

### 4.6 `MasterPlanTeam` — Sheet 5 (Pasukan Kecamatan)
```
id, planId, no Int, kecamatan?, leaderName?, leaderPhone?, teamCount Int?, teamMembers?,
fosteredVillage?, monthlyQuota Int?, yearlyQuota Int?, recruitStatus?, commissionSimulation?, coachingNotes?
```

### 4.7 `MasterPlanBudget` — Sheet 6 (Anggaran Divisi 2027)
```
id, planId, no Int, subDivision?, program?, qttVolume?,
amountMonthly Int[] (anggaran 12 bulan), actualMonthly Int[] (realisasi 12 bulan),
totalAmount Int
```

## 5. Peta Excel → Database

| Sheet Excel | Tabel | Catatan |
|---|---|---|
| 1_Control_Panel_2027 | `MasterPlanMonthlyTarget` | baris indikator (Target Wajib/417, Realisasi, Gap, dst) dipetakan ke kolom |
| 2_Target_&_Perijinan | `MasterPlanVillage` | header baris 6 (`No, Kecamatan, ...`); target per bulan → `monthlyTarget[]` |
| 3_Kalender_Event_Logistik | `MasterPlanEvent` | header baris 3 |
| 4_Peta_Baliho_&_Atribut | `MasterPlanBillboard` | |
| 5_Pasukan_Kecamatan | `MasterPlanTeam` | |
| 6_Anggaran_Divisi_2027 | `MasterPlanBudget` | kolom `Jan 2027..Dec 2027` → `amountMonthly[]` |

**Importer** harus mendeteksi baris header (cari sel `"No"` di kolom pertama) lalu membaca baris berikutnya, karena tiap sheet punya baris judul/panduan di atas. Sel placeholder seperti `[Isi Kecamatan Target Mei]` diabaikan/ditandai belum diisi.

## 6. Files and Modules

### Baru
- `prisma/schema.prisma` — tambah 7 model di atas.
- `src/lib/master-plan-schema.ts` — `ensureMasterPlanTablesOnce()` (DDL runtime).
- `src/lib/master-plan.ts` — tipe DTO, helper hitung realisasi & **kompute peringatan**, label bulan.
- `src/lib/master-plan-import.ts` — parsing 6 sheet Excel → struktur plan (pakai `xlsx`).
- `src/app/(dashboard)/master-plan/page.tsx` — server page (cek sesi + `canAccessMenu('master-plan')`).
- `src/components/MasterPlanView.tsx` — komponen utama (client) dengan tab per sheet + panel peringatan.
  - Sub-komponen (opsional dipecah): `MasterPlanControlPanel.tsx`, `MasterPlanVillages.tsx`, `MasterPlanEvents.tsx`, `MasterPlanBillboards.tsx`, `MasterPlanTeams.tsx`, `MasterPlanBudgets.tsx`, `MasterPlanWarnings.tsx`, `MasterPlanImportModal.tsx`.
- API routes:
  - `src/app/api/master-plans/route.ts` — `GET` (list/detail per tahun), `POST` (buat plan).
  - `src/app/api/master-plans/[id]/route.ts` — `GET`/`PUT`/`DELETE` header.
  - `src/app/api/master-plans/[id]/monthly-targets/route.ts` — `PUT` update target & override realisasi.
  - `src/app/api/master-plans/[id]/villages/route.ts` + `villages/[villageId]/route.ts`.
  - `src/app/api/master-plans/[id]/events/route.ts` + `[eventId]`.
  - `src/app/api/master-plans/[id]/billboards/route.ts` + `[billboardId]`.
  - `src/app/api/master-plans/[id]/teams/route.ts` + `[teamId]`.
  - `src/app/api/master-plans/[id]/budgets/route.ts` + `[budgetId]`.
  - `src/app/api/master-plans/import/route.ts` — `POST` upload `.xlsx` → buat/perbarui plan.
  - `src/app/api/master-plans/[id]/realization/route.ts` — `GET` realisasi otomatis (dari `Ticket`).
  - `src/app/api/master-plans/[id]/warnings/route.ts` — `GET` peringatan (atau hitung inline di GET detail).

### Diubah
- `src/lib/access.ts`:
  - `AppMenuKey` += `'master-plan'`.
  - `getMenuHref` += `case 'master-plan': return '/master-plan'`.
  - `getAccessibleMenus`: di blok `isMarketingServiceManager` → `menus.add('master-plan')`; opsional tambah ke daftar `canViewAllDataRole` (ADMIN/DEVELOPER lihat-saja).
  - `canMutateMenu` += `case 'master-plan': return isMarketingServiceManager(role, position, division)`.
- `src/components/Sidebar.tsx` — tambah link (`label: 'Master Plan'`, ikon mis. `Target`, hanya tampil bila `canAccessMenu('master-plan')`).
- `src/lib/mobile-nav.ts` — tambah entri `master-plan` (untuk akses mobile manager).
- `src/lib/access.test.ts` / `mobile-nav.test.ts` — tambah ekspektasi menu baru.
- (Opsional) `src/lib/validations.ts` — skema zod untuk payload API.

## 7. Logika Realisasi & Peringatan

### 7.1 Realisasi otomatis (semua PSB)
Query mengikuti dashboard (offset Jakarta), dijalankan pada `GET /realization`:
```sql
SELECT EXTRACT(MONTH FROM date_trunc('month', "installedDate"))::int AS month,
       COUNT(*)::int AS count
FROM "Ticket"
WHERE "installedDate" IS NOT NULL
  AND "installedDate" >= $yearStart AND "installedDate" < $yearEnd
GROUP BY 1 ORDER BY 1
```
Di-cache ke `systemActualUser` per bulan; nilai `overrideActualUser` (bila diisi) yang dipakai untuk tampilan/peringatan.

### 7.2 Peringatan (warnings)
Kompute di server (`master-plan.ts`), dikembalikan sebagai daftar `{ severity, source, monthRef, message, refId }`:

1. **Realisasi < Target** — untuk bulan yang sudah berjalan/lewat: jika `realisasi < targetUser` → warning (severity sesuai besar gap).
2. **Desa belum siap** — `permitStatus !== 'Sudah ACC'` dan bulan (dari `openSalesTarget`) ≤ bulan berjalan → warning; tambahan: `permitDeadline` terlewat.
3. **Event belum siap** — `prepStatus ∉ {'Siap Jalan','Selesai'}` dan H-14 dari `eventDate` sudah tercapai (jika `eventDate` diisi).
4. **Anggaran over** — untuk tiap bulan: `SUM(actualMonthly[m]) > SUM(amountMonthly[m])` → warning.
5. **Progress belum diisi** — bulan ≤ bulan berjalan tetapi `systemActualUser`/`overrideActualUser` masih kosong/0 padahal target > 0 → warning.

Panel peringatan menampilkan daftar di atas; Control Panel menandai sel bulan yang bermasalah (merah/kuning).

## 8. Rencana Implementasi Bertahap

### Tahap 1 — Fondasi & Control Panel (inti)
1. `prisma/schema.prisma`: model `MasterPlan` + `MasterPlanMonthlyTarget`.
2. `master-plan-schema.ts`: DDL kedua tabel.
3. `access.ts` + `Sidebar.tsx` + `mobile-nav.ts`: menu `master-plan`.
4. Page `/master-plan` + `MasterPlanView` (tab Control Panel): tabel Target vs Realisasi bulanan + gap + panel peringatan.
5. API: `master-plans` (GET/POST/PUT), `monthly-targets` (PUT), `realization` (GET).
6. Kompute peringatan kategori (1), (4-sebagian), (5).
7. Validasi: `tsc`, `eslint`, `build`, uji manual.

### Tahap 2 — Import Excel + Target/Perijinan + Kalender Event
1. Model `MasterPlanVillage` + `MasterPlanEvent` + DDL.
2. `master-plan-import.ts` (parsing) + API `import`.
3. Tab Target & Perijinan + Kalender Event (CRUD + edit manual).
4. Peringatan (2) & (3).

### Tahap 3 — Anggaran + Baliho + Pasukan
1. Model `MasterPlanBillboard`, `MasterPlanTeam`, `MasterPlanBudget` + DDL.
2. Tab masing-masing (CRUD).
3. Peringatan (4) penuh (anggaran over) + kolom realisasi anggaran.

## 9. Validasi & Kriteria Selesai

- `npx tsc --noEmit`
- `npx eslint` pada file yang diubah
- `npm run build`
- Uji manual di lokal:
  - Manager membuka menu **Master Plan**, membuat plan tahun, mengisi target bulanan.
  - Realisasi otomatis terisi dari data PSB; koreksi manual tersimpan.
  - Upload Excel contoh → data masuk ke 6 tab; angka total cocok dengan file.
  - Peringatan muncul sesuai kondisi (buat kasus realisasi < target, desa belum ACC, anggaran over, progress kosong).
  - Role selain Manager (mis. Marketing) tidak melihat menu; ADMIN/DEVELOPER lihat-saja tanpa tombol simpan.

## 10. Risiko & Catatan

- **Tidak ada migrasi** → wajib sediakan DDL runtime `ensureMasterPlanTablesOnce()` agar tabel dibuat di DB yang sudah berjalan.
- **Skala data**: `Int[]` bulanan pada Village/Budget (Postgres array) dipilih agar ringkas; bila perlu query per bulan kompleks, pertimbangkan pecah tabel. (Tahap awal: array cukup.)
- **Ambigu "anggaran over"**: butuh kolom realisasi anggaran (`actualMonthly`). Bila sumber realisasi biaya belum ada, manager mengisi manual — perlu ditegaskan saat eksekusi.
- **Definisi bulan berjalan** memakai zona `Asia/Jakarta` (`src/lib/jakarta-time.ts`).
- **Import**: format header sheet bisa berbeda dari contoh → importer mendeteksi header berdasarkan token kolom, bukan posisi baris tetap; baris placeholder diabaikan.
- **Realisasi = semua PSB perusahaan** (sesuai keputusan), bukan hanya divisi Pemasaran & Pelayanan.
- **Dependensi**: `xlsx` sudah terpasang; tidak perlu menambah dependency baru.

## 11. Cara Eksekusi Nanti

- Mulai saat user memberi perintah (mis. "lanjut Tahap 1").
- Kerjakan per tahap, **minta izin commit/push** di tiap akhir tahap.
- Format commit mengikuti repo: `feat(master-plan): ...`.
