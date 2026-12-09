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
  { id: 'password', label: 'Password', description: 'Create a password with the character sets you choose.', icon: 'M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm3 4v2m4-2v2m4-2v2' },
  { id: 'secret', label: 'Key or token', description: 'Generate random bytes for shared secrets, API tokens, and encryption keys.', icon: 'M14 10a4 4 0 1 0-4 4h2v3h3v3h4v-4l-5-6Z' },
  { id: 'credentials', label: 'Credential pair', description: 'Generate an ID and a secret with separate sizes, encodings, and prefixes.', icon: 'M4 7h16v11H4zM8 11h2m-2 3h3m3-2h3' },
  { id: 'keypair', label: 'Key pair', description: 'Export a private PKCS#8 key and a public SPKI key in PEM format.', icon: 'M7 13a4 4 0 1 1 3.5-2L15 16v3h-3l-1-1m4-10a3 3 0 1 1 2 3l3 3' },
  { id: 'jwt', label: 'Signed JWT', description: 'Sign a JSON payload with a fresh HMAC secret and get both values.', icon: 'M8 5H6a2 2 0 0 0-2 2v3l-2 2 2 2v3a2 2 0 0 0 2 2h2m8-14h2a2 2 0 0 1 2 2v3l2 2-2 2v3a2 2 0 0 1-2 2h-2' },
  { id: 'uuid', label: 'UUID', description: 'Generate a random version 4 UUID.', icon: 'M5 9h14M5 15h14M10 5 8 19m8-14-2 14' },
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
    <header class="generator-intro">
      <div>
        <h2 id="generator-title">Password & key generator</h2>
        <p>Generate passwords, keys, and tokens with browser cryptography.</p>
      </div>
      <p class="generator-local">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <rect x="5" y="10" width="14" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v2" stroke-linecap="round" />
        </svg>
        Runs locally
      </p>
    </header>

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

            <button type="submit" class="btn generator-submit" :disabled="busy">
              {{ busy ? 'Generating…' : 'Generate' }}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 12h15m-6-6 6 6-6 6" />
              </svg>
            </button>
          </fieldset>
          <p v-if="error" class="alert alert-error" role="alert">{{ error }}</p>
        </form>
      </div>

      <section class="generator-panel result-panel" aria-labelledby="generator-output" :aria-busy="busy">
        <div class="generator-panel-header result-panel-header">
          <h3 id="generator-output">Generated output</h3>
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
.generator {
  --generator-accent: #087565;
  --generator-tint: #e3f5ef;
}

.dark .generator {
  --generator-accent: #78dec4;
  --generator-tint: #173b38;
}

.generator-intro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.15rem;
  padding: clamp(1.25rem, 3vw, 2rem);
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: radial-gradient(ellipse at top right, var(--generator-tint), transparent 72%), var(--surface);
}

.generator-intro h2 {
  margin: 0;
  font-size: clamp(1.55rem, 3.5vw, 2.5rem);
  line-height: 1.12;
  letter-spacing: -0.05em;
}

.generator-intro p,
.generator-panel-header p {
  margin: 0.45rem 0 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.generator-intro .generator-local {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  color: var(--generator-accent);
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
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.55rem;
  margin-bottom: 1rem;
}

.generator-tool {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 3.25rem;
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
  border-color: var(--generator-accent);
  background: var(--generator-tint);
  color: var(--generator-accent);
}

.generator-tool:focus-visible,
.generator-submit:focus-visible {
  outline: 2px solid var(--generator-accent);
  outline-offset: 3px;
}

.generator-tool:disabled {
  cursor: wait;
  opacity: 0.7;
}

.generator-grid {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  align-items: start;
  gap: 1rem;
}

.generator-panel {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.generator-panel-header,
.generator-panel-body {
  padding: clamp(1rem, 2.4vw, 1.5rem);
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
  gap: 1rem;
}

.settings-panel :deep(.field-label),
.result-panel .field-label {
  font-size: 0.8rem;
  letter-spacing: 0;
  text-transform: none;
}

.settings-panel :deep(input[type='range']) {
  accent-color: var(--generator-accent);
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
  border-color: color-mix(in srgb, var(--generator-accent) 35%, var(--border));
  background: var(--generator-tint);
}

.generator input[type='checkbox'] {
  accent-color: var(--generator-accent);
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
  border-color: transparent;
  background: #087565;
  color: white;
  font-weight: 650;
}

.generator-submit:hover:not(:disabled) {
  border-color: transparent;
  background: #095c50;
  color: white;
}

.result-panel {
  --border: #29423e;
  --border-strong: #49625a;
  --surface: #142b27;
  --surface-2: #213c36;
  --surface-3: #34524a;
  --editor-bg: #10231f;
  --editor-fg: #dcf9ef;
  --text: #e5f5ef;
  --text-muted: #a7c3b8;
  --accent: #94efd3;
  --accent-soft: #244e44;
  --success: #8ee3b5;
  --success-soft: #214c3a;
  --warning: #f5ca75;
  --danger: #ffa298;
  color: var(--text);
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
  min-height: 14rem;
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

.generator-copy-primary:not(.copy-btn--copied):not(:disabled) {
  border-color: #9de8d2;
  background: #9de8d2;
  color: #132d27;
  font-weight: 650;
}

.generator-copy-primary:not(.copy-btn--copied):not(:disabled):hover {
  border-color: #c4f6e7;
  background: #c4f6e7;
  color: #132d27;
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

@media (max-width: 850px) {
  .generator-picker {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .generator-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .generator-empty {
    min-height: 8rem;
  }
}

@media (max-width: 380px) {
  .generator-picker {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
