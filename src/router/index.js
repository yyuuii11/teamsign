import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

/**
 * 组迹路由配置
 * 生产环境部署在 /teamsign/ 子路径下，使用 hash 模式：
 * 页面刷新不会 404，也无需修改服务器 Nginx 配置。
 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/workbench',
      name: 'workbench',
      // 懒加载：工作台代码单独打包，首次进入时再下载
      component: () => import('../views/workbench/WorkbenchView.vue'),
    },
    {
      // 项目详情页：:id 为项目 ID，页面里据此查找项目
      path: '/workbench/project/:id',
      name: 'project-detail',
      component: () => import('../views/workbench/ProjectDetailView.vue'),
    },
    {
      // 未匹配到的地址统一回到首页，避免出现空白页
      path: '/:pathMatch(.*)*',
      redirect: { name: 'home' },
    },
  ],
  scrollBehavior(to, from, savedPosition) {
    // 浏览器前进/后退时恢复之前的滚动位置，否则回到顶部
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

export default router
