<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { projectStore } from '../../store/projectStore.js'
import { listTaskRisks } from '../../utils/riskAssess.js'
import { useTodayKey } from '../../composables/useTodayKey.js'

const router = useRouter()
const { state } = projectStore
const { getToday } = useTodayKey()

/** 首屏四项核心功能一览（课程申报口径，与下方「核心功能」介绍区一一对应） */
const coreFeatures = [
  { title: '项目与任务分工', desc: '负责人 · 截止 · 优先级', color: '#4f46e5' },
  { title: '任务看板与进度', desc: '三列状态 · 自动统计', color: '#3b82f6' },
  { title: '进度风险预警', desc: '临期逾期自动提醒', color: '#d97706' },
  { title: '成果与贡献留痕', desc: '版本历史 · 贡献报告', color: '#059669' },
]

/** 一键体验：无演示数据时自动生成（不影响已有项目），并直接进入演示项目详情页 */
function startDemo() {
  const demo = projectStore.ensureDemoProject() || projectStore.recreateDemoProject()
  if (demo) {
    router.push({ name: 'project-detail', params: { id: demo.id } })
    return
  }
  router.push({ name: 'workbench' })
}

function scrollToSection(target) {
  document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' })
}

/**
 * 首屏看板预览：口径与真实演示项目完全一致（名称/任务数/完成率/风险随数据实时更新）。
 * 演示项目不存在时返回 null，模板降级为不随时间失效的静态示意。
 */
const preview = computed(() => {
  const demo = state.projects.find((project) => project.isDemo)
  const tasks = demo?.tasks ?? []
  if (!tasks.length) return null

  const risks = new Map(listTaskRisks(tasks, getToday()).map((item) => [item.task.id, item]))
  const byStatus = (status) => tasks.filter((task) => task.status === status)
  const doneCount = byStatus('done').length

  const pick = (status) =>
    byStatus(status)
      .slice(0, 2)
      .map((task, index) => ({
        id: task.id,
        name: task.name,
        risk: risks.get(task.id) ?? null,
        ava: ['a', 'b', 'c'][index % 3],
      }))

  return {
    name: demo.name,
    total: tasks.length,
    memberCount: demo.members.length,
    pct: Math.round((doneCount / tasks.length) * 100),
    todo: { count: byStatus('todo').length, tasks: pick('todo') },
    doing: { count: byStatus('doing').length, tasks: pick('doing') },
    done: { count: doneCount, tasks: pick('done') },
  }
})

/** 浮动风险卡：展示当前最紧急的真实任务与风险原因；无风险时不显示 */
const riskFloat = computed(() => {
  if (!preview.value) return null
  const demo = state.projects.find((project) => project.isDemo)
  const top = listTaskRisks(demo.tasks, getToday())[0]
  return top ? `「${top.task.name}」${top.note}` : null
})
</script>

