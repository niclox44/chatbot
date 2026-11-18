import assert from 'node:assert/strict'
import { randomBytes, randomUUID, createHmac } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { after, before, describe, it } from 'node:test'
import { hashPassword } from 'better-auth/crypto'
import { WorkerFixture, sessionCookie, sqlLiteral } from './helpers/worker-fixture.mjs'

describe('Meta and Claude on real local D1 + Durable Objects with isolated provider mocks', { concurrency: false, timeout: 180000 }, () => {
  const appSecret = 'a'.repeat(32), verifyToken = 'test-verification-token-123456789', accessToken = 'test-meta-token-valid-123456789'
  const worker = new WorkerFixture({ main: 'tests/helpers/provider-worker.ts', secrets: { ANTHROPIC_API_KEY: 'test-anthropic-key', INTEGRATION_ENCRYPTION_KEY: randomBytes(32).toString('hex') } })
  let alice, bob, whatsapp, instagram
  const api = (path, options = {}) => worker.request(`/api/client${path}`, { cookie: alice?.cookie, ...options })
  async function seed(name) {
    const id = randomUUID(), now = Date.now(), email = `${name}@example.invalid`, hash = await hashPassword(worker.password)
    await worker.sql(`INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,company_name) VALUES (${sqlLiteral(id)},${sqlLiteral(name)},${sqlLiteral(email)},0,${now},${now},'Marca Test');
      INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES (${sqlLiteral(randomUUID())},${sqlLiteral(id)},'credential',${sqlLiteral(id)},${sqlLiteral(hash)},${now},${now});`)
    const response = await worker.request('/api/auth/sign-in/email', { method: 'POST', json: { email, password: worker.password } })
    assert.equal(response.status, 200)
    return { id, cookie: sessionCookie(response).value }
  }
  const credentials = externalId => ({ externalId, accessToken, appSecret, verifyToken, version: 0 })
  async function configure(mode = 'copilot') {
    const current = await (await api('/workspace')).json()
    const response = await api('/config', { method: 'PUT', json: { config: { ...current.config, brandName: 'Marca Test', description: 'Productos de prueba.', automation: { ...current.config.automation, mode } }, version: current.version } })
    assert.equal(response.status, 200)
  }
  async function verify(connection) {
    const response = await worker.request(`/api/webhooks/meta/${connection.id}?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=123456`, { origin: null })
    assert.equal(response.status, 200); assert.equal(await response.text(), '123456')
  }
  function payload(connection, peer, text, { id = randomUUID(), timestamp = Date.now(), echo = false, externalId = connection.externalId } = {}) {
    return connection.channel === 'whatsapp'
      ? { object: 'whatsapp_business_account', entry: [{ id: '12345', changes: [{ field: 'messages', value: { metadata: { phone_number_id: externalId }, messages: [{ id, from: peer, timestamp: String(Math.floor(timestamp / 1000)), type: 'text', text: { body: text } }] } }] }] }
      : { object: 'instagram', entry: [{ id: externalId, messaging: [{ sender: { id: peer }, recipient: { id: externalId }, timestamp, message: { mid: id, text, is_echo: echo } }] }] }
  }
  function webhook(connection, body, signature) {
    const signed = signature ?? `sha256=${createHmac('sha256', appSecret).update(JSON.stringify(body)).digest('hex')}`
    return worker.request(`/api/webhooks/meta/${connection.id}`, { method: 'POST', origin: null, json: body, headers: { 'X-Hub-Signature-256': signed } })
  }
  async function conversation(peer) {
    const list = await (await api('/conversations')).json()
    return list.find(row => row.peer === peer)
  }
  async function waitMessage(peer, expected) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const conv = await conversation(peer)
      if (conv) {
        const messages = await (await api(`/conversations/${conv.id}`)).json(), last = messages.at(-1)
        if (last && expected.includes(last.status)) return { conv: await conversation(peer), messages, last }
      }
      await delay(150)
    }
    throw new Error(`Timed out waiting for ${peer}: ${expected}`)
  }
  before(async () => { await worker.start(); alice = await seed('alice'); bob = await seed('bob'); await configure() })
  after(async () => { await worker.stop() })

  it('requires active client authentication and protects all credential mutations with CSRF', async () => {
    assert.equal((await api('/integrations', { cookie: undefined })).status, 401)
    assert.equal((await api('/conversations', { cookie: undefined })).status, 401)
    assert.equal((await api('/integrations/whatsapp', { method: 'PUT', origin: 'https://attacker.invalid', json: credentials('123456789') })).status, 403)
    assert.equal((await api('/integrations/manual', { method: 'PUT', json: credentials('123456789') })).status, 400)
    assert.equal((await api('/integrations/whatsapp', { method: 'PUT', json: credentials('https://attacker.invalid') })).status, 400)
  })
  it('validates provider credentials, encrypts secrets and never returns them to the browser', async () => {
    assert.equal((await api('/integrations/whatsapp', { method: 'PUT', json: { ...credentials('123456789'), accessToken: 'invalid-token-123456789' } })).status, 400)
    for (const [channel, id] of [['whatsapp', '123456789'], ['instagram', '178414000000001']]) {
      const response = await api(`/integrations/${channel}`, { method: 'PUT', json: credentials(id) })
      assert.equal(response.status, 200, await response.clone().text())
      const saved = await response.json()
      if (channel === 'whatsapp') whatsapp = saved; else instagram = saved
      assert.equal(saved.verifiedAt, null)
      assert.equal(saved.webhookUrl, `${worker.origin}/api/webhooks/meta/${saved.id}`)
      for (const secret of [appSecret, accessToken, verifyToken]) assert.ok(!JSON.stringify(saved).includes(secret))
    }
    const stored = await worker.sql('SELECT credentials FROM meta_integrations;')
    for (const secret of [appSecret, accessToken, verifyToken]) assert.ok(!stored.includes(secret))
    const other = await (await api('/integrations', { cookie: bob.cookie })).json()
    assert.deepEqual(other.integrations, [])
    assert.equal((await api('/integrations/whatsapp', { cookie: bob.cookie, method: 'PUT', json: credentials('123456789') })).status, 409)
    assert.equal((await api('/integrations/whatsapp', { method: 'PUT', json: credentials('123456789') })).status, 409)
    assert.equal((await api('/integrations/whatsapp', { cookie: bob.cookie, method: 'DELETE', json: { version: 1 } })).status, 409)
  })
  it('verifies the challenge and authenticates webhook raw-body signatures without a browser Origin', async () => {
    assert.equal((await worker.request(`/api/webhooks/meta/${whatsapp.id}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc`, { origin: null })).status, 403)
    await verify(whatsapp); await verify(instagram)
    const bad = payload(whatsapp, '34600000001', 'Forged')
    assert.equal((await webhook(whatsapp, bad, 'sha256=' + '0'.repeat(64))).status, 403)
    const valid = `sha256=${createHmac('sha256', appSecret).update(JSON.stringify(bad)).digest('hex')}`
    assert.equal((await webhook(whatsapp, { ...bad, extra: 'tampered' }, valid)).status, 403)
    assert.deepEqual((await (await api('/workspace')).json()).channels, { instagram: true, whatsapp: true })
  })
  it('uses Claude Sonnet with the saved training and handles provider outages explicitly', async () => {
    const success = await api('/preview', { method: 'POST', json: { messages: [{ role: 'user', content: 'Hola' }] } })
    assert.equal(success.status, 200); assert.equal((await success.json()).message, 'Respuesta de Claude para la prueba.')
    assert.equal((await api('/preview', { method: 'POST', json: { messages: [{ role: 'user', content: 'provider-error' }] } })).status, 503)
  })
  it('deduplicates WhatsApp retries, persists drafts, isolates history and prevents double sends', async () => {
    const body = payload(whatsapp, '34600000001', 'Hola WhatsApp')
    assert.equal((await webhook(whatsapp, body)).status, 200)
    assert.equal((await webhook(whatsapp, body)).status, 200)
    const { conv, messages, last } = await waitMessage('34600000001', ['draft'])
    assert.equal(messages.length, 1); assert.equal(last.reply, 'Respuesta: Hola WhatsApp')
    assert.deepEqual(await (await api(`/conversations/${conv.id}`, { cookie: bob.cookie })).json(), [])
    assert.equal((await api(`/conversations/${conv.id}/reply`, { cookie: bob.cookie, method: 'POST', json: { messageId: last.id, text: 'Stolen' } })).status, 409)
    const send = () => api(`/conversations/${conv.id}/reply`, { method: 'POST', json: { messageId: last.id, text: 'Respuesta revisada' } })
    const results = await Promise.all([send(), send()])
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
    const sent = await waitMessage('34600000001', ['accepted'])
    assert.equal(sent.last.providerId, 'wamid.outgoing.test'); assert.equal(sent.conv.paused, true)
  })
  it('ignores wrong assets and Instagram echoes and sends automatic Instagram replies', async () => {
    await configure('auto')
    assert.equal((await webhook(instagram, payload(instagram, '987000001', 'Echo', { echo: true }))).status, 200)
    assert.equal((await webhook(whatsapp, payload(whatsapp, '987000002', 'Wrong asset', { externalId: '99999' }))).status, 200)
    assert.equal(await conversation('987000001'), undefined); assert.equal(await conversation('987000002'), undefined)
    assert.equal((await webhook(instagram, payload(instagram, '987000003', 'Hola Instagram'))).status, 200)
    const sent = await waitMessage('987000003', ['accepted'])
    assert.equal(sent.last.providerId, 'ig.outgoing.test'); assert.equal(sent.conv.paused, false)
  })
  it('pauses automatic responses for human handoff and respects the 24-hour window', async () => {
    await webhook(whatsapp, payload(whatsapp, '34600000002', 'Quiero hablar con una persona'))
    const handoff = await waitMessage('34600000002', ['human'])
    assert.equal(handoff.conv.paused, true); assert.equal(handoff.last.providerId, null)
    await webhook(whatsapp, payload(whatsapp, '34600000003', 'Mensaje antiguo', { timestamp: Date.now() - 25 * 3600000 }))
    const expired = await waitMessage('34600000003', ['human'])
    assert.equal((await api(`/conversations/${expired.conv.id}/reply`, { method: 'POST', json: { messageId: expired.last.id, text: 'Fuera de ventana' } })).status, 409)
  })
  it('preserves unconfirmed sends without retrying and permits correction after explicit rejection', async () => {
    await configure('copilot')
    await webhook(whatsapp, payload(whatsapp, '34600000004', 'Revisar envío'))
    const { conv, last } = await waitMessage('34600000004', ['draft'])
    const send = text => api(`/conversations/${conv.id}/reply`, { method: 'POST', json: { messageId: last.id, text } })
    assert.equal((await send('reject-send')).status, 409)
    await waitMessage('34600000004', ['failed'])
    assert.equal((await send('uncertain-send')).status, 409)
    await waitMessage('34600000004', ['uncertain'])
    assert.equal((await send('retry')).status, 409)
  })
  it('does not accept messages into suspended tenants and disconnecting invalidates callbacks', async () => {
    const before = await (await api('/conversations')).json()
    await worker.sql(`UPDATE profiles SET status = 'suspended' WHERE user_id = ${sqlLiteral(alice.id)};`)
    assert.equal((await webhook(whatsapp, payload(whatsapp, '34600000005', 'Suspended'))).status, 200)
    assert.ok([401, 403].includes((await api('/integrations')).status))
    await worker.sql(`UPDATE profiles SET status = 'active' WHERE user_id = ${sqlLiteral(alice.id)};`)
    const login = await worker.request('/api/auth/sign-in/email', { method: 'POST', json: { email: 'alice@example.invalid', password: worker.password } })
    alice.cookie = sessionCookie(login).value
    assert.deepEqual(await (await api('/conversations')).json(), before)
    assert.equal((await api('/integrations/whatsapp', { method: 'DELETE', json: { version: 1 } })).status, 200)
    assert.equal((await webhook(whatsapp, payload(whatsapp, '34600000006', 'Disconnected'))).status, 404)
    assert.equal((await (await api('/workspace')).json()).channels.whatsapp, false)
  })
})
