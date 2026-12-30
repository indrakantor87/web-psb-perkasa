import { prisma } from '@/lib/prisma'
import { mkdir, readFile, rm, unlink, writeFile } from 'fs/promises'
import path from 'path'
import { randomUUID } from 'crypto'

type PhotoRow = { id: number; ticketId: number; mimeType: string; sizeBytes: number; filePath: string }
type PhotoInput = { mimeType: string; buffer: Buffer }

let ensuredPhotoPromise: Promise<void> | null = null

function uploadDir() {
  const raw = String(process.env.PSB_TICKET_UPLOAD_DIR ?? '').trim()
  if (raw) return path.resolve(raw)
  return path.resolve(process.cwd(), 'storage', 'psb-ticket-photos')
}

function extFromMime(mime: string) {
  const m = String(mime || '').trim().toLowerCase()
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg'
  if (m === 'image/png') return 'png'
  if (m === 'image/webp') return 'webp'
  return 'bin'
}

function safeRelative(p: string) {
  const normalized = path.posix.normalize(String(p || '').replace(/\\/g, '/'))
  if (!normalized || normalized.startsWith('/') || normalized.startsWith('..') || normalized.includes('/../')) return null
  return normalized
}

/** Dekode data URL (mis. `data:image/jpeg;base64,...`) menjadi mime + buffer biner. */
export function parseDataUrl(dataUrl: string): PhotoInput | null {
  const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(String(dataUrl ?? '').trim())
  if (!m) return null
  const mimeType = String(m[1] || 'application/octet-stream').trim().toLowerCase()
  const isBase64 = Boolean(m[2])
  const payload = m[3] || ''
  try {
    const buffer = isBase64
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf8')
    if (buffer.length === 0) return null
    return { mimeType, buffer }
  } catch {
    return null
  }
}

async function ensurePhotoTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PsbTicketPhoto" (
      "id" SERIAL NOT NULL,
      "ticketId" INT NOT NULL,
      "mimeType" TEXT NOT NULL,
      "sizeBytes" INT NOT NULL,
      "filePath" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "PsbTicketPhoto_pkey" PRIMARY KEY ("id")
    );
  `)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PsbTicketPhoto_ticketId_idx" ON "PsbTicketPhoto"("ticketId");`)
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "PsbTicketPhoto_filePath_key" ON "PsbTicketPhoto"("filePath");`)
}

export async function ensurePhotoTableOnce() {
  if (!ensuredPhotoPromise) {
    ensuredPhotoPromise = ensurePhotoTable().catch((e) => {
      ensuredPhotoPromise = null
      throw e
    })
  }
  await ensuredPhotoPromise
}

export async function saveTicketPhotos(ticketId: number, photos: PhotoInput[]) {
  await ensurePhotoTableOnce().catch(() => {})
  const baseDir = uploadDir()
  const ticketDir = path.join(baseDir, String(ticketId))
  await mkdir(ticketDir, { recursive: true })

  const ids = await Promise.all(photos.map(async (p) => {
    const mimeType = String(p.mimeType || 'application/octet-stream')
    const ext = extFromMime(mimeType)
    const name = `${Date.now()}-${randomUUID()}.${ext}`
    const rel = safeRelative(`${ticketId}/${name}`)
    if (!rel) throw new Error('Invalid photo path')
    const full = path.join(baseDir, rel)
    await mkdir(path.dirname(full), { recursive: true })
    await writeFile(full, p.buffer)

    const rows = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO "PsbTicketPhoto" ("ticketId","mimeType","sizeBytes","filePath")
       VALUES ($1,$2,$3,$4)
       RETURNING "id";`,
      ticketId,
      mimeType,
      p.buffer.length,
      rel
    )
    return rows[0]?.id ?? null
  }))

  return ids.filter((id): id is number => Number.isFinite(id))
}

