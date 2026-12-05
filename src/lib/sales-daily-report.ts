export const SALES_DAILY_REPORT_NUMBER_FIELDS = [
  'flyer',
  'prospekDatabase',
  'rtTercover',
  'pengawalanOnsite',
  'pengawalanOnchat',
  'pengawalanTidak',
] as const

export const SALES_DAILY_REPORT_TEXT_FIELDS = [
  'areaProduktif',
  'kendala',
  'eventName',
  'komunitas',
  'perijinanDesa',
  'perijinanStatus',
] as const

export type SalesDailyReportInput = {
  date: string
  flyer: number
  prospekDatabase: number
  areaProduktif: string
  kendala: string
  eventName: string
  komunitas: string
  perijinanDesa: string
  perijinanStatus: string
  rtTercover: number
  pengawalanOnsite: number
  pengawalanOnchat: number
  pengawalanTidak: number
}

export type SalesDailyReportImportField = keyof SalesDailyReportInput

export function mapSalesDailyReportImportHeader(header: unknown): SalesDailyReportImportField | null {
  const label = String(header ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')

  if (!label) return null
  if (/\b(TANGGAL|TGL|DATE)\b/.test(label)) return 'date'
  if (label === 'HARI' || label === 'DAY' || label === 'MINGGU') return null
  if (label.includes('FLYER')) return 'flyer'
  if ((label.includes('PROSPEK') || label.includes('PROSPECT')) && label.includes('DATABASE')) return 'prospekDatabase'
  if (label.includes('AREA') && label.includes('PRODUKTIF')) return 'areaProduktif'
  if (label.includes('KENDALA')) return 'kendala'
  if (label.includes('EVENT') && label.includes('KOMUNITAS')) return 'eventName'
  if (label.includes('EVENT') && label.includes('DESA')) return 'komunitas'
  if (label.includes('PERIJINAN') && label.includes('DESA')) return 'perijinanDesa'
  if (label.includes('RT') && (label.includes('TERCOVER') || label.includes('TERCAKUP'))) return 'rtTercover'
  if (label.includes('ONSITE')) return 'pengawalanOnsite'
  if (label.includes('ONCHAT') || label.includes('ON CHAT')) return 'pengawalanOnchat'
  if (label.includes('TIDAK') && (label.includes('PENGAWALAN') || label === 'TIDAK')) return 'pengawalanTidak'
  if (label.includes('STATUS')) return 'perijinanStatus'
  if (label.includes('KOMUNITAS')) return 'komunitas'
  if (label.includes('EVENT')) return 'eventName'
  if (label.includes('DESA')) return 'perijinanDesa'
  return null
}

export function parseSalesDailyReportDate(value: unknown): string | null {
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
  const namedMonthMatch = text.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/)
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
  } else if (namedMonthMatch) {
    const monthNames: Record<string, number> = {
      januari: 1,
      februari: 2,
      maret: 3,
      april: 4,
      mei: 5,
      juni: 6,
      juli: 7,
      agustus: 8,
      september: 9,
      oktober: 10,
      november: 11,
      desember: 12,
    }
    day = Number(namedMonthMatch[1])
    month = monthNames[namedMonthMatch[2].toLowerCase()] ?? 0
    year = Number(namedMonthMatch[3])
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

export function parseSalesDailyReportInput(input: unknown): SalesDailyReportInput | null {
  if (!input || typeof input !== 'object') return null

  const value = input as Record<string, unknown>
  const date = String(value.date ?? '')
  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return null
  }

  const numbers: Partial<Record<(typeof SALES_DAILY_REPORT_NUMBER_FIELDS)[number], number>> = {}
  for (const key of SALES_DAILY_REPORT_NUMBER_FIELDS) {
    const raw = value[key] === '' || value[key] === null || value[key] === undefined ? 0 : Number(value[key])
    if (!Number.isFinite(raw) || raw < 0 || raw > 1_000_000) return null
    numbers[key] = Math.floor(raw)
  }

  const textFields: Partial<Record<(typeof SALES_DAILY_REPORT_TEXT_FIELDS)[number], string>> = {}
  for (const key of SALES_DAILY_REPORT_TEXT_FIELDS) {
    const raw = String(value[key] ?? '')
    if (raw.length > 500) return null
    textFields[key] = raw
  }

  return {
    date,
    ...numbers as Pick<SalesDailyReportInput, (typeof SALES_DAILY_REPORT_NUMBER_FIELDS)[number]>,
    ...textFields as Pick<SalesDailyReportInput, (typeof SALES_DAILY_REPORT_TEXT_FIELDS)[number]>,
  }
}

export function normalizeSalesDailyReportRow<T extends Record<string, unknown>>(row: T) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      SALES_DAILY_REPORT_NUMBER_FIELDS.includes(key as (typeof SALES_DAILY_REPORT_NUMBER_FIELDS)[number])
        ? Number(value ?? 0)
        : value,
    ])
  )
}
