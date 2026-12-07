<script setup>
import { ref } from 'vue'
import SiteHeader from '../components/home/SiteHeader.vue'
import HeroSection from '../components/home/HeroSection.vue'
import FeatureSection from '../components/home/FeatureSection.vue'
import HighlightSection from '../components/home/HighlightSection.vue'
import RoadmapDialog from '../components/home/RoadmapDialog.vue'
import SiteFooter from '../components/home/SiteFooter.vue'

/* 产品使用流程：从创建项目到成果交付 */
const flowSteps = ['创建项目', '添加成员', '分配任务', '跟踪进度', '风险提醒', '成果交付']

const roadmapVisible = ref(false)
</script>

<template>
  <SiteHeader @open-roadmap="roadmapVisible = true" />

  <main>
    <HeroSection />
    <FeatureSection />
    <HighlightSection />

    <!-- 产品使用流程 -->
    <section id="workflow" class="section">
      <div class="container">
        <div class="cta card">
          <div class="cta__text">
            <h2 class="cta__title">简单六步，全程留痕</h2>
            <p class="cta__desc">
              从创建项目到成果交付，组迹覆盖小组协作的完整链路，每一步都有迹可循。
            </p>
            <ol class="cta__flow" aria-label="产品使用流程">
              <li v-for="(step, index) in flowSteps" :key="step" class="cta__step">
                <span class="cta__step-num">{{ index + 1 }}</span>
                <span class="cta__step-name">{{ step }}</span>
              </li>
            </ol>
          </div>
          <div class="cta__actions">
            <el-button
              type="primary"
              size="large"
              round
              class="cta__btn"
              @click="$router.push({ name: 'workbench' })"
            >
              进入工作台
            </el-button>
            <el-button size="large" round plain @click="roadmapVisible = true">
              查看产品功能
            </el-button>
          </div>
        </div>
      </div>
    </section>
  </main>

  <SiteFooter />

  <RoadmapDialog v-model="roadmapVisible" />
</template>

<style scoped>
.cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 32px;
  padding: 40px 48px;
  background:
    radial-gradient(520px 220px at 100% 0%, rgba(124, 58, 237, 0.08), transparent 65%),
    radial-gradient(520px 220px at 0% 100%, rgba(79, 70, 229, 0.08), transparent 65%),
    var(--surface);
}

.cta__title {
  font-size: 24px;
  font-weight: 700;
  margin-bottom: 8px;
}

.cta__desc {
  font-size: 15px;
  color: var(--ink-500);
  max-width: 520px;
}

/* 使用流程六步（沿用品牌紫蓝与胶囊样式） */
.cta__flow {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
  padding: 0;
  list-style: none;
}

.cta__step {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: rgba(79, 70, 229, 0.06);
  border: 1px solid rgba(79, 70, 229, 0.14);
  border-radius: var(--radius-pill);
  padding: 6px 14px 6px 8px;
}

.cta__step-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--brand-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cta__step-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-900);
}

.cta__actions {
  display: flex;
  gap: 14px;
  flex-shrink: 0;
}

.cta__btn {
  font-weight: 600;
}

@media (max-width: 768px) {
  .cta {
    flex-direction: column;
    align-items: flex-start;
    padding: 28px 24px;
  }

  .cta__actions {
    flex-direction: column;
    width: 100%;
  }

  .cta__actions .el-button {
    width: 100%;
    margin-left: 0;
  }
}
</style>
