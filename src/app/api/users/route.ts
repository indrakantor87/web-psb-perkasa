import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import bcrypt from 'bcryptjs'
import { NextResponse } from 'next/server'
import { userCreateSchema, userUpdateSchema } from '@/lib/validations'
import { Prisma } from '@prisma/client'
import { cache } from '@/lib/cache'
import { ensureUserDivisionColumn, ensureUserRoleValues, ensureUserPositionAndSubdivisionColumns } from '@/lib/db-init'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import { logSecurityEvent } from '@/lib/security-log'
import { canManageTargetUser, canDispatchPsbTickets, isMarketingServiceManager, isSalesSupervisor, isTechnicianRole } from '@/lib/access'
import { getDefaultUserDivision, normalizeUserDivision } from '@/lib/user-division'
import { getMarketingActivityDirectory } from '@/lib/marketing-activity-directory'

type UserWithOptionalDivision = {
  division?: string | null
}

function readUserDivision(user: UserWithOptionalDivision) {
  return normalizeUserDivision(user.division)
}

export async function POST(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'settings')
  if (accessError) return accessError
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    await ensureUserDivisionColumn().catch(() => {})
    await ensureUserRoleValues().catch(() => {})
    await ensureUserPositionAndSubdivisionColumns().catch(() => {})
    const body = await request.json()

    // Validate input
    const result = userCreateSchema.safeParse(body)
    if (!result.success) {
      return NextResponse.json(
        { error: 'Validasi gagal', details: result.error.issues },
        { status: 400 }
      )
    }

    const { name, username, password, role, position, subdivision } = result.data
    if (!canManageTargetUser(session.user.role, role)) {
      return NextResponse.json({ error: 'Hanya Developer yang dapat mengelola akun Developer' }, { status: 403 })
    }
    const division = getDefaultUserDivision(role)

    const normalizedUsername = username.toLowerCase().replace(/\s+/g, '')

    // Check if username already exists
    const existingUser = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    })

    if (existingUser) {
      return NextResponse.json({ error: 'Username already exists' }, { status: 400 })
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    async function repairUserIdSequence() {
      await prisma.$executeRaw`
        SELECT setval(
          pg_get_serial_sequence('"User"', 'id'),
          COALESCE((SELECT MAX(id) FROM "User"), 0) + 1,
          false
        );
      `
    }
    function isUserIdUniqueError(e: unknown) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError)) return false
      if (e.code !== 'P2002') return false
      const meta = e.meta as { target?: unknown } | undefined
      const target = meta?.target
      if (Array.isArray(target)) return target.includes('id')
      return target === 'id'
    }

    const createData = {
      name,
      username: normalizedUsername,
      password: hashedPassword,
      role,
      division,
      position: position ?? null,
      subdivision: subdivision ?? null,
    } as Prisma.UserUncheckedCreateInput & UserWithOptionalDivision

    let newUser
    try {
      newUser = await prisma.user.create({
        data: createData as Prisma.UserUncheckedCreateInput,
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      const looksLikeRoleConstraint =
        message.toLowerCase().includes('invalid input value for enum') ||
        message.toLowerCase().includes('violates check constraint') ||
        message.toLowerCase().includes('enum') && message.toLowerCase().includes('role')
      if (looksLikeRoleConstraint) {
        await ensureUserRoleValues().catch(() => {})
        newUser = await prisma.user.create({
          data: createData as Prisma.UserUncheckedCreateInput,
        })
      } else {
      if (!isUserIdUniqueError(e)) throw e
      await repairUserIdSequence()
      newUser = await prisma.user.create({
        data: createData as Prisma.UserUncheckedCreateInput,
      })
      }
    }
    const safeUser = {
      id: newUser.id,
      name: newUser.name,
      username: newUser.username,
      role: newUser.role,
      division: readUserDivision(newUser as UserWithOptionalDivision),
      position: newUser.position ?? null,
      subdivision: newUser.subdivision ?? null,
      createdAt: newUser.createdAt,
    }
    cache.invalidateByPrefix('users:')
    await logSecurityEvent({
      action: 'USER_CREATE',
      request,
      user: { id: session.user.id, username: session.user.username, role: session.user.role },
      meta: { createdUserId: safeUser.id, createdRole: safeUser.role, createdUsername: safeUser.username },
    }).catch(() => {})
    return NextResponse.json(safeUser)
  } catch (error) {
    console.error('Create user error:', error)
    return NextResponse.json({ 
      error: 'Failed to create user: ' + (error instanceof Error ? error.message : String(error)) 
    }, { status: 500 })
  }
}

