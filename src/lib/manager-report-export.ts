import { formatReportDate, getReportWeekday, toReportDateKey } from '@/lib/report-date'
import type { CellObject, WorkSheet } from 'xlsx-js-style'

/**
 * Export Excel gabungan untuk menu Laporan Manager Pemasaran & Pelayanan.
 * Menghasilkan satu file berisi 5 sheet (Dashboard, Penjualan, CS, NOC, Digital)
 * dengan struktur, data, dan tampilan (border, warna header, baris TOTAL) yang
 * mengikuti workbook referensi.
 */

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

type Cell = string | number
type MergeRange = { s: { r: number; c: number }; e: { r: number; c: number } }
type ExcelJSModule = typeof import('exceljs')

type SalesRow = {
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

type CsRow = {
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

type NocRow = {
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

type DigitalRow = {
  date: string
  ratingGoogleMaps: number | null
  followersInstagram: number | null
  posterProduksi: number | null
  posterPosting: number | null
  videoProduksi: number | null
  videoPosting: number | null
  highPerformingIg: number | null
  highPerformingTiktok: number | null
  messageIg: number | null
  messageGoogleReview: number | null
  kendalaTeknis: string | null
  kendalaNonTeknis: string | null
  keterangan: string | null
}

// ------------------------------------------------------------- style helpers
const BORDER_RGB = '9DC3E6'
const HEADER_RGB = '2E75B6'
const TOTAL_RGB = 'FFD966'
const TITLE_RGB = '1F3864'
const KPI_FILL_RGB = 'DDEBF7'

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: BORDER_RGB } },
  bottom: { style: 'thin', color: { rgb: BORDER_RGB } },
  left: { style: 'thin', color: { rgb: BORDER_RGB } },
  right: { style: 'thin', color: { rgb: BORDER_RGB } },
}

const TITLE_STYLE = {
  font: { bold: true, sz: 14, color: { rgb: TITLE_RGB } },
  alignment: { vertical: 'center' },
}
const SUBTITLE_STYLE = {
  font: { bold: true, sz: 11, color: { rgb: TITLE_RGB } },
  alignment: { vertical: 'center' },
}
const SECTION_STYLE = {
  font: { bold: true, sz: 12, color: { rgb: TITLE_RGB } },
  alignment: { vertical: 'center' },
}
const HEADER_STYLE = {
  font: { bold: true, sz: 11, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: HEADER_RGB }, bgColor: { rgb: HEADER_RGB } },
  border: THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
}
const CELL_LEFT_STYLE = {
  border: THIN_BORDER,
  alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
}
const CELL_CENTER_STYLE = {
  border: THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center' },
}
const TOTAL_LABEL_STYLE = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: TOTAL_RGB }, bgColor: { rgb: TOTAL_RGB } },
  border: THIN_BORDER,
  alignment: { horizontal: 'left', vertical: 'center' },
}
const TOTAL_CELL_STYLE = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: TOTAL_RGB }, bgColor: { rgb: TOTAL_RGB } },
  border: THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center' },
}
const KPI_LABEL_STYLE = {
  font: { bold: true, sz: 10, color: { rgb: TITLE_RGB } },
  fill: { patternType: 'solid', fgColor: { rgb: KPI_FILL_RGB }, bgColor: { rgb: KPI_FILL_RGB } },
  border: THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
}
const KPI_VALUE_STYLE = {
  font: { bold: true, sz: 14, color: { rgb: TITLE_RGB } },
  border: THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
}
const KPI_STATUS_STYLE = {
  font: { italic: true, sz: 9, color: { rgb: '404040' } },
  border: THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
}

// ------------------------------------------------------------ generic helpers
function merge(r1: number, c1: number, r2: number, c2: number): MergeRange {
  return { s: { r: r1, c: c1 }, e: { r: r2, c: c2 } }
}

function colName(index: number): string {
  let n = index
  let name = ''
  do {
    name = String.fromCharCode(65 + (n % 26)) + name
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return name
}

function cellRef(r: number, c: number): string {
  return `${colName(c)}${r + 1}`
}

function paint(sheet: WorkSheet, r: number, c: number, style: unknown, numFmt?: string): void {
  const ref = cellRef(r, c)
  const cells = sheet as Record<string, CellObject | undefined>
  const cell: CellObject = cells[ref] ?? { t: 's', v: '' }
  // xlsx-js-style menyimpan gaya secara bersama (shared/dedupe). Bila objek gaya
  // yang sama diberi numFmt (lewat `cell.z`), format tersebut bocor ke seluruh sel
  // yang memakai objek gaya itu. Karena itu numFmt ditulis pada salinan gaya baru.
  cell.s = numFmt ? { ...(style as Record<string, unknown>), numFmt } : style
  cells[ref] = cell
}

function coveredCellSet(merges: MergeRange[]): Set<string> {
  const covered = new Set<string>()
  for (const range of merges) {
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        if (r === range.s.r && c === range.s.c) continue
        covered.add(`${r},${c}`)
      }
    }
  }
  return covered
}

function pad(row: Cell[], len: number): Cell[] {
  const next = row.slice()
  while (next.length < len) next.push('')
  return next
}

function text(value: unknown): string {
  if (value === null || value === undefined) return '-'
  const value2 = String(value).trim()
  return value2 ? value2 : '-'
}

function sumBy<T extends Record<string, unknown>>(rows: T[], key: keyof T): number {
  return rows.reduce((acc, row) => acc + Number(row[key] || 0), 0)
}

function avgBy<T extends Record<string, unknown>>(rows: T[], key: keyof T): number {
  let sum = 0
  let count = 0
  for (const row of rows) {
    const value = row[key]
    if (value === null || value === undefined || value === '') continue
    const num = Number(value)
    if (!Number.isFinite(num)) continue
    sum += num
    count += 1
  }
  return count ? sum / count : 0
}

