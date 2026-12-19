<script setup>
/**
 * 成员卡片：色块首字头像 + 姓名 + 角色标签 + 编辑/移出操作
 * 移出 = 成员退出项目（有未完成任务时由父组件进入交接流程）
 */
defineProps({
  member: { type: Object, required: true },
})
defineEmits(['edit', 'exit'])
</script>

<template>
  <article class="member-card" :class="{ 'member-card--leader': member.role === '组长' }">
    <span class="member-card__avatar" :style="{ backgroundColor: member.color }">
      {{ member.name.slice(0, 1) }}
    </span>

    <div class="member-card__info">
      <h3 class="member-card__name">{{ member.name }}</h3>
      <el-tag
        size="small"
        effect="plain"
        round
        :type="member.role === '组长' ? 'warning' : 'info'"
      >
        {{ member.role || '组员' }}
      </el-tag>
    </div>

    <div class="member-card__actions">
      <el-button text type="primary" size="small" @click="$emit('edit', member)">
        编辑
      </el-button>
      <el-button text type="danger" size="small" @click="$emit('exit', member)">
        移出
      </el-button>
    </div>
  </article>
</template>

<style scoped>
.member-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 18px;
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.member-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-card-hover, var(--shadow-card));
}

/* 组长卡片：浅紫背景 + 紫色边框，轻微突出身份 */
.member-card--leader {
  background: #f8f5ff;
  border-color: rgba(124, 58, 237, 0.45);
}

.member-card__avatar {
  flex-shrink: 0;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  user-select: none;
}

.member-card__info {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}

.member-card__name {
  font-size: 15px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.member-card__actions {
  flex-shrink: 0;
  display: flex;
}

@media (max-width: 560px) {
  .member-card {
    flex-wrap: wrap;
  }

  .member-card__actions {
    width: 100%;
    justify-content: flex-end;
    padding-top: 4px;
  }
}
</style>
