<script setup lang="ts">
import { SITE } from '~/constants/site'

const { activeTab } = useJwtWorkbench()
</script>

<template>
  <div class="shell">
    <a class="skip-link" href="#tool-content">Skip to tool</a>
    <header class="shell-header">
      <div class="shell-brand">
        <span class="shell-mark" aria-hidden="true">{ }</span>
        <h1>{{ SITE.name }}</h1>
      </div>
      <div class="shell-header-actions">
        <GitHubLink />
        <ThemeToggle />
      </div>
    </header>

    <div class="shell-inner">
      <AppTabBar v-model="activeTab" />

      <main id="tool-content" class="shell-main" tabindex="-1">
        <div v-show="activeTab === 'decode'" id="tool-panel-decode" role="tabpanel" aria-labelledby="tool-tab-decode">
          <DecodeWorkspace />
        </div>
        <div v-show="activeTab === 'encode'" id="tool-panel-encode" role="tabpanel" aria-labelledby="tool-tab-encode">
          <EncodeWorkspace />
        </div>
        <div v-show="activeTab === 'format'" id="tool-panel-format" role="tabpanel" aria-labelledby="tool-tab-format">
          <FormatWorkspace />
        </div>
        <div v-show="activeTab === 'generate'" id="tool-panel-generate" role="tabpanel" aria-labelledby="tool-tab-generate">
          <GenerateWorkspace v-if="activeTab === 'generate'" />
        </div>
      </main>
    </div>
  </div>
</template>
