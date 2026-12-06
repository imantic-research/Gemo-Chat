"use client"

/**
 * AgentTracePlan — 执行计划卡（v1.54.0 设计重建，逻辑逐字保留）。
 *
 * 参考图（用户规格）：一张独立卡 —— 头行「Plan」+ 右侧「0 of 13 complete」
 * 与折叠箭头，下面是带空心圆 / 对勾 / 叉的清单。旧版是 Trace 时间线的一段，
 * 与工具行混排；现在它是自己的卡片，计划一眼可读，视觉与消息流分离。
 *
 * 逻辑（与 v1.3.0 完全一致，零行为改动）：
 *  - draft：Confirmation 申请批准（Approve / Edit / Cancel），步骤全量预览；
 *  - running：真实进度条 + 清单；已完成步骤默认折叠为摘要行（点击展开）；
 *  - done / cancelled：折叠为一行摘要，用户点开可回看；
 *  - 每步：状态图标 + 文本 + 建议工具（最多 3 个）+ 失败重试次数。
 */
import { memo, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../../i18n/index.js'
import type { PlanStepPart } from '../../../services/agent/types.js'
import { approvePlan, cancelPlan } from '../../../services/agent/plan.js'
import { ChevronDown, CircleCheckIcon, CircleXIcon, ClipboardListIcon } from 'lucide-react'

import { Confirmation } from '@/components/ai-elements/confirmation.js'
import { Button } from '@/components/ui/button.js'
import { toolDisplayLabel } from './shared.js'
import styles from './AgentTracePlan.module.css'

const StepRow = ({
  text,
  status,
  tools,
  retries,
  t,
}: {
  text: string
  status: 'pending' | 'active' | 'done' | 'failed'
  tools?: string[]
  retries?: number
  t: ReturnType<typeof useTranslate>
}) => (
  <li
    className={clsx(
      styles.step,
      status === 'done' && styles.stepDone,
      status === 'failed' && styles.stepFailed
    )}
  >
    <span className={styles.stepIcon} aria-hidden>
      {status === 'done' ? (
        <CircleCheckIcon />
      ) : status === 'active' ? (
        <span className={styles.spinner} />
      ) : status === 'failed' ? (
        <CircleXIcon />
      ) : (
        <span className={styles.circle} />
      )}
    </span>
    <span className={styles.stepText}>{text}</span>
    {tools && tools.length > 0 ? (
      <span className={styles.stepTools}>
        {tools.slice(0, 3).map((tool) => (
          <code key={tool} className={styles.toolTag}>
            {toolDisplayLabel(tool, t)}
          </code>
        ))}
      </span>
    ) : null}
    {status === 'failed' && retries ? (
      <span className={styles.retried}>{t('planRetried', { count: String(retries) })}</span>
    ) : null}
  </li>
)

export const AgentTracePlan = memo(function AgentTracePlan({
  step,
  sessionId,
}: {
  step: PlanStepPart
  sessionId: string
  /** 兼容旧签名（卡状设计不需要） */
  isLast?: boolean
}) {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  // 完成步骤自动折叠：运行中只保留「进行中 + 待办」；整单完成后折叠为摘要行。
  const [expanded, setExpanded] = useState(false)
  const doneCount = step.items.filter((item) => item.status === 'done').length
  const progress = step.items.length > 0 ? Math.round((doneCount / step.items.length) * 100) : 0
  const running = step.state === 'running'
  const finished = step.state === 'done'
  const cancelled = step.state === 'cancelled'
  const draftState = step.state === 'draft'
  const live = running || draftState
  // 开合语义：draft/running 展开，done/cancelled 折叠；用户点过之后以用户为准。
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const open = userOpen ?? live
  const collapsedDone = running && !expanded ? doneCount : finished && !expanded ? step.items.length : 0
  const visibleItems = expanded
    ? step.items
    : running
      ? step.items.filter((item) => item.status !== 'done')
      : finished
        ? []
        : step.items

  const head = (
    <button
      type="button"
      className={styles.head}
      aria-expanded={open}
      onClick={() => setUserOpen(!open)}
    >
      <span className={styles.headIcon} aria-hidden>
        <ClipboardListIcon />
      </span>
      <span className={styles.title}>{step.title || t('planCardTitle')}</span>
      {draftState ? null : (
        <span className={styles.count}>
          {running || finished
            ? t('planProgress', { done: String(doneCount), total: String(step.items.length) })
            : cancelled
              ? t('planCancelled')
              : null}
        </span>
      )}
      <span className={clsx(styles.chevron, open && styles.chevronOpen)} aria-hidden>
        <ChevronDown size={16} strokeWidth={1.8} />
      </span>
    </button>
  )

  const progressBar =
    running || finished ? (
      <div
        className={styles.progressTrack}
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={styles.progressFill}
          style={{ width: `${finished ? 100 : progress}%` }}
        />
      </div>
    ) : null

  const list = (items: PlanStepPart['items']) => (
    <ol className={styles.steps}>
      {items.map((item, index) => (
        <StepRow
          key={index}
          text={item.text}
          status={item.status}
          tools={item.tools}
          retries={item.retries}
          t={t}
        />
      ))}
    </ol>
  )

  if (draftState) {
    return (
      <div className="flex flex-col gap-2">
        <div className={styles.card}>
          {head}
          {open && step.items.length > 0 && !editing ? list(step.items) : null}
        </div>
        {editing ? (
          <div className="flex flex-col gap-1.5 rounded-lg border border-border p-2.5">
            <textarea
              className="w-full resize-y rounded-md border-0 bg-transparent p-1 font-mono text-xs leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60"
              value={draft}
              rows={Math.min(10, draft.split('\n').length + 1)}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={'1. …\n2. …'}
              spellCheck={false}
            />
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                {t('cancel')}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  // 逐字迁移：行首编号剥离 + 短行过滤
                  const items = draft
                    .split('\n')
                    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
                    .filter((line) => line.length > 2)
                  if (items.length >= 1) {
                    void approvePlan(sessionId, step.id, items)
                    setEditing(false)
                  }
                }}
              >
                {t('planApprove')}
              </Button>
            </div>
          </div>
        ) : (
          <Confirmation
            icon={<ClipboardListIcon />}
            title={step.title ? step.title : t('planCardTitle')}
            description={t('planChipHint')}
            denyLabel={t('planCancel')}
            approveLabel={t('planApprove')}
            onDeny={() => cancelPlan(sessionId, step.id)}
            onApprove={() => void approvePlan(sessionId, step.id)}
            actions={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(step.items.map((item, index) => `${index + 1}. ${item.text}`).join('\n'))
                  setEditing(true)
                }}
              >
                {t('planEdit')}
              </Button>
            }
          />
        )}
      </div>
    )
  }

  return (
    <div className={styles.card}>
      {head}
      {progressBar}
      {open ? (
        <>
          {collapsedDone > 0 ? (
            <button
              type="button"
              className={styles.summary}
              onClick={() => setExpanded(true)}
              aria-expanded={false}
            >
              <CircleCheckIcon />
              {t('planCollapsedDone', {
                count: String(collapsedDone),
                total: String(step.items.length),
              })}
            </button>
          ) : null}
          {visibleItems.length > 0 ? list(visibleItems) : null}
          {expanded && (running || finished) ? (
            <button type="button" className={styles.summary} onClick={() => setExpanded(false)}>
              {t('planCollapseSteps')}
            </button>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          className={styles.summary}
          onClick={() => setUserOpen(true)}
          aria-expanded={false}
        >
          <CircleCheckIcon />
          {t('planProgress', { done: String(doneCount), total: String(step.items.length) })}
        </button>
      )}
    </div>
  )
})
