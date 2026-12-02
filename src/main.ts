import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import HomePage from './pages/HomePage.vue'
import InfoPage from './pages/InfoPage.vue'
import { app } from './config/app'
import './style.css'

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', component: HomePage, meta: { title: '엑셀 개인정보 마스킹' } },
    {
      path: '/workspace',
      component: () => import('./pages/WorkspacePage.vue'),
      meta: { title: '파일 작업', private: true },
    },
    {
      path: '/guide',
      name: 'guide',
      component: InfoPage,
      meta: {
        title: '사용 안내',
        description: '파일 선택부터 안전한 결과 다운로드까지 작업 방법을 확인하세요.',
      },
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: InfoPage,
      meta: {
        title: '개인정보 처리 안내',
        description: '파일 처리 위치와 작업 데이터의 보관 방식을 확인하세요.',
      },
    },
    {
      path: '/terms',
      name: 'terms',
      component: InfoPage,
      meta: {
        title: '이용 안내',
        description: '지원 범위와 자동 탐지 결과를 검토할 때 주의할 점을 확인하세요.',
      },
    },
    {
      path: '/:pathMatch(.*)*',
      component: InfoPage,
      meta: { title: '페이지를 찾을 수 없음', private: true },
    },
  ],
})
router.afterEach((route) => {
  const set = (selector: string, content: string) =>
    document.querySelector(selector)?.setAttribute('content', content)
  document.title = `${route.meta.title} | ${app.name}`
  const description = String(route.meta.description || app.description)
  set('meta[name=description]', description)
  set('meta[property="og:title"]', document.title)
  set('meta[property="og:description"]', description)
  document.querySelector('meta[name=robots]')?.remove()
  document.querySelector('link[rel=canonical]')?.remove()
  if (route.meta.private) {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow'
    document.head.append(robots)
  } else {
    const link = document.createElement('link')
    link.rel = 'canonical'
    link.href = new URL(
      route.path.replace(/\/$/, '') || '/',
      import.meta.env.VITE_SITE_URL || location.origin,
    ).href
    document.head.append(link)
  }
})
createApp(App).use(createPinia()).use(router).mount('#app')
