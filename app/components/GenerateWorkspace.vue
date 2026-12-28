<script setup lang="ts">
import { SignJWT } from 'jose'
import { createPair, pairTypes, type GeneratedValue, type PairFormat, type PairType } from '~/utils/keyExports'
import { apiKey, deriveKey, digest, shaSizes, totpSecret } from '~/utils/extraGenerators'
import { parseJsonObject } from '~/composables/useJwt'
import {
  encodeRandomBytes,
  passwordEntropy,
  passwordGroups,
  randomBytes,
  randomPassword,
  type PasswordGroup,
  type RandomEncoding,
} from '~/utils/randomValues'

const generators = [
  { id: 'password', label: 'Password', description: 'Create a password with the character sets you choose.', icon: 'M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm3 4v2m4-2v2m4-2v2' },
  { id: 'secret', label: 'Key or token', description: 'Generate random bytes for shared secrets, API tokens, and encryption keys.', icon: 'M14 10a4 4 0 1 0-4 4h2v3h3v3h4v-4l-5-6Z' },
  { id: 'sha', label: 'SHA', description: 'Generate a random HMAC signing key or hash UTF-8 text.', icon: 'M4 9h16M4 15h16M10 4 7 20M17 4l-3 16' },
  { id: 'credentials', label: 'Credential pair', description: 'Generate an ID and a secret with separate sizes, encodings, and prefixes.', icon: 'M4 7h16v11H4zM8 11h2m-2 3h3m3-2h3' },
  { id: 'keypair', label: 'Key pair', description: 'Export a key pair or a public JSON Web Key Set.', icon: 'M7 13a4 4 0 1 1 3.5-2L15 16v3h-3l-1-1m4-10a3 3 0 1 1 2 3l3 3' },
  { id: 'jwt', label: 'Signed JWT', description: 'Sign a JSON payload with a fresh HMAC secret and get both values.', icon: 'M8 5H6a2 2 0 0 0-2 2v3l-2 2 2 2v3a2 2 0 0 0 2 2h2m8-14h2a2 2 0 0 1 2 2v3l2 2-2 2v3a2 2 0 0 1-2 2h-2' },
  { id: 'uuid', label: 'UUID', description: 'Generate a random version 4 UUID.', icon: 'M5 9h14M5 15h14M10 5 8 19m8-14-2 14' },
  { id: 'aes', label: 'AES', description: 'Generate a random AES encryption key.', icon: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3' },
  { id: 'chacha', label: 'ChaCha20', description: 'Generate a 256-bit ChaCha20 key.', icon: 'M3 7q5-5 9 0t9 0M3 12q5-5 9 0t9 0M3 17q5-5 9 0t9 0' },
  { id: 'api', label: 'API key', description: 'Hash the full API key including its prefix. Store the hash for verification.', icon: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16' },
  { id: 'ssh', label: 'SSH', description: 'Generate an Ed25519 OpenSSH key pair and SHA-256 fingerprint.', icon: 'M3 5h18v14H3zM6 9l3 3-3 3m6 0h5' },
  { id: 'totp', label: 'TOTP', description: 'Create a secret and setup URI for 6-digit codes with a 30-second period. Keep both private.', icon: 'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2' },
  { id: 'derive', label: 'Derive key', description: 'Derive a 256-bit key from a password. Save the salt and method to reproduce it.', icon: 'M4 4h16l-6 9v6l-4 2v-8z' },
  { id: 'recovery', label: 'Recovery codes', description: 'Generate random backup codes. Your application must register and invalidate each code after use.', icon: 'M4 4h16v16H4zM8 9h8M8 15h8' },
] as const

const active = ref<typeof generators[number]['id']>('password')
const current = computed(() => generators.find(generator => generator.id === active.value)!)
const passwordLength = ref(24)
const selectedGroups = ref<PasswordGroup[]>(passwordGroups.map(group => group.id))
const excludeSimilar = ref(false)
const byteCount = ref(32)
const encoding = ref<RandomEncoding>('base64url')
const aesBits = ref(256)
const prefix = ref('sk_')
const issuer = ref('')
const account = ref('')
const method = ref<'Argon2id' | 'PBKDF2'>('Argon2id')
const password = ref('')
const salt = ref('')
const count = ref(1)
const hexUnits = ref(false)
const useCharacters = computed(() => encoding.value === 'hex' && hexUnits.value)
const requestedSize = computed({
  get: () => useCharacters.value ? byteCount.value * 2 : byteCount.value,
  set: size => { byteCount.value = useCharacters.value ? size / 2 : size },
})
const shaAlgorithm = ref<keyof typeof shaSizes>('SHA-256')
const shaMode = ref<'key' | 'hash'>('key')
const shaText = ref('')
const shaEncoding = ref<RandomEncoding>('hex')
const credentialPresets = {
  audience: { label: 'Audience ID and secret', idName: 'AudienceId', secretName: 'AudienceSecret' },
  client: { label: 'Client ID and secret', idName: 'ClientId', secretName: 'ClientSecret' },
  api: { label: 'API key ID and secret', idName: 'ApiKeyId', secretName: 'ApiKeySecret' },
  access: { label: 'Access key ID and secret', idName: 'AccessKeyId', secretName: 'SecretAccessKey' },
  custom: { label: 'Custom field names', idName: 'Id', secretName: 'Secret' },
} as const
const credentialPreset = ref<keyof typeof credentialPresets>('audience')
interface CredentialField {
  name: string
  bytes: number
  encoding: RandomEncoding
  prefix: string
  minimum: number
}

const credentialFields = reactive<[CredentialField, CredentialField]>([
  { name: 'AudienceId', bytes: 16, encoding: 'base64url', prefix: '', minimum: 1 },
  { name: 'AudienceSecret', bytes: 32, encoding: 'base64url', prefix: '', minimum: 16 },
])
const credentialOutput = ref<'json' | 'env'>('json')
const encodingOptions = { base64url: 'Base64url', base64: 'Base64', hex: 'Hex' } as const
const keyAlgorithm = ref<PairType>('ES256')
const pairFormat = ref<PairFormat>('PEM')
const passphrase = ref('')
const protect = ref(false)
const canProtect = computed(() => ['PEM', 'DER'].includes(pairFormat.value))
const rsaBits = ref(2048)
const jwtAlgorithms = { HS256: 32, HS384: 48, HS512: 64 } as const
const jwtAlgorithm = ref<keyof typeof jwtAlgorithms>('HS256')
const jwtBytes = ref(32)
const jwtLifetime = ref(3600)
const payload = ref('{\n  "sub": "example-user"\n}')
const results = ref<GeneratedValue[]>([])
const strengthLevels = ['Weak', 'Fair', 'Strong', 'Very strong'] as const
const passwordStrength = computed(() => {
  if (count.value > 1) return null
  const entropy = results.value[0]?.entropy
  if (entropy === undefined) return null
  const level = entropy < 50 ? 1 : entropy < 70 ? 2 : entropy < 100 ? 3 : 4
  return { entropy, level, label: strengthLevels[level - 1] }
})
const copyTarget = computed(() => {
  if (results.value.length === 1) return { result: results.value[0]!, label: 'Copy value' }
  if (active.value === 'credentials' && results.value.length === 3) {
    return { result: results.value[2]!, label: 'Copy pair' }
  }
  return null
})
const busy = ref(false)
const error = ref('')

watch(useCharacters, enabled => {
  if (!enabled && !Number.isInteger(byteCount.value)) byteCount.value = Math.ceil(byteCount.value)
})

watch(shaMode, () => { count.value = 1 })

watch(active, id => {
  count.value = id === 'recovery' ? 10 : 1
  password.value = ''
  protect.value = false
  passphrase.value = ''
})

watch([protect, canProtect], () => {
  if (!canProtect.value) protect.value = false
  if (!protect.value) passphrase.value = ''
})

watch([active, count, pairFormat, keyAlgorithm, rsaBits, protect, passphrase, aesBits, prefix, issuer, account, method, password, salt, byteCount, encoding, shaAlgorithm, shaMode, shaText, shaEncoding], () => {
  results.value = []
  error.value = ''
})

watch(credentialPreset, preset => {
  const { idName, secretName } = credentialPresets[preset]
  credentialFields[0].name = idName
  credentialFields[1].name = secretName
})

function hexLengthHint(bytes: number) {
  return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'} = ${bytes * 2} hex characters`
}

function generateCredentials() {
  const [idField, secretField] = credentialFields
  const names = [idField.name.trim(), secretField.name.trim()] as const
  if (names.some(name => !name) || names[0] === names[1]) {
    throw new Error('Enter two different field names.')
  }
  if (credentialOutput.value === 'env' && names.some(name => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))) {
    throw new Error('Use letters, numbers, and underscores for .env field names, starting with a letter or underscore.')
  }

  const values = credentialFields.map((field, index) => ({
    label: names[index]!,
    value: field.prefix + encodeRandomBytes(randomBytes(field.bytes, field.minimum), field.encoding),
  }))
  const combined = credentialOutput.value === 'json'
    ? JSON.stringify(Object.fromEntries(values.map(({ label, value }) => [label, value])), null, 2)
    : values.map(({ label, value }) => `${label}=${value}`).join('\n')

  return [...values, { label: credentialOutput.value === 'json' ? 'Combined JSON' : 'Combined .env', value: combined }]
}

watch(jwtAlgorithm, algorithm => {
  jwtBytes.value = jwtAlgorithms[algorithm]
})

function selectValue(event: FocusEvent) {
  if (event.target instanceof HTMLTextAreaElement) event.target.select()
}

async function generate() {
  if (busy.value) return
  busy.value = true
  results.value = []
  error.value = ''

  try {
    const batch: GeneratedValue[] = []
    for (let i = 1; i <= count.value; i++) {
      for (const result of await generateOne()) {
        if (count.value > 1) {
          result.label = `${i}. ${result.label}`
          if (result.filename) result.filename = `${i}-${result.filename}`
        }
        batch.push(result)
      }
    }
    results.value = batch
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not generate a value.'
  } finally {
    busy.value = false
  }
}

function download(result: GeneratedValue) {
  const data = result.binary ? Uint8Array.from(atob(result.value), c => c.charCodeAt(0)) : result.value
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = result.filename!
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function generateOne(): Promise<GeneratedValue[]> {
  switch (active.value) {
    case 'aes':
    case 'chacha': {
      const bits = active.value === 'aes' ? aesBits.value : 256
      const label = active.value === 'aes' ? `AES-${bits}` : 'ChaCha20'
      return [{ label: label + ' key', value: encodeRandomBytes(randomBytes(bits / 8), encoding.value) }]
    }
    case 'api':
      return apiKey(prefix.value)
    case 'ssh':
      return createPair('EdDSA', 256, 'OpenSSH', '')
    case 'totp':
      return totpSecret(issuer.value, account.value)
    case 'derive':
      return deriveKey(password.value, method.value, salt.value)
    case 'recovery':
      return [{ label: 'Recovery code', value: encodeRandomBytes(randomBytes(12), 'hex').match(/.{6}/g)!.join('-') }]
    case 'password': {
      const value = randomPassword(passwordLength.value, selectedGroups.value, excludeSimilar.value)
      const entropy = passwordEntropy(value.length, selectedGroups.value, excludeSimilar.value)
      return [{ label: 'Password', value, entropy }]
    }
    case 'secret':
      return [{ label: 'Key or token', value: encodeRandomBytes(randomBytes(byteCount.value), encoding.value) }]
    case 'sha': {
      const algorithm = shaAlgorithm.value
      const isKey = shaMode.value === 'key'
      const bytes = isKey
        ? randomBytes(shaSizes[algorithm])
        : new TextEncoder().encode(shaText.value)
      const hashBytes = await digest(algorithm, bytes)
      const hash = encodeRandomBytes(hashBytes, shaEncoding.value)
      return isKey
        ? [
            { label: `HMAC-${algorithm} key`, value: encodeRandomBytes(bytes, shaEncoding.value) },
            { label: `Key hash (${algorithm})`, value: hash },
          ]
        : [{ label: `${algorithm} hash`, value: hash }]
    }
    case 'credentials':
      return generateCredentials()
    case 'keypair':
      return createPair(keyAlgorithm.value, rsaBits.value, pairFormat.value, protect.value && canProtect.value ? passphrase.value : '')
    case 'jwt': {
      const algorithm = jwtAlgorithm.value
      const claims = parseJsonObject(payload.value, 'Payload')
      const secret = randomBytes(jwtBytes.value, jwtAlgorithms[algorithm])
      const now = Math.floor(Date.now() / 1000)
      const token = await new SignJWT(claims)
        .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
        .setIssuedAt(now)
        .setExpirationTime(now + jwtLifetime.value)
        .setJti(crypto.randomUUID())
        .sign(secret)
      return [
        { label: 'Signed JWT', value: token },
        { label: 'Signing secret (Base64)', value: encodeRandomBytes(secret, 'base64') },
      ]
    }
    case 'uuid':
      return [{ label: 'UUID v4', value: crypto.randomUUID() }]
  }
}
</script>

<template>
  <section aria-label="Password and key generator" class="generator">
    <ToolWorkspaceHeading
      title="Password & key generator"
      description="Generate passwords, keys, and tokens with browser cryptography."
    >
      <span class="generator-local">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <rect x="5" y="10" width="14" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v2" stroke-linecap="round" />
        </svg>
        Runs locally
      </span>
    </ToolWorkspaceHeading>

    <div class="generator-picker" role="group" aria-label="Generator type">
      <button
        v-for="option in generators"
        :key="option.id"
        type="button"
        class="generator-tool"
        :aria-pressed="active === option.id"
        :disabled="busy"
        @click="active = option.id"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path :d="option.icon" />
        </svg>
        {{ option.label }}
      </button>
    </div>

    <div class="generator-grid">
      <div class="generator-panel settings-panel">
        <div class="generator-panel-header">
          <h3>{{ current.label }}</h3>
          <p>{{ current.description }}</p>
        </div>
        <form class="generator-panel-body generator-fields" @submit.prevent="generate">
          <fieldset class="generator-fields" :disabled="busy">
            <template v-if="active === 'password'">
              <GeneratorLengthInput v-model="passwordLength" label="Length (characters)" :min="12" :max="256" />
              <fieldset class="generator-options">
                <legend class="field-label">Character sets</legend>
                <label v-for="group in passwordGroups" :key="group.id">
                  <input v-model="selectedGroups" type="checkbox" :value="group.id">
                  {{ group.label }}
                </label>
              </fieldset>
              <label class="generator-checkbox">
                <input v-model="excludeSimilar" type="checkbox">
                Exclude similar characters (I, l, 1, O, 0, o)
              </label>
            </template>

            <template v-if="active === 'sha'">
              <label class="field-label">
                Generate
                <select v-model="shaMode" class="field-select">
                  <option value="key">Random HMAC key and key hash</option>
                  <option value="hash">Text hash</option>
                </select>
              </label>
              <label class="field-label">
                Algorithm
                <select v-model="shaAlgorithm" class="field-select">
                  <option v-for="(size, algorithm) in shaSizes" :key="algorithm" :value="algorithm">{{ algorithm }} ({{ size }} bytes)</option>
                </select>
              </label>
              <p v-if="shaMode === 'key'" class="hint-text">The hash uses the raw key bytes before encoding.</p>
              <label v-if="shaMode === 'hash'" class="field-label">
                Text (UTF-8)
                <textarea v-model="shaText" class="field-input generator-value" rows="5" spellcheck="false" />
              </label>
              <label class="field-label">
                Encoding
                <select v-model="shaEncoding" class="field-select">
                  <option v-for="(label, format) in encodingOptions" :key="format" :value="format">{{ label }}</option>
                </select>
              </label>
              <p v-if="shaEncoding === 'hex'" class="hint-text">
                {{ hexLengthHint(shaSizes[shaAlgorithm]) }}.
              </p>
            </template>

            <template v-if="active === 'secret'">
              <label v-if="encoding === 'hex'" class="field-label">
                Size unit
                <select v-model="hexUnits" class="field-select">
                  <option :value="false">Bytes</option>
                  <option :value="true">Hex characters</option>
                </select>
              </label>
              <GeneratorLengthInput
                v-model="requestedSize"
                :label="useCharacters ? 'Size (hex characters)' : 'Size (bytes)'"
                :min="useCharacters ? 2 : 1"
                :max="useCharacters ? 8192 : 4096"
                :step="useCharacters ? 2 : 1"
              />
              <div class="card-actions" aria-label="Common byte sizes">
                <button
                  v-for="size in [16, 24, 32, 48, 64]"
                  :key="size"
                  type="button"
                  class="btn btn-sm"
                  :aria-pressed="byteCount === size"
                  @click="byteCount = size"
                >{{ useCharacters ? size * 2 + ' chars' : size + ' B' }}</button>
              </div>
              <label class="field-label">
                Encoding
                <select v-model="encoding" class="field-select">
                  <option v-for="(label, format) in encodingOptions" :key="format" :value="format">{{ label }}</option>
                </select>
              </label>
              <p v-if="encoding === 'hex' && Number.isInteger(byteCount) && byteCount >= 1 && byteCount <= 4096" class="hint-text">
                {{ hexLengthHint(byteCount) }}.
              </p>
            </template>

            <template v-if="active === 'credentials'">
              <label class="field-label">
                Credential preset
                <select v-model="credentialPreset" class="field-select">
                  <option v-for="(preset, id) in credentialPresets" :key="id" :value="id">{{ preset.label }}</option>
                </select>
              </label>

              <fieldset v-for="(field, index) in credentialFields" :key="index" class="credential-field">
                <legend>{{ index === 0 ? 'ID' : 'Secret' }}</legend>
                <label v-if="credentialPreset === 'custom'" class="field-label">
                  Field name
                  <input v-model="field.name" class="field-input" maxlength="64" required>
                </label>
                <div class="credential-size">
                  <GeneratorLengthInput
                    v-model="field.bytes"
                    :label="index === 0 ? 'ID size (bytes)' : 'Secret size (bytes)'"
                    :min="field.minimum"
                    :max="4096"
                  />
                  <label class="field-label">
                    Encoding
                    <select v-model="field.encoding" class="field-select">
                      <option v-for="(label, format) in encodingOptions" :key="format" :value="format">{{ label }}</option>
                    </select>
                  </label>
                </div>
                <p v-if="field.encoding === 'hex' && Number.isInteger(field.bytes) && field.bytes >= field.minimum && field.bytes <= 4096" class="hint-text">
                  {{ hexLengthHint(field.bytes) }} before the prefix.
                </p>
                <label class="field-label">
                  Value prefix (optional)
                  <input v-model="field.prefix" class="field-input" pattern="[A-Za-z0-9_:.\-]*" maxlength="32" placeholder="e.g. aud_">
                </label>
              </fieldset>

              <label class="field-label">
                Combined output
                <select v-model="credentialOutput" class="field-select">
                  <option value="json">JSON</option>
                  <option value="env">.env</option>
                </select>
              </label>
            </template>

            <template v-if="active === 'keypair'">
              <label class="field-label">
                Algorithm
                <select v-model="keyAlgorithm" class="field-select">
                  <option v-for="(label, type) in pairTypes" :key="type" :value="type">{{ label }}</option>
                </select>
              </label>
              <label v-if="keyAlgorithm === 'RS256' || keyAlgorithm === 'OAEP'" class="field-label">
                RSA modulus (bits)
                <select v-model.number="rsaBits" class="field-select">
                  <option :value="2048">2048</option>
                  <option :value="3072">3072</option>
                  <option :value="4096">4096</option>
                </select>
              </label>
              <label class="field-label">
                Export format
                <select v-model="pairFormat" class="field-select">
                  <option>PEM</option>
                  <option>DER</option>
                  <option>JWK</option>
                  <option value="JWKS">JWKS + private JWK</option>
                </select>
              </label>
              <p v-if="pairFormat === 'JWKS'" class="hint-text">Publish only jwks.json. Keep the separate private JWK secret.</p>
              <label v-if="canProtect" class="field-label">
                <span><input v-model="protect" type="checkbox"> Encrypt private key</span>
              </label>
              <label v-if="protect && canProtect" class="field-label">
                Private key passphrase
                <input v-model="passphrase" class="field-input" type="password" required autocomplete="new-password">
              </label>
            </template>

            <template v-if="active === 'aes' || active === 'chacha'">
              <label v-if="active === 'aes'" class="field-label">
                Key size
                <select v-model.number="aesBits" class="field-select">
                  <option v-for="bits in [128, 192, 256]" :key="bits" :value="bits">{{ bits }} bits</option>
                </select>
              </label>
              <label class="field-label">
                Encoding
                <select v-model="encoding" class="field-select">
                  <option v-for="(label, format) in encodingOptions" :key="format" :value="format">{{ label }}</option>
                </select>
              </label>
              <p v-if="encoding === 'hex'" class="hint-text">{{ hexLengthHint(active === 'aes' ? aesBits / 8 : 32) }}.</p>
            </template>

            <label v-if="active === 'api'" class="field-label">
              API key prefix (optional)
              <input v-model="prefix" class="field-input" maxlength="32" pattern="[A-Za-z0-9_.\-]*">
            </label>

            <p v-if="active === 'ssh'" class="hint-text">The private key is unencrypted. Restrict file permissions before use (chmod 600 on Unix).</p>

            <template v-if="active === 'totp'">
              <label class="field-label">
                Issuer
                <input v-model.trim="issuer" class="field-input" required pattern="[^:]*" placeholder="Example">
              </label>
              <label class="field-label">
                Account
                <input v-model.trim="account" class="field-input" required pattern="[^:]*" placeholder="user@example.com">
              </label>
            </template>

            <template v-if="active === 'derive'">
              <label class="field-label">
                Method
                <select v-model="method" class="field-select">
                  <option>Argon2id</option>
                  <option>PBKDF2</option>
                </select>
              </label>
              <p class="hint-text">{{ method === 'Argon2id' ? '64 MiB memory, 3 passes, 1 lane' : 'HMAC-SHA-256, 600,000 iterations' }}</p>
              <label class="field-label">
                Password
                <input v-model="password" type="password" class="field-input" required autocomplete="new-password">
              </label>
              <label class="field-label">
                Salt (32 hex characters)
                <input v-model="salt" class="field-input" pattern="[a-fA-F0-9]{32}" placeholder="Leave blank for a random salt">
              </label>
            </template>

            <template v-if="active === 'jwt'">
              <label class="field-label">
                Signing algorithm
                <select v-model="jwtAlgorithm" class="field-select">
                  <option v-for="(_, algorithm) in jwtAlgorithms" :key="algorithm">{{ algorithm }}</option>
                </select>
              </label>
              <GeneratorLengthInput v-model="jwtBytes" label="Signing secret (bytes)" :min="jwtAlgorithms[jwtAlgorithm]" :max="4096" />
              <label class="field-label">
                Expires in
                <select v-model.number="jwtLifetime" class="field-select">
                  <option :value="300">5 minutes</option>
                  <option :value="3600">1 hour</option>
                  <option :value="86400">1 day</option>
                  <option :value="604800">7 days</option>
                </select>
              </label>
              <label class="field-label">
                JSON payload
                <textarea v-model="payload" class="field-input generator-value" rows="5" required spellcheck="false" />
              </label>
              <p class="hint-text">Generation sets the issued-at, expiration, and token ID claims (iat, exp, jti).</p>
            </template>

            <label v-if="active !== 'derive' && !(active === 'sha' && shaMode === 'hash')" class="field-label">
              {{ active === 'recovery' ? 'Number of codes' : 'Batch size' }}
              <input v-model.number="count" type="number" class="field-input" min="1" :max="active === 'keypair' ? 5 : 100" required>
            </label>
            <button type="submit" class="btn tool-primary generator-submit" :disabled="busy">
              {{ busy ? 'Generating…' : 'Generate' }}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 12h15m-6-6 6 6-6 6" />
              </svg>
            </button>
          </fieldset>
          <p v-if="error" class="alert alert-error" role="alert">{{ error }}</p>
        </form>
      </div>

      <section class="generator-panel tool-output result-panel" aria-labelledby="generator-output" :aria-busy="busy">
        <div class="generator-panel-header result-panel-header">
          <h3 id="generator-output">Generated output</h3>
          <div v-if="results.length" class="card-actions">
            <CopyButton
              v-if="copyTarget"
              :key="copyTarget.result.value"
              :text="copyTarget.result.value"
              :label="copyTarget.label"
              class="generator-copy tool-copy"
            />
            <CopyButton
              v-if="count > 1 && results.length && active !== 'keypair' && active !== 'ssh'"
              :text="results.map(item => item.value).join('\n')"
              label="Copy all"
            />
            <button type="button" class="btn btn-sm btn-ghost" @click="results = []">Clear</button>
          </div>
        </div>
        <div class="generator-panel-body generator-fields">
          <div v-if="!results.length" class="generator-empty" role="status">
            <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="5" y="8" width="38" height="32" rx="7" />
              <path d="M5 17h38M12 12.5h.1m4 0h.1m4 0h.1M16 24l4 4-4 4m9 0h7" />
            </svg>
            <p>{{ busy ? 'Generating…' : 'Your generated values will appear here.' }}</p>
          </div>
          <div v-if="passwordStrength" class="password-strength" :data-level="passwordStrength.level" role="status">
            <div class="password-strength-label">
              <span>Password strength</span>
              <strong>{{ passwordStrength.label }} · {{ passwordStrength.entropy }} bits estimated</strong>
            </div>
            <div class="password-strength-bar" aria-hidden="true">
              <span v-for="step in 4" :key="step" :class="{ filled: step <= passwordStrength.level }" />
            </div>
          </div>
          <div v-for="(result, index) in results" :key="index" class="generator-result">
            <div class="generator-result-header">
              <label class="field-label" :for="`generated-value-${index}`">{{ result.label }}</label>
              <button v-if="result.filename" type="button" class="btn btn-sm" :aria-label="`Download ${result.label}`" @click="download(result)">Download</button>
              <CopyButton
                v-if="results.length > 1 && result !== copyTarget?.result"
                :key="result.value"
                :text="result.value"
                :accessible-label="`Copy ${result.label}`"
                class="generator-copy"
              />
            </div>
            <textarea
              :id="`generated-value-${index}`"
              :value="result.value"
              class="field-input generator-value"
              :rows="active === 'keypair' ? 6 : active === 'password' || active === 'uuid' ? 2 : 3"
              readonly
              spellcheck="false"
              @focus="selectValue"
            />
          </div>
          <p v-if="active === 'jwt' && results.length" class="hint-text">Use Base64 as the secret format when verifying this JWT.</p>
          <p v-if="results.length" class="hint-text">Focus an output field to select the full value for manual copying.</p>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.generator > .tool-heading {
  margin-bottom: 0.6rem;
}

.generator-panel-header p {
  margin: 0.45rem 0 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.generator-local {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--tool-accent);
  font-size: 0.8rem;
  font-weight: 600;
}

.generator-local svg,
.generator-submit svg {
  width: 1.15rem;
  height: 1.15rem;
}

.generator-picker {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.55rem;
  margin-bottom: 0.6rem;
}

.generator-tool {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0.55rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 0.82rem;
  font-weight: 650;
  line-height: 1.2;
}

.generator-tool svg {
  flex: 0 0 1.15rem;
  width: 1.15rem;
  height: 1.15rem;
}

.generator-tool:hover:not(:disabled),
.generator [aria-pressed='true'] {
  border-color: var(--tool-accent);
  background: var(--tool-tint);
  color: var(--tool-accent);
}

.generator-tool:focus-visible,
.generator-submit:focus-visible {
  outline: 2px solid var(--tool-accent);
  outline-offset: 3px;
}

.generator-tool:disabled {
  cursor: wait;
  opacity: 0.7;
}

.generator-grid {
  display: grid;
  grid-template-columns: minmax(17rem, 25rem) minmax(0, 1fr);
  align-items: start;
  gap: 0.7rem;
}

.generator-panel {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.generator-panel-header,
.generator-panel-body {
  padding: 0.7rem 0.85rem;
}

.generator-panel-header {
  border-bottom: 1px solid var(--border);
}

.generator-panel-header h3 {
  margin: 0;
  font-size: 1.1rem;
  letter-spacing: -0.025em;
}

.generator-fields,
.generator-result {
  display: grid;
  gap: 0.7rem;
}

.settings-panel :deep(.field-label),
.result-panel .field-label {
  font-size: 0.8rem;
  letter-spacing: 0;
  text-transform: none;
}

.settings-panel :deep(input[type='range']) {
  accent-color: var(--tool-accent);
}

fieldset {
  min-width: 0;
  padding: 0;
  margin: 0;
  border: 0;
}

.generator-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
}

.generator-options legend {
  margin-bottom: 0.45rem;
}

.generator-options label,
.generator-checkbox {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.85rem;
  cursor: pointer;
}

.generator-options label {
  padding: 0.5rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
}

.generator-options label:has(input:checked) {
  border-color: color-mix(in srgb, var(--tool-accent) 35%, var(--border));
  background: var(--tool-tint);
}

.generator input[type='checkbox'] {
  accent-color: var(--tool-accent);
}

.credential-field {
  display: grid;
  gap: 0.7rem;
  padding: 0.75rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.credential-field legend {
  padding: 0 0.25rem;
  font-size: 0.85rem;
  font-weight: 600;
}

.credential-size {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: 0.65rem;
}

.generator-submit {
  justify-content: space-between;
  min-height: 2.85rem;
  margin-top: 0.25rem;
}

.result-panel-header,
.generator-result-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.generator-empty {
  display: grid;
  min-height: 5rem;
  place-content: center;
  justify-items: center;
  gap: 0.8rem;
  padding: 1rem;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
  color: var(--text-muted);
  text-align: center;
  font-size: 0.85rem;
}

.generator-empty svg {
  width: 2.65rem;
  height: 2.65rem;
  color: var(--accent);
}

.generator-empty p,
.hint-text {
  margin: 0;
}

.generator-result {
  gap: 0.35rem;
}

.generator-copy {
  min-height: 2.4rem;
}

.password-strength {
  --strength-color: var(--success);
  display: grid;
  gap: 0.45rem;
  padding: 0.7rem 0.8rem;
  border-radius: 8px;
  background: var(--surface-2);
}

.password-strength[data-level='1'] {
  --strength-color: var(--danger);
}

.password-strength[data-level='2'] {
  --strength-color: var(--warning);
}

.password-strength[data-level='4'] {
  --strength-color: var(--accent);
}

.password-strength-label {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 0.75rem;
  font-size: 0.8rem;
}

.password-strength-label strong {
  color: var(--strength-color);
}

.password-strength-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.25rem;
}

.password-strength-bar span {
  height: 0.3rem;
  border-radius: 1rem;
  background: var(--surface-3);
}

.password-strength-bar .filled {
  background: var(--strength-color);
}

.generator-value {
  width: 100%;
  min-width: 0;
  resize: vertical;
  font: 0.85rem/1.5 var(--font-mono);
}

.result-panel .generator-value {
  padding: 0.75rem;
  font-size: 0.9rem;
}

@media (max-width: 750px) {
  .generator-picker {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .generator-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .generator-empty {
    min-height: 4rem;
  }
}

@media (max-width: 380px) {
  .generator-picker {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
