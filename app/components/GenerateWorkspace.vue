<script setup lang="ts">
import { exportPKCS8, exportSPKI, generateKeyPair, SignJWT } from 'jose'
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
  { id: 'password', label: 'Password', description: 'Create a password with the character sets you choose.' },
  { id: 'secret', label: 'Key or token', description: 'Generate random bytes for shared secrets, API tokens, and encryption keys.' },
  { id: 'credentials', label: 'Credential pair', description: 'Generate an ID and a secret with separate sizes, encodings, and prefixes.' },
  { id: 'keypair', label: 'Key pair', description: 'Export a private PKCS#8 key and a public SPKI key in PEM format.' },
  { id: 'jwt', label: 'Signed JWT', description: 'Sign a JSON payload with a fresh HMAC secret and get both values.' },
  { id: 'uuid', label: 'UUID', description: 'Generate a random version 4 UUID.' },
] as const

const active = ref<typeof generators[number]['id']>('password')
const current = computed(() => generators.find(generator => generator.id === active.value)!)
const passwordLength = ref(24)
const selectedGroups = ref<PasswordGroup[]>(passwordGroups.map(group => group.id))
const excludeSimilar = ref(false)
const byteCount = ref(32)
const encoding = ref<RandomEncoding>('base64url')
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
const keyAlgorithm = ref<'RS256' | 'ES256' | 'EdDSA'>('ES256')
const rsaBits = ref(2048)
const jwtAlgorithms = { HS256: 32, HS384: 48, HS512: 64 } as const
const jwtAlgorithm = ref<keyof typeof jwtAlgorithms>('HS256')
const jwtBytes = ref(32)
const jwtLifetime = ref(3600)
const payload = ref('{\n  "sub": "example-user"\n}')
const results = ref<{ label: string, value: string, entropy?: number }[]>([])
const strengthLevels = ['Weak', 'Fair', 'Strong', 'Very strong'] as const
const passwordStrength = computed(() => {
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

watch(active, () => {
  results.value = []
  error.value = ''
})

watch(credentialPreset, preset => {
  const { idName, secretName } = credentialPresets[preset]
  credentialFields[0].name = idName
  credentialFields[1].name = secretName
})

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
    switch (active.value) {
      case 'password': {
        const value = randomPassword(passwordLength.value, selectedGroups.value, excludeSimilar.value)
        const entropy = passwordEntropy(value.length, selectedGroups.value, excludeSimilar.value)
        results.value = [{ label: 'Password', value, entropy }]
        break
      }
      case 'secret':
        results.value = [{ label: 'Key or token', value: encodeRandomBytes(randomBytes(byteCount.value), encoding.value) }]
        break
      case 'credentials':
        results.value = generateCredentials()
        break
      case 'keypair': {
        const algorithm = keyAlgorithm.value
        const { publicKey, privateKey } = await generateKeyPair(algorithm, {
          extractable: true,
          modulusLength: algorithm === 'RS256' ? rsaBits.value : undefined,
        })
        const [publicPem, privatePem] = await Promise.all([exportSPKI(publicKey), exportPKCS8(privateKey)])
        results.value = [
          { label: 'Public key (SPKI PEM)', value: publicPem },
          { label: 'Private key (PKCS#8 PEM)', value: privatePem },
        ]
        break
      }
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
        results.value = [
          { label: 'Signed JWT', value: token },
          { label: 'Signing secret (Base64)', value: encodeRandomBytes(secret, 'base64') },
        ]
        break
      }
      case 'uuid':
        results.value = [{ label: 'UUID v4', value: crypto.randomUUID() }]
        break
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not generate a value.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section aria-labelledby="generator-title" class="generator">
    <div class="generator-intro">
      <h2 id="generator-title">Password & key generator</h2>
      <p>Generate passwords, keys, and tokens locally in your browser.</p>
    </div>

    <div class="generator-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Generator settings</h3></div>
        <form class="card-body generator-fields" @submit.prevent="generate">
          <fieldset class="generator-fields" :disabled="busy">
            <label class="field-label">
              Generator type
              <select v-model="active" class="field-select">
                <option v-for="option in generators" :key="option.id" :value="option.id">{{ option.label }}</option>
              </select>
            </label>
            <p class="hint-text">{{ current.description }}</p>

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

            <template v-if="active === 'secret'">
              <GeneratorLengthInput v-model="byteCount" label="Size (bytes)" :min="1" :max="4096" />
              <div class="card-actions" aria-label="Common byte sizes">
                <button
                  v-for="size in [16, 24, 32, 48, 64]"
                  :key="size"
                  type="button"
                  class="btn btn-sm"
                  :aria-pressed="byteCount === size"
                  @click="byteCount = size"
                >{{ size }} B</button>
              </div>
              <label class="field-label">
                Encoding
                <select v-model="encoding" class="field-select">
                  <option v-for="(label, format) in encodingOptions" :key="format" :value="format">{{ label }}</option>
                </select>
              </label>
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
                  <option value="ES256">ECDSA P-256 (ES256)</option>
                  <option value="RS256">RSA (RS256)</option>
                  <option value="EdDSA">Ed25519 (EdDSA)</option>
                </select>
              </label>
              <label v-if="keyAlgorithm === 'RS256'" class="field-label">
                RSA modulus (bits)
                <select v-model.number="rsaBits" class="field-select">
                  <option :value="2048">2048</option>
                  <option :value="3072">3072</option>
                  <option :value="4096">4096</option>
                </select>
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

            <button type="submit" class="btn btn-primary" :disabled="busy">
              {{ busy ? 'Generating…' : 'Generate' }}
            </button>
          </fieldset>
          <p v-if="error" class="alert alert-error" role="alert">{{ error }}</p>
        </form>
      </div>

      <div class="card" :aria-busy="busy">
        <div class="card-header">
          <h3 class="card-title">Output</h3>
          <div v-if="results.length" class="card-actions">
            <CopyButton
              v-if="copyTarget"
              :key="copyTarget.result.value"
              :text="copyTarget.result.value"
              :label="copyTarget.label"
              class="generator-copy generator-copy-primary"
            />
            <button type="button" class="btn btn-sm btn-ghost" @click="results = []">Clear</button>
          </div>
        </div>
        <div class="card-body generator-fields">
          <p class="hint-text" role="status">
            {{ busy ? 'Generating…' : results.length ? 'Focus a value to select it for manual copying.' : 'Your generated values will appear here.' }}
          </p>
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
              :rows="active === 'keypair' ? 6 : 3"
              readonly
              spellcheck="false"
              @focus="selectValue"
            />
          </div>
          <p v-if="active === 'jwt' && results.length" class="hint-text">Use Base64 as the secret format when verifying this JWT.</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.generator-intro {
  margin-bottom: var(--stack-gap);
}

.generator-intro h2,
.card-title,
.hint-text {
  margin: 0;
}

.generator-intro p {
  margin: 0.25rem 0 0;
  color: var(--text-muted);
}

.generator-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  align-items: start;
  gap: var(--stack-gap);
}

.generator-fields,
.generator-result {
  display: grid;
  gap: 0.85rem;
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
  gap: 0.35rem;
}

.credential-field {
  display: grid;
  gap: 0.65rem;
  padding: 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
}

.credential-field legend {
  padding: 0 0.25rem;
  font-size: 0.875rem;
  font-weight: 600;
}

.credential-size {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: 0.65rem;
}

.generator-options legend {
  margin-bottom: 0.35rem;
}

.generator-options label,
.generator-checkbox {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.875rem;
}

.generator input[type='checkbox'] {
  accent-color: var(--accent);
}

.generator-fields .btn-primary {
  justify-self: start;
}

.generator [aria-pressed='true'] {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--accent-soft);
}

.generator-result-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.generator-copy {
  min-height: 2.5rem;
}

.generator-copy-primary:not(.copy-btn--copied):not(:disabled) {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.generator-copy-primary:not(.copy-btn--copied):not(:disabled):hover {
  border-color: var(--accent-hover);
  color: var(--accent-hover);
}

.password-strength {
  --strength-color: var(--success);
  display: grid;
  gap: 0.35rem;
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
  font-size: 0.85rem;
}

.password-strength-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.25rem;
}

.password-strength-bar span {
  height: 0.35rem;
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

@media (max-width: 720px) {
  .generator-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
