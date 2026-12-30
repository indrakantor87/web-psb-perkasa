import { getSession } from '@/lib/auth'
import { canAccessPsbTicketPhotos, normalizeRole } from '@/lib/access'
import { getPhotoRow, readPhotoFile } from '@/lib/psb-ticket-photo-store'

export const runtime = 'nodejs'

function toInt(v: string) {
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : null
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ photoId: string }> }
) {
  const session = await getSession()
  if (!session) return new Response('Unauthorized', { status: 401 })
  if (!canAccessPsbTicketPhotos(normalizeRole(session.user.role))) {
    return new Response('Forbidden', { status: 403 })
  }

  const { photoId } = await params
  const id = toInt(photoId)
  if (!id) return new Response('Invalid id', { status: 400 })

  const row = await getPhotoRow(id)
  if (!row) return new Response('Not found', { status: 404 })

  const buf = await readPhotoFile(row.filePath)
  if (!buf) return new Response('Not found', { status: 404 })

  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': row.mimeType || 'application/octet-stream',
      'Cache-Control': 'private, no-store',
    },
  })
}
