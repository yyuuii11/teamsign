/** 把时间戳格式化为 YYYY-MM-DD（卡片与详情页共用） */
export function formatDate(timestamp) {
  const date = new Date(timestamp)
  const pad = (num) => String(num).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 把时间戳格式化为 YYYY-MM-DD HH:mm（交接历史用，精确到分钟） */
export function formatDateTime(timestamp) {
  const date = new Date(timestamp)
  const pad = (num) => String(num).padStart(2, '0')
  return `${formatDate(timestamp)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
