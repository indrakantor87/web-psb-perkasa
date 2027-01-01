import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import {
  deleteAnnualPlanTeam,
  listAnnualPlanTeams,
  saveAnnualPlanTeam,
  type AnnualPlanTeamInput,
} from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function resolveYear(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 2000 ? Math.trunc(parsed) : new Date().getFullYear()
}

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const year = resolveYear(searchParams.get('year'))

  try {
    const data = await listAnnualPlanTeams(year)
    return NextResponse.json(data)
  } catch (error) {
    console.error('Failed to load annual plan teams:', error)
    return NextResponse.json({ error: 'Gagal memuat data pasukan kecamatan' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const body = await request.json()
    const year = resolveYear(body?.year)
    const input: AnnualPlanTeamInput = {
      id: body?.id ? Math.trunc(Number(body.id)) : null,
      year,
      no: Number(body?.no) || 0,
      kecamatan: body?.kecamatan ?? null,
      namaKetua: body?.namaKetua ?? null,
      noHpKetua: body?.noHpKetua ?? null,
      jumlahAnggota: Number(body?.jumlahAnggota) || 0,
      anggota: body?.anggota ?? null,
      desaBinaan: body?.desaBinaan ?? null,
      kuotaBulanan: Number(body?.kuotaBulanan) || 0,
      kuotaTahunan: Number(body?.kuotaTahunan) || 0,
      statusRekrutmen: body?.statusRekrutmen ?? null,
      simulasiKomisi: Number(body?.simulasiKomisi) || 0,
      catatanPembinaan: body?.catatanPembinaan ?? null,
    }

    const saved = await saveAnnualPlanTeam(input)
    return NextResponse.json(saved)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan data pasukan kecamatan'
    console.error('Failed to save annual plan team:', error)
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  const { searchParams } = new URL(request.url)
  const id = Math.trunc(Number(searchParams.get('id')))
  const year = resolveYear(searchParams.get('year'))
  if (!id) {
    return NextResponse.json({ error: 'ID pasukan wajib diisi' }, { status: 400 })
  }

  try {
    await deleteAnnualPlanTeam(year, id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Failed to delete annual plan team:', error)
    return NextResponse.json({ error: 'Gagal menghapus data pasukan kecamatan' }, { status: 500 })
  }
}
