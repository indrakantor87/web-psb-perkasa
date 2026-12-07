# SECURITY FIX REPORT — web-psb-perkasa

- Tanggal: 2026-12-07
- Versi aplikasi: 1.20.2
- Mode: Remediasi (READ-ONLY audit sebelumnya → eksekusi disetujui)
- Lingkup dikerjakan: **P0 (1–5) + P1 (6–10) + P2 (11–13)**
- Basis verifikasi: static reasoning + `eslint` + `tsc` + test suite

## Ringkasan
Menutup 13 temuan keamanan (Critical/High/Medium/Low). Tidak ada perubahan logika bisnis.
Perubahan terisolasi pada file-file yang tercantum. Tidak menyentuh pekerjaan lain
(pekerjaan Inventory yang belum rilis tetap utuh).

## P0 — Critical/High

### P0-1 · JWT fallback hardcoded (CRITICAL)
- File: `src/lib/auth.ts` (`getJwtKey`)
- Perubahan: hapus secret literal produksi; `throw` bila `JWT_SECRET_KEY` kosong saat `NODE_ENV=production`.
- Efek: fail-closed; sesi tidak dapat dipalsukan bila env tidak diset. Fallback dev dipertahankan.

### P0-2 · SSRF `maps/resolve` (HIGH)
- File: `src/app/api/maps/resolve/route.ts`
- Perubahan: wajib sesi; allowlist host Google Maps (`google.com`, `google.co.id`, `goo.gl` + subdomain); skema hanya http/https; validasi ulang host hasil redirect.

### P0-3 · Endpoint `setup-db` tanpa auth (HIGH)
- File: `src/app/api/marketing-activities/setup-db/route.ts`
- Perubahan: wajib sesi role DEVELOPER (`ensureDeveloperAccess`) sebelum DDL.

### P0-4 · Dashboard API publik (HIGH)
- File: `src/app/api/dashboard/route.ts`
- Perubahan: `getSession()` + `ensureMenuAccess(session,'dashboard')`; header cache → `private, no-store`.

### P0-5 · Cron WA reminder bypass (HIGH)
- File: `src/app/api/cron/trouble-ticket-wa-reminder/route.ts`
- Perubahan: fail-closed — 503 bila `TT_WA_CRON_SECRET` < 32 char; verifikasi Bearer dengan `timingSafeEqual`.

## P1 — Medium

### P1-6 · Artefak sensitif ter-commit
- Perubahan: `.gitignore` ditambah pola (`/database_dump.sql`, `/dev.db`, `/prisma/dev.db`, `*.db`, `*.db-journal`, `/android/app/google-services.json`).
- Aksi: `git rm --cached` untuk `database_dump.sql`, `dev.db`, `prisma/dev.db`, `android/app/google-services.json` (file tetap ada di working tree, hanya di-untrack).
- Catatan: file masih ada di riwayat Git lama → **wajib rotate** password default admin/cs/noc/marketing. Purge history (git filter-repo/BFG) di luar lingkup.

### P1-7 · Middleware tidak menegakkan auth `/api/*`
- File: `src/proxy.ts`
- Perubahan: default-deny — request `/api/*` tanpa sesi → 401, kecuali allowlist publik (`/api/auth/login`, `/api/auth/logout`, `/api/auth/me`) dan `/api/cron/*` (auth Bearer sendiri).
- Efek: jaring pengaman bila ada route baru lupa memeriksa sesi.

### P1-8 · Rate limiter
- File: `src/proxy.ts`
- Perubahan: helper `checkRate` + eviction periodik (anti memory leak pada Map); limit khusus login (`/api/auth/login` = 15/menit) di samping limit global 100/menit.
- Sisa risiko: pengambilan IP masih memakai `x-forwarded-for` (mockable bila proxy tidak menstrip). Disarankan store bersama (Redis) untuk multi-instance.

### P1-9 · CSP
- File: `src/proxy.ts`
- Perubahan: `'unsafe-eval'` hanya disertakan saat dev; di produksi `script-src 'self' 'unsafe-inline'`.
- Catatan: bila ada library klien yang butuh `eval` di produksi, tambahkan kembali secara terarah.

### P1-10 · `db-update` via GET + key di query
- File: `src/app/api/admin/db-update/route.ts`
- Perubahan: `GET` → `POST`; kunci dari header `x-db-update-key` (bukan query URL). Guard developer + key tetap.

## P2 — Low

### P2-11 · `push-tokens` memakai `userRole` dari body
- File: `src/app/api/push-tokens/route.ts`
- Perubahan: role device token diambil dari `session.user.role` (bukan body) agar tidak dapat dipalsukan klien.

### P2-12 · Akun demo `admin`
- File: `src/app/api/auth/login/route.ts`
- Perubahan: entry `admin` (role ADMIN) dihapus dari daftar demo lokal; role demo lain (non-privileged) dipertahankan. Flag `ALLOW_DEV_DEMO_LOGIN` (non-produksi) tetap.

### P2-13 · User enumeration via timing
- File: `src/app/api/auth/login/route.ts`
- Perubahan: bila user tidak ditemukan, tetap menjalankan `bcrypt.compare` terhadap hash dummy sehingga waktu respons setara dengan kasus user ada.

## Bukti Verifikasi (executed)
- `npm run lint` → exit 0, tanpa error.
- `npx tsc --noEmit` → hanya 1 error **pre-existing** di `src/lib/mobile-nav.test.ts(132,37)` (pekerjaan Inventory yang belum rilis; di luar lingkup). Tidak ada error dari file yang diubah.
- `npm test` → 123 test, 123 pass, 0 fail.

## Sisa Risiko / Tindak Lanjut
- Purge riwayat Git untuk `database_dump.sql`/`dev.db` (git filter-repo / BFG) + rotate kredensial.
- Rate limiter masih in-memory; pertimbangkan store bersama (Redis) untuk multi-instance dan penanganan IP di belakang trusted proxy.
- Verifikasi runtime belum dilakukan (belum dijalankan pen-test / staging).

## Catatan Operasional (WAJIB)
- Set `JWT_SECRET_KEY` di Coolify — tanpa ini aplikasi **gagal di produksi** (by design).
- Set `TT_WA_CRON_SECRET` ≥ 32 karakter — tanpa ini cron reminder → 503.
- Pemanggilan `db-update` kini: `POST /api/admin/db-update` dengan header `x-db-update-key: <DB_UPDATE_KEY>`.
- Rotate password default akun yang pernah ada di `database_dump.sql` (admin/cs/noc/marketing).
- `android/app/google-services.json` tidak lagi di repo — sediakan via secret/CI untuk build Android baru.

## Keselamatan
- Tidak ada amend, tidak ada force push, tidak ada rewrite history, tidak ada commit dibuat pada sesi ini.
- File yang diubah (12):
  `src/lib/auth.ts`, `src/app/api/maps/resolve/route.ts`,
  `src/app/api/marketing-activities/setup-db/route.ts`,
  `src/app/api/dashboard/route.ts`,
  `src/app/api/cron/trouble-ticket-wa-reminder/route.ts`,
  `src/proxy.ts`, `src/app/api/admin/db-update/route.ts`, `.gitignore`,
  `src/app/api/push-tokens/route.ts`, `src/app/api/auth/login/route.ts`.
  Plus penghapusan dari index (staged): `database_dump.sql`, `dev.db`, `prisma/dev.db`, `android/app/google-services.json`.