/** Simpan foto dari data URL (dipakai saat close tiket PSB dari client). */
export async function saveTicketPhotosFromDataUrls(ticketId: number, dataUrls: string[]) {
  const photos = dataUrls
    .map((u) => parseDataUrl(u))
    .filter((p): p is PhotoInput => p !== null)
  if (photos.length === 0) return []
  return saveTicketPhotos(ticketId, photos)
}

export async function listTicketPhotoIds(ticketId: number) {
  await ensurePhotoTableOnce().catch(() => {})
  const rows = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
    `SELECT "id" FROM "PsbTicketPhoto" WHERE "ticketId" = $1 ORDER BY "id" ASC;`,
    ticketId
  )
  return rows.map((r) => r.id)
}

export async function getPhotoRow(photoId: number) {
  await ensurePhotoTableOnce().catch(() => {})
  const rows = await prisma.$queryRawUnsafe<PhotoRow[]>(
    `SELECT "id","ticketId","mimeType","sizeBytes","filePath" FROM "PsbTicketPhoto" WHERE "id" = $1 LIMIT 1;`,
    photoId
  )
  return rows[0] ?? null
}

export async function readPhotoFile(relPath: string) {
  const baseDir = uploadDir()
  const rel = safeRelative(relPath)
  if (!rel) return null
  const full = path.join(baseDir, rel)
  try {
    return await readFile(full)
  } catch {
    return null
  }
}

export async function deletePhotosForTicket(ticketId: number) {
  await ensurePhotoTableOnce().catch(() => {})
  const rows = await prisma.$queryRawUnsafe<Array<{ id: number; filePath: string }>>(
    `SELECT "id","filePath" FROM "PsbTicketPhoto" WHERE "ticketId" = $1;`,
    ticketId
  )

  const baseDir = uploadDir()
  for (const r of rows) {
    const rel = safeRelative(r.filePath)
    if (!rel) continue
    const full = path.join(baseDir, rel)
    await unlink(full).catch(() => {})
  }
  await prisma.$executeRawUnsafe(`DELETE FROM "PsbTicketPhoto" WHERE "ticketId" = $1;`, ticketId)
  await rm(path.join(baseDir, String(ticketId)), { recursive: true, force: true }).catch(() => {})
}

/**
 * Migrasi data lama: pindahkan foto base64 di `Ticket.installPhotos` ke file store
 * lalu isi `Ticket.installPhotoIds`. Dijalankan sekali (idempoten) saat inisialisasi DB.
 */
export async function migrateLegacyInstallPhotos(maxBatches = 20): Promise<number> {
  await ensurePhotoTableOnce().catch(() => {})
  let migrated = 0

  for (let batch = 0; batch < maxBatches; batch += 1) {
    let rows: Array<{ id: number; installPhotos: string[] | null }> = []
    try {
      rows = await prisma.$queryRawUnsafe<Array<{ id: number; installPhotos: string[] | null }>>(
        `SELECT "id","installPhotos" FROM "Ticket"
         WHERE COALESCE(array_length("installPhotos", 1), 0) > 0
           AND COALESCE(array_length("installPhotoIds", 1), 0) = 0
         ORDER BY "id" ASC
         LIMIT 20;`
      )
    } catch {
      break
    }
    if (rows.length === 0) break

    let progressed = false
    for (const row of rows) {
      const urls = Array.isArray(row.installPhotos) ? row.installPhotos : []
      const photos = urls
        .map((u) => parseDataUrl(u))
        .filter((p): p is PhotoInput => p !== null)
      if (photos.length === 0) {
        // Tidak ada data yang bisa didekode; kosongkan agar tidak diproses berulang.
        await prisma.ticket
          .update({ where: { id: row.id }, data: { installPhotos: [] } })
          .catch(() => {})
        progressed = true
        continue
      }
      const ids = await saveTicketPhotos(row.id, photos).catch(() => [] as number[])
      if (ids.length === 0) continue
      await prisma.ticket
        .update({ where: { id: row.id }, data: { installPhotoIds: ids, installPhotos: [] } })
        .catch(() => {})
      migrated += 1
      progressed = true
    }

    if (!progressed) break
  }

  return migrated
}
