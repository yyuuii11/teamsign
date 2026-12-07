<script setup>
import BrandLogo from '../BrandLogo.vue'

defineEmits(['open-roadmap'])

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
        <router-link to="/workbench" class="header__link">工作台</router-link>
      </nav>

      <div class="header__actions">
        <el-button
          class="header__cta"
          type="primary"
          round
          @click="$emit('open-roadmap')"
        >
          查看产品功能
        </el-button>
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
