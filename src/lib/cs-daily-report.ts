export const CS_DAILY_REPORT_NUMBER_FIELDS = [
  'totalChat',
  'totalCalls',
  'paymentLink',
  'productInquiry',
  'passwordChange',
  'issue',
  'dataChange',
  'dismantleOpen',
  'dismantleClose',
  'psbOpen',
  'psbClose',
  'telegramPsbPercent',
  'operationalFormPercent',
] as const

export type CsDailyReportInput = {
  date: string
  totalChat: number
  totalCalls: number
  paymentLink: number
  productInquiry: number
  passwordChange: number
  issue: number
  dataChange: number
  dismantleOpen: number
  dismantleClose: number
  psbOpen: number
  psbClose: number
  telegramPsbPercent: number
  operationalFormPercent: number
  notes: string
}

export type CsDailyReportImportField = keyof Omit<CsDailyReportInput, 'notes'> | 'notes'

export function mapCsDailyReportImportHeader(header: unknown): CsDailyReportImportField | null {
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
  if (label.includes('KETERANGAN') || label === 'CATATAN' || label === 'NOTES' || label === 'NOTE') return 'notes'
  if (label.includes('TELEGRAM') && label.includes('PSB')) return 'telegramPsbPercent'
  if (label.includes('FORM') && (label.includes('OPERASIONAL') || label.includes('OPERATION'))) return 'operationalFormPercent'
  if (label.includes('DISMANTLE') && label.includes('OPEN')) return 'dismantleOpen'
  if (label.includes('DISMANTLE') && (label.includes('CLOSE') || label.includes('CLOSED'))) return 'dismantleClose'
  if (label.includes('PSB') && label.includes('OPEN')) return 'psbOpen'
  if (label.includes('PSB') && (label.includes('CLOSE') || label.includes('CLOSED'))) return 'psbClose'
  if (label.includes('PANGGILAN') || label.includes('PANGGIL') || label.includes('CALL') || label.includes('TELEPON')) return 'totalCalls'
  if (label.includes('CHAT')) return 'totalChat'
  if (label.includes('PEMBAYARAN') || label.includes('PAYMENT')) return 'paymentLink'
  if (label.includes('PRODUCT') || label.includes('PRODUK') || label.includes('PEMASANGAN')) return 'productInquiry'
  if (label.includes('PASSWORD')) return 'passwordChange'
  if (label.includes('KENDALA') || label.includes('GANGGUAN')) return 'issue'
  if (label.includes('RUBAH DATA') || label.includes('PERUBAHAN DATA')) return 'dataChange'
  return null
}

export function parseCsDailyReportImportDate(value: unknown): string | null {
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

export function parseCsDailyReportInput(input: unknown): CsDailyReportInput | null {
  if (!input || typeof input !== 'object') return null

  const value = input as Record<string, unknown>
  const date = String(value.date ?? '')
  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return null
  }

  const numbers: Partial<Record<(typeof CS_DAILY_REPORT_NUMBER_FIELDS)[number], number>> = {}
  for (const key of CS_DAILY_REPORT_NUMBER_FIELDS) {
    const raw = value[key] === '' || value[key] === null || value[key] === undefined ? 0 : Number(value[key])
    const max = key.endsWith('Percent') ? 100 : 1_000_000
    if (!Number.isInteger(raw) && !key.endsWith('Percent')) return null
    if (!Number.isFinite(raw) || raw < 0 || raw > max) return null
    numbers[key] = raw
  }

  const notes = String(value.notes ?? '')
  if (notes.length > 2000) return null

  return {
    date,
    ...numbers as Pick<CsDailyReportInput, (typeof CS_DAILY_REPORT_NUMBER_FIELDS)[number]>,
    notes,
  }
}

export function normalizeCsDailyReportRow<T extends Record<string, unknown>>(row: T) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      CS_DAILY_REPORT_NUMBER_FIELDS.includes(key as (typeof CS_DAILY_REPORT_NUMBER_FIELDS)[number])
        ? Number(value ?? 0)
        : value,
    ])
  )
}
