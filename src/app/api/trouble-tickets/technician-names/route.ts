import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canAccessTroubleTicketRecords } from '@/lib/access'

export const runtime = 'nodejs'

// Daftar saran nama teknisi untuk mengisi "Teknisi Pengerjaan" saat close ticket
// trouble. Sumber: akun ber-role teknisi + nama yang pernah diisi pada tiket
// trouble (kolom "teknisi") + nama pada tiket PSB, agar penulisan nama konsisten
// dan rekap kinerja global teknisi (PSB + trouble) tidak terpecah. Teknisi tetap
// boleh mengetik nama baru (mis. teknisi training/PKL).
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessTroubleTicketRecords(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const names = new Set<string>()
  const addPart = (value: unknown) => {
    for (const part of String(value ?? '').split(',')) {
      const name = part.replace(/\s+/g, ' ').trim()
      if (name) names.add(name)
    }
  }

  try {
    const users = await prisma.user.findMany({
      where: { role: { in: ['TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE'] } },
      select: { name: true },
    })
    for (const u of users) {
      const name = (u.name ?? '').replace(/\s+/g, ' ').trim()
      if (name) names.add(name)
    }
  } catch {}

  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ teknisi: string | null }>>(
      `SELECT DISTINCT "teknisi" FROM "TroubleTicket" WHERE "teknisi" IS NOT NULL;`
    )
    for (const r of rows) addPart(r.teknisi)
  } catch {}

  try {
    const rows = await prisma.ticket.findMany({
      where: { teknisi: { not: null } },
      select: { teknisi: true },
      distinct: ['teknisi'],
    })
    for (const r of rows) addPart(r.teknisi)
  } catch {}

  const sorted = Array.from(names).sort((a, b) => a.localeCompare(b, 'id'))
  return NextResponse.json({ names: sorted })
}
