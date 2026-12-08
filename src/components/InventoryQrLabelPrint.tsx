'use client'

import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { Loader2, Printer, X } from 'lucide-react'

export type InventoryQrItem = {
  code: string
  name: string
}

type Props = {
  items: InventoryQrItem[]
  onClose: () => void
}

/**
 * Halaman cetak label QR inventory ukuran 40 x 30 mm.
 * Nomor inventory ditampilkan sebagai teks di bawah QR agar bisa dibaca manual.
 */
export function InventoryQrLabelPrint({ items, onClose }: Props) {
  const [svgs, setSvgs] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function generate() {
      const map: Record<string, string> = {}
      for (const item of items) {
        const key = `${item.code}::${item.name}`
        if (!map[key]) {
          try {
            map[key] = await QRCode.toString(item.code, { type: 'svg', margin: 1, width: 320 })
          } catch {
            map[key] = ''
          }
        }
      }
      if (!cancelled) {
        setSvgs(map)
        setLoading(false)
      }
    }
    void generate()
    return () => {
      cancelled = true
    }
  }, [items])

  const labels = useMemo(() => items, [items])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/50 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Cetak Label QR Inventory</h2>
          <p className="text-xs text-ink-muted">{labels.length} label · ukuran 40 × 30 mm</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
            onClick={() => window.print()}
            disabled={loading}
          >
            <Printer className="h-4 w-4" /> Cetak
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-slate-200 p-6 print:bg-white print:p-0">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin" /> Membuat QR code...
          </div>
        ) : (
          <div className="inventory-qr-sheet mx-auto">
            {labels.map((item, index) => {
              const key = `${item.code}::${item.name}`
              const svg = svgs[key] || ''
              return (
                <div key={`${key}-${index}`} className="inventory-qr-label">
                  <div
                    className="inventory-qr-image"
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                  <div className="inventory-qr-text">{item.code}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <style>{`
        .inventory-qr-sheet {
          display: grid;
          grid-template-columns: repeat(4, 40mm);
          gap: 0;
          width: max-content;
          background: white;
        }
        .inventory-qr-label {
          width: 40mm;
          height: 30mm;
          box-sizing: border-box;
          padding: 1.5mm;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          border: 1px dashed #cbd5e1;
          page-break-inside: avoid;
        }
        .inventory-qr-image {
          width: 18mm;
          height: 18mm;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .inventory-qr-image svg {
          width: 100%;
          height: 100%;
        }
        .inventory-qr-text {
          margin-top: 1mm;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 9px;
          line-height: 1.1;
          font-weight: 700;
          text-align: center;
          word-break: break-all;
          color: #0f172a;
          max-width: 100%;
          overflow: hidden;
        }
        @media print {
          body * { visibility: hidden; }
          .inventory-qr-sheet, .inventory-qr-sheet * { visibility: visible; }
          .inventory-qr-sheet {
            position: absolute;
            left: 0;
            top: 0;
            margin: 0;
          }
          .inventory-qr-label {
            border: none;
          }
          @page {
            size: A4;
            margin: 10mm;
          }
        }
      `}</style>
    </div>
  )
}
