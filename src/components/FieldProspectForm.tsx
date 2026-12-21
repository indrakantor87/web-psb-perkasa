'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Plus, User, Phone, MapPin, Package } from 'lucide-react'
import {
  type FieldProspectDTO,
  jakartaTodayKey,
} from '@/lib/field-checkpoint'

type FormState = {
  name: string
  phone: string
  address: string
  packageInterest: string
  notes: string
}

const EMPTY_FORM: FormState = {
  name: '',
  phone: '',
  address: '',
  packageInterest: '',
  notes: '',
}

export function FieldProspectForm() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [todayCount, setTodayCount] = useState<number>(0)

  const today = jakartaTodayKey()

  const loadTodayCount = useCallback(async () => {
    try {
      const res = await fetch(`/api/field-prospects?date=${today}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as FieldProspectDTO[]
      setTodayCount(data.length)
    } catch {
      /* abaikan */
    }
  }, [today])

  useEffect(() => {
    loadTodayCount()
  }, [loadTodayCount])

  const update = (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch('/api/field-prospects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error ?? 'Gagal menyimpan prospek')
      setForm(EMPTY_FORM)
      setSuccess(`Prospek "${data.name ?? ''}" berhasil disimpan.`)
      await loadTodayCount()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Terjadi kesalahan')
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm transition focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
  const labelClass = 'mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300'

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-gray-900 dark:text-white">Input Prospek Baru</h2>
          <p className="text-xs text-gray-500">
            {today} · Area otomatis sesuai penugasan hari ini
            {todayCount > 0 && ` · ${todayCount} prospek hari ini`}
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className={labelClass}>
            <User className="mr-1 inline h-3.5 w-3.5" /> Nama Prospek <span className="text-red-500">*</span>
          </label>
          <input
            className={inputClass}
            value={form.name}
            onChange={update('name')}
            placeholder="Nama calon pelanggan"
            maxLength={100}
            required
          />
        </div>

        <div>
          <label className={labelClass}>
            <Phone className="mr-1 inline h-3.5 w-3.5" /> No. HP / WhatsApp <span className="text-red-500">*</span>
          </label>
          <input
            className={inputClass}
            value={form.phone}
            onChange={update('phone')}
            placeholder="08xxxxxxxxxx"
            inputMode="tel"
            maxLength={20}
            required
          />
        </div>

        <div>
          <label className={labelClass}>
            <MapPin className="mr-1 inline h-3.5 w-3.5" /> Alamat <span className="text-red-500">*</span>
          </label>
          <textarea
            className={inputClass}
            value={form.address}
            onChange={update('address')}
            placeholder="Alamat lengkap calon pelanggan"
            rows={2}
            maxLength={300}
            required
          />
        </div>

        <div>
          <label className={labelClass}>
            <Package className="mr-1 inline h-3.5 w-3.5" /> Paket Diminati
          </label>
          <input
            className={inputClass}
            value={form.packageInterest}
            onChange={update('packageInterest')}
            placeholder="mis. PSB 10 Mbps, 20 Mbps"
            maxLength={100}
          />
        </div>

        <div>
          <label className={labelClass}>Catatan (opsional)</label>
          <textarea
            className={inputClass}
            value={form.notes}
            onChange={update('notes')}
            placeholder="Catatan tambahan"
            rows={2}
            maxLength={500}
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Simpan Prospek
          </button>
        </div>
      </form>
    </div>
  )
}