<template>
  <section id="top" class="hero">
    <div class="hero__glow hero__glow--one" aria-hidden="true"></div>
    <div class="hero__glow hero__glow--two" aria-hidden="true"></div>

    <div class="container hero__inner">
      <!-- 左侧：品牌与主文案 -->
      <div class="hero__copy">
        <h1 class="hero__title">
          让小组合作，<br />
          每一步<span class="hero__title-mark">都有迹可循</span>。
        </h1>

        <p class="hero__desc">
          组迹是面向大学生课程小组与竞赛团队的协作管理工具，围绕任务分工、进度追踪、风险预警与贡献留痕四个环节，
          让每一次协作都被清晰记录，告别「分工不清、进度拖延、贡献难说」。
        </p>

        <div class="hero__actions">
          <el-button type="primary" size="large" round @click="startDemo">
            立即体验演示项目
          </el-button>
          <el-button size="large" round plain @click="$router.push({ name: 'workbench' })">
            进入工作台
          </el-button>
        </div>

        <!-- 四项核心功能一览 -->
        <ul class="hero__features" aria-label="四项核心功能">
          <li v-for="item in coreFeatures" :key="item.title" class="hero__feature">
            <span class="hero__feature-dot" :style="{ background: item.color }"></span>
            <div>
              <p class="hero__feature-name">{{ item.title }}</p>
              <p class="hero__feature-desc">{{ item.desc }}</p>
            </div>
          </li>
        </ul>

        <!-- AI 增强：区别于四项核心功能，单独突出 -->
        <div class="hero__ai">
          <span class="hero__ai-icon">✦</span>
          <div>
            <p class="hero__ai-name">
              AI 智能分析<span class="hero__ai-badge">AI 增强</span>
            </p>
            <p class="hero__ai-desc">已接入智谱真实大模型 · 风险解读 · 成员负荷 · 优先级建议</p>
          </div>
        </div>

        <button type="button" class="hero__more" @click="scrollToSection('features')">
          了解核心功能 ↓
        </button>
      </div>

      <!-- 右侧：看板预览（真实演示项目口径） -->
      <div class="hero__visual" aria-hidden="true">
        <div v-if="preview" class="board card">
          <div class="board__head">
            <div>
              <p class="board__title">{{ preview.name }}</p>
              <p class="board__sub">演示项目 · {{ preview.total }} 项任务 · {{ preview.memberCount }} 名成员</p>
            </div>
            <span class="board__progress-num">{{ preview.pct }}%</span>
          </div>

          <div class="board__progress">
            <span class="board__progress-bar" :style="{ width: `${preview.pct}%` }"></span>
          </div>

          <div class="board__columns">
            <div class="board__col">
              <p class="board__col-title board__col-title--todo">待办 · {{ preview.todo.count }}</p>
              <div v-for="task in preview.todo.tasks" :key="task.id" class="board__task">
                <span class="board__task-name">{{ task.name }}</span>
                <span class="board__task-meta" :class="{ 'board__task-meta--warn': task.risk }">
                  <i class="ava" :class="`ava--${task.ava}`"></i>{{ task.risk ? task.risk.note : '待开始' }}
                </span>
              </div>
            </div>

            <div class="board__col">
              <p class="board__col-title board__col-title--doing">进行中 · {{ preview.doing.count }}</p>
              <div v-for="task in preview.doing.tasks" :key="task.id" class="board__task">
                <span class="board__task-name">{{ task.name }}</span>
                <span class="board__task-meta" :class="{ 'board__task-meta--warn': task.risk }">
                  <i class="ava" :class="`ava--${task.ava}`"></i>{{ task.risk ? task.risk.note : '进行中' }}
                </span>
              </div>
            </div>

            <div class="board__col">
              <p class="board__col-title board__col-title--done">已完成 · {{ preview.done.count }}</p>
              <div
                v-for="task in preview.done.tasks"
                :key="task.id"
                class="board__task board__task--done"
              >
                <span class="board__task-name">{{ task.name }}</span>
                <span class="board__task-meta">✓ 已完成</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 无演示项目时的静态示意：不使用任何随时间失效的日期表达 -->
        <div v-else class="board card">
          <div class="board__head">
            <div>
              <p class="board__title">课程小组项目示例</p>
              <p class="board__sub">设计示意 · 6 项任务</p>
            </div>
            <span class="board__progress-num">33%</span>
          </div>

          <div class="board__progress">
            <span class="board__progress-bar" style="width: 33%"></span>
          </div>

          <div class="board__columns">
            <div class="board__col">
              <p class="board__col-title board__col-title--todo">待办 · 2</p>
              <div class="board__task">
                <span class="board__task-name">移动端适配</span>
                <span class="board__task-meta"><i class="ava ava--a"></i>待开始</span>
              </div>
              <div class="board__task">
                <span class="board__task-name">测试与文档撰写</span>
                <span class="board__task-meta"><i class="ava ava--b"></i>计划中</span>
              </div>
            </div>

            <div class="board__col">
              <p class="board__col-title board__col-title--doing">进行中 · 2</p>
              <div class="board__task">
                <span class="board__task-name">数据交互联调</span>
                <span class="board__task-meta board__task-meta--warn"><i class="ava ava--c"></i>临近截止</span>
              </div>
              <div class="board__task">
                <span class="board__task-name">组件库接入与看板开发</span>
                <span class="board__task-meta"><i class="ava ava--a"></i>稳步推进</span>
              </div>
            </div>

            <div class="board__col">
              <p class="board__col-title board__col-title--done">已完成 · 2</p>
              <div class="board__task board__task--done">
                <span class="board__task-name">需求分析与页面原型</span>
                <span class="board__task-meta">✓ 已完成</span>
              </div>
              <div class="board__task board__task--done">
                <span class="board__task-name">首页 UI 开发</span>
                <span class="board__task-meta">✓ 已完成</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 浮动信息卡：小尺寸、半透明，只点缀边角不遮挡看板内容 -->
        <div v-if="riskFloat" class="float float--risk">
          <span class="float__icon">⚠</span>
          <div>
            <p class="float__title">风险提醒</p>
            <p class="float__desc">{{ riskFloat }}</p>
          </div>
        </div>

        <div v-if="preview" class="float float--contrib">
          <span class="float__icon">✦</span>
          <div>
            <p class="float__title">团队贡献</p>
            <p class="float__desc">{{ preview.memberCount }} 名成员 · 成果与交接全程留痕</p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero {
  position: relative;
  padding: calc(var(--header-height) + 64px) 0 96px;
  overflow: hidden;
  background:
    radial-gradient(1000px 520px at 85% -10%, rgba(124, 58, 237, 0.1), transparent 60%),
    radial-gradient(900px 480px at -10% 20%, rgba(79, 70, 229, 0.09), transparent 60%),
    var(--bg-page);
}

