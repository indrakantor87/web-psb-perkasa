# Rencana: Integrasi Data PSB (CS) dengan Teknisi — Fitur **Ticket PSB**

Menyambungkan **data/list PSB milik CS** dengan **role Teknisi**. CS memilih data PSB mana
yang dijadikan **"Ticket PSB"** lalu menugaskannya ke seorang teknisi. Teknisi melihat daftar
PSB yang akan dipasang (tampilan web meniru modul **Trouble Ticket**), mengerjakan
pemasangan, lalu menutupnya satu per satu. Marketing memantau progres PSB miliknya.

> Status dokumen: **RENCANA FINAL — keputusan sudah dikunci (§3). Menunggu persetujuan untuk eksekusi.**

---

## 1. Ringkasan alur

```
[Input PSB]  Marketing/CS        →  status OPEN        (belum jadi Ticket PSB)
      │
      ▼
[CS: Buat Ticket PSB]  CS/Admin CS →  pilih baris OPEN → pilih 1 TEKNISI + tanggal → "Buat Ticket PSB"
      │   set: status = ON_PROGRESS, assignedTechnicianId = <teknisi>, teknisi = <nama>,
      │        dispatchedAt / dispatchedById, scheduledDate = <tanggal>
      ▼
[Teknisi: Ticket PSB]  Teknisi    →  hanya melihat tiket yang DITUGASKAN ke dirinya
      │   kerjakan → "Selesai / Close" + bukti lengkap (foto, SN, GPS, redaman)
      ▼
[CLOSE]  →  installedDate, closedById, ODP.terpakai +1
      │
      ▼
[Marketing]  melihat status PSB miliknya: OPEN → ON_PROGRESS (dijadwalkan) → CLOSE (terpasang) + notifikasi
```

Inti perubahan: menambah **gerbang distribusi** ("Buat Ticket PSB") dan **halaman khusus
Teknisi** yang hanya menampilkan PSB yang ditugaskan kepadanya. Data PSB tetap memakai model
`Ticket` yang sudah ada — **tanpa tabel baru, tanpa status baru**.

---

## 2. Kondisi saat ini (hasil riset kode)

