<script setup lang="ts">
import type { AppTab } from '~/composables/useJwtWorkbench'

const activeTab = defineModel<AppTab>({ required: true })
const tabList = ref<HTMLElement | null>(null)

const tabs: { id: AppTab; label: string; icon: string }[] = [
  { id: 'decode', label: 'Decode JWT', icon: 'M8 7 3 12l5 5m8-10 5 5-5 5m-2-13-4 16' },
  { id: 'encode', label: 'Encode JWT', icon: 'm13 6 5 5M4 20l4-.8L20 7l-3-3L5 16l-1 4Z' },
  { id: 'format', label: 'Format JSON', icon: 'M9 4H7a2 2 0 0 0-2 2v3l-2 3 2 3v3a2 2 0 0 0 2 2h2m6-16h2a2 2 0 0 1 2 2v3l2 3-2 3v3a2 2 0 0 1-2 2h-2' },
  { id: 'generate', label: 'Generate', icon: 'M14 10a4 4 0 1 0-4 4h2v3h3v3h4v-4l-5-6Z' },
]

function navigate(event: KeyboardEvent) {
  const index = tabs.findIndex(tab => tab.id === activeTab.value)
  const offsets: Record<string, number> = {
    Home: 0,
    End: tabs.length - 1,
    ArrowLeft: (index - 1 + tabs.length) % tabs.length,
    ArrowRight: (index + 1) % tabs.length,
  }
  if (!Object.hasOwn(offsets, event.key)) return

  const tab = tabs[offsets[event.key]!]
  if (!tab) return

  event.preventDefault()
  activeTab.value = tab.id
  tabList.value?.querySelector<HTMLElement>(`#tool-tab-${tab.id}`)?.focus()
}
</script>

<template>
  <nav class="tool-navigation" aria-label="Tools">
    <div ref="tabList" class="tab-bar" role="tablist" aria-label="JSON utilities" aria-orientation="horizontal" @keydown="navigate">
      <button
        v-for="tab in tabs"
        :id="`tool-tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        class="tab-btn"
        :aria-selected="activeTab === tab.id"
        :aria-controls="`tool-panel-${tab.id}`"
        :tabindex="activeTab === tab.id ? 0 : -1"
        @click="activeTab = tab.id"
      >
        <span class="tab-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="tab.icon" />
          </svg>
        </span>
        <strong>{{ tab.label }}</strong>
      </button>
    </div>
  </nav>
</template>
