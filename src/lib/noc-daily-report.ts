export const NOC_DAILY_REPORT_NUMBER_FIELDS = [
  'statusMetroPercent',
  'activationPsb',
  'activationLainnya',
  'troubleshootOpen',
  'troubleshootClose',
  'troubleshootPending',
  'troubleshootOverdue',
  'troubleshootBerulang',
  'troubleshootJalurPutus',
  'preventiveOpen',
  'preventiveClose',
  'preventivePending',
  'preventiveOverdue',
  'checkingJumlah',
  'checkingRusak',
  'hapusUser',
] as const

export const NOC_DAILY_REPORT_COUNT_FIELDS = [
  'activationPsb',
  'activationLainnya',
  'troubleshootOpen',
  'troubleshootClose',
  'troubleshootPending',
  'troubleshootOverdue',
  'troubleshootBerulang',
  'troubleshootJalurPutus',
  'preventiveOpen',
  'preventiveClose',
  'preventivePending',
  'preventiveOverdue',
  'checkingJumlah',
  'checkingRusak',
  'hapusUser',
] as const

export type NocDailyReportInput = {
  date: string
  statusMetroPercent: number
  activationPsb: number
  activationLainnya: number
  troubleshootOpen: number
  troubleshootClose: number
  troubleshootPending: number
  troubleshootOverdue: number
  troubleshootBerulang: number
  troubleshootJalurPutus: number
  preventiveOpen: number
  preventiveClose: number
  preventivePending: number
  preventiveOverdue: number
  checkingJumlah: number
  checkingRusak: number
  hapusUser: number
  keterangan: string
}

export function parseNocDailyReportInput(input: unknown): NocDailyReportInput | null {
  if (!input || typeof input !== 'object') return null

  const value = input as Record<string, unknown>
  const date = String(value.date ?? '')
  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    return null
  }

  const statusMetroPercent =
    value.statusMetroPercent === '' || value.statusMetroPercent === null || value.statusMetroPercent === undefined
      ? 0
      : Number(value.statusMetroPercent)
  if (!Number.isFinite(statusMetroPercent) || statusMetroPercent < 0 || statusMetroPercent > 100) return null

  const counts: Partial<Record<(typeof NOC_DAILY_REPORT_COUNT_FIELDS)[number], number>> = {}
  for (const key of NOC_DAILY_REPORT_COUNT_FIELDS) {
    const raw = value[key] === '' || value[key] === null || value[key] === undefined ? 0 : Number(value[key])
    if (!Number.isInteger(raw) || raw < 0 || raw > 1_000_000) return null
    counts[key] = raw
  }

  const keterangan = String(value.keterangan ?? '')
  if (keterangan.length > 2000) return null

  return {
    date,
    statusMetroPercent,
    ...counts as Pick<NocDailyReportInput, (typeof NOC_DAILY_REPORT_COUNT_FIELDS)[number]>,
    keterangan,
  }
}

export function normalizeNocDailyReportRow<T extends Record<string, unknown>>(row: T) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      NOC_DAILY_REPORT_NUMBER_FIELDS.includes(key as (typeof NOC_DAILY_REPORT_NUMBER_FIELDS)[number])
        ? Number(value ?? 0)
        : value,
    ])
  )
}

export type NocDailyReportImportField = keyof NocDailyReportInput

export function mapNocDailyReportImportHeader(header: unknown): NocDailyReportImportField | null {
  const label = String(header ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9%]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')

  if (!label) return null
  if (/\b(TANGGAL|TGL|DATE)\b/.test(label)) return 'date'
  if (label === 'DAY' || label === 'HARI' || label === 'MINGGU') return null
  if (label.includes('KETERANGAN') || label === 'CATATAN' || label === 'NOTES' || label === 'NOTE') return 'keterangan'
  if (label.includes('METRO')) return 'statusMetroPercent'
  if (label.includes('AKTIVASI') && label.includes('PSB')) return 'activationPsb'
  if (label.includes('AKTIVASI') && label.includes('LAINNYA')) return 'activationLainnya'
  if (label.includes('JALUR') && label.includes('PUTUS')) return 'troubleshootJalurPutus'
  if (label.includes('TROUBLESHOOT') || label.includes('TROUBLE SHOOT')) {
    if (label.includes('OPEN')) return 'troubleshootOpen'
    if (label.includes('CLOSE') || label.includes('CLOSED')) return 'troubleshootClose'
    if (label.includes('PENDING')) return 'troubleshootPending'
    if (label.includes('OVERDUE')) return 'troubleshootOverdue'
    if (label.includes('BERULANG')) return 'troubleshootBerulang'
    return null
  }
  if (label.includes('PREVENTIVE') || label.includes('PREVENTIF')) {
    if (label.includes('OPEN')) return 'preventiveOpen'
    if (label.includes('CLOSE') || label.includes('CLOSED')) return 'preventiveClose'
    if (label.includes('PENDING')) return 'preventivePending'
    if (label.includes('OVERDUE')) return 'preventiveOverdue'
    return null
  }
  if (label.includes('PENGECEKAN') || label.includes('CHECK')) {
    if (label.includes('JUMLAH')) return 'checkingJumlah'
    if (label.includes('RUSAK')) return 'checkingRusak'
    return null
  }
  if (label.includes('HAPUS')) return 'hapusUser'
  return null
}

export function parseNocDailyReportImportDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
  }

  if (typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 2958465) {
    const date = new Date(Math.round((value - 25569) * 86400 * 1000))
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10)
  }

  const text = String(value ?? '').trim()
  if (!text) return null

  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const localMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  let year: number
  let month: number
  let day: number

  if (isoMatch) {
    year = Number(isoMatch[1])
    month = Number(isoMatch[2])
    day = Number(isoMatch[3])
  } else if (localMatch) {
    day = Number(localMatch[1])
    month = Number(localMatch[2])
    year = Number(localMatch[3])
    if (year < 100) year += 2000
  } else {
    return null
  }

  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }

  return date.toISOString().slice(0, 10)
}
