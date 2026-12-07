<script setup>
import { computed } from 'vue'
import { formatDate } from '../../utils/format.js'

/**
 * 历史成员卡片：展示已退出成员及其贡献记录
 * - 名下历史任务：当前仍分配给该成员的任务 + 曾交接给别人的任务
 */
const props = defineProps({
  member: { type: Object, required: true },
  project: { type: Object, required: true },
})

const contributions = computed(() => {
  const tasks = props.project.tasks
  const related = tasks.filter(
    (task) =>
      task.assigneeId === props.member.id ||
      (task.handovers || []).some((record) => record.fromId === props.member.id)
  )
  return {
    total: related.length,
    done: related.filter((task) => task.status === 'done').length,
  }
})
</script>

<template>
  <article class="former-card">
    <span class="former-card__avatar" :style="{ backgroundColor: member.color }">
      {{ member.name.slice(0, 1) }}
    </span>

    <div class="former-card__info">
      <div class="former-card__head">
        <h3 class="former-card__name">{{ member.name }}</h3>
        <el-tag size="small" effect="plain" round :type="member.role === '组长' ? 'warning' : 'info'">
          {{ member.role || '组员' }}
        </el-tag>
        <el-tag size="small" effect="plain" round type="info">已退出</el-tag>
      </div>
      <p class="former-card__meta">
        退出于 {{ formatDate(member.exitedAt) }} · 名下历史任务 {{ contributions.total }} 项
        <template v-if="contributions.done > 0"> · 已完成 {{ contributions.done }} 项</template>
      </p>
    </div>
  </article>
</template>

<style scoped>
.former-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  background: var(--surface);
  border: 1px dashed var(--border-base);
  border-radius: var(--radius-lg);
}

.former-card__avatar {
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  opacity: 0.75;
}

.former-card__info {
  flex: 1;
  min-width: 0;
}

.former-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.former-card__name {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-500);
}

.former-card__meta {
  font-size: 12px;
  color: var(--ink-300);
  margin-top: 4px;
}
</style>