.hero__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
  pointer-events: none;
}

.hero__glow--one {
  width: 420px;
  height: 420px;
  top: -160px;
  right: -80px;
  background: rgba(124, 58, 237, 0.16);
}

.hero__glow--two {
  width: 360px;
  height: 360px;
  bottom: -180px;
  left: -100px;
  background: rgba(59, 130, 246, 0.12);
}

.hero__inner {
  position: relative;
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  align-items: center;
  gap: 64px;
}

/* ---- 左侧文案 ---- */
.hero__title {
  font-size: 46px;
  font-weight: 800;
  line-height: 1.28;
  letter-spacing: 0.01em;
  margin-bottom: 20px;
}

.hero__title-mark {
  background: var(--brand-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero__desc {
  font-size: 17px;
  line-height: 1.75;
  color: var(--ink-500);
  max-width: 520px;
  margin-bottom: 32px;
}

.hero__actions {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 22px;
}

/* Element Plus 相邻按钮自带 margin-left，与 flex gap 叠加导致换行错位，归零后由 gap 统一控制 */
.hero__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* ---- 首屏四项核心功能一览 ---- */
.hero__features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  max-width: 520px;
  margin-bottom: 12px;
}

.hero__feature {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: 12px;
  padding: 10px 12px;
}

.hero__feature-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-top: 5px;
  flex-shrink: 0;
}

.hero__feature-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-700);
}

.hero__feature-desc {
  font-size: 11px;
  color: var(--ink-300);
  margin-top: 2px;
}

/* ---- AI 增强高亮条 ---- */
.hero__ai {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 520px;
  border: 1px solid rgba(124, 58, 237, 0.28);
  background: linear-gradient(90deg, rgba(124, 58, 237, 0.08), rgba(59, 130, 246, 0.08));
  border-radius: 12px;
  padding: 12px 14px;
  margin-bottom: 18px;
}

.hero__ai-icon {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: var(--brand-gradient);
  color: #fff;
  font-size: 15px;
  flex-shrink: 0;
}

.hero__ai-name {
  font-size: 13px;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 8px;
}

.hero__ai-badge {
  font-size: 10px;
  font-weight: 700;
  color: #7c3aed;
  background: rgba(124, 58, 237, 0.1);
  border-radius: var(--radius-pill);
  padding: 2px 8px;
}

