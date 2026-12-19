import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { authStore } from '../store/authStore.js'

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
      path: '/login',
      name: 'login',
      // 演示登录页（课程演示用，非真实身份认证）
      component: () => import('../views/LoginView.vue'),
    },
    {
      path: '/register',
      name: 'register',
      // 本地演示注册页：注册账号仅保存在当前浏览器
      component: () => import('../views/RegisterView.vue'),
    },
    {
      path: '/workbench',
      name: 'workbench',
      // 懒加载：工作台代码单独打包，首次进入时再下载
      component: () => import('../views/workbench/WorkbenchView.vue'),
      // 演示登录守卫：未登录访问工作台先去登录页（登录后回到原地址）
      meta: { requiresDemoAuth: true },
    },
    {
      // 项目详情页：:id 为项目 ID，页面里据此查找项目
      // 有意保持公开：首页「一键体验演示项目」无需登录即可直达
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

// 课程演示登录守卫：只拦截工作台入口；项目详情页保持公开（一键体验直达）
router.beforeEach((to) => {
  if (to.meta?.requiresDemoAuth && !authStore.state.loggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  // 已登录用户访问登录页直接进入工作台，避免重复登录
  if ((to.name === 'login' || to.name === 'register') && authStore.state.loggedIn) {
    return { name: 'workbench' }
  }
})

export default router
