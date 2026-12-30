# Rencana: Input **Port ODP** di Sisi Teknisi (Ticket PSB)

Menambah pemilihan **POP → ODP → nomor port** pada alur teknisi saat menutup Ticket PSB, supaya:
1. Diketahui **PSB ini memakai port ODP yang mana** (tercatat di tiket).
2. **`psb_odp.terpakai`** (jumlah port terpakai) di menu **Port ODP** ikut ter-update.

> Status dokumen: **RENCANA — belum coding.** Menunggu persetujuan eksekusi.
> Keputusan pengguna yang sudah masuk: **hierarki POP → ODP → Port**, dropdown port **hanya menampilkan port kosong**, dan **semua wajib diisi** sebelum close.

---

## 1. Ringkasan alur yang diusulkan

```
[Teknisi buka "Close Ticket PSB"]  (PsbTicketCloseForm)
        │
        │  isi bukti: SN ONT, redaman, GPS, catatan, foto, pembayaran  (sudah ada)
        │  + BARU (wajib): Dropdown POP  →  Dropdown ODP (terfilter POP)  →  Dropdown No. Port (hanya port kosong)
        ▼
[POST /api/psb-tickets/[id]/close]
        │  validasi: POP/ODP/port terisi & port masih kosong
        │  simpan ticket.odpId & ticket.portNumber
        │  psb_odp.terpakai +1  (untuk ODP yang dipilih)
        │  invalidate cache 'odp:' agar menu Port ODP langsung ter-refresh
        ▼
[Menu "Port ODP" (/odp)]  → baris ODP menampilkan terpakai bertambah,
                            expand ODP → pelanggan muncul dengan nomor port
```

Inti: **tanpa tabel baru, tanpa kolom baru** — memakai `Ticket.odpId`, `Ticket.portNumber`, `psb_odp.pop_id`, dan `psb_odp.terpakai` yang sudah ada.

---

## 2. Kondisi saat ini (hasil riset kode)

