import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useIsMobile } from '../../app/viewport.js'
import { toggleSkill, useIntegrations } from '../../services/integrations/store.js'
import { SkillIconTile, skillGlyphOf } from './IconTile.js'
import { Switch } from '../base/Switch.js'
import { MobileHeader } from '../session/MobileHeader.js'
import styles from './PluginCenter.module.css'

/**
 * Skills Center (v1.41.0 — rebuilt clean per user's direct command):
 *
 * The "Apps & Plugins" system (Connections / Automation tabs, app connections,
 * MCP servers, Upcoming-apps grid) is REMOVED from the design entirely — the
 * center is now a single, focused, polished skills surface:
 *   big header + search, category filter chips, skill card grid
 *   (enabled-first ordering, expandable prompt, real on/off switch).
 *
 * What was removed lives only in UI: the underlying stores stay untouched so
 * nothing else that reads them (tool policy, agent) is affected.
 */

const SKILL_CATEGORY_KEYS: Record<string, TranslationKey> = {
  dev: 'skillCategoryDev',
  writing: 'skillCategoryWriting',
  analysis: 'skillCategoryAnalysis',
  learning: 'skillCategoryLearning',
  custom: 'skillCategoryCustom',
}

/** v9.6.1 Skills 分类过滤：全部 + 五个固定分类（与内置技能库的 category 一致） */
const SKILL_CATEGORIES = ['all', 'dev', 'writing', 'analysis', 'learning', 'custom'] as const
type SkillCategoryFilter = (typeof SKILL_CATEGORIES)[number]

// ---------- 技能卡片（Skills） ----------

/** v1.40 Skills Center：技能没有独立简介字段 —— 取提示词首个非空行压缩为一行摘要，
 *  超长截断（省略号交给 CSS 兜底），让技能卡在网格里一眼可辨。 */
const SKILL_SUMMARY_MAX = 140

const skillPromptSummary = (prompt: string): string => {
  const line = prompt
    .split('\n')
    .map((row) => row.trim())
    .find((row) => row.length > 0)
  if (!line) {
    return ''
  }
  return line.length > SKILL_SUMMARY_MAX ? `${line.slice(0, SKILL_SUMMARY_MAX).trimEnd()}…` : line
}

/** v1.41.0 技能卡（打磨版）：更干净的层次 —— 图标 + 名称 + 分类章、一行摘要、
 *  可展开的提示词（grid 0fr→1fr 平滑开合）、真实启停开关与状态芯片同源。 */
const SkillCard = ({ id }: { id: string }) => {
  const t = useTranslate()
  const [expanded, setExpanded] = useState(false)
  const skill = useIntegrations((state) => state.skills.find((entry) => entry.id === id))
  if (!skill) {
    return null
  }
  return (
    <div className={clsx(styles.card, styles.skillCard, !skill.enabled && styles.skillCardOff)}>
      <div className={styles.cardTop}>
        <SkillIconTile glyph={skillGlyphOf(skill.id)} size={38} />
        <div className={styles.cardHeading}>
          <span className={styles.cardName}>{skill.name}</span>
          <span className={clsx(styles.skillCategoryChip, `skill-cat-${skill.category}`)}>
            {t(SKILL_CATEGORY_KEYS[skill.category] ?? 'skillCategoryCustom')}
          </span>
        </div>
        <div className={styles.skillBadges}>
          {skill.builtIn ? (
            <span className={styles.builtinTag}>{t('pluginsSkillBuiltin')}</span>
          ) : null}
          {/* v1.40：启停状态芯片（skillsEnabled / skillsDisabled）—— 与开关同一真实状态 */}
          <span
            className={clsx(
              styles.skillStateChip,
              skill.enabled ? styles.skillStateOn : styles.skillStateOff
            )}
          >
            {skill.enabled ? t('skillsEnabled') : t('skillsDisabled')}
          </span>
          <Switch
            checked={skill.enabled}
            onChange={(value) => toggleSkill(id, value)}
            label={skill.name}
          />
        </div>
      </div>
      <span className={styles.skillDesc}>{skillPromptSummary(skill.prompt)}</span>
      {/* v9.6.1：提示词展开改用 grid 0fr→1fr 平滑开合（此前瞬现瞬灭） */}
      <button
        type="button"
        className={clsx(styles.skillPromptToggle, expanded && styles.skillPromptToggleOpen)}
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        {t('pluginsSkillPrompt')}
        <svg viewBox="0 0 12 12" aria-hidden>
          <path
            d="M3 4.5l3 3 3-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div className={clsx(styles.skillPromptWrap, expanded && styles.skillPromptWrapOpen)}>
        <div className={styles.skillPromptInner}>
          <pre className={styles.skillPrompt}>{skill.prompt}</pre>
        </div>
      </div>
    </div>
  )
}

