import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useIsMobile } from '../../app/viewport.js'
import { useSettings } from '../../services/settings.js'
import { selectSession, useChatStore } from '../../services/chat/store/index.js'
import { setDraftText } from '../../services/chat/drafts.js'
import { sendMessage } from '../../services/chat/store/index.js'
import { setWorkspaceAgent } from '../../services/workspace.js'
import { loadSession } from '../../services/chat/db.js'
import { useProjectContext } from '../../services/agent/projectContext.js'
import { useCustomInstructions } from '../../services/instructions/store.js'
import { useIntegrations } from '../../services/integrations/store.js'
import { getCrewLeader } from '../../services/agent/personas.js'
import { BotAvatar } from '../agent/BotAvatar.js'
import { MobileHeader } from '../session/MobileHeader.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { useProviders } from '../../services/providers/store.js'
import { Analyzing } from './Analyzing.js'
import styles from './MyGemo.module.css'

/**
 * My Gemo（v1.8.0 全 3D 重设计）：档案 · 真实活动 · 项目记忆 · 自我成长。
 * - Hero：真 3D 透视舞台（preserve-3d 分层：光晕 -80px / 玻璃碎浮层 / 卡片
 *   指针视差 tilt / 化身 translateZ 浮起 + 环绕轨道），触屏与 Motion-off 自动静止；
 * - 数据与 v9.1 完全一致：全部数字来自本机真实记录（IndexedDB + 项目档案），
 *   没有随机数、没有装饰性假状态；文案只留事实，不再有解释性长句。
 */

type DayCount = { key: string; date: Date; count: number }

const dayKey = (time: number): string => {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const LEVELS = 5
const WEEKS = 52

const levelOf = (count: number): number => {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count <= 3) return 2
  if (count <= 6) return 3
  return 4
}

type RealStats = {
  messages: number
  files: number
  perDay: Map<string, number>
  firstDay: number | null
}

/** 统计瓦片的小徽记（彩色描边图形，与技能瓦片同一气质） */
const StatGlyph = ({ kind }: { kind: 'chat' | 'message' | 'task' | 'file' }) => (
  <svg viewBox="0 0 16 16" width={15} height={15} fill="none" aria-hidden>
    {kind === 'chat' ? (
      <path d="M3 3.6h10c.6 0 1 .4 1 1v6.2c0 .6-.4 1-1 1H8.3l-3 2.2v-2.2H3c-.6 0-1-.4-1-1V4.6c0-.6.4-1 1-1z" stroke="#3b82f6" strokeWidth="1.3" strokeLinejoin="round" />
    ) : kind === 'message' ? (
      <path d="M4.6 2.6L2 8l2.6 5.4M11.4 2.6L14 8l-2.6 5.4M6.6 6l2.8 4M9.4 6l-2.8 4" stroke="#14b8a6" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    ) : kind === 'task' ? (
      <>
        <rect x="2.4" y="2.4" width="11.2" height="11.2" rx="3" stroke="#8b5cf6" strokeWidth="1.3" />
        <path d="M5.6 8.2l1.8 1.8 3.2-3.6" stroke="#8b5cf6" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ) : (
      <>
        <path d="M3.2 2.6h4.4l2.8 2.8v8H3.2z" stroke="#f59e0b" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M7.4 2.6v3h2.9M5.2 9h4M5.2 11h2.6" stroke="#f59e0b" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
      </>
    )}
  </svg>
)

/** 项目卡的彩色文件夹瓦片（深色圆角方底 —— 与品牌瓦片同语言） */
const ProjectGlyph = () => (
  <svg viewBox="0 0 19.2 19.2" width={19} height={19} fill="none" aria-hidden>
    <path
      d="M2.6 5h4.6l1.6 2h7.8c.8 0 1.4.6 1.4 1.4v6.6c0 .8-.6 1.4-1.4 1.4H2.6c-.8 0-1.4-.6-1.4-1.4V6.4c0-.8.6-1.4 1.4-1.4z"
      stroke="#2dd4bf"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
)

