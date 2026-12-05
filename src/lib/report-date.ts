const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

export function toReportDateKey(date: string) {
  return date.slice(0, 10)
}

export function formatReportDate(date: string) {
  const [year, month, day] = toReportDateKey(date).split('-')
  return `${day}/${month}/${year}`
}

export function getReportWeekday(date: string) {
  const dateKey = toReportDateKey(date)
  const weekday = new Date(`${dateKey}T00:00:00Z`).getUTCDay()
  return DAY_NAMES[weekday]
}