// ---------- 页面 ----------

export const PluginCenter = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const [query, setQuery] = useState('')
  // v9.6.1 Skills 分类过滤（与搜索叠加）
  const [skillCategory, setSkillCategory] = useState<SkillCategoryFilter>('all')
  const skills = useIntegrations((state) => state.skills)

  const normalizedQuery = query.trim().toLowerCase()
  const filteredSkills = useMemo(
    () =>
      skills
        // v1.40 Skills Center：搜索按名称 + 提示词文本匹配（原只匹配分类）
        .filter(
          (skill) =>
            normalizedQuery.length === 0 ||
            skill.name.toLowerCase().includes(normalizedQuery) ||
            skill.prompt.toLowerCase().includes(normalizedQuery)
        )
        .filter((skill) => skillCategory === 'all' || skill.category === skillCategory)
        // 启用的技能置顶（稳定排序 —— 组内保持原有顺序）
        .slice()
        .sort((a, b) => Number(b.enabled) - Number(a.enabled))
        .map((skill) => skill.id),
    [skills, normalizedQuery, skillCategory]
  )

  return (
    <div className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={clsx(styles.page, 'motion-page')}>
        {/* 页头（v1.41.0 Skills Center · 打磨版）：大标题 + 副标题 + 搜索。 */}
        <header className={styles.header}>
          <div>
            <h1 className={styles.title}>{t('skillsCenterTitle')}</h1>
            <p className={styles.subtitle}>{t('skillsCenterSubtitle')}</p>
          </div>
          <div className={styles.headerActions}>
            <div className={styles.search}>
              <svg viewBox="0 0 16 16" aria-hidden>
                <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M10.5 10.5l3.1 3.1"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
              <input
                type="text"
                className={styles.searchInput}
                placeholder={t('skillsSearchPlaceholder')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
        </header>

        {/* 分类过滤条（搜索叠加过滤） */}
        <div className={styles.skillFilters} role="tablist" aria-label={t('skillsTabSkills')}>
          {SKILL_CATEGORIES.map((category) => {
            const count =
              category === 'all'
                ? skills.length
                : skills.filter((skill) => skill.category === category).length
            if (category !== 'all' && count === 0) {
              return null
            }
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={skillCategory === category}
                className={clsx(
                  styles.skillFilterChip,
                  skillCategory === category && styles.skillFilterChipActive
                )}
                onClick={() => setSkillCategory(category)}
              >
                {category === 'all' ? t('skillCategoryAll') : t(SKILL_CATEGORY_KEYS[category])}
                <span className={styles.skillFilterCount}>{count}</span>
              </button>
            )
          })}
        </div>

        {/* 技能网格（v1.41.0：单视图，无页签切换 —— key 固定，入场动效只播一次） */}
        {filteredSkills.length === 0 ? (
          /* v1.40：搜索无匹配 → skillsEmptyTitle；无技能 → 原提示不变 */
          <div className={styles.empty}>
            {query.trim() ? t('skillsEmptyTitle') : t('pluginsEmptySkills')}
          </div>
        ) : (
          <div className={styles.grid}>
            {filteredSkills.map((id) => (
              <SkillCard key={id} id={id} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
