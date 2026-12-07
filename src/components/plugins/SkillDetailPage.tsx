import clsx from 'clsx'
import { useMemo } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslate } from '../../i18n/index.js'
import { useIsMobile } from '../../app/viewport.js'
import { toggleSkill, useIntegrations } from '../../services/integrations/store.js'
import { openPage } from '../../services/nav.js'
import { newChat } from '../../services/chat/store/index.js'
import { closeMobileSider } from '../sider/mobileSiderState.js'
import { showToast } from '../base/toastState.js'
import { SkillIconTile } from './IconTile.js'
import { Markdown } from '../markdown/Markdown.js'
import { MobileHeader } from '../session/MobileHeader.js'
import styles from './SkillDetailPage.module.css'

/**
 * Skill 详情页（v1.59.0 — 用户命令，两个根需求）：
 *
 * 1. «لما اضغط علي اسم سكيلز … اقدر ادخل صفحه وتضهرلي شنوا مكتوب في سكيلز»：
 *    从 Skills Center 点名字进来，整页展示该技能真实 SKILL.md 的全文
 *    （Markdown 渲染 —— 与聊天正文同一条渲染链路）。
 *
 * 2. «من اسفل نفس تصميم Mistral ai طريقه Try skill و زر اخر Disable skill»：
 *    底部吸底操作条，按用户原文规格逐条落实 ——
 *    - 容器：吸底 sticky，顶部一条极细灰线分隔内容与操作区，四周留 padding；
 *    - Disable skill（次级）：深灰底（≈#2A2A2A）、浅色文字、全圆角胶囊、
 *      占满容器宽、Flat 无阴影；
 *    - Try skill（主级）：纯白底 + 黑字、同款全圆角胶囊、占满宽、
 *      紧跟次级按钮下方，间距 10px（8–12px 区间中值）；
 *    - 状态反转：停用时主级按钮自动变 «Enable skill» —— 用按钮就能开启。
 *    - Try skill：一键开启该技能并开新对话直接试用（toast 如实反馈）。
 */

const firstLineOf = (prompt: string): string => prompt.split('\n').find((row) => row.trim()) ?? ''

export const SkillDetailPage = ({ skillId }: { skillId: string }) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const skill = useIntegrations((state) => state.skills.find((entry) => entry.id === skillId))
  const cacheKey = useMemo(() => `skill-detail:${skillId}`, [skillId])

  if (!skill) {
    return (
      <div className={styles.container}>
        {isMobile ? <MobileHeader /> : null}
        <div className={clsx(styles.page, 'motion-page')}>
          <div className={styles.header}>
            <button
              type="button"
              className={styles.backButton}
              aria-label={t('skillDetailBack')}
              onClick={() => openPage('plugins')}
            >
              <ArrowLeft size={18} aria-hidden />
            </button>
            <h1 className={styles.headerTitle}>{t('skillDetailTitle')}</h1>
          </div>
          <div className={styles.empty}>{t('skillsEmptyTitle')}</div>
        </div>
      </div>
    )
  }

  const trySkill = () => {
    if (!skill.enabled) {
      toggleSkill(skill.id, true)
    }
    newChat()
    openPage('chat')
    closeMobileSider()
    showToast({ key: 'skillTried', params: { name: skill.name } })
  }

  return (
    <div className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={clsx(styles.page, 'motion-page')}>
        <div className={styles.header}>
          <button
            type="button"
            className={styles.backButton}
            aria-label={t('skillDetailBack')}
            onClick={() => openPage('plugins')}
          >
            <ArrowLeft size={18} aria-hidden />
          </button>
          <h1 className={styles.headerTitle}>{t('skillDetailTitle')}</h1>
        </div>

        <div className={styles.hero}>
          <span className={styles.heroIcon}>
            <SkillIconTile size={52} />
          </span>
          <h2 className={styles.name}>{skill.name}</h2>
          <p className={styles.summary}>{firstLineOf(skill.prompt)}</p>
          <span className={clsx(styles.stateBadge, skill.enabled ? styles.stateOn : styles.stateOff)}>
            {skill.enabled ? t('skillStateOn') : t('skillStateOff')}
          </span>
        </div>

        <div className={styles.instructions}>
          <h3 className={styles.sectionTitle}>{t('skillDetailInstructions')}</h3>
          {/* 真实 SKILL.md 全文（内库已存整篇 markdown）—— 与聊天正文同一渲染链 */}
          <Markdown content={skill.prompt} loading={false} cacheKey={cacheKey} disableLink />
        </div>
      </div>

      {/* 吸底操作条（用户规格 · Mistral 同款）：上缘细灰线 + 胶囊按钮纵排 */}
      <div className={styles.actionBar}>
        <button
          type="button"
          className={clsx(styles.actionButton, styles.secondaryButton)}
          aria-pressed={skill.enabled}
          onClick={() => toggleSkill(skill.id, !skill.enabled)}
        >
          {skill.enabled ? t('skillDisable') : t('skillEnable')}
        </button>
        <button
          type="button"
          className={clsx(styles.actionButton, styles.primaryButton)}
          onClick={trySkill}
        >
          {t('skillTry')}
        </button>
      </div>
    </div>
  )
}
