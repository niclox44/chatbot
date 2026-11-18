const encoder = new TextEncoder()
export function credentialsAvailable(env: Env): boolean { return /^[a-f0-9]{64}$/i.test(env.INTEGRATION_ENCRYPTION_KEY ?? '') }
async function key(env: Env) {
  if (!credentialsAvailable(env)) throw new Error('Integration encryption is not configured')
  const bytes = Uint8Array.from(env.INTEGRATION_ENCRYPTION_KEY.match(/../g)!, part => parseInt(part, 16))
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
export async function encryptCredentials(env: Env, value: unknown, tenant: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(tenant) }, await key(env), encoder.encode(JSON.stringify(value)))
  return `${btoa(String.fromCharCode(...iv))}.${btoa(String.fromCharCode(...new Uint8Array(encrypted)))}`
}
export async function decryptCredentials<T>(env: Env, value: string, tenant: string): Promise<T> {
  const [iv, ciphertext] = value.split('.').map(part => Uint8Array.from(atob(part), char => char.charCodeAt(0)))
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(tenant) }, await key(env), ciphertext)
  return JSON.parse(new TextDecoder().decode(decrypted)) as T
}
export async function secretMatches(actual: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([actual, expected].map(value => crypto.subtle.digest('SHA-256', encoder.encode(value))))
  return crypto.subtle.timingSafeEqual(a, b)
}
export async function validSignature(body: string, signature: string, secret: string): Promise<boolean> {
  if (!/^sha256=[a-f0-9]{64}$/i.test(signature)) return false
  const hmac = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const bytes = Uint8Array.from(signature.slice(7).match(/../g)!, part => parseInt(part, 16))
  return crypto.subtle.verify('HMAC', hmac, bytes, encoder.encode(body))
}
