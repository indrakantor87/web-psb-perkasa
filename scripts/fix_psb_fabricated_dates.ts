import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const APPLY = process.argv.includes('--apply')
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000

function jakartaDate(day: number, month1to12: number, year: number) {
  return new Date(Date.UTC(year, month1to12 - 1, day) - JAKARTA_OFFSET_MS)
}

function dayKey(d: Date) {
  return new Date(d.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 10)
}

// Ambil tanggal nyata dari Keterangan, pola "Pasang DD/MM/YYYY".
function parseRealDate(desc: string | null): Date | null {
  if (!desc) return null
  const m = desc.match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/)
  if (!m) return null
  const day = parseInt(m[1], 10)
  const month = parseInt(m[2], 10)
  const year = parseInt(m[3], 10)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return jakartaDate(day, month, year)
}

type Row = {
  id: number
  customerName: string
  status: string
  requestDate: Date
  installedDate: Date
  description: string | null
}

async function main() {
  // Tanggal palsu hasil migrasi lama/import: requestDate == installedDate persis,
  // status masih OPEN, dan installedDate jatuh di tahun 2026 ke atas (jelas salah,
  // sebab tiket dibuat sebelum tanggal itu). Tanggal asli diambil dari Keterangan.
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT id, "customerName", "status", "requestDate", "installedDate", "description"
    FROM "Ticket"
    WHERE "installedDate" IS NOT NULL
      AND "requestDate" = "installedDate"
      AND UPPER("status") IN ('OPEN', 'ON_PROGRESS', 'PENDING')
      AND "installedDate" >= '2026-01-01'
    ORDER BY "installedDate" DESC, id DESC
  `

  console.log(`Kandidat tanggal palsu: ${rows.length}`)
  if (!rows.length) return

  // Tanggal mayoritas per "batch" (tanggal palsu yang sama) untuk tiket tanpa Keterangan.
  const batchMajority = new Map<string, Date>()
  {
    const tally = new Map<string, Map<string, number>>()
    for (const r of rows) {
      const real = parseRealDate(r.description)
      if (!real) continue
      const batch = dayKey(r.installedDate)
      const key = dayKey(real)
      const entry = tally.get(batch) ?? new Map<string, number>()
      entry.set(key, (entry.get(key) ?? 0) + 1)
      tally.set(batch, entry)
    }
    for (const [batch, entry] of tally) {
      let bestKey = ''
      let bestCount = -1
      for (const [key, count] of entry) {
        if (count > bestCount) {
          bestCount = count
          bestKey = key
        }
      }
      if (bestKey) {
        const [y, mo, d] = bestKey.split('-').map((n) => parseInt(n, 10))
        batchMajority.set(batch, jakartaDate(d, mo, y))
      }
    }
  }

  const planned: Array<{ id: number; customerName: string; from: string; to: string; inferred: boolean }> = []
  const unresolved: Row[] = []

  for (const r of rows) {
    let real = parseRealDate(r.description)
    let inferred = false
    if (!real) {
      real = batchMajority.get(dayKey(r.installedDate)) ?? null
      inferred = true
    }
    if (!real) {
      unresolved.push(r)
      continue
    }
    planned.push({
      id: r.id,
      customerName: r.customerName,
      from: dayKey(r.installedDate),
      to: dayKey(real),
      inferred,
    })
  }

  for (const p of planned) {
    console.log(
      `${APPLY ? 'SET ' : 'DRY '} #${p.id} ${String(p.customerName).slice(0, 24).padEnd(24)} ${p.from} -> ${p.to}${p.inferred ? ' (dari batch, Keterangan kosong)' : ''}`
    )
  }
  if (unresolved.length) {
    console.log('\nPERLU PERBAIKAN MANUAL (tanggal asli tidak dapat ditentukan):')
    for (const r of unresolved) {
      console.log(`  #${r.id} ${r.customerName} — Tanggal palsu ${dayKey(r.installedDate)}`)
    }
  }

  if (!APPLY) {
    console.log('\nDry-run. Jalankan ulang dengan --apply untuk menerapkan perubahan.')
    return
  }

  let updated = 0
  for (const p of planned) {
    const real = jakartaDate(
      parseInt(p.to.slice(8, 10), 10),
      parseInt(p.to.slice(5, 7), 10),
      parseInt(p.to.slice(0, 4), 10)
    )
    await prisma.ticket.update({
      where: { id: p.id },
      data: { requestDate: real, installedDate: real },
    })
    updated++
  }
  console.log(`\nSelesai. ${updated} tiket diperbarui.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
