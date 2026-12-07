<script setup>
import { onMounted } from 'vue'
import { projectStore } from './store/projectStore.js'

/**
 * 应用挂载时执行一次演示数据初始化检查：
 * 仅当"首次访问且没有任何项目数据"时自动生成演示项目；
 * 已有数据或标记已存在时不会重复生成，也不会覆盖任何现有数据。
 */
onMounted(() => {
  projectStore.ensureDemoProject()
})
</script>

<template>
  <!-- 路由出口：首页 / 工作台等页面在这里切换 -->
  <router-view />
</template>
