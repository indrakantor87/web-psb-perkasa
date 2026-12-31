import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { cache } from '@/lib/cache'
import { isAdminRole, isTechnicianRole, normalizeRole } from '@/lib/access'
import { ensureDbOptimizations } from '@/lib/db-init'
import { adjustOdpTerpakai } from '@/lib/odp-usage'
import { sendPushToUsers } from '@/lib/push'
import { resolveMarketingUserIds } from '@/lib/marketing-users'
import { saveTicketPhotosFromDataUrls } from '@/lib/psb-ticket-photo-store'

export const dynamic = 'force-dynamic'

const MAX_PHOTOS = 6
const MAX_PHOTO_CHARS = 4 * 1024 * 1024

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const role = normalizeRole(session.user.role)
  const isTech = isTechnicianRole(role)
  const isAdmin = isAdminRole(role)
  if (!isTech && !isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  await ensureDbOptimizations().catch(() => {})

  const { id } = await params
  const ticketId = parseInt(id)
  if (!Number.isFinite(ticketId)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

  const photosRaw = Array.isArray(body.installPhotos) ? body.installPhotos : []
  const photos = photosRaw
    .map((p) => String(p ?? '').trim())
    .filter((p) => p.startsWith('data:image/') && p.length <= MAX_PHOTO_CHARS)
    .slice(0, MAX_PHOTOS)
  const installNote = String(body.installNote ?? '').trim()
  const installSn = String(body.installSn ?? '').trim() || null
  // Isian pembayaran (teks bebas, opsional) diisi teknisi saat menutup tiket.
  const pembayaran = String(body.pembayaran ?? '').trim() || null
  // Nama teknisi yang mengerjakan PSB (wajib minimal 1, maksimal 3).
  // Dinormalisasi: rapikan spasi ganda + buang duplikat (tanpa peduli besar-kecil
  // huruf) agar rekap kinerja per nama tidak terpecah.
  const seenTeknisi = new Set<string>()
  const teknisiNames: string[] = []
  for (const raw of Array.isArray(body.teknisiNames) ? body.teknisiNames : []) {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seenTeknisi.has(key)) continue
    seenTeknisi.add(key)
    teknisiNames.push(name)
    if (teknisiNames.length === 3) break
  }

  if (teknisiNames.length === 0) {
    return NextResponse.json({ error: 'Nama teknisi wajib diisi minimal 1' }, { status: 400 })
  }

  if (photos.length === 0) {
    return NextResponse.json({ error: 'Minimal 1 foto bukti pemasangan' }, { status: 400 })
  }
  if (!installNote) {
    return NextResponse.json({ error: 'Catatan pemasangan wajib diisi' }, { status: 400 })
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      status: true,
      assignedTechnicianId: true,
      customerName: true,
      marketingName: true,
    },
  })
  if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (ticket.status === 'CLOSE') {
    return NextResponse.json({ error: 'Tiket sudah terpasang' }, { status: 400 })
  }

  // ODP bisa dipilih dari daftar ATAU diisi teks bebas bila ODP belum terdata
  // (mis. "Belum Update KMZ"). Nilai ini mengisi kolom "Port ODP" pada daftar PSB.
  const odpId = toNumberOrNull(body.odpId)
  const odpNameInput = String(body.odpName ?? '').replace(/\s+/g, ' ').trim() || null
  if ((odpId == null || odpId <= 0) && !odpNameInput) {
    return NextResponse.json({ error: 'ODP wajib diisi' }, { status: 400 })
  }

  let odpNama: string | null = null
  let usedOdpId: number | null = null
  if (odpId != null && odpId > 0) {
    const odpRow = await prisma.odp.findUnique({
      where: { id: odpId },
      select: { nama_odp: true },
    })
    if (!odpRow) {
      return NextResponse.json({ error: 'ODP tidak ditemukan' }, { status: 400 })
    }
    odpNama = odpRow.nama_odp
    usedOdpId = odpId
  } else {
    // Teks bebas: ODP belum terdata, jadi tidak menambah pemakaian port ODP.
    odpNama = odpNameInput
  }

  // §13.5: simpan foto ke file store (bukan base64 di kolom), agar baris tidak membengkak.
  const installPhotoIds = await saveTicketPhotosFromDataUrls(ticketId, photos)
  if (installPhotoIds.length === 0) {
    return NextResponse.json({ error: 'Gagal menyimpan foto bukti pemasangan' }, { status: 500 })
  }

  await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      status: 'CLOSE',
      statusOrder: 3,
      installedDate: new Date(),
      closedById: session.user.id,
      installSn,
      installNote,
      installLat: toNumberOrNull(body.installLat),
      installLng: toNumberOrNull(body.installLng),
      installRedaman: toNumberOrNull(body.installRedaman),
      installPhotos: [],
      installPhotoIds,
      // Pilihan teknisi saat close menggantikan nilai hasil dispatch sebelumnya.
      // Disimpan sebagai daftar nama teknisi yang mengerjakan (maks 3).
      teknisi: teknisiNames.join(', '),
      // Sama seperti CS: pilihan teknisi menggantikan nilai sebelumnya.
      pembayaran,
      odpId: usedOdpId,
      kmz: odpNama ?? undefined,
    },
  })

  // Hanya ODP terdaftar yang menambah pemakaian port ODP.
  if (usedOdpId != null) await adjustOdpTerpakai(usedOdpId, 1)

  cache.invalidateByPrefix('tickets-list:')
  cache.invalidateByPrefix('tickets:')
  // Menu Port ODP harus langsung mencerminkan angka terpakai terbaru.
  cache.invalidateByPrefix('odp:')

  try {
    const ownerIds = await resolveMarketingUserIds([ticket.marketingName])
    await sendPushToUsers(
      ownerIds,
      {
        title: 'PSB Terpasang',
        body: `${ticket.customerName} telah selesai dipasang`,
        data: { type: 'psb-closed', ticketId, module: 'psb', target: '/list' },
      },
      ['MARKETING']
    )
  } catch {}

  return NextResponse.json({ id: ticketId, status: 'CLOSE' })
}
