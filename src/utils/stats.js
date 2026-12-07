/**
 * 成员贡献统计与项目报告（核心功能 4 第二阶段）
 * 全部数据从项目真实记录实时计算，不写死演示数字。
 *
 * 统计口径声明（与报告一致）：
 * - 任务归属按当前负责人（task.assigneeId）统计；缺少"完成时的负责人"记录，
 *   交接后的完成任务不做归属还原，报告中如实说明。
 * - 成果按条目计数：同一成果的多个历史版本只算 1 份，修改次数单独统计。
 * - 提交记录来自项目内部操作（用户自行选择提交人），非身份认证的贡献证明。
 */

/** 项目全部成员（当前在册 + 已退出，退出者标记 exited） */
export function getAllMembers(project) {
  const current = (project.members || []).map((member) => ({ ...member, exited: false }))
  const former = (project.formerMembers || []).map((member) => ({ ...member, exited: true }))
  return [...current, ...former]
}

/**
 * 每位成员的客观数据统计：
 * tasksTotal/tasksDone/tasksDoing/tasksTodo：按当前负责人的任务
 * deliverableCount：其首次提交的成果条目数（多版本只算 1 份）
 * revisionCount：其参与的版本记录总数（含修改）
 * handoverOut/handoverIn：交接转出 / 接手次数
 */
export function getMemberStats(project) {
  const members = getAllMembers(project)
  const tasks = project.tasks || []

  const stats = new Map(
    members.map((member) => [
      member.id,
      {
        id: member.id,
        name: member.name,
        role: member.role || '',
        exited: member.exited,
        tasksTotal: 0,
        tasksDone: 0,
        tasksDoing: 0,
        tasksTodo: 0,
        deliverableCount: 0,
        revisionCount: 0,
        handoverOut: 0,
        handoverIn: 0,
      },
    ])
  )

  tasks.forEach((task) => {
    if (stats.has(task.assigneeId)) {
      const own = stats.get(task.assigneeId)
      own.tasksTotal += 1
      if (task.status === 'done') own.tasksDone += 1
      else if (task.status === 'doing') own.tasksDoing += 1
      else own.tasksTodo += 1
    }

    ;(task.deliverables || []).forEach((deliverable) => {
      const revisions = deliverable.revisions || []
      if (revisions.length && stats.has(revisions[0].submitterId)) {
        stats.get(revisions[0].submitterId).deliverableCount += 1
      }
      revisions.forEach((revision) => {
        if (stats.has(revision.submitterId)) {
          stats.get(revision.submitterId).revisionCount += 1
        }
      })
    })

    ;(task.handovers || []).forEach((record) => {
      if (stats.has(record.fromId)) stats.get(record.fromId).handoverOut += 1
      if (stats.has(record.toId)) stats.get(record.toId).handoverIn += 1
    })
  })

  return stats
}

/**
 * 生成结构化项目进度报告（纯文本，适合开会汇报）。
 * 完成率与项目详情页进度区共用同一规则：已完成/总数，四舍五入取整，无任务为 0%。
 */
