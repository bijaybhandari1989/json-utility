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
  tokenError,
  showJwtStatus,
  jwtValid,
  signatureVerified,
  tokenHasSignature,
  formatHeader,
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
  <div class="decode-workspace tool-workspace">
    <ToolWorkspaceHeading title="Decode JWT" description="Inspect a token’s header and claims, or verify its signature with a key.">
      <button type="button" class="btn" @click="loadSample">Load sample</button>
      <button type="button" class="btn btn-ghost" @click="clearAll">Clear</button>
    </ToolWorkspaceHeading>

    <div class="jwt-columns">
      <div class="jwt-column">
        <section class="card decode-token-card">
          <div class="card-header">
            <h3 class="card-title">Token input</h3>
            <div class="card-actions">
              <label class="field-label inline">
                Algorithm
                <AlgorithmSelect v-model="algorithm" />
              </label>
              <CopyButton :text="token" label="Copy token" />
            </div>
          </div>
          <div class="card-body">
            <JwtTokenInput v-model="token" label="JWT to decode" />
            <JwtStatusPanel
              :visible="showJwtStatus"
              :jwt-valid="jwtValid"
              :has-signature="tokenHasSignature"
              :signature-verified="signatureVerified"
            />
            <p v-if="tokenError" class="error-text">
              {{ tokenError }}
            </p>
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
          mode="verify"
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
