<script setup lang="ts">
import { ref } from 'vue'
import { Moon, ShieldCheck, Sun } from '@lucide/vue'
import { app } from './config/app'

const dark = ref(false)
try {
  const theme = localStorage.getItem('garimgyeol-theme')
  const previousTheme = localStorage.getItem('datamask-theme')
  dark.value = (theme ?? previousTheme) === 'dark'
  if (previousTheme !== null) {
    if (theme === null && (previousTheme === 'light' || previousTheme === 'dark')) {
      localStorage.setItem('garimgyeol-theme', previousTheme)
    }
    localStorage.removeItem('datamask-theme')
  }
} catch {
  /* Storage may be disabled. */
}
document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
function toggleTheme() {
  dark.value = !dark.value
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  try {
    localStorage.setItem('garimgyeol-theme', dark.value ? 'dark' : 'light')
  } catch {
    /* Theme still works for this visit. */
  }
}
</script>
<template>
  <a class="skip" href="#main">본문 바로가기</a>
  <header class="topbar">
    <div class="wrap navig">
      <RouterLink class="brand" to="/"
        ><span class="brand-icon"><ShieldCheck :size="20" /></span>{{ app.name }}</RouterLink
      >
      <nav aria-label="주 메뉴">
        <RouterLink to="/guide">사용 가이드</RouterLink
        ><RouterLink to="/workspace">작업 공간</RouterLink>
      </nav>
      <button
        class="icon-button"
        type="button"
        :aria-label="dark ? '밝은 테마' : '어두운 테마'"
        @click="toggleTheme"
      >
        <Sun v-if="dark" :size="18" /><Moon v-else :size="18" />
      </button>
    </div>
  </header>
  <main id="main" tabindex="-1"><RouterView /></main>
  <footer>
    <div class="wrap foot">
      <RouterLink to="/" class="brand">{{ app.name }}</RouterLink>
      <nav aria-label="하단 메뉴">
        <RouterLink to="/guide">사용 가이드</RouterLink
        ><RouterLink to="/privacy">개인정보 처리 안내</RouterLink
        ><RouterLink to="/terms">이용 안내</RouterLink>
      </nav>
    </div>
  </footer>
</template>
