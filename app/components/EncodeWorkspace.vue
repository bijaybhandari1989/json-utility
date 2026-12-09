<script setup lang="ts">
const {
  algorithm,
  token,
  headerText,
  payloadObject,
  keyMaterial,
  keyFormat,
  keyRole,
  headerError,
  payloadError,
  actionError,
  isSyncing,
  showJwtStatus,
  jwtValid,
  signatureVerified,
  tokenHasSignature,
  formatHeader,
  generateJwt,
  loadSample,
  clearAll,
  applyClaim,
  clearClaim,
} = useJwtWorkbench()

const globalError = computed(() => {
  const action = String(actionError.value ?? '').trim()
  if (action) return action
  return String(payloadError.value ?? '').trim()
})

function setPayloadError(message: string) {
  payloadError.value = message
}
</script>

<template>
  <div class="encode-workspace tool-workspace">
    <ToolWorkspaceHeading title="Encode JWT" description="Edit the header and claims, then sign the token with your key.">
      <button type="button" class="btn" @click="loadSample">Load sample</button>
      <button type="button" class="btn btn-ghost" @click="clearAll">Clear</button>
      <button type="button" class="btn tool-primary" :disabled="isSyncing" @click="generateJwt">
        {{ isSyncing ? 'Signing…' : 'Generate JWT' }}
      </button>
    </ToolWorkspaceHeading>

    <div class="jwt-columns">
      <div class="jwt-column">
        <section class="card encode-output-card tool-output">
          <div class="card-header">
            <h3 class="card-title">Signed JWT</h3>
            <div class="card-actions">
              <label class="field-label inline">
                Algorithm
                <AlgorithmSelect v-model="algorithm" />
              </label>
              <CopyButton :text="token" label="Copy JWT" class="tool-copy" />
            </div>
          </div>
          <div class="card-body">
            <p class="hint-text encode-output-hint">
              Header and payload edits update the token automatically. After changing the key, select Generate JWT to sign again.
            </p>
            <JwtTokenInput v-model="token" label="Signed JWT" placeholder="Your signed JWT appears here" />
            <JwtStatusPanel
              :visible="showJwtStatus"
              :jwt-valid="jwtValid"
              :has-signature="tokenHasSignature"
              :signature-verified="signatureVerified"
            />
          </div>
        </section>

        <div v-if="globalError" class="alert alert-error" role="alert">
          {{ globalError }}
        </div>

        <KeyInputPanel
          v-model:key-material="keyMaterial"
          v-model:key-format="keyFormat"
          v-model:key-role="keyRole"
          :algorithm="algorithm"
          mode="sign"
        />
      </div>
      <div class="grid-payload-split">
        <HeaderPayloadDecodedPanel
          v-model="headerText"
          :payload-object="payloadObject"
          :header-error="headerError"
          @format="formatHeader"
        />
        <PayloadPanel
          v-model="payloadObject"
          @apply-claim="applyClaim"
          @clear-claim="clearClaim"
          @validation-error="setPayloadError"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.encode-output-hint {
  margin: 0 0 0.75rem;
}
</style>
