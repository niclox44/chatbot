import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [emailInput, name, company, originInput, target, ...extra] = process.argv.slice(2)
let origin
try { origin = new URL(originInput) } catch { /* Validated below. */ }
const email = emailInput?.trim().toLowerCase()
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name?.trim() || name.length > 120 || !company?.trim() || company.length > 120 || !['--local', '--remote'].includes(target) || extra.length || !origin || !(origin.protocol === 'https:' || (target === '--local' && origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) {
  console.error('Uso: npm run admin:invite -- correo@empresa.com "Nombre" "Empresa" https://tu-dominio.com --local|--remote')
  process.exit(1)
}
const root = fileURLToPath(new URL('../', import.meta.url))
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
const token = randomBytes(32).toString('hex')
const digest = createHash('sha256').update(token).digest('hex')
const literal = value => `'${String(value).replaceAll("'", "''")}'`
const directory = mkdtempSync(join(tmpdir(), 'setter-admin-invite-'))
const path = join(directory, 'invite.sql')
const id = randomUUID()
const sql = `UPDATE invitations SET expires_at=0 WHERE email=${literal(email)} AND used_at IS NULL;
INSERT INTO invitations(id, token_hash, email, name, company_name, platform_role, expires_at)
SELECT ${literal(id)}, ${literal(digest)}, ${literal(email)}, ${literal(name.trim())}, ${literal(company.trim())}, 'admin', ${Date.now() + 72 * 3600000}
WHERE NOT EXISTS (SELECT 1 FROM user WHERE lower(email)=${literal(email)});
SELECT id FROM invitations WHERE id=${literal(id)};`
try {
  writeFileSync(path, sql, { mode: 0o600 })
  const result = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'setter-db', target, '--file', path, '--json'], { cwd: root, encoding: 'utf8' })
  if (result.status !== 0) throw new Error('No se pudo crear la invitación. Comprueba la conexión y las migraciones de D1.')
  if (!result.stdout.includes(id)) throw new Error('Ya existe una cuenta con ese email. Usa admin:create para promoverla.')
  console.log(`Invitación de administrador (72 horas, un solo uso):\n${origin.origin}/invitacion#${token}\nGuarda el enlace en privado. No se ha enviado ningún email.`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally { rmSync(directory, { recursive: true, force: true }) }
