'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Filter, Search } from 'lucide-react'
import {
  jakartaNowYearMonth,
  type CheckpointSession,
  type FieldProspectDTO,
} from '@/lib/field-checkpoint'
import { jakartaDayKey } from '@/lib/jakarta-time'

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

export function FieldProspectManager() {
  const { year, month } = jakartaNowYearMonth()
  const [filterYear, setFilterYear] = useState(year)
  const [filterMonth, setFilterMonth] = useState(month)
  const [marketing, setMarketing] = useState('')
  const [area, setArea] = useState('')
  const [session, setSession] = useState<'' | CheckpointSession>('')
  const [prospects, setProspects] = useState<FieldProspectDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ month: String(filterMonth), year: String(filterYear) })
      if (marketing.trim()) params.set('marketing', marketing.trim())
      if (area.trim()) params.set('area', area.trim())
      const res = await fetch(`/api/field-prospects?${params.toString()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Gagal memuat data prospek')
      const data = (await res.json()) as FieldProspectDTO[]
      setProspects(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }, [filterMonth, filterYear, marketing, area])

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    return prospects.filter((p) => (session ? p.session === session : true))
  }, [prospects, session])

  const years = useMemo(() => {
    const list: number[] = []
    for (let y = year - 1; y <= year + 1; y++) list.push(y)
    return list
  }, [year])

  const areas = useMemo(() => {
    const set = new Set<string>()
    prospects.forEach((p) => {
      if (p.area?.name) set.add(p.area.name)
    })
    return Array.from(set).sort()
  }, [prospects])

  const marketings = useMemo(() => {
    const set = new Set<string>()
    prospects.forEach((p) => set.add(p.marketingName))
    return Array.from(set).sort()
  }, [prospects])

  const totalByArea = useMemo(() => {
    const map = new Map<string, number>()
    filtered.forEach((p) => {
      const key = p.area?.name ?? 'Tanpa Area'
      map.set(key, (map.get(key) ?? 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [filtered])

  const exportCsv = () => {
    const rows = [
      ['Tanggal', 'Marketing', 'Sesi', 'Area', 'Nama Prospek', 'No. HP/WA', 'Alamat', 'Paket Diminati', 'Catatan'],
      ...filtered.map((p) => [
        jakartaDayKey(new Date(p.createdAt)),
        p.marketingName,
        p.session,
        p.area?.name ?? '',
        p.name,
        p.phone,
        p.address,
        p.packageInterest ?? '',
        p.notes ?? '',
      ]),
    ]
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prospek-${filterYear}-${String(filterMonth).padStart(2, '0')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const selectClass =
    'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-400 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'

  return (
    <div className="space-y-4">
      {/* Filter */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        <div className="mb-3 flex items-center gap-2">
          <Filter className="h-4 w-4 text-gray-500" />
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">Filter</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400">Bulan</label>
            <select className={selectClass} value={filterMonth} onChange={(e) => setFilterMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400">Tahun</label>
            <select className={selectClass} value={filterYear} onChange={(e) => setFilterYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400">Sesi</label>
            <select className={selectClass} value={session} onChange={(e) => setSession(e.target.value as '' | CheckpointSession)}>
              <option value="">Semua Sesi</option>
              <option value="PAGI">Pagi</option>
              <option value="SORE">Sore</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400">Marketing</label>
            <select className={selectClass} value={marketing} onChange={(e) => setMarketing(e.target.value)}>
              <option value="">Semua Marketing</option>
              {marketings.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400">Area</label>
            <select className={selectClass} value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Semua Area</option>
              {areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Ringkasan per area */}
      {totalByArea.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="mb-3 text-sm font-bold text-gray-900 dark:text-white">
            Rekap Prospek per Area <span className="text-gray-400">({filtered.length} total)</span>
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {totalByArea.slice(0, 6).map(([areaName, count]) => (
              <div key={areaName} className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-200 truncate">{areaName}</span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  {count}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabel */}
      <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-gray-500" />
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">
              Daftar Prospek
              {loading && <span className="ml-2 text-xs font-normal text-gray-400">memuat…</span>}
            </h3>
          </div>
          <button
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          {error ? (
            <div className="px-4 py-6 text-sm text-red-600 dark:text-red-400">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
              Belum ada prospek pada periode ini.
            </div>
          ) : (
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-800/50">
                <tr>
                  {['Tanggal', 'Marketing', 'Sesi', 'Area', 'Nama Prospek', 'No. HP/WA', 'Alamat', 'Paket'].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                      {jakartaDayKey(new Date(p.createdAt))}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs font-medium text-gray-900 dark:text-gray-100">
                      {p.marketingName}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        p.session === 'PAGI'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      }`}>
                        {p.session}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                      {p.area?.name ?? '-'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs font-medium text-gray-900 dark:text-gray-100">
                      {p.name}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                      <a href={`https://wa.me/${p.phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline dark:text-blue-400">
                        {p.phone}
                      </a>
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2 text-xs text-gray-600 dark:text-gray-300" title={p.address}>
                      {p.address}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                      {p.packageInterest ?? '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
