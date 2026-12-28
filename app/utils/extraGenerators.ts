import { base32nopad, utf8 } from '@scure/base'
import { derivePbkdf2 } from './keyExports'
import { encodeRandomBytes, randomBytes } from './randomValues'

export const shaSizes = {
  'SHA-256': 32, 'SHA-384': 48, 'SHA-512': 64,
  'SHA3-224': 28, 'SHA3-256': 32, 'SHA3-384': 48, 'SHA3-512': 64,
} as const

export async function digest(algorithm: keyof typeof shaSizes, bytes: Uint8Array<ArrayBuffer>) {
  if (algorithm.startsWith('SHA3-')) {
    const { sha3_224, sha3_256, sha3_384, sha3_512 } = await import('@noble/hashes/sha3.js')
    const hashes = { 'SHA3-224': sha3_224, 'SHA3-256': sha3_256, 'SHA3-384': sha3_384, 'SHA3-512': sha3_512 }
    return hashes[algorithm as keyof typeof hashes](bytes)
  }
  return new Uint8Array(await crypto.subtle.digest(algorithm, bytes))
}

export async function apiKey(prefix: string) {
  const value = prefix + encodeRandomBytes(randomBytes(32), 'base64url')
  const hash = await digest('SHA-256', new TextEncoder().encode(value))
  return [{ label: 'API key', value }, { label: 'Key hash (SHA-256, hex)', value: encodeRandomBytes(hash, 'hex') }]
}

export function totpSecret(issuer: string, account: string) {
  const value = base32nopad.encode(randomBytes(20))
  const service = encodeURIComponent(issuer)
  const uri = `otpauth://totp/${service}:${encodeURIComponent(account)}?secret=${value}&issuer=${service}&algorithm=SHA1&digits=6&period=30`
  return [{ label: 'TOTP secret (Base32)', value }, { label: 'Authenticator setup URI', value: uri }]
}

export async function deriveKey(password: string, method: 'Argon2id' | 'PBKDF2', saltHex: string) {
  if (saltHex && !/^[0-9a-f]{32}$/i.test(saltHex)) throw new Error('Enter exactly 32 hexadecimal characters for the salt.')
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g)!, part => parseInt(part, 16)) : randomBytes(16)
  const bytes = method === 'PBKDF2'
    ? await derivePbkdf2(password, salt)
    : await (await import('@noble/hashes/argon2.js')).argon2idAsync(utf8.decode(password), salt, { m: 65536, t: 3, p: 1, dkLen: 32 })
  return [
    { label: `${method} key (256 bits, hex)`, value: encodeRandomBytes(bytes, 'hex') },
    { label: 'Salt (hex)', value: encodeRandomBytes(salt, 'hex') },
  ]
}
