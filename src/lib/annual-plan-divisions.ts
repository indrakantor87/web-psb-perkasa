/**
 * Meta sub-divisi Rencana Tahunan. Modul ini sengaja bebas dari dependensi
 * server (Prisma) agar aman diimpor oleh komponen client.
 *
 * Urutan array dipakai sebagai urutan tampilan pada selector di UI.
 */
export const ANNUAL_PLAN_DIVISIONS = [
  {
    code: 'PENJUALAN',
    label: 'Penjualan',
    kpiLabel: 'Aktivasi Pelanggan Baru',
    unit: 'pelanggan',
    kpiHint: 'Dihitung otomatis dari tiket PSB yang terpasang.',
    direction: 'up',
  },
  {
    code: 'CS_ADMIN',
    label: 'CS',
    kpiLabel: 'Rasio Isolir',
    unit: '%',
    kpiHint:
      'Dihitung otomatis: (total isolir ÷ total pelanggan aktif) × 100 dari unggahan Admin Billing (GM Daily Report). Target bersifat maksimum — makin kecil makin baik.',
    direction: 'down',
  },
  {
    code: 'NOC_TROUBLESHOOTS',
    label: 'NOC',
    kpiLabel: 'Rasio Ticket',
    unit: '%',
    kpiHint:
      'Dihitung otomatis: (trouble ticket ditutup ÷ total pelanggan aktif) × 100 dari unggahan Admin Billing (GM Daily Report). Target bersifat maksimum — makin kecil makin baik, isi kolom target dengan batas ideal (%) yang diinginkan.',
    direction: 'down',
  },
  {
    code: 'CREATOR_DIGITAL',
    label: 'Digital Creator',
    kpiLabel: 'Konten Publish',
    unit: 'konten',
    kpiHint: 'Dihitung otomatis dari konten digital yang diposting.',
    direction: 'up',
  },
] as const

export type AnnualPlanDivisionCode = (typeof ANNUAL_PLAN_DIVISIONS)[number]['code']
export type AnnualPlanKpiDirection = (typeof ANNUAL_PLAN_DIVISIONS)[number]['direction']

export const ANNUAL_PLAN_DIVISION_CODES = ANNUAL_PLAN_DIVISIONS.map(
  (item) => item.code
) as AnnualPlanDivisionCode[]

export function isAnnualPlanDivision(value: unknown): value is AnnualPlanDivisionCode {
  return typeof value === 'string' && (ANNUAL_PLAN_DIVISION_CODES as string[]).includes(value)
}

export function getAnnualPlanDivisionMeta(code: AnnualPlanDivisionCode) {
  return ANNUAL_PLAN_DIVISIONS.find((item) => item.code === code) ?? ANNUAL_PLAN_DIVISIONS[0]
}

/**
 * Cocokkan nama sub-divisi bebas (mis. "Customer Service (CS)", "NOC & Troubleshoots")
 * ke kode sub-divisi. Dipakai saat mengimpor rincian anggaran dari Excel.
 */
export function resolveAnnualPlanDivisionFromLabel(value: unknown): AnnualPlanDivisionCode | null {
  const text = String(value ?? '').trim().toLowerCase()
  if (!text) return null
  if (text.includes('penjualan') || text.includes('pemasaran')) return 'PENJUALAN'
  if (text.includes('noc') || text.includes('trouble')) return 'NOC_TROUBLESHOOTS'
  if (text.includes('digital') || text.includes('creator') || text.includes('kreator')) return 'CREATOR_DIGITAL'
  if (text.includes('customer') || text === 'cs' || text.includes('cs ')) return 'CS_ADMIN'
  return null
}
