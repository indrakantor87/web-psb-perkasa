import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canDispatchPsbTickets, isAdminRole, isTechnicianRole } from '@/lib/access'

export const runtime = 'nodejs'

// Daftar saran nama teknisi untuk mengisi "Teknisi Pengerjaan" saat close PSB.
// Sumber: akun ber-role teknisi + nama yang pernah diisi di tiket (kolom "teknisi").
// Dipakai sebagai <datalist> agar penulisan nama konsisten (kunci akurasi kinerja),
// tetapi teknisi tetap boleh mengetik nama baru (mis. teknisi training/PKL).
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const allowed =
    isTechnicianRole(session.user.role) ||
    isAdminRole(session.user.role) ||
    canDispatchPsbTickets(
      session.user.role,
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const names = new Set<string>()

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
    const rows = await prisma.ticket.findMany({
      where: { teknisi: { not: null } },
      select: { teknisi: true },
      distinct: ['teknisi'],
    })
    for (const r of rows) {
      for (const part of String(r.teknisi ?? '').split(',')) {
        const name = part.replace(/\s+/g, ' ').trim()
        if (name) names.add(name)
      }
    }
  } catch {}

  const sorted = Array.from(names).sort((a, b) => a.localeCompare(b, 'id'))
  return NextResponse.json({ names: sorted })
}
