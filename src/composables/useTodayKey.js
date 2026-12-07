import { ref, onBeforeUnmount } from 'vue'
import { toLocalDateKey } from '../utils/riskAssess.js'

/**
 * 响应式"今天"：页面保持打开跨过午夜后自动更新，风险状态随之重算。
 * - 每分钟检查一次本地日期字符串，变化时才触发响应式更新
 * - 组件卸载时清理定时器
 */
export function useTodayKey() {
  const todayKey = ref(toLocalDateKey(new Date()))
  const timer = setInterval(() => {
    const key = toLocalDateKey(new Date())
    if (key !== todayKey.value) {
      todayKey.value = key
    }
  }, 60 * 1000)

  onBeforeUnmount(() => clearInterval(timer))

  /** 本地时区零点，作为风险计算的基准时间，避免时区导致的日期偏差 */
  const getToday = () => new Date(`${todayKey.value}T00:00:00`)

  return { todayKey, getToday }
}