export function buildReport(project, { risks = [], generatedAt = new Date() } = {}) {
  const tasks = project.tasks || []
  const total = tasks.length
  const done = tasks.filter((task) => task.status === 'done').length
  const doing = tasks.filter((task) => task.status === 'doing').length
  const todo = tasks.filter((task) => task.status === 'todo').length
  const rate = total === 0 ? 0 : Math.round((done / total) * 100)

  const pad = (value) => String(value).padStart(2, '0')
  const generatedKey = `${generatedAt.getFullYear()}-${pad(generatedAt.getMonth() + 1)}-${pad(generatedAt.getDate())} ${pad(generatedAt.getHours())}:${pad(generatedAt.getMinutes())}`

  const lines = []
  lines.push('组迹 TeamSign · 项目进度报告')
  lines.push(`项目名称：${project.name || '未命名项目'}`)
  lines.push(`项目类型：${project.type || '未设置'}`)
  lines.push(`生成时间：${generatedKey}（本地时间）`)
  lines.push('')

  lines.push('一、项目概况')
  lines.push(`  任务总数 ${total} 项：待办 ${todo}、进行中 ${doing}、已完成 ${done}`)
  lines.push(total === 0 ? '  当前项目还没有任务，完成率 0%。' : `  整体完成率：${rate}%`)
  const overdue = risks.filter((item) => item.level === 'overdue').length
  const todayRisk = risks.filter((item) => item.level === 'today').length
  const soon = risks.filter((item) => item.level === 'soon').length
  if (risks.length === 0) {
    lines.push('  进度风险：暂无逾期或临期任务。')
  } else {
    lines.push(`  进度风险：已逾期 ${overdue} 项、今日截止 ${todayRisk} 项、临期 ${soon} 项。`)
    risks.forEach((item) => {
      const assigneeName = resolveMemberName(project, item.task.assigneeId)
      lines.push(`    · [${riskLabel(item.level)}] ${item.task.name}（截止 ${item.task.dueDate || '未设置'}，${item.note}，负责人：${assigneeName}）`)
    })
  }
  lines.push('')

  lines.push('二、成员情况')
  const stats = getMemberStats(project)
  const members = getAllMembers(project)
  if (members.length === 0) {
    lines.push('  当前项目还没有成员，暂无贡献统计。')
  } else {
    members.forEach((member) => {
      const own = stats.get(member.id)
      const exitedMark = member.exited ? '（已退出）' : ''
      const roleMark = own.role ? `［${own.role}］` : ''
      lines.push(
        `  ${member.name}${roleMark}${exitedMark}：负责任务 ${own.tasksTotal} 项` +
          `（已完成 ${own.tasksDone}、进行中 ${own.tasksDoing}、待办 ${own.tasksTodo}）` +
          `；提交成果 ${own.deliverableCount} 份（含修改版本共 ${own.revisionCount} 条）` +
          `；交接转出 ${own.handoverOut} 次、接手 ${own.handoverIn} 次`
      )
    })
  }
  lines.push('')

  lines.push('三、任务交接记录')
  const handoverRecords = tasks.flatMap((task) =>
    (task.handovers || []).map((record) => ({ taskName: task.name, ...record }))
  )
  if (handoverRecords.length === 0) {
    lines.push('  暂无任务交接记录。')
  } else {
    handoverRecords
      .sort((a, b) => (a.at || 0) - (b.at || 0))
      .forEach((record) => {
        const fromName = resolveMemberName(project, record.fromId)
        const toName = resolveMemberName(project, record.toId)
        const timeKey = record.at ? formatStamp(record.at) : '时间未记录'
        lines.push(
          `    · ${timeKey}「${record.taskName}」${fromName} → ${toName}` +
            `${record.reason ? `，原因：${record.reason}` : ''}`
        )
      })
  }
  lines.push('')

  lines.push('四、数据说明')
  lines.push('  · 任务归属按当前负责人统计；交接后的已完成任务不追溯历史负责人。')
  lines.push('  · 成果按条目计数，同一成果的多次修改只算 1 份，修改版本单独记录。')
  lines.push('  · 提交记录为项目内部操作记录（提交人由项目成员自行标注），')
  lines.push('    未经身份认证，仅供小组内部协作参考，不构成贡献证明。')

  return lines.join('\n')
}

function riskLabel(level) {
  if (level === 'overdue') return '已逾期'
  if (level === 'today') return '今日截止'
  return '临期'
}

/** 时间戳 → YYYY-MM-DD HH:mm（本地时区） */
function formatStamp(at) {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return '时间未记录'
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 成员名解析：含历史成员，未记录时给出占位 */
export function resolveMemberName(project, memberId) {
  if (!memberId) return '未分配'
  const all = getAllMembers(project)
  const member = all.find((item) => item.id === memberId)
  if (!member) return '未记录'
  return member.exited ? `${member.name}（已退出）` : member.name
}
