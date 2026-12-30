'use client'

import { useEffect, useState } from 'react'
import { clsx } from 'clsx'

export type PsbBadgeKind = 'technician-today' | 'cs-unassigned'

type PsbBadgeCounts = { pendingToday: number; pendingAll: number; unassigned: number }

// Cache modul-level: komponen ini dipakai di beberapa navigasi sekaligus,
// jadi API ringkasan cukup dipanggil sekali per pemuatan halaman.
let cachedCounts: PsbBadgeCounts | null = null
let inflight: Promise<PsbBadgeCounts | null> | null = null

function loadCounts(): Promise<PsbBadgeCounts | null> {
  if (cachedCounts) return Promise.resolve(cachedCounts)
  if (!inflight) {
    inflight = fetch('/api/psb-tickets/summary', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        cachedCounts = data
        return data
      })
      .catch(() => null)
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

/** Badge jumlah pada entri menu. Tidak menampilkan apa pun bila nilainya 0. */
export function PsbMenuBadge({ kind, className }: { kind: PsbBadgeKind; className?: string }) {
  const [counts, setCounts] = useState<PsbBadgeCounts | null>(cachedCounts)

  useEffect(() => {
    let active = true
    loadCounts().then((data) => {
      if (active) setCounts(data)
    })
    return () => {
      active = false
    }
  }, [])

  const value = counts ? (kind === 'cs-unassigned' ? counts.unassigned : counts.pendingToday) : 0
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
