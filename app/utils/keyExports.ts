import { base64, base64urlnopad, utf8 } from '@scure/base'
import { concatBytes } from '@noble/hashes/utils.js'
import { calculateJwkThumbprint } from 'jose'

export interface GeneratedValue {
  label: string
  value: string
  entropy?: number
  filename?: string
  binary?: boolean
}

export const pairTypes = {
  ES256: 'ECDSA P-256 (ES256)',
  ES384: 'ECDSA P-384 (ES384)',
  ES512: 'ECDSA P-521 (ES512)',
  RS256: 'RSA signing (RS256)',
  OAEP: 'RSA encryption (OAEP SHA-256)',
  EdDSA: 'Ed25519',
  X25519: 'X25519 key agreement',
}

export type PairType = keyof typeof pairTypes
export type PairFormat = 'PEM' | 'DER' | 'JWK' | 'JWKS' | 'OpenSSH'

function pem(name: string, bytes: Uint8Array) {
  return `-----BEGIN ${name}-----\n${base64.encode(bytes).match(/.{1,64}/g)!.join('\n')}\n-----END ${name}-----\n`
}

const iterations = 600000

export async function derivePbkdf2(password: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw', utf8.decode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations, salt,
  }, key, 256))
}

// RFC 8018 EncryptedPrivateKeyInfo with PBES2, PBKDF2-HMAC-SHA256 and AES-256-CBC.
async function encryptPrivate(bytes: ArrayBuffer, password: string) {
  const { Sequence, ObjectIdentifier, OctetString, Integer, Null } = await import('asn1js')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', await derivePbkdf2(password, salt), 'AES-CBC', false, ['encrypt'])
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, bytes)
  const prf = new Sequence({ value: [new ObjectIdentifier({ value: '1.2.840.113549.2.9' }), new Null()] })
  const kdf = new Sequence({ value: [
    new ObjectIdentifier({ value: '1.2.840.113549.1.5.12' }),
    new Sequence({ value: [new OctetString({ valueHex: salt }), new Integer({ value: iterations }), prf] }),
  ] })
  const cipher = new Sequence({ value: [
    new ObjectIdentifier({ value: '2.16.840.1.101.3.4.1.42' }), new OctetString({ valueHex: iv }),
  ] })
  const params = new Sequence({ value: [
    new ObjectIdentifier({ value: '1.2.840.113549.1.5.13' }), new Sequence({ value: [kdf, cipher] }),
  ] })
  return new Uint8Array(new Sequence({ value: [params, new OctetString({ valueHex: encrypted })] }).toBER(false))
}

function uint32(n: number) {
  return Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n)
}

function field(data: Uint8Array | string) {
  const bytes = typeof data === 'string' ? utf8.decode(data) : data
  return concatBytes(uint32(bytes.length), bytes)
}

async function fingerprint(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return 'SHA256:' + base64.encode(new Uint8Array(digest)).replace(/=+$/, '')
}

async function sshPair(keys: CryptoKeyPair): Promise<GeneratedValue[]> {
  const jwk = await crypto.subtle.exportKey('jwk', keys.privateKey)
  const pub = base64urlnopad.decode(jwk.x!)
  const seed = base64urlnopad.decode(jwk.d!)
  const blob = concatBytes(field('ssh-ed25519'), field(pub))
  // OpenSSH PROTOCOL.key uses duplicate check integers and ascending block padding.
  const check = crypto.getRandomValues(new Uint8Array(4))
  const inner = concatBytes(check, check, blob, field(concatBytes(seed, pub)), field(''))
  const pad = Uint8Array.from({ length: (8 - inner.length % 8) % 8 }, (_, i) => i + 1)
  const secret = concatBytes(utf8.decode('openssh-key-v1\0'), field('none'), field('none'), field(''),
    uint32(1), field(blob), field(concatBytes(inner, pad)))
  return [
    { label: 'SSH public key', value: 'ssh-ed25519 ' + base64.encode(blob), filename: 'id_ed25519.pub' },
    { label: 'SSH private key', value: pem('OPENSSH PRIVATE KEY', secret), filename: 'id_ed25519' },
    { label: 'SSH fingerprint', value: await fingerprint(blob) },
  ]
}

export async function createPair(type: PairType, bits: number, format: PairFormat, password: string): Promise<GeneratedValue[]> {
  const rsa = type === 'OAEP' || type === 'RS256'
  const algorithm = rsa
    ? { name: type === 'OAEP' ? 'RSA-OAEP' : 'RSASSA-PKCS1-v1_5', modulusLength: bits, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' }
    : type === 'X25519' || type === 'EdDSA'
      ? { name: type === 'X25519' ? type : 'Ed25519' }
      : { name: 'ECDSA', namedCurve: { ES256: 'P-256', ES384: 'P-384', ES512: 'P-521' }[type] }
  const usages: KeyUsage[] = type === 'X25519' ? ['deriveBits'] : type === 'OAEP' ? ['encrypt', 'decrypt'] : ['sign', 'verify']
  const keys = await crypto.subtle.generateKey(algorithm, true, usages) as CryptoKeyPair
  if (format === 'OpenSSH') return sshPair(keys)
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey))
  const fp = { label: 'Public key fingerprint (SPKI)', value: await fingerprint(spki) }
  if (format === 'JWK' || format === 'JWKS') {
    const pub = await crypto.subtle.exportKey('jwk', keys.publicKey)
    const kid = await calculateJwkThumbprint(pub)
    const json = (obj: object) => JSON.stringify(obj, null, 2)
    const publicKey = { ...pub, kid }
    const secret = await crypto.subtle.exportKey('jwk', keys.privateKey)
    return [
      format === 'JWKS'
        ? { label: 'Public JWKS', value: json({ keys: [publicKey] }), filename: 'jwks.json' }
        : { label: 'Public JWK', value: json(publicKey), filename: 'public.jwk' },
      { label: 'Private JWK', value: json({ ...secret, kid }), filename: 'private.jwk' },
      fp,
    ]
  }
  const raw = await crypto.subtle.exportKey('pkcs8', keys.privateKey)
  const secret = password ? await encryptPrivate(raw, password) : new Uint8Array(raw)
  const binary = format === 'DER'
  const suffix = binary ? 'DER, displayed as Base64' : 'PEM'
  return [
    { label: `Public key (SPKI ${suffix})`, value: binary ? base64.encode(spki) : pem('PUBLIC KEY', spki), filename: 'public.' + format.toLowerCase(), binary },
    { label: `${password ? 'Encrypted private' : 'Private'} key (PKCS#8 ${suffix})`, value: binary ? base64.encode(secret) : pem(password ? 'ENCRYPTED PRIVATE KEY' : 'PRIVATE KEY', secret), filename: 'private.' + format.toLowerCase(), binary },
    fp,
  ]
}
