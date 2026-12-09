<script setup lang="ts">
import { SAMPLE_JSON } from '~/constants/samples'
import type { JsonFormatStyle } from '~/types/jsonFormat'
import { JSON_FORMAT_OPTIONS, formatJsonValue } from '~/utils/jsonFormat'

const jsonInput = ref(SAMPLE_JSON)
const style = ref<JsonFormatStyle>('pretty')
const view = ref<'text' | 'tree'>('text')

const formatted = computed(() => formatJsonValue(jsonInput.value, style.value))

const hasInput = computed(() => jsonInput.value.trim().length > 0)
const canCopy = computed(
  () => hasInput.value && !formatted.value.error && formatted.value.text.length > 0,
)

const hasOutput = computed(
  () => hasInput.value && !formatted.value.error,
)

watch(style, () => {
  if (formatted.value.option.collapse === 'collapsed') view.value = 'tree'
})

function loadSample() {
  jsonInput.value = SAMPLE_JSON
}

function clearAll() {
  jsonInput.value = ''
}
</script>

<template>
  <div class="format-workspace tool-workspace">
    <ToolWorkspaceHeading title="Format JSON" description="Format or minify JSON and explore it in an interactive tree.">
      <button type="button" class="btn" @click="loadSample">Load sample</button>
      <button type="button" class="btn btn-ghost" @click="clearAll">Clear</button>
    </ToolWorkspaceHeading>

    <div class="grid-format-split">
      <section class="card">
        <div class="card-header">
          <label class="card-title" for="format-json-input">JSON input</label>
        </div>
        <div class="card-body">
          <textarea
            id="format-json-input"
            v-model="jsonInput"
            class="json-editor format-input"
            placeholder='{"key": "value"}'
            spellcheck="false"
            rows="12"
          />
        </div>
      </section>

      <section class="card format-output-card tool-output">
        <div class="card-header">
          <h3 class="card-title">Formatted output</h3>
          <div class="card-actions format-output-actions">
            <div class="format-style-control">
              <label for="format-style" class="format-style-label">Style</label>
              <select
                id="format-style"
                v-model="style"
                class="field-select format-style-select"
              >
                <option
                  v-for="option in JSON_FORMAT_OPTIONS"
                  :key="option.id"
                  :value="option.id"
                >
                  {{ option.label }}
                </option>
              </select>
            </div>
            <CopyButton
              :text="formatted.text"
              label="Copy JSON"
              class="tool-copy"
              :disabled="!canCopy"
            />
          </div>
        </div>
        <div class="card-body format-output-body">
          <div v-if="hasOutput" class="format-view" role="group" aria-label="Output view">
            <button type="button" :aria-pressed="view === 'text'" @click="view = 'text'">Text</button>
            <button type="button" :aria-pressed="view === 'tree'" @click="view = 'tree'">Tree</button>
          </div>
          <p v-if="!hasInput" class="hint-text empty-hint">
            Paste JSON to see formatted output.
          </p>
          <p v-else-if="formatted.error" class="error-text">
            {{ formatted.error }}
          </p>
          <template v-else-if="hasOutput">
            <pre v-if="view === 'text'" class="json-formatted-preview">{{ formatted.text }}</pre>
            <CollapsibleJsonViewer
              v-else
              :key="style"
              :data="formatted.data"
              :collapse-default="formatted.option.collapse"
              :indent-spaces="formatted.option.indent || 2"
            />
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.format-input {
  min-height: 12rem;
}

.format-output-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 0.65rem;
}

@media (min-width: 960px) {
  .format-input {
    min-height: 28rem;
  }
}

.format-style-control {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.format-style-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
  white-space: nowrap;
}

.format-style-select {
  min-width: 0;
  max-width: min(15rem, 55vw);
}

.format-view {
  display: flex;
  align-self: flex-start;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
}

.format-view button {
  min-height: 2rem;
  padding: 0 0.85rem;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text-muted);
}

.format-view button[aria-pressed='true'] {
  background: var(--surface-3);
  color: var(--text);
}

.empty-hint {
  margin: 0;
}

.json-formatted-preview {
  margin: 0;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background-color: var(--editor-bg);
  color: var(--editor-fg);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  line-height: 1.45;
  white-space: pre;
  overflow: auto;
  flex: 1;
  max-height: 72vh;
  tab-size: 4;
}
</style>
