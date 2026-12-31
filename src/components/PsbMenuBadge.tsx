'use client'

import { useEffect, useState } from 'react'
import { clsx } from 'clsx'

export type PsbBadgeKind = 'technician-today' | 'psb-open' | 'trouble-open' | 'dismantle-open'

type PsbBadgeSummary = { pendingToday: number; pendingAll: number; unassigned: number }
type NavBadgeCounts = { psb: number; trouble: number; dismantle: number }

// Cache modul-level: komponen ini dipakai di beberapa navigasi sekaligus,
// jadi API ringkasan cukup dipanggil sekali per pemuatan halaman.
let cachedSummary: PsbBadgeSummary | null = null
let summaryInflight: Promise<PsbBadgeSummary | null> | null = null

let cachedNavCounts: NavBadgeCounts | null = null
let navCountsInflight: Promise<NavBadgeCounts | null> | null = null

function loadSummary(): Promise<PsbBadgeSummary | null> {
  if (cachedSummary) return Promise.resolve(cachedSummary)
  if (!summaryInflight) {
    summaryInflight = fetch('/api/psb-tickets/summary', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        cachedSummary = data
        return data
      })
      .catch(() => null)
      .finally(() => {
        summaryInflight = null
      })
  }
  return summaryInflight
}

function loadNavCounts(): Promise<NavBadgeCounts | null> {
  if (cachedNavCounts) return Promise.resolve(cachedNavCounts)
  if (!navCountsInflight) {
    navCountsInflight = fetch('/api/ticketing/nav-counts', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        cachedNavCounts = data
        return data
      })
      .catch(() => null)
      .finally(() => {
        navCountsInflight = null
      })
  }
  return navCountsInflight
}

/** Badge jumlah pada entri menu. Tidak menampilkan apa pun bila nilainya 0. */
export function PsbMenuBadge({ kind, className }: { kind: PsbBadgeKind; className?: string }) {
  const isTechnicianKind = kind === 'technician-today'
  const [summary, setSummary] = useState<PsbBadgeSummary | null>(cachedSummary)
  const [navCounts, setNavCounts] = useState<NavBadgeCounts | null>(cachedNavCounts)

  useEffect(() => {
    let active = true
    if (isTechnicianKind) {
      loadSummary().then((data) => {
        if (!active) return
        setSummary(data)
      })
    } else {
      loadNavCounts().then((data) => {
        if (!active) return
        setNavCounts(data)
      })
    }
    return () => {
      active = false
    }
  }, [isTechnicianKind])

  const value = isTechnicianKind
    ? summary?.pendingToday ?? 0
    : navCounts
      ? kind === 'psb-open'
        ? navCounts.psb
        : kind === 'trouble-open'
          ? navCounts.trouble
          : navCounts.dismantle
      : 0
  if (!value || value <= 0) return null

  return (
    <span
      className={clsx(
        'inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white',
        className
      )}
    >
      {value > 99 ? '99+' : value}
    </span>
  )
}
