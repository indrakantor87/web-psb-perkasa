import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { cache } from '@/lib/cache'
import { ensureOdpTable } from '@/lib/odp-init'
import { ensureMenuMutation } from '@/lib/access-server'

export const runtime = 'nodejs'

function toInt(v: unknown) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

/**
 * Import data kapasitas port OLT per POP (hasil collect NOC).
 * Kolom yang dikenali: POP, Location, Cust, Update, Free, Current.
 * kapasitas_port = Current + Free (atau diambil dari kolom kapasitas bila ada),
 * terpakai_port = Current (atau Cust + Update bila kolom Current tidak ada).
 * Data ini nantinya diturunkan ke ODC & ODP.
 */
export async function POST(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'odp')
  if (accessError) return accessError

  await ensureOdpTable()

  try {
    const XLSX = await import('xlsx')

    const form = await request.formData()
    const file = form.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })

    const buf = Buffer.from(await file.arrayBuffer())
    const wb = XLSX.read(buf, { type: 'buffer' })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    let rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null })

    const norm = (s: unknown) => (typeof s === 'string' ? s.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ') : '')
    const mapField = (key: unknown) => {
      const k = norm(key)
      if (['POP', 'NAMA POP', 'NAMA', 'POP NAME'].includes(k)) return 'nama_pop'
      if (['LOCATION', 'LOKASI', 'WILAYAH', 'AREA'].includes(k)) return 'lokasi'
      if (['CUST', 'CUSTOMER', 'CUSTOMERS', 'PELANGGAN'].includes(k)) return 'cust'
      if (['UPDATE', 'UPD', 'PENAMBAHAN'].includes(k)) return 'update'
      if (['FREE', 'KOSONG', 'SISA', 'AVAILABLE', 'PORT KOSONG'].includes(k)) return 'free'
      if (['CURRENT', 'TERPAKAI', 'USED', 'AKTIF', 'PORT TERPAKAI'].includes(k)) return 'current'
      if (['KAPASITAS', 'CAPACITY', 'TOTAL', 'KAPASITAS PORT', 'TOTAL PORT'].includes(k)) return 'kapasitas'
      return ''
    }

    const toPopRow = (row: Record<string, unknown>) => {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(row)) {
        const f = mapField(k)
        if (f) out[f] = v
      }
      return out
    }

    // Fallback: cari baris header bila sheet_to_json tidak mengenali kolom (mis. ada judul di atas).
    if (!rawRows || rawRows.length === 0 || rawRows.every((r) => Object.keys(toPopRow(r)).length === 0)) {
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null })
      let headerIdx = -1
      for (let i = 0; i < aoa.length; i++) {
        const row = aoa[i] || []
        const fields = row.map((c) => mapField(c)).filter(Boolean)
        if (fields.includes('nama_pop')) {
          headerIdx = i
          break
        }
      }
      if (headerIdx >= 0) {
        const headerRow = aoa[headerIdx] || []
        const indexMap: Record<number, string> = {}
        headerRow.forEach((h, idx) => {
          const f = mapField(h)
          if (f && !(f in indexMap)) indexMap[idx] = f
        })
        const collected: Array<Record<string, unknown>> = []
        for (let r = headerIdx + 1; r < aoa.length; r++) {
          const row = aoa[r] || []
          const obj: Record<string, unknown> = {}
          Object.entries(indexMap).forEach(([idxStr, field]) => {
            obj[field] = row[Number(idxStr)] ?? null
          })
          collected.push(obj)
        }
        rawRows = collected
      }
    }

    const normalized = new Map<string, { nama_pop: string; lokasi: string | null; kapasitas_port: number; terpakai_port: number }>()
    let fail = 0

    for (const row of rawRows) {
      const r = Object.prototype.hasOwnProperty.call(row, 'nama_pop') ? row : toPopRow(row)
      const isTrulyEmpty = Object.values(r).every((v) => v === null || v === '' || typeof v === 'undefined')
      if (isTrulyEmpty) continue

      const nama_pop = String(r.nama_pop ?? '').trim()
      if (!nama_pop) continue
      if (nama_pop.toLowerCase() === 'total') continue

      const lokasiRaw = String(r.lokasi ?? '').trim()
      const cust = r.cust === undefined || r.cust === null || r.cust === '' ? null : toInt(r.cust)
      const update = r.update === undefined || r.update === null || r.update === '' ? null : toInt(r.update)
      const free = r.free === undefined || r.free === null || r.free === '' ? null : toInt(r.free)
      const current = r.current === undefined || r.current === null || r.current === '' ? null : toInt(r.current)
      const kapasitasRaw = r.kapasitas === undefined || r.kapasitas === null || r.kapasitas === '' ? null : toInt(r.kapasitas)

      let terpakai_port: number
      if (current !== null) terpakai_port = current
      else if (cust !== null) terpakai_port = cust + (update ?? 0)
      else terpakai_port = 0

      let kapasitas_port: number
      if (kapasitasRaw !== null) kapasitas_port = kapasitasRaw
      else if (free !== null) kapasitas_port = terpakai_port + free
      else kapasitas_port = terpakai_port

      if (!Number.isFinite(terpakai_port) || terpakai_port < 0) {
        fail++
        continue
      }
      if (!Number.isFinite(kapasitas_port) || kapasitas_port < 0) {
        fail++
        continue
      }
      // Kapasitas tidak boleh lebih kecil dari terpakai.
      if (kapasitas_port < terpakai_port) kapasitas_port = terpakai_port

      normalized.set(nama_pop.toLowerCase(), {
        nama_pop,
        lokasi: lokasiRaw || null,
        kapasitas_port,
        terpakai_port,
      })
    }

    const rowsToProcess = Array.from(normalized.values())
    let ok = 0

    for (const r of rowsToProcess) {
      try {
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO psb_pop (nama_pop, lokasi, kapasitas_port, terpakai_port, is_active, created_at, updated_at)
          VALUES (${r.nama_pop}, COALESCE(${r.lokasi}, ''), ${r.kapasitas_port}, ${r.terpakai_port}, TRUE, NOW(), NOW())
          ON CONFLICT (lower(nama_pop)) WHERE is_active = TRUE
          DO UPDATE SET
            lokasi = COALESCE(NULLIF(EXCLUDED.lokasi, ''), psb_pop.lokasi),
            kapasitas_port = EXCLUDED.kapasitas_port,
            terpakai_port = EXCLUDED.terpakai_port,
            updated_at = NOW()
        `)
        ok++
      } catch {
        fail++
      }
    }

    cache.invalidateByPrefix('odp:')
    return NextResponse.json({ message: `Import kapasitas OLT selesai. Berhasil: ${ok}, Gagal: ${fail}`, ok, fail })
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
