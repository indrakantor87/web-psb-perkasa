'use client'

import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { Loader2, X } from 'lucide-react'

type Props = {
  onResult: (code: string) => void
  onClose: () => void
}

const SCANNER_ID = 'inventory-qr-scanner-region'

/**
 * Modal scanner QR/barcode via kamera HP.
 * Hasil scan langsung dikirim ke `onResult` dan scanner ditutup otomatis.
 */
export function InventoryQrScanner({ onResult, onClose }: Props) {
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(true)

  useEffect(() => {
    let stopped = false
    const scanner = new Html5Qrcode(SCANNER_ID)
    scannerRef.current = scanner

    Html5Qrcode.getCameras()
      .then(async (cameras) => {
        if (stopped) return
        if (cameras.length === 0) {
          setError('Tidak ditemukan kamera pada perangkat ini.')
          setStarting(false)
          return
        }
        // Prioritaskan kamera belakang bila ada.
        const backCamera =
          cameras.find((c) => /back|rear|environment|belakang/i.test(c.label)) ?? cameras[cameras.length - 1]
        try {
          await scanner.start(
            backCamera.id,
            { fps: 10, qrbox: { width: 220, height: 220 }, aspectRatio: 1.3333 },
            (decodedText) => {
              if (stopped) return
              stopped = true
              scanner
                .stop()
                .then(() => scanner.clear())
                .catch(() => undefined)
                .finally(() => onResult(decodedText))
            },
            () => {
              // Error per-frame (tidak ada QR di frame) diabaikan.
            }
          )
          if (!stopped) setStarting(false)
        } catch {
          if (!stopped) {
            setError(
              'Tidak bisa mengakses kamera. Pastikan izinkan akses kamera dan gunakan koneksi HTTPS (atau localhost).'
            )
            setStarting(false)
          }
        }
      })
      .catch(() => {
        if (!stopped) {
          setError('Tidak bisa mendeteksi kamera.')
          setStarting(false)
        }
      })

    return () => {
      stopped = true
      const s = scannerRef.current
      if (s && s.isScanning) {
        s.stop().then(() => s.clear()).catch(() => undefined)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">Scan QR Inventory</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {starting && !error ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin" /> Menyiapkan kamera...
          </div>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        ) : (
          <div
            id={SCANNER_ID}
            className="overflow-hidden rounded-xl bg-black"
            style={{ minHeight: 260 }}
          />
        )}

        <p className="mt-3 text-xs text-ink-muted">
          Arahkan kamera ke label QR pada barang. Nomor akan terbaca otomatis.
        </p>
      </div>
    </div>
  )
}
