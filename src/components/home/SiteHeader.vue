<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import BrandLogo from '../BrandLogo.vue'
import { authStore } from '../../store/authStore.js'

const router = useRouter()

defineEmits(['open-roadmap'])

// 演示登录状态（课程演示用，非真实身份认证）
// 顶部入口合并为唯一主按钮：未登录显示「登录」，已登录显示「工作台」
const loggedIn = computed(() => authStore.state.loggedIn)

// 使用 hash 路由后，页内定位改为 JS 滚动，避免裸锚点破坏路由地址
const navLinks = [
  { label: '核心功能', target: 'features' },
  { label: '产品特色', target: 'highlights' },
  { label: '使用流程', target: 'workflow' },
]

function scrollToSection(target) {
  const el = document.getElementById(target)
  if (!el) return
  // 显式计算目标位置并预留固定导航栏高度，避免标题被遮挡
  const top = el.getBoundingClientRect().top + window.scrollY - 72
  window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' })
}
</script>

<template>
  <header class="header">
    <div class="container header__inner">
      <a class="header__logo" href="#/" aria-label="组迹首页">
        <BrandLogo :size="34" />
      </a>

      <nav class="header__nav" aria-label="页面导航">
        <button
          v-for="link in navLinks"
          :key="link.target"
          type="button"
          class="header__link"
          @click="scrollToSection(link.target)"
        >
          {{ link.label }}
        </button>
        <button
          type="button"
          class="header__link"
          @click="$emit('open-roadmap')"
        >
          产品功能
        </button>
      </nav>

      <div class="header__actions">
        <!-- 唯一主入口：未登录 → 登录页；已登录 → 工作台（退出入口在工作台顶栏） -->
        <el-button
          v-if="loggedIn"
          class="header__cta"
          type="primary"
          round
          @click="router.push({ name: 'workbench' })"
        >
          工作台
        </el-button>
        <template v-else>
          <el-button
            class="header__cta"
            round
            plain
            @click="router.push({ name: 'login' })"
          >
            登录
          </el-button>
          <el-button
            class="header__cta"
            type="primary"
            round
            @click="router.push({ name: 'login' })"
          >
            开始使用
          </el-button>
        </template>
      </div>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 100;
  background: rgba(255, 255, 255, 0.82);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-base);
}

.header__inner {
  height: var(--header-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

.header__nav {
  display: flex;
  align-items: center;
  gap: 36px;
}

.header__link {
  font-size: 15px;
  font-weight: 500;
  color: var(--ink-700);
  background: none;
  border: none;
  padding: 0;
  font-family: inherit;
  cursor: pointer;
  transition: color 0.2s ease;
}

.header__link:hover {
  color: var(--brand-primary);
}

.header__cta {
  font-weight: 600;
}

@media (max-width: 768px) {
  .header__nav {
    display: none;
  }
}
</style>
