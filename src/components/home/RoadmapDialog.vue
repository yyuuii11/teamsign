<script setup>
import { productFeatures } from '../../data/homeContent.js'

const visible = defineModel({ type: Boolean, default: false })
</script>

<template>
  <el-dialog
    v-model="visible"
    title="产品功能"
    width="560px"
    class="roadmap-dialog"
    append-to-body
  >
    <p class="roadmap-intro">
      组迹围绕小组协作的完整链路提供以下功能，所有数据保存在浏览器本地，打开即可体验。
    </p>

    <el-timeline class="roadmap-timeline">
      <el-timeline-item
        v-for="item in productFeatures"
        :key="item.name"
        type="primary"
        :hollow="false"
        timestamp=""
        placement="top"
      >
        <div class="roadmap-item roadmap-item--current">
          <div class="roadmap-item__head">
            <h4>{{ item.name }}</h4>
          </div>
          <p>{{ item.desc }}</p>
        </div>
      </el-timeline-item>
    </el-timeline>
  </el-dialog>
</template>

<style scoped>
.roadmap-intro {
  font-size: 14px;
  color: var(--ink-500);
  background: #f8f9fc;
  border-radius: var(--radius-md);
  padding: 12px 16px;
  margin-bottom: 20px;
}

.roadmap-timeline {
  padding-left: 4px;
}

.roadmap-item {
  padding-bottom: 4px;
}

.roadmap-item__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}

.roadmap-item__head h4 {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink-900);
}

.roadmap-item p {
  font-size: 13px;
  color: var(--ink-500);
  line-height: 1.7;
  margin: 0;
}

.roadmap-item--current {
  background: #f8f9fc;
  border-radius: var(--radius-md);
  padding: 10px 14px;
}

.roadmap-dialog {
  border-radius: var(--radius-lg);
}

.roadmap-dialog .el-dialog__header {
  padding-bottom: 12px;
}

@media (max-width: 640px) {
  .roadmap-dialog {
    width: 92vw !important;
    margin-top: 6vh !important;
  }
}
</style>
