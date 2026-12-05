import assert from 'node:assert/strict'
import test from 'node:test'
import { formatReportDate, getReportWeekday, toReportDateKey } from '@/lib/report-date'

test('tanggal laporan diringkas dari timestamp ISO tanpa mengubah tanggal kalender', () => {
  const timestamp = '2026-12-01T00:00:00.000Z'

  assert.equal(toReportDateKey(timestamp), '2026-12-01')
  assert.equal(formatReportDate(timestamp), '01/12/2026')
  assert.equal(getReportWeekday(timestamp), 'Selasa')
})

test('tanggal laporan date-only tetap diformat dengan benar', () => {
  assert.equal(toReportDateKey('2026-12-05'), '2026-12-05')
  assert.equal(formatReportDate('2026-12-05'), '05/12/2026')
  assert.equal(getReportWeekday('2026-12-05'), 'Sabtu')
})
