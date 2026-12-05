'use client'

import { useState } from 'react'
import { CsDailyReportView } from '@/components/CsDailyReportView'
import { LaporanView } from '@/components/LaporanView'
import { NocDailyReportView } from '@/components/NocDailyReportView'
import { SalesDailyReportView } from '@/components/SalesDailyReportView'

type ReportTabKey = 'cs' | 'noc' | 'creator' | 'sales'

const REPORT_TABS: Array<{ key: ReportTabKey; label: string }> = [
  { key: 'cs', label: 'Customer Service' },
  { key: 'noc', label: 'NOC & Troubleshoots' },
  { key: 'creator', label: 'Digital Creator' },
  { key: 'sales', label: 'Penjualan' },
]

/**
 * Menu laporan gabungan khusus Manager Pemasaran & Pelayanan.
 * Hanya untuk membaca rekap laporan harian CS, NOC, Digital Creator, dan
 * Penjualan sehingga seluruh view ditampilkan secara read-only.
 */
export function ManagerReportsView({ userRole }: { userRole: string }) {
  const [activeTab, setActiveTab] = useState<ReportTabKey>('cs')

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Laporan Pemasaran &amp; Pelayanan</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Rekap laporan harian dari Customer Service, NOC &amp; Troubleshoots, Digital Creator, dan Penjualan.
        </p>
      </div>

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
