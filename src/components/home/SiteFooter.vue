<script setup>
function scrollToSection(target) {
  const el = document.getElementById(target)
  if (!el) return
  // 显式计算目标位置并预留固定导航栏高度，避免标题被遮挡
  const top = el.getBoundingClientRect().top + window.scrollY - 72
  window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' })
}
</script>

<template>
  <footer class="footer">
    <div class="container footer__inner">
      <div class="footer__brand">
        <p class="footer__name">组迹 · TeamSign</p>
        <p class="footer__desc">面向大学生课程小组与竞赛团队的协作与进度预警工具。</p>
      </div>

      <nav class="footer__nav" aria-label="页脚导航">
        <button type="button" @click="scrollToSection('features')">核心功能</button>
        <button type="button" @click="scrollToSection('highlights')">产品特色</button>
        <button type="button" @click="scrollToSection('workflow')">使用流程</button>
        <router-link to="/workbench">工作台</router-link>
      </nav>
    </div>

    <div class="container footer__bottom">
      <span>© {{ new Date().getFullYear() }} 组迹 TeamSign</span>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  background: #14161f;
  color: rgba(255, 255, 255, 0.72);
  padding: 56px 0 28px;
}

.footer__inner {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 32px;
  padding-bottom: 36px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.footer__name {
  font-size: 18px;
  font-weight: 700;
  color: #fff;
  margin-bottom: 8px;
}

.footer__desc {
  font-size: 14px;
  max-width: 380px;
}

.footer__nav {
  display: flex;
  gap: 28px;
  flex-shrink: 0;
}

.footer__nav a,
.footer__nav button {
  font-size: 14px;
  color: inherit;
  background: none;
  border: none;
  padding: 0;
  font-family: inherit;
  cursor: pointer;
  transition: color 0.2s ease;
}

.footer__nav a:hover,
.footer__nav button:hover {
  color: #fff;
}

.footer__bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  padding-top: 24px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
}

@media (max-width: 640px) {
  .footer__inner {
    flex-direction: column;
  }

  .footer__nav {
    gap: 20px;
    flex-wrap: wrap;
  }
}
</style>
