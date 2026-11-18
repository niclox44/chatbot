import type { Opportunity } from '../../shared/workspace'
export const euros = (cents: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(cents / 100)
export function salesMetrics(opportunities: Opportunity[], days: number, now = new Date()) {
  const end = new Date(now); end.setUTCHours(23, 59, 59, 999)
  const start = new Date(end); start.setUTCHours(0, 0, 0, 0); start.setUTCDate(start.getUTCDate() - days + 1)
  const closed = opportunities.filter(o => o.closedAt && new Date(o.closedAt) >= start && new Date(o.closedAt) <= end && (o.stage === 'won' || o.stage === 'lost'))
  const won = closed.filter(o => o.stage === 'won'), revenue = won.reduce((sum, o) => sum + o.valueCents, 0)
  const buckets = Array.from({ length: days === 7 ? 7 : 6 }, (_, index) => {
    const from = new Date(start); from.setUTCDate(from.getUTCDate() + Math.floor(index * days / (days === 7 ? 7 : 6)))
    const to = new Date(start); to.setUTCDate(to.getUTCDate() + Math.floor((index + 1) * days / (days === 7 ? 7 : 6))); to.setTime(to.getTime() - 1)
    return { label: from.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }), end: to.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }), total: won.filter(o => new Date(o.closedAt!) >= from && new Date(o.closedAt!) <= to).reduce((sum, o) => sum + o.valueCents, 0) }
  })
  return { closed, won, revenue, conversion: closed.length ? Math.round(won.length / closed.length * 100) : null, ticket: won.length ? revenue / won.length : 0, buckets }
}
export function downloadSales(opportunities: Opportunity[]) {
  const cell = (value: string | number) => `"${String(value).replace(/^[=+@\-\t\r\n]/, "'$&").replaceAll('"', '""')}"`
  const rows = [['Nombre', 'Contacto', 'Canal', 'Estado', 'Importe EUR', 'Fecha de cierre UTC'], ...opportunities.map(o => [o.name, o.handle, o.channel, o.stage, (o.valueCents / 100).toFixed(2), o.closedAt ?? ''])]
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = 'setter-ventas.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