/** 段落标题小徽记（描边，随主题色） */
const SectionIcon = ({ kind }: { kind: 'activity' | 'projects' | 'growth' }) => (
  <svg viewBox="0 0 16 16" width={15} height={15} fill="none" aria-hidden>
    {kind === 'activity' ? (
      <path d="M2.4 8.6h2.8L6.8 4l2.4 8 1.8-3.4h2.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    ) : kind === 'projects' ? (
      <path d="M2.2 4.4h4.2l1.4 1.8h6c.6 0 1 .4 1 1v5c0 .6-.4 1-1 1H2.2c-.6 0-1-.4-1-1V5.4c0-.6.4-1 1-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    ) : (
      <path d="M8 1.8l1.4 3.2 3.2.5-2.3 2.2.5 3.3L8 9.5l-2.8 1.5.5-3.3L3.4 5.5l3.2-.5z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
    )}
  </svg>
)

export const MyGemo = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const locale = useSettings((state) => state.locale)
  const motionOff = useSettings((state) => state.motion === 'off')
  const sessions = useChatStore((state) => state.sessions)
  const ready = useChatStore((state) => state.ready)
  const contexts = useProjectContext((state) => state.contexts)
  const instructions = useCustomInstructions((state) => state)
  const skills = useIntegrations((state) => state.skills)
  const providers = useProviders((state) => state.providers)
  const activeProviderId = useProviders((state) => state.activeId)
  const activeProvider = providers.find((item) => item.id === activeProviderId)
  const leader = getCrewLeader()
  const [stats, setStats] = useState<RealStats | null>(null)
  // v1.22.6 Analyzing：تحت My Gemo — عرض فرعي بصفحة التحليل (رجوع بنقرة واحدة)
  const [view, setView] = useState<'profile' | 'analyzing'>('profile')
  // v1.8.0 Hero 指针视差：光标驱动 --tilt-x/--tilt-y/--glare-x/--glare-y（rAF 节流）。
  // 仅 pointer:fine 且 Motion 总开关开启时启用 —— 触屏与关动画设备保持静止 3D 版式。
  const heroRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const stage = heroRef.current
    if (!stage || motionOff || !window.matchMedia('(pointer: fine)').matches) {
      return
    }
    let raf = 0
    const apply = (x: number, y: number) => {
      stage.style.setProperty('--tilt-x', `${(-y * 2.6).toFixed(2)}deg`)
      stage.style.setProperty('--tilt-y', `${(x * 3.4).toFixed(2)}deg`)
      stage.style.setProperty('--glare-x', `${((x + 0.5) * 100).toFixed(1)}%`)
      stage.style.setProperty('--glare-y', `${((y + 0.5) * 100).toFixed(1)}%`)
    }
    const onMove = (event: PointerEvent) => {
      if (raf) {
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        const rect = stage.getBoundingClientRect()
        apply((event.clientX - rect.left) / rect.width - 0.5, (event.clientY - rect.top) / rect.height - 0.5)
      })
    }
    const onLeave = () => {
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      apply(0, 0)
    }
    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerleave', onLeave)
    return () => {
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerleave', onLeave)
      if (raf) {
        cancelAnimationFrame(raf)
      }
      onLeave()
    }
  }, [motionOff])

  // 逐会话累计真实统计（IndexedDB 读取；会话数量本地规模，一次遍历即可）
  useEffect(() => {
    if (!ready) {
      return
    }
    let cancelled = false
    void (async () => {
      const perDay = new Map<string, number>()
      let messages = 0
      let files = 0
      let firstDay: number | null = null
      for (const summary of sessions) {
        if (cancelled) {
          return
        }
        if (firstDay === null || summary.createdAt < firstDay) {
          firstDay = summary.createdAt
        }
        const session = await loadSession(summary.id)
        if (!session) {
          continue
        }
        for (const message of session.messages) {
          if (message.role === 'user') {
            messages += 1
            const key = dayKey(message.createdAt)
            perDay.set(key, (perDay.get(key) ?? 0) + 1)
            continue
          }
          for (const block of message.blocks) {
            // v1.0.3：文件数如实覆盖全部交付/修改工具（write_file / edit_file /
            // apply_patch / web_download）—— 旧版漏计修改类交付，统计偏小
            if (
              block.type === 'agent_step' &&
              block.status === 'done' &&
              (block.tool === 'write_file' ||
                block.tool === 'edit_file' ||
                block.tool === 'apply_patch' ||
                block.tool === 'web_download')
            ) {
              files += 1
            }
          }
        }
      }
      if (!cancelled) {
        setStats({ messages, files, perDay, firstDay })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [sessions, ready])

  // 热图数据：最近 52 周（整年，GitHub 贡献图规格），列 = 周（周一开头），行 = 周一..周日 + 月份标签
  const { columns, monthLabels } = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const days: DayCount[] = []
    const counts = stats?.perDay
    for (let index = WEEKS * 7 - 1; index >= 0; index -= 1) {
      const date = new Date(today)
      date.setDate(today.getDate() - index)
      const key = dayKey(date.getTime())
      days.push({ key, date, count: counts?.get(key) ?? 0 })
    }
    const cols: DayCount[][] = []
    const months: { col: number; label: string }[] = []
    let column: DayCount[] = []
    // v9.6.3 修复月份标签定位：标签放在「包含该月 1–7 日」的那一列（GitHub 热图规则）——
    // 旧逻辑在「该列第一个 day 是 1–7 号」时才打标，月初不在周一时会晚一整周。
    const labeled = new Set<string>()
    const monthFormatter = new Intl.DateTimeFormat(locale === 'zh-CN' ? 'zh-CN' : 'en-US', { month: 'short' })
    const pushColumn = () => {
      if (column.length === 0) {
        return
      }
      for (const day of column) {
        if (day.count >= 0 && day.date.getDate() <= 7) {
          const key = `${day.date.getFullYear()}-${day.date.getMonth()}`
          if (!labeled.has(key)) {
            labeled.add(key)
            months.push({ col: cols.length, label: monthFormatter.format(day.date) })
          }
          break
        }
      }
      cols.push(column)
      column = []
    }
    for (const day of days) {
      if (column.length === 0 && day.date.getDay() !== 1) {
        const pad = (day.date.getDay() + 6) % 7
        for (let padIndex = 0; padIndex < pad; padIndex += 1) {
          column.push({ key: `pad-${day.key}-${padIndex}`, date: day.date, count: -1 })
        }
      }
      column.push(day)
      if (column.length === 7) {
        pushColumn()
      }
    }
    pushColumn()
    return { columns: cols, monthLabels: months }
  }, [stats, locale])

  // 连续活跃天数（今天或昨天起往前数）
  const streak = useMemo(() => {
    if (!stats) {
      return 0
    }
    const counts = stats.perDay
    const cursor = new Date()
    cursor.setHours(0, 0, 0, 0)
    if ((counts.get(dayKey(cursor.getTime())) ?? 0) === 0) {
      cursor.setDate(cursor.getDate() - 1)
    }
    let total = 0
    while ((counts.get(dayKey(cursor.getTime())) ?? 0) > 0) {
      total += 1
      cursor.setDate(cursor.getDate() - 1)
    }
    return total
  }, [stats])

  const projects = useMemo(
    () =>
      Object.entries(contexts)
        .map(([id, context]) => ({ id, context }))
        .sort((a, b) => b.context.updatedAt - a.context.updatedAt),
    [contexts]
  )
  // v9.6.3：任务数来自项目档案的真实 taskCount（旧版误用消息数，导致两个瓦片重复）
  const taskTotal = useMemo(
    () => projects.reduce((total, entry) => total + entry.context.taskCount, 0),
    [projects]
  )
  const enabledSkills = skills.filter((skill) => skill.enabled)
  const learnedDecisions = useMemo(
    () =>
      projects
        .flatMap((entry) =>
          entry.context.decisions.map((text) => ({ text, project: entry.context.name }))
        )
        .slice(0, 8),
    [projects]
  )

  const dateFormatter = new Intl.DateTimeFormat(locale === 'zh-CN' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
  const weekdayLabels = locale === 'zh-CN' ? ['一', '三', '五'] : ['Mon', 'Wed', 'Fri']

  const statItems = [
    { kind: 'chat' as const, label: t('gemoStatConversations'), value: sessions.length },
    { kind: 'message' as const, label: t('gemoStatMessages'), value: stats?.messages ?? 0 },
    { kind: 'task' as const, label: t('gemoStatTasks'), value: taskTotal },
    { kind: 'file' as const, label: t('gemoStatFiles'), value: stats?.files ?? 0 },
  ]

  // v1.22.6：صفحة التحليل فرعيًا تحت My Gemo — كل الأنماط (Hero hooks) اشتملت قبل هذا السطر
  if (view === 'analyzing') {
    return <Analyzing onBack={() => setView('profile')} />
  }

  return (
    <div className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={clsx(styles.page, 'motion-page')}>
        {/* ---------- Hero（v1.8.0 全 3D：透视舞台 + 指针视差 + 轨道化身） ---------- */}
        <header ref={heroRef} className={styles.heroStage}>
          <div className={styles.heroScene}>
            <span className={styles.heroGlow} aria-hidden />
            <span className={clsx(styles.heroShard, styles.shardA)} aria-hidden />
            <span className={clsx(styles.heroShard, styles.shardB)} aria-hidden />
            <div className={styles.heroCard}>
              <span className={styles.heroBlur} aria-hidden />
              <span className={styles.heroGlare} aria-hidden />
              <span className={styles.heroAvatar}>
                <span className={styles.heroOrbit} aria-hidden>
                  <i />
                </span>
                <BotAvatar phase={stats ? 'idle' : 'planning'} size="lg" image={leader.avatar} />
              </span>
              <div className={styles.profileText}>
                <div className={styles.profileNameRow}>
                  <h1 className={styles.profileName}>{t('gemoProfileTitle')}</h1>
                  <span className={styles.profileBadge}>
                    <svg viewBox="0 0 12 12" aria-hidden>
                      <path d="M6 1.2l1.3 2.7 2.9.4-2.1 2 .5 2.9L6 7.8l-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="currentColor" />
                    </svg>
                    {t('agentLeaderBadge')}
                  </span>
                </div>
                <p className={styles.profileTagline}>{t('gemoTagline')}</p>
                {stats?.firstDay ? (
                  <p className={styles.profileSince}>
                    {t('gemoMemberSince', { date: dateFormatter.format(stats.firstDay) })}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                className={styles.launchButton}
                onClick={() => {
                  setWorkspaceAgent(leader.id)
                  setDraftText(null, t('gemoLaunchPrompt'))
                  sendMessage(null, { forceMode: 'agent' })
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden>
                  <path d="M8 2.2l1.5 3.4 3.7.5-2.7 2.5.7 3.6L8 10.7l-3.2 1.5.7-3.6-2.7-2.5 3.7-.5z" fill="currentColor" />
                </svg>
                {t('gemoLaunchAgent')}
              </button>
            </div>
            <span className={styles.heroGround} aria-hidden />
          </div>
        </header>

        {/* 统计瓦片（图标 + 数值 + 标签，3D 抬升卡语言，入场错峰浮现） */}
        <div className={styles.statRow}>
          {statItems.map((item, index) => (
            <div
              key={item.label}
              className={styles.statCard}
              style={{ '--stagger-i': index } as CSSProperties}
            >
              <span className={styles.statIcon}>
                <StatGlyph kind={item.kind} />
              </span>
              <span className={styles.statValue}>{item.value}</span>
              <span className={styles.statLabel}>{item.label}</span>
            </div>
          ))}
        </div>

        {/* ---------- v1.22.6 Analyzing：بطاقة الدخول لصفحة التحليل ---------- */}
        <button type="button" className={styles.analyzingCard} onClick={() => setView('analyzing')}>
          <span className={styles.analyzingTile}>
            <svg viewBox="0 0 20 20" width={22} height={22} fill="none" aria-hidden>
              <rect x="2.6" y="11" width="3" height="6.4" rx="1.2" stroke="#3964fe" strokeWidth="1.3" />
              <rect x="8.7" y="7.4" width="3" height="10" rx="1.2" stroke="#14b8a6" strokeWidth="1.3" />
              <rect x="14.8" y="3.4" width="3" height="14" rx="1.2" stroke="#8b5cf6" strokeWidth="1.3" />
              <path d="M3.8 8.8l5-4.6 3.4 2.6 4.6-4" stroke="#f59e0b" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className={styles.analyzingText}>
            <span className={styles.analyzingName}>{t('gemoAnalyzingCardTitle')}</span>
            <span className={styles.analyzingDesc}>{t('gemoAnalyzingCardDesc')}</span>
          </span>
          <span className={styles.analyzingOpen}>
            {t('gemoAnalyzingOpen')}
            <svg viewBox="0 0 16 16" width={14} height={14} fill="none" aria-hidden>
              <path d="M6.2 3.2L11 8l-4.8 4.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>

        {/* ---------- Activity History ---------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>
              <SectionIcon kind="activity" />
              {t('gemoActivityTitle')}
            </h2>
          </div>
          {streak > 0 ? (
            <div className={styles.streak}>
              <svg viewBox="0 0 14 14" aria-hidden>
                <path d="M7 1.2l1.2 2.6 2.8.4-2 2 .5 2.8L7 7.7l-2.5 1.3.5-2.8-2-2 2.8-.4z" fill="currentColor" />
              </svg>
              {t('gemoActivityStreak', { count: String(streak) })}
            </div>
          ) : null}
          <div className={clsx(styles.heatmapWrap, !stats && styles.heatmapLoading)}>
            <div className={styles.weekdayLabels} aria-hidden>
              {weekdayLabels.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className={styles.heatmapScroll}>
              {/* v9.6.3：月份标签绝对定位于所属周列（列距 = 11px 格 + 3px 间隔 = 14px），
                  与 GitHub 热图同款 —— 修复旧版「每列一个 11px span」导致的标签溢出错位 */}
              <div className={styles.monthLabels} aria-hidden>
                {monthLabels.map((month) => (
                  <span key={`${month.col}-${month.label}`} style={{ left: `${month.col * 14}px` }}>
                    {month.label}
                  </span>
                ))}
              </div>
              <div className={styles.heatmap} role="img" aria-label={t('gemoActivityTitle')}>
                {columns.map((column, columnIndex) => (
                  <div key={columnIndex} className={styles.heatmapCol}>
                    {column.map((day) => (
                      <span
                        key={day.key}
                        className={clsx(styles.cell, day.count >= 0 && styles[`cell_${levelOf(day.count)}`])}
                        title={day.count >= 0 ? `${dateFormatter.format(day.date)} · ${day.count}` : undefined}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className={styles.heatmapLegend}>
            <span>{t('gemoActivityLess')}</span>
            {Array.from({ length: LEVELS }, (_, level) => (
              <span key={level} className={clsx(styles.cell, styles[`cell_${level}`])} />
            ))}
            <span>{t('gemoActivityMore')}</span>
          </div>
        </section>

        {/* ---------- Project Familiarity ---------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>
              <SectionIcon kind="projects" />
              {t('gemoFamiliarityTitle')}
            </h2>
          </div>
          {projects.length === 0 ? (
            <div className={styles.empty}>{t('gemoFamiliarityEmpty')}</div>
          ) : (
            <div className={styles.projectGrid}>
              {projects.map(({ id, context }) => (
                <div key={id} className={styles.projectCard}>
                  <div className={styles.projectHead}>
                    <span className={styles.projectTile}>
                      <ProjectGlyph />
                    </span>
                    <div className={styles.projectHeading}>
                      <span className={styles.projectName}>{context.name}</span>
                      <span className={styles.projectMeta}>{dateFormatter.format(context.updatedAt)}</span>
                    </div>
                  </div>
                  {context.goals[0] ? <p className={styles.projectGoal}>{context.goals[0]}</p> : null}
                  <div className={styles.projectChips}>
                    <span className={styles.chip}>{t('gemoFamiliarityGoals', { count: String(context.goals.length) })}</span>
                    <span className={styles.chip}>{t('gemoFamiliarityFiles', { count: String(context.files.length) })}</span>
                    <span className={styles.chip}>{t('gemoFamiliarityDecisions', { count: String(context.decisions.length) })}</span>
                    <span className={styles.chip}>{t('gemoFamiliarityTasks', { count: String(context.taskCount) })}</span>
                  </div>
                  {context.decisions.length > 0 ? (
                    <ul className={styles.decisionList}>
                      {context.decisions.slice(0, 3).map((decision) => (
                        <li key={decision} className={styles.decisionItem}>{decision}</li>
                      ))}
                    </ul>
                  ) : null}
                  <button type="button" className={styles.projectOpen} onClick={() => selectSession(id)}>
                    {t('gemoFamiliarityOpen')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ---------- Self-Growth ---------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>
              <SectionIcon kind="growth" />
              {t('gemoGrowthTitle')}
            </h2>
          </div>
          <div className={styles.growthGrid}>
            <div className={styles.growthCard}>
              <h3 className={styles.growthTitle}>{t('gemoGrowthPrefs')}</h3>
              <dl className={styles.prefList}>
                <div className={styles.prefRow}>
                  <dt>{t('gemoGrowthLang')}</dt>
                  <dd>{locale === 'zh-CN' ? '简体中文' : 'English'}</dd>
                </div>
                <div className={styles.prefRow}>
                  <dt>{t('gemoGrowthModel')}</dt>
                  <dd>{activeProvider?.name ?? activeProvider?.baseUrl ?? '—'}</dd>
                </div>
              </dl>
            </div>
            <div className={styles.growthCard}>
              <h3 className={styles.growthTitle}>{t('gemoGrowthSkills')}</h3>
              {enabledSkills.length === 0 ? (
                <p className={styles.growthEmpty}>{t('gemoGrowthNoSkills')}</p>
              ) : (
                <div className={styles.skillTags}>
                  {enabledSkills.map((skill) => (
                    <span key={skill.id} className={styles.skillTag}>{skill.name}</span>
                  ))}
                </div>
              )}
            </div>
            <div className={styles.growthCard}>
              <h3 className={styles.growthTitle}>{t('gemoGrowthLearned')}</h3>
              {learnedDecisions.length === 0 ? (
                <p className={styles.growthEmpty}>{t('gemoGrowthNoDecisions')}</p>
              ) : (
                <ul className={styles.decisionList}>
                  {learnedDecisions.map((entry) => (
                    <li key={`${entry.project}-${entry.text}`} className={styles.decisionItem}>
                      <span className={styles.decisionProject}>{entry.project}</span>
                      {entry.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={styles.growthCard}>
              <h3 className={styles.growthTitle}>{t('gemoGrowthInstructions')}</h3>
              <p className={styles.growthInstructionsState}>
                {instructions.enabled && (instructions.nickname || instructions.about || instructions.instructions)
                  ? instructions.nickname || instructions.about.slice(0, 80) || instructions.instructions.slice(0, 80)
                  : t('gemoGrowthNoInstructions')}
              </p>
              <button type="button" className={styles.projectOpen} onClick={() => openSettings('general')}>
                {t('gemoGrowthInstructionsEdit')}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
