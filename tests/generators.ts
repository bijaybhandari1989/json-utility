import assert from 'node:assert/strict'
import { createHash, createPrivateKey, createPublicKey, pbkdf2Sync, argon2Sync } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPair, pairTypes, type PairType } from '../app/utils/keyExports'
import { apiKey, deriveKey, digest, shaSizes, totpSecret } from '../app/utils/extraGenerators'

for (const algorithm of Object.keys(shaSizes) as (keyof typeof shaSizes)[]) {
  const bytes = new TextEncoder().encode('hello')
  assert.equal(Buffer.from(await digest(algorithm, bytes)).toString('hex'), createHash(algorithm).update(bytes).digest('hex'))
}

const [key, hash] = await apiKey('test_')
assert.equal(hash!.value, createHash('sha256').update(key!.value).digest('hex'))
const [secret, uri] = totpSecret('Test & Co', 'a+b@example.com')
assert.match(secret!.value, /^[A-Z2-7]{32}$/)
assert.equal(new URL(uri!.value).searchParams.get('secret'), secret!.value)
const salt = Buffer.alloc(16, 1)
const expected = [
  pbkdf2Sync('demo', salt, 600000, 32, 'sha256'),
  argon2Sync('argon2id', { message: 'demo', nonce: salt, memory: 65536, passes: 3, parallelism: 1, tagLength: 32 }),
]
for (const method of ['PBKDF2', 'Argon2id'] as const) {
  const [derived] = await deriveKey('demo', method, salt.toString('hex'))
  assert.equal(derived!.value, expected.shift()!.toString('hex'))
}

for (const type of Object.keys(pairTypes) as PairType[]) {
  const [pub, priv] = await createPair(type, 2048, 'JWKS', '')
  const jwks = JSON.parse(pub!.value)
  const jwk = JSON.parse(priv!.value)
  assert.equal(jwks.keys[0].d, undefined)
  assert.equal(jwks.keys[0].kid, jwk.kid)
  const privateKey = createPrivateKey({ key: jwk, format: 'jwk' })
  assert.ok(createPublicKey(privateKey).equals(createPublicKey({ key: jwks.keys[0], format: 'jwk' })))
}
for (const format of ['DER', 'PEM'] as const) {
  const [pub, priv] = await createPair('ES384', 2048, format, 'test')
  const key = format === 'DER' ? Buffer.from(priv!.value, 'base64') : priv!.value
  const parsed = createPrivateKey({ key, format: format === 'DER' ? 'der' : 'pem', type: 'pkcs8', passphrase: 'test' })
  const exported = createPublicKey(parsed).export({ type: 'spki', format: 'der' })
  const expected = format === 'DER' ? Buffer.from(pub!.value, 'base64') : createPublicKey(pub!.value).export({ type: 'spki', format: 'der' })
  assert.deepEqual(exported, expected)
}

const folder = mkdtempSync(join(tmpdir(), 'generator-test-'))
try {
  const [pub, priv, fp] = await createPair('EdDSA', 256, 'OpenSSH', '')
  const file = join(folder, 'id_ed25519')
  writeFileSync(file, priv!.value, { mode: 0o600 })
  assert.equal(execFileSync('ssh-keygen', ['-y', '-f', file], { encoding: 'utf8' }).trim(), pub!.value)
  assert.ok(execFileSync('ssh-keygen', ['-lf', file], { encoding: 'utf8' }).includes(fp!.value))
} finally {
  rmSync(folder, { recursive: true })
}
console.log('Generator checks passed')
