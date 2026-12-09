'use client'

import { useState } from 'react'
import { CalendarDays, Download, Loader2 } from 'lucide-react'
import { CsDailyReportView } from '@/components/CsDailyReportView'
import { LaporanView } from '@/components/LaporanView'
import { NocDailyReportView } from '@/components/NocDailyReportView'
import { SalesDailyReportView } from '@/components/SalesDailyReportView'
import { exportManagerReportsWorkbook } from '@/lib/manager-report-export'

type ReportTabKey = 'cs' | 'noc' | 'creator' | 'sales'

const REPORT_TABS: Array<{ key: ReportTabKey; label: string }> = [
  { key: 'cs', label: 'Customer Service' },
  { key: 'noc', label: 'NOC & Troubleshoots' },
  { key: 'creator', label: 'Digital Creator' },
  { key: 'sales', label: 'Penjualan' },
]

const now = new Date()
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

/**
 * Menu laporan gabungan khusus Manager Pemasaran & Pelayanan.
 * Hanya untuk membaca rekap laporan harian CS, NOC, Digital Creator, dan
 * Penjualan sehingga seluruh view ditampilkan secara read-only.
 */
export function ManagerReportsView({ userRole }: { userRole: string }) {
  const [activeTab, setActiveTab] = useState<ReportTabKey>('cs')
  const [month, setMonth] = useState(currentMonth)
  const [isExporting, setIsExporting] = useState(false)
  const [error, setError] = useState('')

  const handleExport = async () => {
    if (isExporting) return
    setIsExporting(true)
    setError('')
    try {
      await exportManagerReportsWorkbook(month)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor laporan.')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Laporan Pemasaran &amp; Pelayanan</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Rekap laporan harian dari Customer Service, NOC &amp; Troubleshoots, Digital Creator, dan Penjualan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs">
            <CalendarDays className="h-4 w-4 text-ink-muted" />
            <span className="sr-only">Pilih bulan laporan</span>
            <input
              aria-label="Pilih bulan laporan"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value || currentMonth)}
              className="bg-transparent font-semibold text-ink outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={isExporting}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {isExporting ? 'Menyiapkan...' : 'Export Excel'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Pilih laporan"
        className="flex flex-wrap gap-2 rounded-xl border border-line bg-surface p-1.5"
      >
        {REPORT_TABS.map((tab) => {
          const active = tab.key === activeTab
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={
                active
                  ? 'flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white'
                  : 'flex-1 rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink'
              }
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <div role="tabpanel">
        {activeTab === 'cs' && <CsDailyReportView readOnly />}
        {activeTab === 'noc' && <NocDailyReportView readOnly />}
        {activeTab === 'creator' && <LaporanView userRole={userRole} readOnly />}
        {activeTab === 'sales' && <SalesDailyReportView readOnly />}
      </div>
    </div>
  )
}
