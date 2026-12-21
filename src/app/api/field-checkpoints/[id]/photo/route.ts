import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canManageFieldAssignments, canViewFieldCheckpoints } from '@/lib/access'
import { isMarketingOwnerMatch } from '@/lib/marketing-users'

export const runtime = 'nodejs'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return new NextResponse('Unauthorized', { status: 401 })
  const { role, position, subdivision, division } = session.user
  if (!canViewFieldCheckpoints(role, position, subdivision, division)) {
    return new NextResponse('Forbidden', { status: 403 })
  }

  try {
    const { id } = await params
    const checkpointId = parseInt(id, 10)
    if (!Number.isFinite(checkpointId)) return new NextResponse('Not found', { status: 404 })

    const checkpoint = await prisma.fieldCheckpoint.findUnique({
      where: { id: checkpointId },
      select: { photo: true, marketingName: true },
    })

    if (!checkpoint || !checkpoint.photo) {
      return new NextResponse('Not found', { status: 404 })
    }

    if (!canManageFieldAssignments(role, position, subdivision, division)) {
      if (!isMarketingOwnerMatch(checkpoint.marketingName, session.user.name)) {
        return new NextResponse('Not found', { status: 404 })
      }
    }

    const matches = checkpoint.photo.match(/^data:([A-Za-z-+/]+);base64,(.+)$/)
    if (!matches || matches.length !== 3) {
      return new NextResponse('Invalid image data', { status: 500 })
    }

    const buffer = Buffer.from(matches[2], 'base64')
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': matches[1],
        'Content-Length': buffer.length.toString(),
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    console.error('Failed to serve checkpoint photo:', error)
    return new NextResponse('Internal Server Error', { status: 500 })
  }
}
