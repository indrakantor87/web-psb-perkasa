import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { cache } from '@/lib/cache'
import { ensureSettingsPageMutation } from '@/lib/access-server'

type CoveredAreaDelegate = {
  update: (args: unknown) => Promise<unknown>
  delete: (args: unknown) => Promise<unknown>
}

const prismaUnsafe = prisma as unknown as { coveredArea: CoveredAreaDelegate }

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  const accessError = ensureSettingsPageMutation(session, 'areas')
  if (accessError) return accessError

  const { id } = await params
  const areaId = parseInt(id)

  try {
    const body = await request.json()
    const { name, description } = body

    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    }

    const updatedArea = await prismaUnsafe.coveredArea.update({
      where: { id: areaId },
      data: {
        name,
        description,
      },
    })

    cache.invalidateByPrefix('covered-areas:')
    return NextResponse.json(updatedArea)
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error && 'code' in error
        ? (error as { code?: string }).code
        : undefined
    if (code === 'P2002') {
      return NextResponse.json({ error: 'Nama area sudah ada' }, { status: 400 })
    }
    console.error('Failed to update covered area:', error)
    return NextResponse.json({ error: 'Failed to update area' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  const accessError = ensureSettingsPageMutation(session, 'areas')
  if (accessError) return accessError

  const { id } = await params
  const areaId = parseInt(id)

  try {
    await prismaUnsafe.coveredArea.delete({
      where: { id: areaId },
    })

    cache.invalidateByPrefix('covered-areas:')
    return NextResponse.json({ message: 'Area deleted' })
  } catch (error) {
    console.error('Failed to delete covered area:', error)
    return NextResponse.json({ error: 'Failed to delete area' }, { status: 500 })
  }
}