.hero__ai-desc {
  font-size: 11px;
  color: var(--ink-500);
  margin-top: 3px;
}

.hero__more {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-500);
  background: none;
  border: none;
  padding: 0;
  font-family: inherit;
  cursor: pointer;
  transition: color 0.2s ease;
}

.hero__more:hover {
  color: var(--brand-primary);
}

/* ---- 右侧看板预览 ---- */
.hero__visual {
  position: relative;
}

.board {
  padding: 24px;
  border-radius: var(--radius-lg);
}

.board__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 16px;
}

.board__title {
  font-size: 16px;
  font-weight: 700;
}

.board__sub {
  font-size: 12px;
  color: var(--ink-300);
  margin-top: 2px;
}

.board__progress-num {
  font-size: 22px;
  font-weight: 800;
  background: var(--brand-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.board__progress {
  height: 8px;
  border-radius: var(--radius-pill);
  background: #eef0f6;
  overflow: hidden;
  margin-bottom: 20px;
}

.board__progress-bar {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--brand-gradient);
  transition: width 0.3s ease;
}

.board__columns {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.board__col {
  background: #f8f9fc;
  border-radius: var(--radius-md);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.board__col-title {
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 2px;
}

.board__col-title--todo {
  color: var(--ink-500);
}

.board__col-title--doing {
  color: var(--color-info);
}

.board__col-title--done {
  color: var(--color-success);
}

.board__task {
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: 10px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.board__task--done {
  opacity: 0.7;
}

.board__task-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-700);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.board__task-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--ink-300);
}

.board__task-meta--warn {
  color: var(--color-warning);
  font-weight: 600;
}

.ava {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  flex-shrink: 0;
}

.ava--a {
  background: #6366f1;
}

.ava--b {
  background: #10b981;
}

.ava--c {
  background: #f59e0b;
}

/* ---- 浮动信息卡：收窄到边角，半透明 + 轻阴影，不遮挡任务内容 ---- */
.float {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(6px);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md);
  box-shadow: 0 10px 28px rgba(30, 27, 75, 0.12);
  padding: 8px 12px;
}

.float--risk {
  right: -22px;
  bottom: -18px;
  animation: floaty 4s ease-in-out infinite;
}

.float--contrib {
  left: -26px;
  top: -16px;
  animation: floaty 4.6s ease-in-out infinite reverse;
}

.float__icon {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-size: 13px;
  flex-shrink: 0;
}

.float--risk .float__icon {
  background: #fef2f2;
  color: var(--color-danger);
}

.float--contrib .float__icon {
  background: rgba(79, 70, 229, 0.1);
  color: var(--brand-primary);
}

.float__title {
  font-size: 12px;
  font-weight: 700;
}

.float__desc {
  font-size: 11px;
  color: var(--ink-500);
  white-space: nowrap;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
}

@keyframes floaty {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-6px);
  }
}

/* ---- 响应式 ---- */
@media (max-width: 960px) {
  .hero {
    padding: calc(var(--header-height) + 48px) 0 72px;
  }

  .hero__inner {
    grid-template-columns: 1fr;
    gap: 48px;
  }

  .hero__title {
    font-size: 34px;
  }

  .hero__desc {
    font-size: 16px;
  }

  .hero__visual {
    max-width: 560px;
  }

  /* 单列布局下浮动卡改为贴边点缀，不再悬出容器 */
  .float--risk {
    right: 8px;
    bottom: -16px;
  }

  .float--contrib {
    left: 8px;
    top: -14px;
  }
}

@media (max-width: 640px) {
  .hero__title {
    font-size: 28px;
  }

  .hero__actions :deep(.el-button) {
    flex: 1 1 auto;
    min-height: 44px;
  }

  .hero__features {
    grid-template-columns: 1fr;
  }

  .board {
    padding: 16px;
  }

  .board__columns {
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  /* 手机端隐藏装饰性浮动卡，保证看板预览完整可见且不溢出 */
  .float {
    display: none;
  }
}
</style>
