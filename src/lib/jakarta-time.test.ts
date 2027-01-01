import assert from 'node:assert/strict'
import test from 'node:test'
import {
  jakartaDateFromDMY,
  jakartaMonthRange,
  jakartaMonthStartOffset,
} from '@/lib/jakarta-time'

test('jakartaMonthRange memakai batas bulan zona Asia/Jakarta', () => {
  const { start, end } = jakartaMonthRange(2027, 1)
  assert.equal(start.toISOString(), '2026-12-31T17:00:00.000Z')
  assert.equal(end.toISOString(), '2027-01-31T17:00:00.000Z')
})

test('jakartaMonthStartOffset mengambil awal bulan sebelumnya untuk carry-over', () => {
  // Januari 2027 -> Desember 2026
  assert.equal(jakartaMonthStartOffset(2027, 1, 1).toISOString(), '2026-11-30T17:00:00.000Z')
  // Maret 2026 -> Februari 2026 (bukan Januari)
  assert.equal(jakartaMonthStartOffset(2026, 3, 1).toISOString(), '2026-01-31T17:00:00.000Z')
  // Dua bulan sebelumnya
  assert.equal(jakartaMonthStartOffset(2027, 1, 2).toISOString(), '2026-10-31T17:00:00.000Z')
})

test('jakartaDateFromDMY memetakan tanggal kalender Jakarta ke tengah malam WIB', () => {
  assert.equal(jakartaDateFromDMY(25, 6, 2025).toISOString(), '2025-06-24T17:00:00.000Z')
})
