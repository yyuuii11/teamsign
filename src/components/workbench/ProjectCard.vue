<script setup>
import { PROJECT_TYPE_TAGS } from '../../constants/index.js'
import { formatDate } from '../../utils/format.js'

/**
 * 项目卡片：展示名称、类型、简介、创建时间与成员/任务数量
 * 点击卡片整体进入项目详情；编辑/删除按钮已阻止事件冒泡
 */
defineProps({
  project: { type: Object, required: true },
})
defineEmits(['open', 'edit', 'remove'])
</script>

<template>
  <article class="card project-card" @click="$emit('open', project)">
    <div class="project-card__head">
      <h3 class="project-card__name">
        {{ project.name }}
        <el-tag v-if="project.isDemo" type="warning" effect="light" round size="small">
          演示
        </el-tag>
      </h3>
      <el-tag
        :type="PROJECT_TYPE_TAGS[project.type]?.tag || 'info'"
        effect="light"
        round
        size="small"
      >
        {{ PROJECT_TYPE_TAGS[project.type]?.label || '其他' }}
      </el-tag>
    </div>

    <p class="project-card__desc">{{ project.description || '暂无简介' }}</p>

    <div class="project-card__meta">
      <span class="project-card__counts">
        {{ project.members.length }} 名成员 · {{ project.tasks.length }} 项任务
      </span>
      <span class="project-card__time">创建于 {{ formatDate(project.createdAt) }}</span>
    </div>

    <div class="project-card__actions">
      <el-button text type="primary" size="small" @click.stop="$emit('edit', project)">
        编辑
      </el-button>
      <el-button text type="danger" size="small" @click.stop="$emit('remove', project)">
        删除
      </el-button>
    </div>
  </article>
</template>

<style scoped>
.project-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 22px 20px 14px;
  cursor: pointer;
}

.project-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.project-card__name {
  font-size: 17px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.project-card__desc {
  font-size: 14px;
  line-height: 1.6;
  color: var(--ink-500);
  min-height: 44px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.project-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--ink-300);
}

.project-card__actions {
  display: flex;
  justify-content: flex-end;
  border-top: 1px solid var(--border-base);
  padding-top: 8px;
}
</style>
