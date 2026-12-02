<script setup lang="ts">
import { labels, modes, type Rule } from '../core/model'
const rule = defineModel<Rule>({ required: true })
defineProps<{ kind?: boolean; fallback?: string }>()
function set<K extends keyof Rule>(field: K, value: Rule[K]) {
  rule.value = { ...rule.value, [field]: value }
}
function text(event: Event) {
  return (event.target as HTMLInputElement | HTMLSelectElement).value
}
function numberInput(field: 'start' | 'end', event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber
  set(field, Number.isFinite(value) ? value : undefined)
}
</script>
<template>
  <div class="fields">
    <label v-if="kind"
      >셀 전체 유형<select
        :value="rule.kind ?? ''"
        @change="set('kind', (text($event) || undefined) as Rule['kind'])"
      >
        <option value="">자동 탐지</option>
        <option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option>
      </select></label
    >
    <label
      >변환 방식<select
        :value="rule.mode ?? ''"
        @change="set('mode', (text($event) || undefined) as Rule['mode'])"
      >
        <option value="">{{ fallback || '상위 정책 따르기' }}</option>
        <option v-for="(label, key) in modes" :key="key" :value="key">{{ label }}</option>
      </select></label
    >
    <label
      >마스킹 문자<input
        :value="rule.mask"
        @input="set('mask', text($event))"
        maxlength="2"
        placeholder="*"
    /></label>
    <label
      >앞자리 유지<input
        type="number"
        min="0"
        max="32767"
        :value="rule.start"
        @input="numberInput('start', $event)"
    /></label>
    <label
      >뒷자리 유지<input
        type="number"
        min="0"
        max="32767"
        :value="rule.end"
        @input="numberInput('end', $event)"
    /></label>
    <label
      >고정 문자열<input
        :value="rule.replacement"
        @input="set('replacement', text($event))"
        maxlength="256"
        placeholder="[가림]"
    /></label>
    <label
      >가명 접두사<input
        :value="rule.prefix"
        @input="set('prefix', text($event))"
        maxlength="40"
        placeholder="PERSON"
    /></label>
  </div>
</template>