| Aspek | Temuan | Implikasi |
| --- | --- | --- |
| Kolom tiket | `Ticket.odpId`, `Ticket.portNumber` sudah ada ([schema.prisma](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/prisma/schema.prisma#L82-L84)) | Tidak perlu kolom baru |
| Route close teknisi | Sudah menerima `body.odpId`/`body.portNumber` dan memanggil `adjustOdpTerpakai(odpId, +1)` ([close/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/%5Bid%5D/close/route.ts#L80-L115)) | **Backend dasar sudah siap**; kurang validasi + invalidasi cache + UI |
| Form close teknisi | **Belum ada** input ODP/port; hanya menampilkan ODP/port sebagai teks ([PsbTicketCloseForm.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/PsbTicketCloseForm.tsx#L313-L319)) | Perlu ditambah input di sini |
| Pola UI yang ada | Di sisi CS, modal edit tiket **sudah** punya dropdown ODP (`/api/odp?all=1`) + input "No. Port" 1–128 ([TicketList.tsx](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/components/TicketList.tsx#L1968-L1995)) | **Tiru pola ini** agar konsisten |
| Akses role | Menu role Teknisi = `odp`, `jalur`, `trouble-ticket`, `psb-ticket`, `dismantle` ([access.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/lib/access.ts#L441-L444)) | Teknisi **boleh** memanggil `/api/odp`, `/api/odp/pop`, `/api/odp/customers` |
| API daftar ODP | `GET /api/odp?all=1` mengembalikan `id, nama_odp, wilayah, kapasitas, terpakai, status_tiang, latitude, longitude, **pop_id**, odc_id` ([odp/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/odp/route.ts#L139-L173)) | Sumber dropdown ODP **sekaligus `pop_id`** untuk filter POP di klien |
| **Filter POP di API ODP** | Parameter `?popId=` **tidak** memfilter sendirian — hanya dipakai bila `wilayah`+`withoutOdc`+`popId` ([odp/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/odp/route.ts#L78-L84)) | **Jangan** andalkan `?popId=`. Ambil `all=1` lalu **filter `pop_id` di klien** |
| API daftar POP | `GET /api/odp/pop` → `PopRow{ id, nama_pop, lokasi, kapasitas_port, terpakai_port, latitude, longitude }`; auto-populasi POP dari `DISTINCT psb_odp.wilayah` bila tabel kosong ([pop/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/odp/pop/route.ts)) | Sumber dropdown POP. Karena auto-populasi dari `wilayah`, **nama POP bisa = `wilayah` ODP** |
| Relasi POP↔ODP | `psb_odp.pop_id → psb_pop.id` (bisa NULL untuk data lama) ([odp-init.ts]) | Cocokkan ODP→POP via `pop_id`, **fallback** via `wilayah === nama_pop` |
| Pelanggan per ODP | `GET /api/odp/customers?odpId=` → tiket ODP tsb + `portNumber` (semua status) ([odp/customers/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/odp/customers/route.ts)) | Dipakai **menghitung port terpakai** untuk dropdown "port kosong" |
| Sinkron `terpakai` (kanonik) | `syncOdpUsage()` di route CS: close → +1, reopen → −1, ganti ODP saat close → −1 lama +1 baru ([tickets/[id]/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/%5Bid%5D/route.ts#L18-L36)) | Perilaku sudah benar; route close PSB cukup +1 |
| Cache menu Port ODP | `/api/odp` di-cache `odp:*` 20–60 dtk; route close PSB **tidak** meng-invalidate `odp:` ([close/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/psb-tickets/%5Bid%5D/close/route.ts#L117-L118)) | **Perlu tambah invalidate `odp:`** agar angka terpakai langsung berubah |

---

## 3. Keputusan desain

| # | Aspek | Keputusan | Catatan |
| --- | --- | --- | --- |
| D1 | Tempat input | **Di form Close** (`PsbTicketCloseForm`), bukan di daftar | Port diketahui pasti saat pemasangan selesai |
| D2 | Hierarki pemilih | **Dropdown POP → Dropdown ODP → Dropdown No. Port** | ODP terfilter oleh POP terpilih |
| D3 | Pemilih ODP | Filter `odp.pop_id === pop.id`; fallback `odp.wilayah === pop.nama_pop` untuk ODP tanpa `pop_id` | Karena `?popId=` tak memfilter di server |
| D4 | Pemilih Port | **Dropdown port KOSONG saja** = `1..kapasitas` dikurangi port yang sudah dipakai ODP tsb | Port terpakai diambil dari `/api/odp/customers?odpId=` |
| D5 | Wajib/tidak | **WAJIB ketiganya** (POP, ODP, Port) — close diblok bila kosong | Validasi UI + server-side |
| D6 | Kapasitas port | Pakai `odp.kapasitas`; fallback **8** bila 0/NULL | Konsisten dengan default badge ODP |
| D7 | Validasi server | Port ∈ `1..kapasitas`; tolak bila port sudah dipakai tiket lain di ODP sama | Jaring pengaman di samping validasi UI |
| D8 | `terpakai` | Tetap +1 saat close untuk ODP terpilih + invalidate cache `odp:` | Hanya bila `odpId` terisi |
| D9 | Prefill | Isi otomatis POP/ODP/port dari tiket bila sudah diisi CS | Teknisi tetap boleh ubah |

---

## 4. Rencana perubahan file

### 4.1 `PsbTicketCloseForm.tsx` (UI)
- Tambah state: `popId`, `odpId`, `portNumber`, `pops` (dari `/api/odp/pop`), `odps` (dari `/api/odp?all=1`), `usedPorts` (dari `/api/odp/customers?odpId=`).
- Fetch `pops` & `odps` sekali saat form dibuka; prefill dari detail tiket (D9).
- Blok input baru (berurutan):
  1. **Dropdown POP** (wajib).
  2. **Dropdown ODP** — opsi difilter oleh POP terpilih (D3); reset ODP & port saat POP berubah.
  3. **Dropdown No. Port** — hanya port kosong `1..kapasitas` (D4/D6); reset saat ODP berubah.
- Sertakan `odpId` & `portNumber` di body `POST .../close`.
- Nonaktifkan tombol **Close** bila POP/ODP/Port belum diisi (D5).

### 4.2 `src/app/api/psb-tickets/[id]/close/route.ts` (validasi + cache)
- Terima `body.odpId`/`body.portNumber` **wajib** (D5): tolak 400 bila kosong.
- Validasi port (D7): cek `1..kapasitas` & cek port belum dipakai tiket lain di ODP sama.
- Simpan ke `Ticket`.
- Tambah `cache.invalidateByPrefix('odp:')` setelah update (D8).

### 4.3 Tanpa file baru
Cukup memakai endpoint yang ada (`/api/odp`, `/api/odp/pop`, `/api/odp/customers`). Tidak perlu endpoint baru.

---

## 5. Skenario & edge case

| Kasus | Perilaku diusulkan |
| --- | --- |
| Tiket belum punya ODP (dari CS) | Teknisi pilih POP→ODP→port → tersimpan, `terpakai` +1 |
| Tiket sudah punya ODP dari CS | Form ter-prefill; teknisi boleh ganti; `terpakai` tetap +1 untuk ODP final |
| POP/ODP/Port kosong saat close | **Ditolak** dengan pesan error (wajib) |
| ODP tanpa `pop_id` | Muncul via fallback `wilayah === nama_pop` |
| ODP tidak punya kapasitas (kapasitas 0/NULL) | Pakai fallback 8 |
| Semua port pada ODP terpakai | Dropdown port kosong → close diblok (tak ada port dipilih) |
| Port dobel di ODP sama | Ditolak dengan pesan error |
| Port > kapasitas | Ditolak dengan pesan error |
| Close ulang tiket yang sudah CLOSE | Sudah diblok di route ("Tiket sudah terpasang") |
| Hapus tiket CLOSE | Sudah ada logika `terpakai −1` ([tickets/[id]/route.ts](file:///c:/Users/user/Documents/trae_projects/WEB%20PSB%20PERKASA/web-psb-perkasa/src/app/api/tickets/%5Bid%5D/route.ts#L364-L367)) |

---

## 6. Verifikasi setelah implementasi
- `npx tsc --noEmit` & `npm run lint` bersih; `npm test` hijau.
- Runtime: close 1 tiket dengan ODP+port → cek `psb_odp.terpakai` bertambah 1; buka menu **Port ODP** → angka & daftar pelanggan per port sesuai (butuh invalidasi cache).
- Uji tolak: POP/ODP/port kosong, port dobel, port di luar kapasitas.

---

## 7. Yang TIDAK berubah
- Model/tabel database (pakai kolom existing).
- Logika kanonik `syncOdpUsage` di sisi CS.
- Tampilan menu **Port ODP** (hanya menerima angka `terpakai` yang baru).
- `psb_pop.terpakai_port` (field manual di form POP) — tidak dihitung otomatis dari tiket.
