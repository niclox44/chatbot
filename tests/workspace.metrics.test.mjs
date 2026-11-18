import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { it } from 'node:test'
import ts from 'typescript'
// Use the project's compiler so these pure-function checks also run on Node 22.
const source = await readFile(new URL('../src/lib/workspace-data.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const { salesMetrics } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const now = new Date('2026-11-04T10:00:00.000Z')
const deal = (stage, valueCents, closedAt) => ({ stage, valueCents, closedAt, createdAt: '2020-01-01T00:00:00Z' })
it('uses UTC closing dates, excludes open/out-of-range deals, and avoids creation-date attribution', () => {
  const metrics = salesMetrics([
    deal('won', 10000, '2026-10-29T00:00:00.000Z'),
    deal('won', 5000, '2026-11-04T23:59:59.999Z'),
    deal('lost', 900000, '2026-11-02T10:00:00Z'),
    deal('proposal', 800000, null),
    deal('won', 700000, '2026-10-28T23:59:59.999Z'),
    deal('won', 600000, '2026-11-05T00:00:00.000Z'),
  ], 7, now)
  assert.equal(metrics.revenue, 15000)
  assert.equal(metrics.won.length, 2)
  assert.equal(metrics.closed.length, 3)
  assert.equal(metrics.conversion, 67)
  assert.equal(metrics.ticket, 7500)
  assert.equal(metrics.buckets.reduce((sum, b) => sum + b.total, 0), 15000)
  assert.equal(metrics.buckets[0].total, 10000)
  assert.equal(metrics.buckets.at(-1).total, 5000)
})
it('represents missing conversion distinctly from zero and handles zero-value sales', () => {
  assert.equal(salesMetrics([], 30, now).conversion, null)
  assert.equal(salesMetrics([deal('lost', 1000, now.toISOString())], 30, now).conversion, 0)
  const zero = salesMetrics([deal('won', 0, now.toISOString())], 90, now)
  assert.equal(zero.revenue, 0)
  assert.equal(zero.won.length, 1)
  assert.equal(zero.conversion, 100)
})
it('buckets every included date exactly once across all supported periods', () => {
  for (const days of [7, 30, 90]) {
    const deals = Array.from({ length: days }, (_, i) => {
      const date = new Date(now); date.setUTCDate(date.getUTCDate() - i)
      return deal('won', 100, date.toISOString())
    })
    const metrics = salesMetrics(deals, days, now)
    assert.equal(metrics.revenue, days * 100)
    assert.equal(metrics.buckets.reduce((sum, b) => sum + b.total, 0), metrics.revenue)
  }
})