// --------------------------------------------------------------- status logic
// Tingkat status dipakai pada kolom "Status System" dan kartu KPI dashboard:
//   >= 100% target -> Aman (hijau)
//   >=  80% target -> Warning (kuning)
//   >=  60% target -> Evaluasi (oranye)
//   <   60% target -> Kritis (merah)
type MetricStatus = 'Aman' | 'Warning' | 'Evaluasi' | 'Kritis' | 'Belum ada data'

const RATIO_TIERS = { aman: 1, warning: 0.8, evaluasi: 0.6 }
// Ambang khusus Rating Google Maps: dinilai langsung pada skala 0–5, bukan rasio.
const RATING_TIERS = { aman: 4.5, warning: 4.0, evaluasi: 3.5 }

const STATUS_FILL: Record<MetricStatus, string> = {
  Aman: 'C6EFCE',
  Warning: 'FFEB9C',
  Evaluasi: 'FCE4D6',
  Kritis: 'FFC7CE',
  'Belum ada data': 'F2F2F2',
}
const STATUS_FONT: Record<MetricStatus, string> = {
  Aman: '006100',
  Warning: '9C6500',
  Evaluasi: '9C5700',
  Kritis: '9C0006',
  'Belum ada data': '808080',
}

function tierOf(value: number, tiers = RATIO_TIERS): MetricStatus {
  if (value >= tiers.aman) return 'Aman'
  if (value >= tiers.warning) return 'Warning'
  if (value >= tiers.evaluasi) return 'Evaluasi'
  return 'Kritis'
}

/**
 * Status dari rasio realisasi/target.
 * - Tanpa data sama sekali -> "Belum ada data" (bukan "Evaluasi").
 * - Target 0 pada metrik penyelesaian (mis. close/open) -> tidak ada pekerjaan,
 *   sehingga dianggap "Aman" alih-alih gagal memenuhi target.
 */
function statusFromRatio(actual: number, target: number, hasData: boolean, zeroTargetIsSafe = false): MetricStatus {
  if (!hasData) return 'Belum ada data'
  if (!target) return zeroTargetIsSafe ? 'Aman' : 'Belum ada data'
  return tierOf(actual / target)
}

function statusFromAbsolute(
  actual: number,
  hasData: boolean,
  tiers: { aman: number; warning: number; evaluasi: number },
): MetricStatus {
  if (!hasData) return 'Belum ada data'
  return tierOf(actual, tiers)
}

function statusStyle(status: MetricStatus, base: unknown): Record<string, unknown> {
  const baseStyle = base as { font?: Record<string, unknown> } & Record<string, unknown>
  const fill = STATUS_FILL[status]
  const color = STATUS_FONT[status]
  return {
    ...baseStyle,
    font: { ...(baseStyle.font ?? {}), bold: true, color: { rgb: color } },
    fill: { patternType: 'solid', fgColor: { rgb: fill }, bgColor: { rgb: fill } },
  }
}

function ratio(actual: number, target: number): number {
  if (!target) return 0
  return Math.round((actual / target) * 10000) / 10000
}

function byDate<T extends { date: string }>(rows: T[]): Map<string, T> {
  const map = new Map<string, T>()
  for (const row of rows) map.set(toReportDateKey(row.date), row)
  return map
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => null)) as { error?: unknown } | T | null
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error?: unknown }).error ?? 'Gagal memuat data laporan.')
        : 'Gagal memuat data laporan.'
    throw new Error(message)
  }
  return data as T
}

type DataSheetConfig = {
  widths: number[]
  textCols: number[]
  headerHeight?: number
  numFmtCols?: Record<number, string>
  totalNumFmtCols?: Record<number, string>
}

/** Terapkan border/warna untuk sheet tabular (Penjualan, CS, NOC, Digital). */
function styleDataSheet(sheet: WorkSheet, rows: Cell[][], merges: MergeRange[], config: DataSheetConfig): void {
  const covered = coveredCellSet(merges)
  const width = config.widths.length
  const textCols = new Set(config.textCols)
  const totalRow = rows.length - 1

  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < width; c += 1) {
      if (covered.has(`${r},${c}`)) continue
      if (r === 0) {
        paint(sheet, r, c, TITLE_STYLE)
      } else if (r === 1) {
        paint(sheet, r, c, SUBTITLE_STYLE)
      } else if (r === 2 || r === 3) {
        paint(sheet, r, c, HEADER_STYLE)
      } else if (r === totalRow) {
        paint(sheet, r, c, c === 0 ? TOTAL_LABEL_STYLE : TOTAL_CELL_STYLE, config.totalNumFmtCols?.[c])
      } else {
        paint(sheet, r, c, textCols.has(c) ? CELL_LEFT_STYLE : CELL_CENTER_STYLE, config.numFmtCols?.[c])
      }
    }
  }

  sheet['!cols'] = config.widths.map((wch) => ({ wch }))
  const heights: Array<{ hpt?: number }> = []
  for (let i = 0; i < rows.length; i += 1) {
    if (i === 0) heights.push({ hpt: 22 })
    else if (i === 2 || i === 3) heights.push({ hpt: config.headerHeight ?? 30 })
    else heights.push({})
  }
  sheet['!rows'] = heights
}

// ----------------------------------------------------- grafik (gambar PNG)
type TrendSeries = {
  name: string
  color: string
  axis: 'left' | 'right'
  values: Array<number | null>
}

function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)))
  const normalized = value / magnitude
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const step = steps.find((candidate) => normalized <= candidate) ?? 10
  return step * magnitude
}

/**
 * Menggambar grafik garis tren harian ke canvas dan mengembalikan data URL PNG.
 * Gambar ini nantinya disisipkan ke sheet Dashboard (ExcelJS hanya bisa
 * menyisipkan gambar, bukan grafik Excel native).
 */