export async function GET(request: Request) {
  const session = await getSession()
  const roleParam = String(new URL(request.url).searchParams.get('role') ?? '').trim().toUpperCase()
  const requestedRoles = roleParam.split(',').map((r) => r.trim()).filter(Boolean)
  const isManagerMarketingLookup =
    Boolean(session) &&
    roleParam === 'MARKETING' &&
    (isMarketingServiceManager(session!.user.role, session!.user.position, session!.user.division) ||
      isSalesSupervisor(
        session!.user.role,
        session!.user.position,
        session!.user.subdivision,
        session!.user.division
      ))

  // CS/Admin CS/NOC serta Manager/SPV memerlukan daftar teknisi (dropdown Ticket
  // PSB) tanpa memiliki menu Settings.
  const isTechnicianLookup =
    Boolean(session) &&
    requestedRoles.length > 0 &&
    requestedRoles.every((r) => isTechnicianRole(r)) &&
    canDispatchPsbTickets(
      session!.user.role,
      session!.user.position,
      session!.user.subdivision,
      session!.user.division
    )

  if (!isManagerMarketingLookup && !isTechnicianLookup) {
    const accessError = ensureMenuAccess(session, 'settings')
    if (accessError) return accessError
  }

  try {
    await ensureUserDivisionColumn().catch(() => {})
    await ensureUserPositionAndSubdivisionColumns().catch(() => {})
    if (roleParam === 'MARKETING') {
      const directory = await getMarketingActivityDirectory()
      return NextResponse.json(directory.marketingUsers)
    }

    const where =
      requestedRoles.length === 0
        ? undefined
        : requestedRoles.length === 1
          ? { role: requestedRoles[0] }
          : { role: { in: requestedRoles } }
    const users = await prisma.user.findMany({
      where,
      orderBy: roleParam ? { name: 'asc' } : { createdAt: 'desc' },
    })

    const safeUsers = users.map((user) => ({
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      division: readUserDivision(user as UserWithOptionalDivision),
      position: user.position ?? null,
      subdivision: user.subdivision ?? null,
      createdAt: user.createdAt,
    }))

    return NextResponse.json(safeUsers)
  } catch (error) {
    console.error('Fetch users error:', error)
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'settings')
  if (accessError) return accessError
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    await ensureUserDivisionColumn().catch(() => {})
    await ensureUserRoleValues().catch(() => {})
    await ensureUserPositionAndSubdivisionColumns().catch(() => {})
    const body = await request.json()

    // Validate input
    const result = userUpdateSchema.safeParse(body)
    if (!result.success) {
      return NextResponse.json(
        { error: 'Validasi gagal', details: result.error.issues },
        { status: 400 }
      )
    }

    const { id, password, name, username, role, division, position, subdivision } = result.data
    const targetUser = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } })
    if (!targetUser) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    if (
      !canManageTargetUser(session.user.role, targetUser.role) ||
      (role !== undefined && !canManageTargetUser(session.user.role, role))
    ) {
      return NextResponse.json({ error: 'Hanya Developer yang dapat mengelola akun Developer' }, { status: 403 })
    }
    const normalizedUsername = username ? username.toLowerCase().replace(/\s+/g, '') : undefined

    if (normalizedUsername) {
      const existingUser = await prisma.user.findFirst({
        where: {
          username: normalizedUsername,
          NOT: { id },
        },
      })

      if (existingUser) {
        return NextResponse.json({ error: 'Username already exists' }, { status: 400 })
      }
    }

    const updateData: Prisma.UserUncheckedUpdateInput & UserWithOptionalDivision = {}
    if (typeof name === 'string') updateData.name = name
    if (typeof normalizedUsername === 'string') updateData.username = normalizedUsername
    if (typeof role === 'string') updateData.role = role
    if (division !== undefined) {
      updateData.division = division
    } else if (typeof role === 'string') {
      updateData.division = getDefaultUserDivision(role)
    }
    if (position !== undefined) updateData.position = position
    if (subdivision !== undefined) updateData.subdivision = subdivision
    if (typeof password === 'string') {
      updateData.password = await bcrypt.hash(password, 10)
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData as Prisma.UserUncheckedUpdateInput,
    })
    const safeUser = {
      id: updatedUser.id,
      name: updatedUser.name,
      username: updatedUser.username,
      role: updatedUser.role,
      division: readUserDivision(updatedUser as UserWithOptionalDivision),
      position: updatedUser.position ?? null,
      subdivision: updatedUser.subdivision ?? null,
      createdAt: updatedUser.createdAt,
    }
    cache.invalidateByPrefix('users:')
    await logSecurityEvent({
      action: 'USER_UPDATE',
      request,
      user: { id: session.user.id, username: session.user.username, role: session.user.role },
      meta: {
        updatedUserId: safeUser.id,
        updatedRole: safeUser.role,
        updatedDivision: safeUser.division,
        updatedUsername: safeUser.username,
        updatedPosition: safeUser.position,
        updatedSubdivision: safeUser.subdivision,
      },
    }).catch(() => {})
    return NextResponse.json(safeUser)
  } catch (error) {
    console.error('Update user error:', error)
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'settings')
  if (accessError) return accessError
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json({ error: 'Missing user ID' }, { status: 400 })
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: Number(id) },
      select: { id: true, role: true },
    })
    if (!targetUser) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    if (!canManageTargetUser(session.user.role, targetUser.role)) {
      return NextResponse.json({ error: 'Hanya Developer yang dapat mengelola akun Developer' }, { status: 403 })
    }

    await prisma.user.delete({
      where: { id: Number(id) },
    })
    cache.invalidateByPrefix('users:')
    await logSecurityEvent({
      action: 'USER_DELETE',
      request,
      user: { id: session.user.id, username: session.user.username, role: session.user.role },
      meta: { deletedUserId: Number(id) },
    }).catch(() => {})
    return NextResponse.json({ message: 'User deleted successfully' })
  } catch (error) {
    console.error('Delete user error:', error)
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 })
  }
}
