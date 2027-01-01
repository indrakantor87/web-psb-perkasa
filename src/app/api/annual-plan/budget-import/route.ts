import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuMutation } from '@/lib/access-server'
import { importAnnualPlanBudget, type AnnualPlanBudgetImportRow } from '@/lib/annual-plan-service'
import { parseAnnualPlanBudgetSheet, resolveBudgetRowDivision } from '@/lib/annual-plan-excel'
import { detectAnnualPlanYear } from '@/lib/annual-plan-year'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const XLSX = await import('xlsx')
    const form = await request.formData()
    const file = form.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 400 })

    const year = Number(form.get('year'))
    const providedYear = Number.isFinite(year) && year > 2000 ? Math.trunc(year) : new Date().getFullYear()
    const replace = String(form.get('mode') ?? 'merge') === 'replace'

    const buffer = Buffer.from(await file.arrayBuffer())
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null })

    // Tahun diambil dari berkas (nama file -> nama sheet -> baris judul) bila
    // terdeteksi, agar impor tidak salah tahun hanya karena selector di UI.
    const detectedYear = detectAnnualPlanYear([
      file.name,
      workbook.SheetNames.join(' '),
      aoa
        .slice(0, 6)
        .map((row) => (row ?? []).map((cell) => String(cell ?? '')).join(' '))
        .join(' '),
    ])
    const targetYear = detectedYear ?? providedYear

    const parsed = parseAnnualPlanBudgetSheet(aoa)
    if (!parsed) {
      return NextResponse.json(
        {
          error:
            'Header tidak dikenali. Pastikan terdapat kolom "Program / Kegiatan" dan kolom bulan rencana atau realisasi (Jan–Des).',
        },
        { status: 400 }
      )
    }

    const rows: AnnualPlanBudgetImportRow[] = []
    let skipped = 0
    for (const row of parsed.rows) {
      const division = resolveBudgetRowDivision(row)
      if (!division) {
        skipped += 1
        continue
      }
      rows.push({
        year: targetYear,
        division,
        program: row.program,
        volume: row.volume,
        planMonths: row.planMonths,
        // Hanya sertakan data realisasi bila berkas memang memuat kolom realisasi,
        // agar impor rencana-saja tidak menghapus realisasi yang sudah tersimpan.
        ...(parsed.hasActualColumns
          ? { actualVolume: row.actualVolume, actualMonths: row.actualMonths }
          : {}),
      })
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris rincian anggaran yang dapat diimpor.' }, { status: 400 })
    }

    const result = await importAnnualPlanBudget(targetYear, rows, { replace })
    return NextResponse.json({
      ok: result.ok,
      fail: result.fail,
      skipped: skipped + result.skipped,
      total: rows.length,
      year: targetYear,
      detectedYear,
      hasPlanColumns: parsed.hasPlanColumns,
      hasActualColumns: parsed.hasActualColumns,
    })
  } catch (error) {
    console.error('Failed to import annual plan budget:', error)
    return NextResponse.json({ error: 'Gagal mengimpor rincian anggaran' }, { status: 500 })
  }
}
