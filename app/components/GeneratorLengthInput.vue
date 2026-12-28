<script setup lang="ts">
const value = defineModel<number>({ required: true })
const props = defineProps<{
  label: string
  min: number
  max: number
  step?: number
}>()

const inputId = useId()
const sliderValue = computed(() => {
  if (!Number.isFinite(value.value)) return props.min
  return Math.min(props.max, Math.max(props.min, value.value))
})

function onSliderInput(event: Event) {
  const input = event.target
  if (input instanceof HTMLInputElement) value.value = input.valueAsNumber
}
</script>

<template>
  <div class="length-control">
    <label class="field-label" :for="inputId">{{ label }}</label>
    <div class="length-control-inputs">
      <input
        type="range"
        :value="sliderValue"
        :min="min"
        :max="max"
        :step="step"
        :aria-label="`Adjust ${label.toLowerCase()}`"
        @input="onSliderInput"
      >
      <input
        :id="inputId"
        v-model.number="value"
        class="field-input"
        type="number"
        :min="min"
        :max="max"
        :step="step"
        required
      >
    </div>
  </div>
</template>

<style scoped>
.length-control {
  display: grid;
  min-width: 0;
  gap: 0.3rem;
}

.length-control-inputs {
  display: grid;
  grid-template-columns: minmax(3rem, 1fr) minmax(4.5rem, 5.5rem);
  align-items: center;
  gap: 0.65rem;
}

.length-control input {
  min-width: 0;
  width: 100%;
}

.length-control input[type='range'] {
  margin: 0;
  min-height: 2rem;
  accent-color: var(--accent);
  cursor: pointer;
}

.length-control input[type='range']:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
