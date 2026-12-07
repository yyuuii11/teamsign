/**
 * 演示项目数据计划（核心：首次使用体验）
 * 只描述"要造什么数据"，实际写入由 projectStore.seedDemoProject 执行，
 * 保证演示数据与真实操作走同一条数据链路（含交接、成果版本）。
 *
 * 日期全部相对生成当天（offsetDays：负=过去，0=今天，正=未来），
 * 使逾期/今日截止/临期任务在任意访问日期都能覆盖风险预警三档。
 * 数据生成后即固化，刷新不会重新生成或改动原截止日期（由标记位保证）。
 */

/** YYYY-MM-DD（本地时区），offsetDays 为相对天数偏移 */
function dateKey(base, offsetDays) {
  const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays)
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const DEMO_PROJECT_NAME = 'Web 前端课程设计 · 第3组'

export function buildDemoPlan(today = new Date()) {
  return {
    project: {
      name: DEMO_PROJECT_NAME,
      type: 'course',
      description:
        '【演示项目】这是一份用于体验组迹全部功能的模拟数据：包含任务看板与进度统计、逾期/今日截止/临期风险预警、成员退出交接、成果提交与版本历史。你可以随意修改任务状态和截止日期，所有改动都会保存在本地。',
    },
    /* 4 名在册成员（memberIdx 从 0 开始） */
    members: [
      { name: '林小新', role: '组长' },
      { name: '陈代码', role: '组员' },
      { name: '赵设计', role: '组员' },
      { name: '钱文档', role: '组员' },
    ],
    tasks: [
      {
        key: 'proto',
        name: '需求分析与页面原型',
        assigneeIdx: 3, // 钱文档
        dueOffset: -3,
        priority: 'medium',
        status: 'done', // 已完成：不参与风险预警，保留历史贡献
        deliverables: [
          {
            submitterIdx: 3,
            first: { url: 'https://github.com/team3-demo/prototype', note: '需求文档与原型初稿' },
            revisions: [
              { url: 'https://github.com/team3-demo/prototype-v2', note: '补充移动端页面原型', submitterIdx: 3 },
            ],
          },
        ],
      },
      {
        key: 'home',
        name: '首页 UI 开发',
        assigneeIdx: 1, // 陈代码
        dueOffset: -2,
        priority: 'high',
        status: 'done',
        deliverables: [
          {
            submitterIdx: 1,
            first: { url: 'https://github.com/team3-demo/homepage', note: '首页与品牌区完成' },
          },
        ],
      },
      {
        key: 'component',
        name: '组件库接入与看板开发',
        assigneeIdx: 1, // 陈代码
        dueOffset: 2, // 临期（还有 2 天）
        priority: 'high',
        status: 'doing',
        deliverables: [
          {
            submitterIdx: 1,
            first: { url: 'https://docs.example.com/team3/component-notes', note: '接入方案说明（进行中）' },
          },
        ],
      },
      {
        key: 'api',
        name: '数据交互联调',
        assigneeIdx: 0, // 林小新
        dueOffset: 0, // 今日截止
        priority: 'high',
        status: 'doing',
        deliverables: [],
      },
      {
        key: 'mobile',
        name: '移动端适配',
        assigneeIdx: 4, // 孙同学（index 4）：初始负责人，退出时交接给赵设计
        dueOffset: -1, // 逾期 1 天
        priority: 'medium',
        status: 'todo',
        deliverables: [],
      },
      {
        key: 'report',
        name: '测试与文档撰写',
        assigneeIdx: 3, // 钱文档
        dueOffset: 30, // 未来：不预警
        priority: 'low',
        status: 'todo',
        deliverables: [],
      },
    ],
    /* 成员退出与交接：孙同学（第 5 人）曾负责"移动端适配"，退出时交接给赵设计 */
    exit: {
      member: { name: '孙同学', role: '组员' },
      handovers: [{ taskKey: 'mobile', newAssigneeIdx: 2, reason: '退出项目' }],
    },
    dueOffsetBase: today,
  }
}

export { dateKey as demoDateKey }