| Aspek | Temuan | Implikasi |
| --- | --- | --- |
| Data PSB | model `Ticket` ([schema.prisma](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/prisma/schema.prisma#L32-L74)) sudah punya `status`, `statusOrder`, `teknisi`, `installedDate`, `closedById`, `createdById`, `marketingName`, `odpId`, `portNumber`, `fotoRumah`, `hasPhoto` | Tidak perlu tabel/status baru; cukup beberapa kolom tambahan |
| Status PSB | `OPEN (0) → ON_PROGRESS (1) → CLOSE (3)` ([tickets/[id]/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/%5Bid%5D/route.ts)) | Distribusi **memakai `ON_PROGRESS` yang ada** |
| List PSB | [TicketList.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TicketList.tsx) sudah punya tombol per baris **Process/Close/Reopen**, bulk **Buat Jadwal (WA)**, Import/Export | Tinggal menambah aksi **Buat Ticket PSB** (bulk) |
| Scope role | `MARKETING`/`CREATOR_DIGITAL` hanya lihat data `marketingName` sendiri; **TEKNISI tidak memakai menu Data PSB (`/list`)** — hanya menu **Ticket PSB** (`/psb-ticket`, ter-scope ke `assignedTechnicianId`-nya); CS/NOC/ADMIN lihat semua ([access.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/access.ts#L797-L800)) | Marketing otomatis ter-scope; teknisi dialihkan ke Ticket PSB (30 Des 2026) |
| Modul Trouble Ticket | [trouble-ticket/page.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/(dashboard)/trouble-ticket/page.tsx) + [close/[id]](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/(dashboard)/trouble-ticket/close/%5Bid%5D/page.tsx) + [TroubleTicketCloseForm.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TroubleTicketCloseForm.tsx): teknisi lihat semua OPEN, tutup dengan bukti foto + catatan + GPS + redaman | Ini cetakan UX yang akan ditiru untuk Ticket PSB |
| Menu role Teknisi | `odp`, `jalur`, `trouble-ticket`, `psb-ticket`, `dismantle` ([access.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/access.ts#L441-L444)) — menu `list` **dihapus** dari role Teknisi (30 Des 2026) | Tambah menu/halaman baru `psb-ticket` |
| Migrasi kolom | pola DDL runtime `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` ([db-init.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/db-init.ts#L21-L27)) | Menambah kolom di `Ticket` aman & tanpa migrasi manual |
| Integrasi ODP | saat CLOSE dengan `odpId`, `psb_odp.terpakai` +1; Reopen −1 ([tickets/[id]/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/%5Bid%5D/route.ts)) | Perilaku terpasang sudah benar, tidak diubah |

---

## 3. Keputusan desain (DIKUNCI)

| # | Aspek | Keputusan |
| --- | --- | --- |
| D1 | Penyimpanan Ticket PSB | **Pakai model `Ticket` yang ada** (tanpa tabel baru) |
| D2 | Penanda "sudah didistribusikan" | **Pakai status `ON_PROGRESS` yang ada** (tanpa status/`statusOrder` baru). Penanda tambahan: `dispatchedAt`/`assignedTechnicianId` terisi |
| D3 | Model distribusi | **CS menunjuk 1 teknisi per tiket** dari dropdown user ber-role Teknisi; teknisi hanya melihat tiket yang ditugaskan ke dirinya |
| D4 | Tanggal pemasangan | Pakai kolom baru **`scheduledDate`** (tanggal rencana) → filter "hari itu" di layar Teknisi |
| D5 | Bukti close | **Lengkap**: min 1 foto bukti pemasangan + SN ONT + titik GPS + redaman (meniru Trouble Ticket); catatan wajib |
| D6 | Penomoran tiket | **Cukup pakai nomor `id`** (tanpa kode khusus) |
| D7 | Siapa boleh close | **Teknisi** yang ditugaskan (CS/Admin sebagai fallback) |
| D8 | Notifikasi | Push ke Teknisi saat ditugaskan; push ke Marketing saat tiket CLOSE |

---

## 4. Skenario per role

### 4.1 CS / Admin CS (pembuat & pendistribusi)

1. CS membuka **List PSB** (`/list`) seperti biasa (filter bulan, status, divisi, marketing, search).
2. CS **mencentang beberapa baris PSB berstatus `OPEN`** (belum jadi Ticket PSB).
3. CS menekan tombol baru **"Buat Ticket PSB"** (bulk, bersebelahan dengan "Buat Jadwal").
4. Muncul dialog: pilih **teknisi** (dropdown user role Teknisi, **wajib**) dan
   **tanggal pemasangan** (`scheduledDate`, default = hari ini). Konfirmasi.
5. Sistem: untuk tiap baris terpilih → `status = ON_PROGRESS`, `assignedTechnicianId = <id teknisi>`,
   `teknisi = <nama teknisi>`, `dispatchedAt = now`, `dispatchedById = CS`, `scheduledDate = <tanggal>`.
   Baris yang **bukan OPEN** (mis. sudah CLOSE) dilewati dengan pesan.
6. Baris yang sudah jadi Ticket PSB menampilkan badge **"Ticket PSB"** + nama teknisi + tanggal jadwal,
   serta aksi **"Batal Ticket PSB"** (kembalikan ke `OPEN`, kosongkan penugasan) selama belum CLOSE.
7. CS dapat memfilter status **"Ticket PSB (didistribusikan)"** untuk memantau mana yang belum/sudah terpasang.
8. CS **tidak** mengubah alur lain: Input PSB, Export, Import, Reopen tetap seperti sekarang.

### 4.2 Teknisi (pelaksana — tampilan meniru Trouble Ticket)

1. Teknisi membuka menu baru **"Ticket PSB"** (`/psb-ticket`), tampilan ringkas mobile-first
   seperti halaman Trouble Ticket versi Teknisi.
2. Hanya menampilkan tiket **yang ditugaskan ke dirinya** (`assignedTechnicianId` = id teknisi login).
   Default filter: **Hari ini** (`scheduledDate` = hari ini) + status **Belum Terpasang**. Bisa ganti ke Semua / per tanggal.
3. Kolom ringkas: nama pelanggan, alamat + **tombol Google Maps**, paket, no WA (chat/telepon),
   marketing, nomor ODP/port, catatan. Tanpa pagination berat (muat terbatas, seperti TT: 200 teratas).
4. Teknisi menekan **"Mulai Pasang"** (opsional, penanda sedang dikerjakan) — tidak mengubah status (tetap `ON_PROGRESS`).
5. Setelah selesai, teknisi menekan **"Selesai / Close"** → membuka **form close**
   (meniru [TroubleTicketCloseForm.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TroubleTicketCloseForm.tsx)):
   - **Foto bukti pemasangan** (min 1, kompresi otomatis).
   - **SN ONT** yang terpasang.
   - **Titik lokasi GPS** (tombol "Ambil Titik Lokasi").
   - **Redaman** optik (dBm).
   - **Catatan** pemasangan (wajib).
6. Simpan → sistem: `status = CLOSE`, `installedDate = now`, `closedById = teknisi`,
   `odp.terpakai +1` (bila `odpId` diisi), simpan bukti, kirim notifikasi ke Marketing pembuat.
7. Tiket yang sudah CLOSE hilang dari daftar aktif Teknisi (bisa dilihat lewat filter "Selesai").

### 4.3 Marketing (pemantau & pelapor)

1. Marketing masuk lewat menu **List PSB** (`/list`) yang **sudah ter-scope** ke `marketingName` dirinya.
2. Marketing melihat tambahan **indikator progres** pada baris miliknya:
   `OPEN` (baru) → `ON_PROGRESS` + badge "Ticket PSB" (nama teknisi + tanggal) → `CLOSE` (terpasang).
3. Marketing **tidak** membuat Ticket PSB dan **tidak** menutup tiket (read-only untuk PSB,
   sama seperti sekarang: `canManageListTickets` = CS/NOC/teknisi/Admin).
4. Marketing menerima **notifikasi** saat tiket miliknya ditugaskan ke teknisi dan saat `CLOSE`.
5. (Opsional, fase lanjutan) Ringkasan di **Beranda/aktivitas marketing** menghitung jumlah PSB
   "menunggu dipasang" vs "sudah terpasang" per marketing.

---

## 5. Alur status (final)

| Status | statusOrder | Arti | Muncul di layar Teknisi? | Di-set oleh |
| --- | --- | --- | --- | --- |
| `OPEN` | 0 | Data PSB baru / belum ditugaskan | ❌ Tidak | Input (Marketing/CS) |
| `ON_PROGRESS` | 1 | Ticket PSB dibuat & ditugaskan ke teknisi (sedang diproses pemasangan) | ✅ Ya (bila ditugaskan ke dirinya) | CS ("Buat Ticket PSB") |
| `CLOSE` | 3 | Selesai terpasang | ❌ (arsip) | Teknisi ("Selesai/Close") |

Tidak ada status baru; `statusOrder` tidak berubah. Pembeda "sudah jadi Ticket PSB" adalah
`dispatchedAt`/`assignedTechnicianId` yang terisi (bukan sekadar `ON_PROGRESS` manual).
`installationQueue` (OPEN + ON_PROGRESS) tetap valid tanpa penyesuaian.

---

## 6. Perubahan UI (ringkas per halaman)

| Halaman | Perubahan |
| --- | --- |
| `/list` (CS/Admin CS) | Tombol bulk **"Buat Ticket PSB"** + dialog pilih teknisi/tanggal; badge status "Ticket PSB" + nama teknisi; aksi "Batal Ticket PSB" |
| `/psb-ticket` (**baru**, Teknisi) | Halaman baru bergaya Trouble Ticket versi Teknisi: filter hari ini/all, kolom ringkas, tombol Mulai Pasang & Selesai/Close |
| `/psb-ticket/close/[id]` (**baru**, Teknisi) | Form close: foto bukti, SN, GPS, redaman, catatan — adaptasi `TroubleTicketCloseForm.tsx` |
| `/list` (Marketing) | Badge progres + nama teknisi & tanggal jadwal (read-only) |
| `Sidebar` & `MobileNavigation` | Tambah entri menu **Ticket PSB** untuk role Teknisi |

---

## 7. Perubahan data & backend (ringkas)

### 7.1 Kolom baru di `Ticket` (nullable, via DDL runtime)
- `dispatchedAt TIMESTAMP(3)` — waktu CS membuat Ticket PSB
- `dispatchedById INTEGER` — CS yang mendistribusikan
- `assignedTechnicianId INTEGER` — id user teknisi penerima tugas (untuk filter "tiket saya" yang andal)
- `scheduledDate DATE` — tanggal rencana pemasangan
- `installSn TEXT` — SN ONT terpasang
- `installLat DOUBLE PRECISION`, `installLng DOUBLE PRECISION` — titik GPS saat close
- `installRedaman DOUBLE PRECISION` — redaman optik (dBm) saat close
- `installPhoto TEXT` / `installPhotos TEXT[]` — foto bukti pemasangan

Ditambahkan lewat pola `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS ...` di
[db-init.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/db-init.ts#L21-L27)
(aman, idempoten, tanpa migrasi manual). Kolom `teknisi` yang sudah ada tetap dipakai untuk nama (tampilan/WA jadwal).

### 7.2 API
- **Baru** `POST /api/tickets/dispatch` — bulk set `ON_PROGRESS` untuk `ids[]` + `assignedTechnicianId` + `scheduledDate`.
- **Baru** `POST /api/tickets/undispatch` — kembalikan ke `OPEN` + kosongkan penugasan (batal Ticket PSB).
- **Baru** `GET /api/psb-tickets` — daftar tiket PSB untuk Teknisi (filter `scheduledDate`/status), **hanya yang ditugaskan ke teknisi login**.
- **Baru** `POST /api/psb-tickets/[id]/close` — simpan bukti (foto/SN/GPS/redaman/catatan) + set `CLOSE` + `odp.terpakai +1`.
- **Ubah** `GET /api/tickets` — sertakan `assignedTechnicianId`/`scheduledDate`/`dispatchedAt` pada payload list; dukung filter "Ticket PSB".
- **Ubah** `src/app/api/tickets/[id]/route.ts` — guard role pada transisi; simpan field bukti saat close.
- **Opsional** `GET /api/users?role=TEKNISI` — daftar teknisi untuk dropdown CS (bila belum ada).

### 7.3 Akses (`access.ts`)
- Tambah menu key `psb-ticket`; berikan ke role Teknisi (`TEKNISI`, `TROUBLESHOOTS`, `DISMANTLE`).
- CS/Admin CS: `canMutateMenu('list')` tetap; hanya ditambah hak menjalankan dispatch.
- Marketing: tidak berubah (read-only, ter-scope `marketingName`).

---

## 8. Risiko & catatan
- **`teknisi` sebagai teks** (desain lama) vs **`assignedTechnicianId`** (baru): penugasan andal memakai id;
  kolom `teknisi` tetap diisi nama agar tampilan & WA "Buat Jadwal" tetap jalan.
- **Perbedaan arti `ON_PROGRESS`**: kini ada dua jalur masuk (manual "Process" lama dan "Buat Ticket PSB").
  Pembeda resmi = `dispatchedAt`/`assignedTechnicianId`. Pastikan filter layar Teknisi memakai penanda ini (bukan sekadar `ON_PROGRESS`).
- **Bentuk bukti close**: menyimpan foto sebagai `TEXT`/base64 menambah ukuran baris; opsi lebih baik memakai store file seperti [trouble-ticket-photo-store.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/trouble-ticket-photo-store.ts).
- **ODP terpakai**: hanya bertambah saat `CLOSE` dengan `odpId` — konsisten dengan perilaku lama (tidak dobel).
- **Data lama**: baris PSB `OPEN`/`CLOSE` lama tidak terpengaruh (ditambahkan kolom nullable).

---

## 9. Keputusan terkunci (ringkas)
1. **Status**: pakai `ON_PROGRESS` yang ada (**tanpa status baru**).
2. **Distribusi**: CS **menunjuk 1 teknisi** per tiket.
3. **Bukti close**: **lengkap** — foto + SN + GPS + redaman + catatan.
4. **Penomoran**: cukup pakai **`id`** tiket.
5. **Filter "hari itu"**: kolom baru **`scheduledDate`**.

---

## 10. Bila disetujui (urutan eksekusi)
1. **DB & API**: kolom baru + endpoint dispatch/undispatch/psb-tickets/close + penyesuaian payload list.
2. **Halaman Teknisi**: `/psb-ticket` + `/psb-ticket/close/[id]` (adaptasi Trouble Ticket).
3. **Halaman CS**: tombol "Buat Ticket PSB" + dialog + badge di `/list`.
4. **Halaman Marketing**: badge progres + notifikasi.
5. **Navigasi**: menu Ticket PSB untuk Teknisi.
6. **Rilis**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, update `CHANGELOG.md`, lalu commit & push.

## 11. Berkas yang akan tersentuh (ringkas)
1. `prisma/schema.prisma` + `src/lib/db-init.ts` (kolom baru)
2. `src/app/api/tickets/route.ts`, `src/app/api/tickets/[id]/route.ts`
3. `src/app/api/tickets/dispatch/route.ts`, `.../undispatch/route.ts` (baru)
4. `src/app/api/psb-tickets/route.ts`, `src/app/api/psb-tickets/[id]/close/route.ts` (baru)
5. `src/components/TicketList.tsx` (CS & Marketing)
6. `src/components/PsbTicketView.tsx`, `src/components/PsbTicketCloseForm.tsx` (baru, adaptasi Trouble Ticket)
7. `src/app/(dashboard)/psb-ticket/page.tsx`, `.../psb-ticket/close/[id]/page.tsx` (baru)
8. `src/lib/access.ts`, `src/components/Sidebar.tsx`, `src/components/MobileNavigation.tsx`, `src/lib/mobile-nav.ts`
9. `CHANGELOG.md`

---

## 12. Status implementasi (per 29 Des 2026)

- [x] **Tahap 1 — DB & API**: kolom baru `Ticket` (`assignedTechnicianId`, `scheduledDate`, `dispatchedAt`, `dispatchedById`, `installSn/Note/Lat/Lng/Redaman/Photos`) + DDL idempoten di [db-init.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/db-init.ts); endpoint [dispatch](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/dispatch/route.ts), [undispatch](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/undispatch/route.ts), [psb-tickets](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/route.ts), [close](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/%5Bid%5D/close/route.ts); filter `?psb=1|0` di [tickets/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/route.ts).
- [x] **Tahap 2 — Halaman Teknisi**: [PsbTicketView.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketView.tsx), [PsbTicketCloseForm.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketCloseForm.tsx), route `/psb-ticket` + `/psb-ticket/close/[id]`.
- [x] **Tahap 3 — Halaman CS**: tombol bulk "Buat Ticket PSB" + dialog (teknisi + tanggal) + badge & aksi "Batal Ticket PSB" di [TicketList.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TicketList.tsx).
- [x] **Tahap 4 — Halaman Marketing**: badge progres + notifikasi dispatch/"PSB Terpasang" (read-only di `/list`).
- [x] **Tahap 5 — Navigasi**: entri menu `psb-ticket` di [Sidebar.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/Sidebar.tsx), [Header.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/Header.tsx), [mobile-nav.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/mobile-nav.ts).
- [x] **CHANGELOG.md** diperbarui.
- [ ] **Tahap 6 — Rilis**: `tsc --noEmit` & `lint` hijau; **`build` + commit/push belum dilakukan**.

> **Catatan operasional penting**: setiap kali `prisma/schema.prisma` berubah, **restart `npm run dev`** (Prisma Client digenerate saat proses start). Bila tidak, query `select` kolom baru di dev server lama akan error dan tertelan `try/catch`, sehingga `/list` tampak kosong ("No data for this period") padahal data ada.

---

## 13. Penyempurnaan lanjutan (backlog)

### 13.1 Notifikasi push tepat sasaran (per-user) — prioritas tinggi
> ✅ **Selesai (29 Des 2026)** — `tsc --noEmit` & `lint` hijau. Belum di-commit/push.
**Masalah**: [DevicePushToken](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/push-tokens/route.ts) hanya menyimpan `userRole`, jadi notifikasi Marketing dibroadcast ke **semua** perangkat Marketing (bukan hanya pemilik tiket).

**Langkah**:
1. [push-tokens/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/push-tokens/route.ts) — tambah kolom `userId INTEGER` (idempoten `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) + index `DevicePushToken_user_idx` di `ensurePushTokenTableOnce()`; simpan `session.user.id` pada `INSERT ... ON CONFLICT`.
2. [push.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/push.ts) — tambah `listPushTokensForUsers(userIds)` + `sendPushToUsers(userIds, payload)`. **Fallback**: token lama (`userId IS NULL`) tetap dikirim via `sendPushToRoles` agar notifikasi tidak hilang.
3. [dispatch/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/dispatch/route.ts) — kirim ke teknisi lewat `sendPushToUsers([technician.id])`.
4. **Marketing pemilik tiket**: `Ticket.marketingName` berupa string, perlu resolve ke user id — pakai `getMarketingUsers()` / `getMarketingNameMap()` di [marketing-users.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/marketing-users.ts) dengan pencocokan `marketingNameKey`; bila tidak ketemu → fallback `sendPushToRoles(['MARKETING'])`.
5. Sisipkan `data: { type: 'psb-dispatch' | 'psb-closed', ticketId }` pada payload agar aplikasi bisa deep-link ke detail tiket.

### 13.2 Badge jumlah di menu — prioritas sedang
> ✅ **Selesai (29 Des 2026)** — endpoint [`GET /api/psb-tickets/summary`](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/summary/route.ts) + komponen [PsbMenuBadge.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbMenuBadge.tsx) dipasang di [Header.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/Header.tsx) (grup Ticketing) & [MobileNavigation.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/MobileNavigation.tsx). `tsc --noEmit` & `lint` hijau.
> **Catatan**: `Sidebar.tsx` **tidak dirender** di mana pun (dead code) sehingga badge tidak ditaruh di sana — file tersebut **sudah dihapus (29 Des 2026)** karena tidak ada impor/referensi.
- **Teknisi**: jumlah Ticket PSB **belum terpasang** (default: hari ini) pada menu Ticket PSB.
- **CS**: jumlah baris PSB yang **menunggu didistribusikan**.
- **Langkah**: endpoint ringan `GET /api/psb-tickets/summary` → `{ pendingToday, pendingAll }` (teknisi) / `{ unassigned }` (CS); render badge di Sidebar/Header/MobileNavigation. **Verifikasi dulu** apakah komponen tersebut server atau client — bila server, cukup query langsung via `prisma` tanpa endpoint tambahan.

### 13.3 Indikator terlambat + filter tanggal — prioritas sedang
> ✅ **Selesai (29 Des 2026)** — [PsbTicketView.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketView.tsx) (pill TERLAMBAT + chip `N TERLAMBAT` + filter Dari/Sampai), [psb-tickets/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/route.ts) (`dateFrom`/`dateTo`), [TicketList.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TicketList.tsx) + [tickets-list-cache.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/tickets-list-cache.ts) + [list/page.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/(dashboard)/list/page.tsx) (filter `?psb=1|0`). `tsc --noEmit` & `lint` hijau.
- Di `/psb-ticket`: tandai kartu **TERLAMBAT** bila `scheduledDate < hari ini` dan `status != 'CLOSE'`; tambah filter **rentang tanggal** (dari–sampai), bukan hanya satu tanggal.
- Di `/list` (CS): tampilkan kolom/filter khusus Ticket PSB memakai query `?psb=1|0` yang sudah tersedia di [tickets/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/route.ts).

### 13.4 Jejak audit distribusi — prioritas rendah
> ✅ **Selesai (29 Des 2026)** — kolom `unassignedAt`, `unassignedById`, `unassignReason` + relasi `dispatchedBy`/`unassignedBy` di [schema.prisma](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/prisma/schema.prisma) dan DDL idempoten [db-init.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/db-init.ts); [undispatch/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/undispatch/route.ts) mencatat alasan pembatalan; tampilan "Dijadwalkan Oleh"/"Dibatalkan Oleh" di [TicketList.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TicketList.tsx) & [PsbTicketView.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketView.tsx). Sekaligus merapikan tata letak baris filter di `/list` (lebar kontrol seragam + baris tombol tidak terpotong). `tsc --noEmit` & `lint` hijau.
- Tampilkan "Dijadwalkan oleh <CS> • <waktu>" (dari `dispatchedById` / `dispatchedAt`) pada detail tiket CS & teknisi.
- Riwayat pembatalan: tambah kolom `unassignedAt`, `unassignedById` dan tampilkan alasannya.

### 13.5 Bukti close via file store — prioritas rendah
> ✅ **Selesai (30 Des 2026)** — foto bukti pemasangan kini disimpan sebagai file (pola `trouble-ticket-photo-store.ts`), bukan base64 di `Ticket.installPhotos`. Modul baru [psb-ticket-photo-store.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/psb-ticket-photo-store.ts) (tabel `PsbTicketPhoto` + `PSB_TICKET_UPLOAD_DIR` atau `storage/psb-ticket-photos`), route penyaji [psb-tickets/photos/[photoId]/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/photos/%5BphotoId%5D/route.ts), kolom penampung `Ticket.installPhotoIds` ([schema.prisma](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/prisma/schema.prisma) + DDL idempoten [db-init.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/db-init.ts), `DB_INIT_VERSION` = 4). Close route menyimpan ke file store; [PsbTicketView.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketView.tsx) memakai id foto dengan fallback base64 lama. Migrasi data lama (`installPhotos` base64 → file) berjalan otomatis sekali saat `ensureDbOptimizations()`. `tsc --noEmit` & `lint` hijau.
- Ganti foto base64 di `Ticket.installPhotos` (`TEXT[]`) ke penyimpanan file, mengikuti pola [trouble-ticket-photo-store.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/trouble-ticket-photo-store.ts), agar ukuran baris tidak membengkak; perlu migrasi data lama.

### 13.6 Ekspor / Rekap Ticket PSB — prioritas rendah
> ✅ **Selesai (30 Des 2026)** — kolom ekspor Excel di `/list` ([TicketList.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TicketList.tsx)) ditambah **Nama Teknisi** (`teknisi`) dan **Status PSB** (`TERPASANG` bila `status = CLOSE`, selain itu `BELUM TERPASANG`); kolom **Tgl Terpasang** dinamai ulang menjadi **Tanggal Pemasangan**. Ekspor tetap mengikuti filter aktif (mis. `psb=1` untuk daftar Ticket PSB per teknisi/periode). `tsc --noEmit` & `lint` hijau.
- Tambah kolom **Nama Teknisi**, **Tanggal Pemasangan**, dan **Status PSB** ke ekspor Excel di `/list`, dan/atau ekspor terpisah daftar Ticket PSB per teknisi/periode.

---

## 14. Urutan eksekusi lanjutan (usulan)
1. **13.1** Notifikasi per-user (nilai paling terasa, perubahan terisolasi).
2. **13.2** Badge jumlah di menu.
3. **13.3** Indikator terlambat + filter tanggal.
4. **13.4–13.6** sesuai kebutuhan.
5. Setiap akhir item: `npx tsc --noEmit` + `npm run lint`; saat rilis: `npm run build` lalu commit & push.

**Berkas yang akan tersentuh (ringkas)**: `src/app/api/push-tokens/route.ts`, `src/lib/push.ts`, `src/app/api/tickets/dispatch/route.ts`, `src/app/api/tickets/undispatch/route.ts`, `src/app/api/psb-tickets/route.ts` (+ `psb-tickets/summary/route.ts` baru), `src/components/PsbTicketView.tsx`, `src/components/TicketList.tsx`, `src/components/Header.tsx`, `src/lib/mobile-nav.ts`, `src/lib/psb-ticket-photo-store.ts` (+ `src/app/api/psb-tickets/photos/[photoId]/route.ts` baru). (`src/components/Sidebar.tsx` dihapus — dead code.)
