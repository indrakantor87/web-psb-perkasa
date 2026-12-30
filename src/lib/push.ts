import crypto from 'node:crypto'
import { prisma } from '@/lib/prisma'

export type PushPayload = {
  title: string
  body: string
  data?: Record<string, unknown>
}

/** ID kanal notifikasi Android. Harus sama dengan yang dibuat di DashboardLayoutClient. */
export const PUSH_CHANNEL_ID = 'trouble_tickets'

type FcmAccess = { token: string; exp: number }
let cachedFcmAccess: FcmAccess | null = null

function readFcmServiceAccountEnv() {
  const projectId = String(process.env.FCM_PROJECT_ID ?? '').trim()
  const clientEmail = String(process.env.FCM_CLIENT_EMAIL ?? '').trim()
  let privateKeyRaw = String(process.env.FCM_PRIVATE_KEY ?? '').trim()
  if (privateKeyRaw.startsWith('"') && privateKeyRaw.endsWith('"')) privateKeyRaw = privateKeyRaw.slice(1, -1)
  let privateKey = privateKeyRaw.includes('\\n') ? privateKeyRaw.replace(/\\n/g, '\n') : privateKeyRaw
  privateKey = privateKey.replace(/\r\n/g, '\n')
  if (!projectId || !clientEmail || !privateKey) return null
  try {
    crypto.createPrivateKey({ key: privateKey, format: 'pem', type: 'pkcs8' })
  } catch {
    return null
  }
  return { projectId, clientEmail, privateKey }
}

function base64Url(input: string) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function signJwtRs256(payload: Record<string, unknown>, privateKey: string) {
  const header = { alg: 'RS256', typ: 'JWT' }
  const encHeader = base64Url(JSON.stringify(header))
  const encPayload = base64Url(JSON.stringify(payload))
  const data = `${encHeader}.${encPayload}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(data)
  signer.end()
  const signature = signer.sign(privateKey)
  const encSignature = signature.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${data}.${encSignature}`
}

async function getFcmAccessToken() {
  const sa = readFcmServiceAccountEnv()
  if (!sa) return null
  const now = Math.floor(Date.now() / 1000)
  if (cachedFcmAccess && cachedFcmAccess.exp - 60 > now) return cachedFcmAccess.token

  const assertion = signJwtRs256(
    {
      iss: sa.clientEmail,
      sub: sa.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    },
    sa.privateKey
  )

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  }).catch(() => null)
  const json = (await res?.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null
  const token = String(json?.access_token ?? '').trim()
  const expiresIn = Math.trunc(Number(json?.expires_in ?? 3600))
  if (!res?.ok || !token) return null
  cachedFcmAccess = { token, exp: now + Math.max(60, expiresIn) }
  return token
}

export function isPushConfigured() {
  return readFcmServiceAccountEnv() !== null
}

async function sendFcmV1(tokens: string[], payload: PushPayload) {
  const sa = readFcmServiceAccountEnv()
  if (!sa) return
  const cleaned = Array.from(new Set(tokens.map((t) => String(t ?? '').trim()).filter(Boolean))).slice(0, 500)
  if (cleaned.length === 0) return
  const accessToken = await getFcmAccessToken()
  if (!accessToken) return

  for (const token of cleaned) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: payload.title, body: payload.body },
          data: Object.fromEntries(Object.entries(payload.data ?? {}).map(([k, v]) => [k, String(v ?? '')])),
          android: {
            priority: 'HIGH',
            notification: {
              channel_id: PUSH_CHANNEL_ID,
              default_sound: true,
              default_vibrate_timings: true,
            },
          },
        },
      }),
    }).catch(() => null)

    if (!res) continue
    if (res.ok) continue

    const text = await res.text().catch(() => '')
    const lower = String(text ?? '').toLowerCase()
    if (lower.includes('unregistered') || lower.includes('registration-token-not-registered')) {
      await prisma.$executeRawUnsafe(`DELETE FROM "DevicePushToken" WHERE "token" = $1;`, token).catch(() => {})
    }
  }
}

export async function listPushTokensForRoles(roles: string[]) {
  if (!Array.isArray(roles) || roles.length === 0) return []
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ token: string }>>(
      `SELECT "token"
       FROM "DevicePushToken"
       WHERE "token" IS NOT NULL
         AND COALESCE("userRole",'') <> ''
         AND "userRole" = ANY($1::text[])
       ORDER BY "lastSeenAt" DESC
       LIMIT 5000;`,
      roles
    )
    return rows.map((r) => String(r.token ?? '').trim()).filter(Boolean)
  } catch {
    return []
  }
}

export async function listAllPushTokens() {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ token: string }>>(
      `SELECT "token"
       FROM "DevicePushToken"
       WHERE "token" IS NOT NULL
       ORDER BY "lastSeenAt" DESC
       LIMIT 5000;`
    )
    return rows.map((r) => String(r.token ?? '').trim()).filter(Boolean)
  } catch {
    return []
  }
}

/** Token perangkat milik user tertentu (notifikasi tepat sasaran per-user). */
export async function listPushTokensForUsers(userIds: number[]) {
  if (!Array.isArray(userIds) || userIds.length === 0) return []
  const ids = Array.from(
    new Set(
      userIds
        .map((v) => Math.trunc(Number(v)))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  )
  if (ids.length === 0) return []
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ token: string }>>(
      `SELECT "token"
       FROM "DevicePushToken"
       WHERE "token" IS NOT NULL
         AND "userId" = ANY($1::int[])
       ORDER BY "lastSeenAt" DESC
       LIMIT 5000;`,
      ids
    )
    return rows.map((r) => String(r.token ?? '').trim()).filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Token lama yang belum menyimpan `userId` (aplikasi versi sebelum pembaruan).
 * Dipakai sebagai fallback per-role agar notifikasi tidak hilang.
 */
export async function listLegacyPushTokensForRoles(roles: string[]) {
  if (!Array.isArray(roles) || roles.length === 0) return []
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ token: string }>>(
      `SELECT "token"
       FROM "DevicePushToken"
       WHERE "token" IS NOT NULL
         AND "userId" IS NULL
         AND COALESCE("userRole",'') <> ''
         AND "userRole" = ANY($1::text[])
       ORDER BY "lastSeenAt" DESC
       LIMIT 5000;`,
      roles
    )
    return rows.map((r) => String(r.token ?? '').trim()).filter(Boolean)
  } catch {
    return []
  }
}

/** Kirim notifikasi ke seluruh perangkat yang terdaftar. */
export async function sendPushToAllDevices(payload: PushPayload) {
  const tokens = await listAllPushTokens()
  await sendFcmV1(tokens, payload)
}

/** Kirim notifikasi ke perangkat dengan role tertentu saja. */
export async function sendPushToRoles(roles: string[], payload: PushPayload) {
  const tokens = await listPushTokensForRoles(roles)
  await sendFcmV1(tokens, payload)
}

/**
 * Kirim notifikasi ke perangkat milik user tertentu saja.
 * `fallbackRoles` (opsional) mengirim juga ke token lama (`userId IS NULL`) ber-role
 * tersebut agar perangkat yang belum diperbarui tetap menerima notifikasi.
 */
export async function sendPushToUsers(
  userIds: number[],
  payload: PushPayload,
  fallbackRoles?: string[]
) {
  const tokens = await listPushTokensForUsers(userIds)
  const legacy = fallbackRoles?.length ? await listLegacyPushTokensForRoles(fallbackRoles) : []
  const merged = Array.from(new Set([...tokens, ...legacy]))
  await sendFcmV1(merged, payload)
}
