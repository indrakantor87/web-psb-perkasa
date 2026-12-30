import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { cache } from '@/lib/cache'
import { isSyntheticMarketingLabel, normalizeMarketingName } from '@/lib/marketing-users'
import {
  canDeleteListTickets,
  canMutateMenu,
  isTechnicianRole,
  isMarketingServiceManager,
  isSalesSupervisor,
  normalizeRole,
} from '@/lib/access'
import { unauthorizedResponse } from '@/lib/access-server'
import { adjustOdpTerpakai } from '@/lib/odp-usage'

async function syncOdpUsage(oldOdpId: number | null, newOdpId: number | null, isClosing: boolean, wasClosed: boolean) {
  // If moving from not-closed to closed
  if (isClosing && !wasClosed && newOdpId) {
    await prisma.$executeRawUnsafe(`UPDATE psb_odp SET terpakai = terpakai + 1 WHERE id = ${newOdpId}`)
  }
  // If moving from closed to not-closed (reopen)
  else if (!isClosing && wasClosed && oldOdpId) {
    await prisma.$executeRawUnsafe(`UPDATE psb_odp SET terpakai = GREATEST(0, terpakai - 1) WHERE id = ${oldOdpId}`)
  }
  // If closed and ODP changed
  else if (isClosing && wasClosed && oldOdpId !== newOdpId) {
    if (oldOdpId) {
      await prisma.$executeRawUnsafe(`UPDATE psb_odp SET terpakai = GREATEST(0, terpakai - 1) WHERE id = ${oldOdpId}`)
    }
    if (newOdpId) {
      await prisma.$executeRawUnsafe(`UPDATE psb_odp SET terpakai = terpakai + 1 WHERE id = ${newOdpId}`)
    }
  }
}

function statusOrderFor(status: string) {
  const s = (status || '').toUpperCase()
  if (s === 'OPEN') return 0
  if (s === 'ON_PROGRESS' || s === 'PENDING') return 1
  if (s === 'CLOSE') return 3
  return 9
}

