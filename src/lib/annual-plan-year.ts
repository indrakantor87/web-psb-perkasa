/**
 * Deteksi tahun rencana dari berkas Excel.
 *
 * Dipakai saat impor agar data otomatis masuk ke tahun yang sesuai meskipun
 * selector tahun di UI belum diubah. Sumber yang diperiksa berurutan sesuai
 * prioritas: nama file, lalu nama sheet, lalu baris judul.
 *
 * Nilai hanya dianggap valid bila pada satu sumber tepat ada satu tahun dalam
 * rentang wajar (mis. "Plan_Expan_Perijinan_2027.xlsx" -> 2027). Bila ambigu
 * (mis. "Laporan 2026-2027") sumber tersebut dilewati.
 */

const YEAR_MIN = 2020
const YEAR_MAX = 2100

function extractYears(text: string): number[] {
  const matches = text.match(/20\d{2}|2100/g)
  if (!matches) return []
  const years = matches
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value >= YEAR_MIN && value <= YEAR_MAX)
  return Array.from(new Set(years))
}

/** Kembalikan tahun bila tepat satu tahun terdeteksi pada sumber berprioritas tertinggi. */
export function detectAnnualPlanYear(sources: Array<string | null | undefined>): number | null {
  for (const source of sources) {
    if (!source) continue
    const years = extractYears(String(source))
    if (years.length === 1) return years[0]
  }
  return null
}