function renderTrendChart(title: string, labels: string[], series: TrendSeries[]): string {
  const cssWidth = 780
  const cssHeight = 330
  const ratio = 2
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(cssWidth * ratio)
  canvas.height = Math.round(cssHeight * ratio)
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.scale(ratio, ratio)
  ctx.textBaseline = 'middle'

  const padLeft = 54
  const padRight = 62
  const padTop = 62
  const padBottom = 40
  const plotWidth = cssWidth - padLeft - padRight
  const plotHeight = cssHeight - padTop - padBottom
  const plotTop = padTop
  const plotBottom = padTop + plotHeight

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, cssWidth, cssHeight)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#1F3864'
  ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif'
  ctx.fillText(title, 16, 22)

  ctx.font = '11px "Segoe UI", Arial, sans-serif'
  let legendX = 16
  for (const item of series) {
    ctx.fillStyle = item.color
    ctx.beginPath()
    ctx.arc(legendX + 4, 44, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#404040'
    ctx.fillText(item.name, legendX + 13, 44)
    legendX += 13 + ctx.measureText(item.name).width + 18
  }

  const leftSeries = series.filter((item) => item.axis === 'left')
  const rightSeries = series.filter((item) => item.axis === 'right')

  let leftMax = 0
  for (const item of leftSeries) {
    for (const value of item.values) {
      if (value !== null && value > leftMax) leftMax = value
    }
  }
  leftMax = Math.max(1, niceCeil(leftMax))

  let rightMin = Infinity
  let rightMax = -Infinity
  for (const item of rightSeries) {
    for (const value of item.values) {
      if (value === null) continue
      if (value < rightMin) rightMin = value
      if (value > rightMax) rightMax = value
    }
  }
  if (!Number.isFinite(rightMin) || !Number.isFinite(rightMax)) {
    rightMin = 0
    rightMax = 100
  }
  if (rightMax - rightMin < 1) {
    const center = (rightMax + rightMin) / 2
    rightMin = center - 0.5
    rightMax = center + 0.5
  }
  rightMin = Math.max(0, Math.floor((rightMin - 0.5) * 10) / 10)
  rightMax = Math.min(100, Math.ceil((rightMax + 0.5) * 10) / 10)
  if (rightMax <= rightMin) rightMax = rightMin + 1

  const count = labels.length
  const xOf = (index: number) =>
    count <= 1 ? padLeft + plotWidth / 2 : padLeft + (index / (count - 1)) * plotWidth
  const yLeft = (value: number) => plotBottom - (value / leftMax) * plotHeight
  const yRight = (value: number) =>
    plotBottom - ((value - rightMin) / (rightMax - rightMin)) * plotHeight

  const gridLines = 5
  ctx.font = '10px "Segoe UI", Arial, sans-serif'
  for (let i = 0; i < gridLines; i += 1) {
    const fraction = i / (gridLines - 1)
    const y = plotBottom - fraction * plotHeight
    ctx.strokeStyle = i === 0 ? '#BFBFBF' : '#E6E6E6'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(padLeft, y + 0.5)
    ctx.lineTo(padLeft + plotWidth, y + 0.5)
    ctx.stroke()

    ctx.fillStyle = '#595959'
    ctx.textAlign = 'right'
    ctx.fillText(String(Math.round(leftMax * fraction)), padLeft - 8, y)

    ctx.fillStyle = '#C00000'
    ctx.textAlign = 'left'
    ctx.fillText((rightMin + (rightMax - rightMin) * fraction).toFixed(1), padLeft + plotWidth + 8, y)
  }

  ctx.fillStyle = '#595959'
  ctx.textAlign = 'center'
  const labelStep = Math.max(1, Math.ceil(count / 16))
  for (let i = 0; i < count; i += 1) {
    if (i % labelStep !== 0 && i !== count - 1) continue
    ctx.fillText(labels[i], xOf(i), plotBottom + 14)
  }

  ctx.fillStyle = '#595959'
  ctx.font = '10px "Segoe UI", Arial, sans-serif'
  ctx.save()
  ctx.translate(14, (plotTop + plotBottom) / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'center'
  ctx.fillText('Jumlah', 0, 0)
  ctx.restore()
  ctx.save()
  ctx.translate(cssWidth - 12, (plotTop + plotBottom) / 2)
  ctx.rotate(Math.PI / 2)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#C00000'
  ctx.fillText('Metro (%)', 0, 0)
  ctx.restore()

  for (const item of series) {
    const yOf = item.axis === 'right' ? yRight : yLeft
    ctx.strokeStyle = item.color
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    let started = false
    ctx.beginPath()
    for (let i = 0; i < count; i += 1) {
      const value = item.values[i]
      if (value === null) {
        started = false
        continue
      }
      const x = xOf(i)
      const y = yOf(value)
      if (!started) {
        ctx.moveTo(x, y)
        started = true
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()

    ctx.fillStyle = item.color
    for (let i = 0; i < count; i += 1) {
      const value = item.values[i]
      if (value === null) continue
      ctx.beginPath()
      ctx.arc(xOf(i), yOf(value), 2.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  return canvas.toDataURL('image/png')
}

function downloadWorkbook(buffer: ArrayBuffer | Uint8Array, filename: string): void {
  const blob = new Blob([buffer as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export async function exportManagerReportsWorkbook(month: string): Promise<void> {
  const [yearStr, monthStr] = month.split('-')
  const year = Number(yearStr)
  const monthNum = Number(monthStr)
  const mm = String(monthNum).padStart(2, '0')
  const start = `${yearStr}-${mm}-01`
  const lastDay = new Date(year, monthNum, 0).getDate()
  const end = `${yearStr}-${mm}-${String(lastDay).padStart(2, '0')}`
  const monthLabel = `${MONTHS[monthNum - 1]} ${year}`

  const [sales, cs, noc, digital] = await Promise.all([
    fetchJson<SalesRow[]>(`/api/sales-daily-report?month=${monthNum}&year=${year}`),
    fetchJson<CsRow[]>(`/api/cs-reports?month=${monthNum}&year=${year}`),
    fetchJson<NocRow[]>(`/api/noc-daily-reports?month=${monthNum}&year=${year}`),
    fetchJson<DigitalRow[]>(`/api/laporan?startDate=${start}&endDate=${end}`),
  ])

  const XLSX = await import('xlsx-js-style')
  const workbook = XLSX.utils.book_new()

  const append = (name: string, rows: Cell[][], merges: MergeRange[], config: DataSheetConfig) => {
    const sheet = XLSX.utils.aoa_to_sheet(rows)
    sheet['!merges'] = merges
    styleDataSheet(sheet, rows, merges, config)
    XLSX.utils.book_append_sheet(workbook, sheet, name)
  }

  // ---------------------------------------------------------------- Penjualan
  const salesRows: Cell[][] = []
  salesRows.push(pad(['FORM HARIAN PENJUALAN & EVENT'], 14))
  salesRows.push(pad([`Bulan ${monthLabel}`], 14))
  salesRows.push([
    'Hari', 'Tangal/Bulan/Tahun', 'Jumlah Flyer', 'Jumlah Prospek & Database',
    'Area Produktif', 'Kendala Yang Dialami', 'Event', '', 'Perijinan', '',
    'Jumlah RT Tercover', 'Pengawalan', '', '',
  ])
  salesRows.push([
    '', '', '', '', '', '', 'Komunitas', 'Desa', 'Desa', 'Status', '', 'Onsite', 'Onchat', 'Tidak',
  ])
  for (const row of sales) {
    const key = toReportDateKey(row.date)
    salesRows.push([
      getReportWeekday(key),
      formatReportDate(key),
      Number(row.flyer || 0),
      Number(row.prospekDatabase || 0),
      text(row.areaProduktif),
      text(row.kendala),
      text(row.eventName),
      text(row.komunitas),
      text(row.perijinanDesa),
      text(row.perijinanStatus),
      Number(row.rtTercover || 0),
      Number(row.pengawalanOnsite || 0),
      Number(row.pengawalanOnchat || 0),
      Number(row.pengawalanTidak || 0),
    ])
  }
  salesRows.push([
    'TOTAL', '',
    sumBy(sales, 'flyer'), sumBy(sales, 'prospekDatabase'),
    '', '', '', '', '', '',
    sumBy(sales, 'rtTercover'), sumBy(sales, 'pengawalanOnsite'),
    sumBy(sales, 'pengawalanOnchat'), sumBy(sales, 'pengawalanTidak'),
  ])
  const salesTotalRow = salesRows.length - 1
  append('Penjualan', salesRows, [
    merge(0, 0, 0, 13), merge(1, 0, 1, 13),
    merge(2, 0, 3, 0), merge(2, 1, 3, 1), merge(2, 2, 3, 2), merge(2, 3, 3, 3),
    merge(2, 4, 3, 4), merge(2, 5, 3, 5), merge(2, 6, 2, 7), merge(2, 8, 2, 9),
    merge(2, 10, 3, 10), merge(2, 11, 2, 13),
    merge(salesTotalRow, 0, salesTotalRow, 1),
  ], {
    widths: [10, 16, 11, 14, 22, 24, 16, 16, 14, 10, 12, 10, 10, 10],
    textCols: [4, 5, 6, 7, 8, 9],
  })

  // ----------------------------------------------------------------------- CS
  const csRows: Cell[][] = []
  csRows.push(pad(['FORM MONITORING HARIAN CS & ADMIN CS'], 16))
  csRows.push(pad([`Bulan ${monthLabel}`], 16))
  csRows.push([
    'Hari', 'Tgl/bulan/tahun', 'Total Chat Masuk', 'Total Panggilan Masuk',
    'Kategori', '', '', '', '', 'Ticket Dismantle', '', 'Ticket PSB', '',
    'Data Telegram', 'Form Operasional', 'Keterangan',
  ])
  csRows.push([
    '', '', '', '', 'Link Pembayaran', 'Tanya Product/Pemasangan', 'Ganti Password',
    'Kendala', 'Rubah Data', 'Open', 'Close', 'Open', 'Close', 'PSB', '', '',
  ])
  for (const row of cs) {
    const key = toReportDateKey(row.date)
    csRows.push([
      getReportWeekday(key),
      formatReportDate(key),
      Number(row.totalChat || 0),
      Number(row.totalCalls || 0),
      Number(row.paymentLink || 0),
      Number(row.productInquiry || 0),
      Number(row.passwordChange || 0),
      Number(row.issue || 0),
      Number(row.dataChange || 0),
      Number(row.dismantleOpen || 0),
      Number(row.dismantleClose || 0),
      Number(row.psbOpen || 0),
      Number(row.psbClose || 0),
      Number(row.telegramPsbPercent || 0),
      Number(row.operationalFormPercent || 0),
      text(row.notes),
    ])
  }
  csRows.push([
    'TOTAL', '',
    sumBy(cs, 'totalChat'), sumBy(cs, 'totalCalls'), sumBy(cs, 'paymentLink'),
    sumBy(cs, 'productInquiry'), sumBy(cs, 'passwordChange'), sumBy(cs, 'issue'),
    sumBy(cs, 'dataChange'), sumBy(cs, 'dismantleOpen'), sumBy(cs, 'dismantleClose'),
    sumBy(cs, 'psbOpen'), sumBy(cs, 'psbClose'), '', '', '',
  ])
  const csTotalRow = csRows.length - 1
  append('CS', csRows, [
    merge(0, 0, 0, 15), merge(1, 0, 1, 15),
    merge(2, 0, 3, 0), merge(2, 1, 3, 1), merge(2, 2, 3, 2), merge(2, 3, 3, 3),
    merge(2, 4, 2, 8), merge(2, 9, 2, 10), merge(2, 11, 2, 12),
    merge(2, 13, 2, 13), merge(2, 14, 3, 14), merge(2, 15, 3, 15),
    merge(csTotalRow, 0, csTotalRow, 1),
  ], {
    widths: [10, 16, 13, 14, 13, 17, 14, 10, 12, 9, 9, 9, 9, 12, 12, 20],
    textCols: [15],
  })

  // ---------------------------------------------------------------------- NOC
  const nocRows: Cell[][] = []
  nocRows.push(pad(['MONITORING HARIAN NOC & TROUBLESHOOTS'], 19))
  nocRows.push(pad([`Bulan ${monthLabel}`], 19))
  nocRows.push([
    'Hari', 'Tanggal/Bulan/Tahun', 'Status Metro (%)', 'Aktivasi', '',
    'Ticket Troubleshoots', '', '', '', '', 'Jumlah TT Jalur Putus',
    'Ticket Preventive', '', '', '', 'Pengecekan Modem', '', 'Hapus User', 'Keterangan',
  ])
  nocRows.push([
    '', '', '', 'PSB', 'Lainnya', 'Open', 'Close', 'Pending', 'Overdue', 'Berulang', '',
    'Open', 'Close', 'Pending', 'Overdue', 'Jumlah', 'Rusak', '', '',
  ])
  for (const row of noc) {
    const key = toReportDateKey(row.date)
    nocRows.push([
      getReportWeekday(key),
      formatReportDate(key),
      Number(row.statusMetroPercent || 0),
      Number(row.activationPsb || 0),
      Number(row.activationLainnya || 0),
      Number(row.troubleshootOpen || 0),
      Number(row.troubleshootClose || 0),
      Number(row.troubleshootPending || 0),
      Number(row.troubleshootOverdue || 0),
      Number(row.troubleshootBerulang || 0),
      Number(row.troubleshootJalurPutus || 0),
      Number(row.preventiveOpen || 0),
      Number(row.preventiveClose || 0),
      Number(row.preventivePending || 0),
      Number(row.preventiveOverdue || 0),
      Number(row.checkingJumlah || 0),
      Number(row.checkingRusak || 0),
      Number(row.hapusUser || 0),
      text(row.keterangan),
    ])
  }
  nocRows.push([
    'TOTAL', '',
    Math.round(avgBy(noc, 'statusMetroPercent') * 100) / 100,
    sumBy(noc, 'activationPsb'), sumBy(noc, 'activationLainnya'),
    sumBy(noc, 'troubleshootOpen'), sumBy(noc, 'troubleshootClose'),
    sumBy(noc, 'troubleshootPending'), sumBy(noc, 'troubleshootOverdue'),
    sumBy(noc, 'troubleshootBerulang'), sumBy(noc, 'troubleshootJalurPutus'),
    sumBy(noc, 'preventiveOpen'), sumBy(noc, 'preventiveClose'),
    sumBy(noc, 'preventivePending'), sumBy(noc, 'preventiveOverdue'),
    sumBy(noc, 'checkingJumlah'), sumBy(noc, 'checkingRusak'),
    sumBy(noc, 'hapusUser'), '',
  ])
  const nocTotalRow = nocRows.length - 1
  append('NOC', nocRows, [
    merge(0, 0, 0, 18), merge(1, 0, 1, 18),
    merge(2, 0, 3, 0), merge(2, 1, 3, 1), merge(2, 2, 3, 2),
    merge(2, 3, 2, 4), merge(2, 5, 2, 9), merge(2, 10, 3, 10),
    merge(2, 11, 2, 14), merge(2, 15, 2, 16), merge(2, 17, 3, 17), merge(2, 18, 3, 18),
    merge(nocTotalRow, 0, nocTotalRow, 1),
  ], {
    widths: [10, 16, 12, 8, 9, 8, 8, 9, 9, 10, 12, 8, 8, 9, 9, 10, 8, 11, 20],
    textCols: [18],
    numFmtCols: { 2: '0"%"' },
    totalNumFmtCols: { 2: '0.00"%"' },
  })

  // ------------------------------------------------------------------ Digital
  const digitalRows: Cell[][] = []
  digitalRows.push(pad(['FORM MONITORING HARIAN DIGITAL CREATOR'], 15))
  digitalRows.push(pad([`Bulan ${monthLabel}`], 15))
  digitalRows.push([
    'Hari', 'Tanggal/Bulan/Tahun', 'Rating Google Maps', 'Followers Instagram',
    'Poster', '', 'Video', '', 'Konten Performa Tinggi', '', 'Message', '',
    'Kendala', '', 'Keterangan',
  ])
  digitalRows.push([
    '', '', '', '', 'Produksi', 'Posting', 'Produksi', 'Posting', 'IG', 'Tik Tok',
    'IG', 'Google Review', 'Teknis', 'Non-Teknis', '',
  ])
  for (const row of digital) {
    const key = toReportDateKey(row.date)
    digitalRows.push([
      getReportWeekday(key),
      formatReportDate(key),
      row.ratingGoogleMaps === null || row.ratingGoogleMaps === undefined ? '' : Number(row.ratingGoogleMaps),
      row.followersInstagram === null || row.followersInstagram === undefined ? '' : Number(row.followersInstagram),
      Number(row.posterProduksi || 0),
      Number(row.posterPosting || 0),
      Number(row.videoProduksi || 0),
      Number(row.videoPosting || 0),
      Number(row.highPerformingIg || 0),
      Number(row.highPerformingTiktok || 0),
      Number(row.messageIg || 0),
      Number(row.messageGoogleReview || 0),
      text(row.kendalaTeknis),
      text(row.kendalaNonTeknis),
      text(row.keterangan),
    ])
  }
  digitalRows.push([
    'TOTAL', '',
    Math.round(avgBy(digital, 'ratingGoogleMaps') * 10) / 10,
    '',
    sumBy(digital, 'posterProduksi'), sumBy(digital, 'posterPosting'),
    sumBy(digital, 'videoProduksi'), sumBy(digital, 'videoPosting'),
    '', '', '', '', '', '', '',
  ])
  const digitalTotalRow = digitalRows.length - 1
  append('Digital', digitalRows, [
    merge(0, 0, 0, 14), merge(1, 0, 1, 14),
    merge(2, 0, 3, 0), merge(2, 1, 3, 1), merge(2, 2, 3, 2), merge(2, 3, 3, 3),
    merge(2, 4, 2, 5), merge(2, 6, 2, 7), merge(2, 8, 2, 9), merge(2, 10, 2, 11),
    merge(2, 12, 2, 13), merge(2, 14, 3, 14),
    merge(digitalTotalRow, 0, digitalTotalRow, 1),
  ], {
    widths: [10, 16, 14, 14, 10, 10, 10, 10, 10, 10, 10, 15, 12, 12, 20],
    textCols: [12, 13, 14],
  })

  // ---------------------------------------------------------------- Dashboard
  const salesMap = byDate(sales)
  const csMap = byDate(cs)
  const nocMap = byDate(noc)

  const salesProspekTotal = sumBy(sales, 'prospekDatabase')
  const salesFlyerTotal = sumBy(sales, 'flyer')
  const csPsbClose = sumBy(cs, 'psbClose')
  const csPsbOpen = sumBy(cs, 'psbOpen')
  const csDismantleOpen = sumBy(cs, 'dismantleOpen')
  const csDismantleClose = sumBy(cs, 'dismantleClose')
  const csChatCalls = sumBy(cs, 'totalChat') + sumBy(cs, 'totalCalls')
  const pengawalanTotal = sumBy(sales, 'pengawalanOnsite') + sumBy(sales, 'pengawalanOnchat')
  const nocTtOpen = sumBy(noc, 'troubleshootOpen')
  const nocTtClose = sumBy(noc, 'troubleshootClose')
  const nocMetroAvg = avgBy(noc, 'statusMetroPercent')
  const digitalPosting = sumBy(digital, 'posterPosting') + sumBy(digital, 'videoPosting')
  const digitalRatingAvg = avgBy(digital, 'ratingGoogleMaps')

  const hasSales = sales.length > 0
  const hasCs = cs.length > 0
  const hasNoc = noc.length > 0
  const hasDigital = digital.length > 0

  // Target / baseline mengikuti file referensi: nilai bulanan tetap (tanpa prorata).
  const targetProspek = 312 // 12 * 26
  const targetFlyer = 6240 // (60 * 4) * 26
  const targetPsb = 200
  const targetChat = 300
  const targetPosting = 60

  const psbRatio = ratio(csPsbClose, targetPsb)
  const pengawalanRatio = ratio(pengawalanTotal, csPsbClose)
  const prospekRatio = ratio(salesProspekTotal, targetProspek)
  const metroRatio = ratio(nocMetroAvg / 100, 0.98)
  const ratingRatio = ratio(digitalRatingAvg, 4.7)

  const psbStatus = statusFromRatio(csPsbClose, targetPsb, hasCs)
  const pengawalanStatus = statusFromRatio(pengawalanTotal, csPsbClose, hasCs, true)
  const prospekStatus = statusFromRatio(salesProspekTotal, targetProspek, hasSales)
  const metroStatus = statusFromRatio(nocMetroAvg / 100, 0.98, hasNoc)
  const ratingStatus = statusFromAbsolute(digitalRatingAvg, hasDigital, RATING_TIERS)

  const summaryRows: Cell[][] = [
    ['Penjualan (Sales)', 'Total Prospek + Database', targetProspek, salesProspekTotal, prospekRatio, statusFromRatio(salesProspekTotal, targetProspek, hasSales)],
    ['', 'Jumlah Aktivitas Flyer', targetFlyer, salesFlyerTotal, ratio(salesFlyerTotal, targetFlyer), statusFromRatio(salesFlyerTotal, targetFlyer, hasSales)],
    ['', 'Target Pemasangan Baru (PSB)', targetPsb, csPsbClose, psbRatio, psbStatus],
    ['', 'Pengawalan PSB', csPsbClose, pengawalanTotal, pengawalanRatio, pengawalanStatus],
    ['CS & Admin CS', 'Total Chat & Panggilan', targetChat, csChatCalls, ratio(csChatCalls, targetChat), statusFromRatio(csChatCalls, targetChat, hasCs)],
    ['', 'Ticket PSB', csPsbOpen, csPsbClose, ratio(csPsbClose, csPsbOpen), statusFromRatio(csPsbClose, csPsbOpen, hasCs, true)],
    ['', 'Ticket Dismantle', csDismantleOpen, csDismantleClose, ratio(csDismantleClose, csDismantleOpen), statusFromRatio(csDismantleClose, csDismantleOpen, hasCs, true)],
    ['NOC & Troubleshoots', 'Metro Uptime', 0.98, Math.round((nocMetroAvg / 100) * 10000) / 10000, metroRatio, metroStatus],
    ['', 'Trouble Ticket', nocTtOpen, nocTtClose, ratio(nocTtClose, nocTtOpen), statusFromRatio(nocTtClose, nocTtOpen, hasNoc, true)],
    ['Digital Creator', 'Total Posting Konten', targetPosting, digitalPosting, ratio(digitalPosting, targetPosting), statusFromRatio(digitalPosting, targetPosting, hasDigital)],
    ['', 'Rating Google Maps', 4.7, Math.round(digitalRatingAvg * 10) / 10, ratingRatio, ratingStatus],
  ]

  const dashRows: Cell[][] = []
  dashRows.push(pad(['DASHBOARD PEMASARAN & PELAYANAN'], 10))
  dashRows.push(pad([], 10))
  dashRows.push(pad([`Periode : ${monthLabel} | Perkasa Networks`], 10))
  dashRows.push(pad([], 10))
  dashRows.push(pad([
    'REALISASI PSB (PENJUALAN)', '', 'PENGAWALAN PSB', '', 'PROSPEK & DATABASE', '',
    'NOC METRO UPTIME', '', 'GOOGLE RATING', '',
  ], 10))
  dashRows.push(pad([
    `${csPsbClose} / ${targetPsb} (${Math.round(psbRatio * 100)}%)`, '',
    `${(pengawalanRatio * 100).toFixed(1)}%`, '',
    `${salesProspekTotal} / ${targetProspek} (${Math.round(prospekRatio * 100)}%)`, '',
    `${nocMetroAvg.toFixed(1)}%`, '',
    `${digitalRatingAvg.toFixed(1)} / 4.7`, '',
  ], 10))
  dashRows.push(pad([], 10))
  dashRows.push(pad([
    `Status: ${psbStatus} | Target: ${targetPsb}`, '',
    `Status: ${pengawalanStatus} | Target: 95%`, '',
    `Status: ${prospekStatus} | Target: ${targetProspek}`, '',
    `Status: ${metroStatus} | Target: 98.0%`, '',
    `Status: ${ratingStatus}`, '',
  ], 10))
  dashRows.push(pad([], 10))
  dashRows.push(pad(['RINGKASAN PERFORMA SUB-DIVISI (AKUMULASI)'], 10))
  dashRows.push(pad(['Sub-Divisi', 'Metrik Utama', 'Target / Baseline', 'Realisasi Aktual', 'Pencapaian (%)', 'Status System'], 10))
  for (const row of summaryRows) dashRows.push(pad(row, 10))
  dashRows.push(pad([], 10))
  dashRows.push(pad(['DATA TREN HARIAN OPERASIONAL'], 10))
  dashRows.push(pad(['Tanggal', 'Sales Flyer', 'Sales Prospek', 'CS Chat', 'NOC Open', 'NOC Close', 'Metro (%)'], 10))

  let trendFlyer = 0
  let trendProspek = 0
  let trendCsChat = 0
  let trendNocOpen = 0
  let trendNocClose = 0
  let metroSum = 0
  let metroCount = 0

  const trendLabels: string[] = []
  const trendProspekSeries: Array<number | null> = []
  const trendChatSeries: Array<number | null> = []
  const trendNocOpenSeries: Array<number | null> = []
  const trendNocCloseSeries: Array<number | null> = []
  const trendMetroSeries: Array<number | null> = []

  for (let day = 1; day <= lastDay; day += 1) {
    const key = `${year}-${mm}-${String(day).padStart(2, '0')}`
    const sale = salesMap.get(key)
    const csRow = csMap.get(key)
    const nocRow = nocMap.get(key)
    const flyer = sale ? Number(sale.flyer || 0) : 0
    const prospek = sale ? Number(sale.prospekDatabase || 0) : 0
    const chat = csRow ? Number(csRow.totalChat || 0) : 0
    const open = nocRow ? Number(nocRow.troubleshootOpen || 0) : 0
    const close = nocRow ? Number(nocRow.troubleshootClose || 0) : 0
    const metro = nocRow ? Number(nocRow.statusMetroPercent || 0) : null
    if (sale) {
      trendFlyer += flyer
      trendProspek += prospek
    }
    if (csRow) trendCsChat += chat
    if (nocRow) {
      trendNocOpen += open
      trendNocClose += close
    }
    if (metro !== null) {
      metroSum += metro
      metroCount += 1
    }
    trendLabels.push(String(day))
    trendProspekSeries.push(sale ? prospek : null)
    trendChatSeries.push(csRow ? chat : null)
    trendNocOpenSeries.push(nocRow ? open : null)
    trendNocCloseSeries.push(nocRow ? close : null)
    trendMetroSeries.push(metro)
    dashRows.push(pad([
      formatReportDate(key),
      sale ? flyer : '-',
      sale ? prospek : '-',
      csRow ? chat : '-',
      nocRow ? open : '-',
      nocRow ? close : '-',
      metro === null ? '-' : metro,
    ], 10))
  }
  dashRows.push(pad([
    'TOTAL/RATA-RATA', trendFlyer, trendProspek, trendCsChat, trendNocOpen, trendNocClose,
    metroCount ? Math.round((metroSum / metroCount) * 10000) / 10000 : '-',
  ], 10))

  const summaryStart = 11
  const dashMerges: MergeRange[] = [
    merge(0, 0, 0, 9), merge(2, 0, 2, 3),
    merge(4, 0, 4, 1), merge(4, 2, 4, 3), merge(4, 4, 4, 5), merge(4, 6, 4, 7), merge(4, 8, 4, 9),
    merge(5, 0, 6, 1), merge(5, 2, 6, 3), merge(5, 4, 6, 5), merge(5, 6, 6, 7), merge(5, 8, 6, 9),
    merge(7, 0, 7, 1), merge(7, 2, 7, 3), merge(7, 4, 7, 5), merge(7, 6, 7, 7), merge(7, 8, 7, 9),
    merge(9, 0, 9, 5),
    merge(summaryStart, 0, summaryStart + 3, 0),
    merge(summaryStart + 4, 0, summaryStart + 6, 0),
    merge(summaryStart + 7, 0, summaryStart + 8, 0),
    merge(summaryStart + 9, 0, summaryStart + 10, 0),
    merge(23, 0, 23, 6),
  ]

  const dashSheet = XLSX.utils.aoa_to_sheet(dashRows)
  dashSheet['!merges'] = dashMerges
  const covered = coveredCellSet(dashMerges)

  paint(dashSheet, 0, 0, TITLE_STYLE)
  paint(dashSheet, 2, 0, SUBTITLE_STYLE)
  const kpiStatuses: MetricStatus[] = [psbStatus, pengawalanStatus, prospekStatus, metroStatus, ratingStatus]
  for (let c = 0; c < 10; c += 2) {
    paint(dashSheet, 4, c, KPI_LABEL_STYLE)
    paint(dashSheet, 5, c, KPI_VALUE_STYLE)
    paint(dashSheet, 7, c, statusStyle(kpiStatuses[c / 2], KPI_STATUS_STYLE))
  }
  paint(dashSheet, 9, 0, SECTION_STYLE)
  for (let c = 0; c <= 5; c += 1) paint(dashSheet, 10, c, HEADER_STYLE)
  const metroSummaryRow = summaryStart + 7
  const summaryStatuses = summaryRows.map((row) => row[5] as MetricStatus)
  for (let r = summaryStart; r < summaryStart + summaryRows.length; r += 1) {
    const status = summaryStatuses[r - summaryStart]
    for (let c = 0; c <= 5; c += 1) {
      if (covered.has(`${r},${c}`)) continue
      const numFmt =
        c === 4 || (r === metroSummaryRow && (c === 2 || c === 3)) ? '0.0%' : undefined
      let style: unknown = c === 1 ? CELL_LEFT_STYLE : CELL_CENTER_STYLE
      if (c === 5) style = statusStyle(status, CELL_CENTER_STYLE)
      paint(dashSheet, r, c, style, numFmt)
    }
  }
  const trendTitleRow = 23
  paint(dashSheet, trendTitleRow, 0, SECTION_STYLE)
  const trendHeaderRow = 24
  for (let c = 0; c <= 6; c += 1) paint(dashSheet, trendHeaderRow, c, HEADER_STYLE)
  const dashTotalRow = dashRows.length - 1
  for (let r = trendHeaderRow + 1; r <= dashTotalRow; r += 1) {
    for (let c = 0; c <= 6; c += 1) {
      if (r === dashTotalRow) {
        paint(dashSheet, r, c, c === 0 ? TOTAL_LABEL_STYLE : TOTAL_CELL_STYLE, c === 6 ? '0.00"%"' : undefined)
      } else {
        paint(dashSheet, r, c, c === 0 ? CELL_LEFT_STYLE : CELL_CENTER_STYLE, c === 6 ? '0"%"' : undefined)
      }
    }
  }

  dashSheet['!cols'] = [18, 26, 16, 16, 12, 14, 12, 12, 14, 12].map((wch) => ({ wch }))
  const dashHeights: Array<{ hpt?: number }> = []
  for (let i = 0; i < dashRows.length; i += 1) {
    if (i === 0) dashHeights.push({ hpt: 24 })
    else if (i === 4) dashHeights.push({ hpt: 20 })
    else if (i === 5) dashHeights.push({ hpt: 30 })
    else if (i === 10 || i === 24) dashHeights.push({ hpt: 30 })
    else dashHeights.push({})
  }
  dashSheet['!rows'] = dashHeights

  XLSX.utils.book_append_sheet(workbook, dashSheet, 'Dashboard')
  workbook.SheetNames = ['Dashboard', 'Penjualan', 'CS', 'NOC', 'Digital']

  // Sisipkan grafik tren harian ke sheet Dashboard sebagai gambar (ExcelJS hanya
  // mendukung penyisipan gambar, bukan grafik Excel native).
  const chartImage = renderTrendChart(`Tren Harian Operasional — ${monthLabel}`, trendLabels, [
    { name: 'Prospek & Database', color: '#ED7D31', axis: 'left', values: trendProspekSeries },
    { name: 'CS Chat Masuk', color: '#70AD47', axis: 'left', values: trendChatSeries },
    { name: 'NOC TT Open', color: '#FFC000', axis: 'left', values: trendNocOpenSeries },
    { name: 'NOC TT Close', color: '#A5A5A5', axis: 'left', values: trendNocCloseSeries },
    { name: 'Metro Uptime (%)', color: '#C00000', axis: 'right', values: trendMetroSeries },
  ])

  const exceljsModule = (await import('exceljs')) as unknown as {
    Workbook?: ExcelJSModule['Workbook']
    default?: { Workbook?: ExcelJSModule['Workbook'] }
  }
  const ExcelJSWorkbook = exceljsModule.Workbook ?? exceljsModule.default?.Workbook
  if (!ExcelJSWorkbook) {
    throw new Error('Gagal memuat pustaka ExcelJS.')
  }

  const rawBuffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const styledWorkbook = new ExcelJSWorkbook()
  await styledWorkbook.xlsx.load(rawBuffer)

  // xlsx-js-style tidak menulis elemen <sheetFormatPr>, sehingga saat dimuat ke
  // ExcelJS properti defaultRowHeight menjadi kosong. Ketika ditulis ulang, ExcelJS
  // menghasilkan <sheetFormatPr customHeight="1"/> TANPA atribut defaultRowHeight yang
  // WAJIB menurut skema OOXML (CT_SheetFormatPr: defaultRowHeight use="required").
  // Akibatnya Excel menolak setiap sheet dengan "XML error. Load error.".
  // Pastikan setiap worksheet memiliki defaultRowHeight valid sebelum ditulis.
  styledWorkbook.eachSheet((worksheet) => {
    if (!worksheet.properties.defaultRowHeight) {
      worksheet.properties.defaultRowHeight = 15
    }
  })

  if (chartImage) {
    const dashboard = styledWorkbook.getWorksheet('Dashboard')
    if (dashboard) {
      const imageId = styledWorkbook.addImage({ base64: chartImage, extension: 'png' })
      dashboard.addImage(imageId, {
        tl: { col: 8, row: 23 },
        ext: { width: 780, height: 330 },
        editAs: 'oneCell',
      })
    }
  }

  const output = await styledWorkbook.xlsx.writeBuffer()
  downloadWorkbook(output, `Laporan-Manager-Pemasaran-Pelayanan-${month}.xlsx`)
}