function normalizeStatus(input: unknown) {
  const s = String(input ?? '').trim()
  if (!s) return undefined
  const normalized = s.toUpperCase().replace(/\s+/g, '_')
  if (normalized === 'PENDING') return 'ON_PROGRESS'
  return normalized
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const role = (session.user.role || '').toUpperCase()
  const isTechnician = isTechnicianRole(role)
  // Manager Pemasaran & Pelayanan and SPV Penjualan follow CS permissions.
  const hasCsListAccess =
    isMarketingServiceManager(session.user.role, session.user.position, session.user.division) ||
    isSalesSupervisor(
      session.user.role,
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  const isMarketing = normalizeRole(role) === 'MARKETING' && !hasCsListAccess
  const ownerName = isMarketing ? normalizeMarketingName(session.user.name) : null
  // Marketing diizinkan mengubah, tetapi hanya kolom Pengawalan pada tiket miliknya (lihat penjagaan di bawah).
  const canMutateTicket =
    canMutateMenu(role, 'list') || canMutateMenu(role, 'dismantle') || hasCsListAccess || isMarketing
  if (!canMutateTicket) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await params
  const ticketId = parseInt(id)
  if (isMarketing && !ownerName) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  try {
    const contentType = request.headers.get('content-type') || ''
    let updateData: Prisma.TicketUncheckedUpdateInput = {}
    let status: string | undefined
    let pengawalan: string | null | undefined
    let kmz: string | undefined
    let priority: string | undefined

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      
      // Handle file upload
      const file = formData.get('fotoRumah') as File | null
      if (file && file.size > 0) {
        const validTypes = ['image/jpeg', 'image/png', 'image/jpg']
        if (!validTypes.includes(file.type)) {
          return NextResponse.json({ error: 'Invalid file type' }, { status: 400 })
        }
        if (file.size > 3 * 1024 * 1024) {
          return NextResponse.json({ error: 'File too large' }, { status: 400 })
        }
        const buffer = Buffer.from(await file.arrayBuffer())
        updateData.fotoRumah = `data:${file.type};base64,${buffer.toString('base64')}`
        updateData.hasPhoto = true
      }

      // Handle regular fields
      const customerName = formData.get('customerName')
      if (typeof customerName === 'string' && customerName) updateData.customerName = customerName

      const phoneNumber = formData.get('phoneNumber')
      if (typeof phoneNumber === 'string' && phoneNumber) updateData.phoneNumber = phoneNumber

      const pkg = formData.get('package')
      if (typeof pkg === 'string' && pkg) updateData.package = pkg

      const marketingName = formData.get('marketingName')
      if (typeof marketingName === 'string' && marketingName) {
        const normalizedMarketingName =
          (role === 'MARKETING' && !hasCsListAccess)
            ? normalizeMarketingName(session.user.name)
            : normalizeMarketingName(marketingName)
        if (!isSyntheticMarketingLabel(normalizedMarketingName)) {
          updateData.marketingName = normalizedMarketingName
        }
      }

      const teknisi = formData.get('teknisi')
      if (typeof teknisi === 'string' && teknisi) updateData.teknisi = teknisi

      const description = formData.get('description')
      if (description !== null) updateData.description = description.toString()

      const locationMap = formData.get('locationMap')
      if (typeof locationMap === 'string' && locationMap) updateData.locationMap = locationMap

      const odpId = formData.get('odpId')
      if (odpId) updateData.odpId = parseInt(odpId.toString())

      const portNumber = formData.get('portNumber')
      if (portNumber) updateData.portNumber = parseInt(portNumber.toString())

      const birthDate = formData.get('birthDate')
      if (birthDate) updateData.birthDate = new Date(birthDate.toString())

      const installedDate = formData.get('installedDate')
      if (installedDate) updateData.installedDate = new Date(installedDate.toString())

      status = formData.get('status')?.toString()
      pengawalan = formData.get('pengawalan')?.toString()
      kmz = formData.get('kmz')?.toString()
      priority = formData.get('priority')?.toString()

    } else {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
      status = typeof body.status === 'string' ? body.status : undefined
      pengawalan =
        typeof body.pengawalan === 'string'
          ? body.pengawalan
          : body.pengawalan === null
            ? null
            : undefined
      kmz = typeof body.kmz === 'string' ? body.kmz : undefined
      priority = typeof body.priority === 'string' ? body.priority : undefined

      const allowed = ['customerName', 'phoneNumber', 'package', 'marketingName', 'teknisi', 'description', 'locationMap', 'birthDate', 'installedDate', 'pembayaran', 'odpId', 'portNumber'] as const
      const next: Prisma.TicketUncheckedUpdateInput = {}
      for (const k of allowed) {
        const v = body[k]
        if (typeof v === 'undefined' || v === null) continue
        if (k === 'birthDate' || k === 'installedDate') {
          next[k] = new Date(String(v))
        } else if (k === 'odpId' || k === 'portNumber') {
          next[k] = parseInt(String(v))
        } else if (k === 'marketingName') {
          const normalizedMarketingName =
            (role === 'MARKETING' && !hasCsListAccess)
              ? normalizeMarketingName(session.user.name)
              : normalizeMarketingName(v)
          if (!isSyntheticMarketingLabel(normalizedMarketingName)) {
            next[k] = normalizedMarketingName
          }
        } else {
          next[k] = String(v)
        }
      }
      updateData = next
    }

    // Only allow authorized roles to update pengawalan
    if (pengawalan !== undefined) {
      if (['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC'].includes(role) || hasCsListAccess) {
        updateData.pengawalan = pengawalan
      }
    }
    // Only allow authorized roles to update kmz
    if (kmz !== undefined) {
      if (['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC'].includes(role) || hasCsListAccess) {
        updateData.kmz = kmz
      }
    }
    // Only allow authorized roles to update priority
    if (priority !== undefined) {
      if (['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC'].includes(role) || isTechnician || hasCsListAccess) {
         updateData.priority = priority
       } else {
         return NextResponse.json({ error: 'Unauthorized to update priority' }, { status: 403 })
       }
    }

    // Security: Field-level RBAC
    if (isTechnician) {
      // Teknisi cannot change marketing info or package
      delete updateData.marketingName
      delete updateData.package
    }

    if (isMarketing) {
      // Marketing hanya boleh mengisi kolom Pengawalan pada tiket miliknya;
      // field lain dan perubahan status diabaikan.
      updateData = pengawalan !== undefined ? { pengawalan } : {}
      status = undefined
    }

    status = normalizeStatus(status)
    if (typeof status !== 'undefined' && status !== '') {
      if (!['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC', 'MARKETING'].includes(role) && !isTechnician && !hasCsListAccess) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    const ownerWhere: Pick<Prisma.TicketWhereInput, 'marketingName'> = isMarketing
      ? { marketingName: { equals: ownerName ?? '', mode: 'insensitive' } }
      : {}
    const current = await prisma.ticket.findFirst({
      where: { id: ticketId, ...ownerWhere },
      select: { status: true, odpId: true, marketingName: true, assignedTechnicianId: true },
    })
    if (!current) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const isClosing = status === 'CLOSE'
    const wasClosed = current?.status === 'CLOSE'

    // Teknisi hanya boleh menutup tiket PSB yang ditugaskan kepadanya.
    if (isClosing && isTechnician && !hasCsListAccess) {
      const assignedTo = current?.assignedTechnicianId ?? null
      if (assignedTo && assignedTo !== session.user.id) {
        return NextResponse.json({ error: 'Tiket ini bukan tugas Anda' }, { status: 403 })
      }
    }
    const newOdpId = typeof updateData.odpId === 'number' ? updateData.odpId : (current?.odpId ?? null)

    // Perubahan port ODP hanya terjadi saat status ikut berubah; edit field
    // (mis. Pengawalan) tidak boleh menggeser hitungan port ODP.
    if (typeof status !== 'undefined') {
      await syncOdpUsage(current?.odpId ?? null, newOdpId, isClosing, wasClosed)
    }

    let ticket
    if (status === 'CLOSE') {
      if (role === 'MARKETING' && !hasCsListAccess) {
        return NextResponse.json(
          { error: 'Marketing cannot close tickets' },
          { status: 403 }
        )
      }

      const installedDateForClose =
        updateData.installedDate instanceof Date
          ? updateData.installedDate
          : typeof updateData.installedDate === 'string'
            ? new Date(updateData.installedDate)
            : new Date()
      if (current?.status === 'CLOSE') {
        ticket = await prisma.ticket.update({
          where: { id: ticketId, ...ownerWhere },
          data: {
            ...updateData,
            status: 'CLOSE',
            statusOrder: statusOrderFor('CLOSE'),
          },
          select: { id: true, status: true },
        })
      } else {
        ticket = await prisma.ticket.update({
          where: { id: ticketId, ...ownerWhere },
          data: {
            ...updateData,
            status: 'CLOSE',
            installedDate: installedDateForClose,
            statusOrder: statusOrderFor('CLOSE'),
            closedById: session.user.id,
          },
          select: { id: true, status: true },
        })
      }
    } else {
      // Normal update (e.g. editing details)
      /* const statusUpdate = status !== undefined ? { 
        status, 
        statusOrder: status === 'OPEN' ? 0 : 1 
      } : {} */

      const data: Prisma.TicketUncheckedUpdateInput = { ...updateData }
      if (typeof status !== 'undefined') {
        data.status = status
        data.statusOrder = statusOrderFor(status)
        if (status !== 'CLOSE') {
          data.closedById = null
          data.installedDate = null
        }
      }

      ticket = await prisma.ticket.update({
        where: { id: ticketId, ...ownerWhere },
        data,
        select: { id: true, status: true },
      })
    }

    cache.invalidateByPrefix('tickets-list:')
    cache.invalidateByPrefix('tickets:')
    return NextResponse.json(ticket)

  } catch {
    return NextResponse.json({ error: 'Failed to update ticket' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const hasCsListAccess =
    isMarketingServiceManager(session.user.role, session.user.position, session.user.division) ||
    isSalesSupervisor(
      session.user.role,
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  if (!canDeleteListTickets(session.user.role) && !hasCsListAccess) {
    return NextResponse.json({ error: 'Permission denied' }, { status: 403 })
  }

  const { id } = await params
  const ticketId = parseInt(id)
  const isMarketing = normalizeRole(session.user.role) === 'MARKETING' && !hasCsListAccess
  const ownerName = isMarketing ? normalizeMarketingName(session.user.name) : null
  if (isMarketing && !ownerName) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  try {
    const ownerWhere: Pick<Prisma.TicketWhereInput, 'marketingName'> = isMarketing
      ? { marketingName: { equals: ownerName ?? '', mode: 'insensitive' } }
      : {}
    const existing = await prisma.ticket.findFirst({
      where: { id: ticketId, ...ownerWhere },
      select: { status: true, odpId: true },
    })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await prisma.ticket.delete({
      where: { id: ticketId, ...ownerWhere },
      select: { id: true }
    })
    // Tiket yang sudah terpasang (CLOSE) menahan satu port ODP; lepaskan saat dihapus.
    if (existing?.status === 'CLOSE') {
      await adjustOdpTerpakai(existing.odpId, -1)
    }
    cache.invalidateByPrefix('tickets-list:')
    cache.invalidateByPrefix('tickets:')
    return NextResponse.json({ message: 'Ticket deleted' })
  } catch {
    return NextResponse.json({ error: 'Failed to delete ticket' }, { status: 500 })
  }
}
