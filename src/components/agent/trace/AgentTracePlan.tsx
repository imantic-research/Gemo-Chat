"use client"

/**
 * AgentTracePlan — خطة الـ Agent (shadcn/ui AI Elements على Trace · Plan +
 * Confirmation). v1.3.0 إعادة بناء من الصفر بأمر المستخدم — كل وظائف
 * PlanCard القديم محفوظة حرفياً:
 *  - الحالات: draft (بانتظار الموافقة) / running (شريط تقدّم حقيقي) / done /
 *    cancelled؛
 *  - draft = Confirmation رسمي خارج Trace (الموافقة طلب، ليست نشاطاً) مع
 *    Approve / Edit (textarea بترقيم يُحلَّل مثل القديم) / Cancel؛
 *  - تشغيل: الخطوات المنجزة تُطوى في سطر ملخص قابل للفتح (v1.0.2降噪)؛
 *  - كل خطوة: رقم + حالة + أدوات مقترحة (3 + overflow) + عدّاد إعادة المحاولة؛
 *  - الأزرار لا تجلس داخل أي Trigger أبداً (قاعدة shadcn الرسمية).
 */
import { memo, useState } from 'react'
import { useTranslate } from '../../../i18n/index.js'
import type { PlanStepPart } from '../../../services/agent/types.js'
import { approvePlan, cancelPlan } from '../../../services/agent/plan.js'
import { CircleCheckIcon, CircleXIcon, ClipboardListIcon } from 'lucide-react'

import { Confirmation } from '@/components/ai-elements/confirmation.js'
import { Diamond } from '@/components/ui/diamond.js'
import { Button } from '@/components/ui/button.js'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace.js'
import { toolDisplayLabel } from './shared.js'

const PlanStepLine = ({
  index,
  text,
  status,
  tools,
  retries,
  since,
  t,
}: {
  index: number
  text: string
  status: 'pending' | 'active' | 'done' | 'failed'
  tools?: string[]
  retries?: number
  /** ساعة الخطة الحقيقية (بداية كتلة الخطة) — Diamond 三色钟 */
  since?: number
  t: ReturnType<typeof useTranslate>
}) => (
  <TraceLine
    status={status === 'active' ? 'running' : status === 'failed' ? 'error' : status === 'pending' ? 'pending' : undefined}
  >
    <TraceIcon>
      {status === 'done' ? (
        <CircleCheckIcon />
      ) : status === 'active' ? (
        <Diamond since={since} />
      ) : status === 'failed' ? (
        <CircleXIcon />
      ) : (
        <span className="tabular-nums opacity-70">{index + 1}</span>
      )}
    </TraceIcon>
    <TraceTitle className={status === 'done' ? 'text-muted-foreground/70' : undefined}>
      {text}
    </TraceTitle>
    {/* 该步建议使用的工具 —— 人类可读标签，不露内部名（v9.7.0 语义逐字保留） */}
    {tools && tools.length > 0 ? (
      <span className="flex shrink-0 items-center gap-1">
        {tools.slice(0, 3).map((tool) => (
          <code
            key={tool}
            className="rounded bg-muted px-1 py-px font-mono text-[10px] leading-4 text-muted-foreground"
          >
            {toolDisplayLabel(tool, t)}
          </code>
        ))}
        {tools.length > 3 ? (
          <span className="text-[10px] text-muted-foreground/70">+{tools.length - 3}</span>
        ) : null}
      </span>
    ) : null}
    {/* 失败重试标记（如实展示重试次数） */}
    {status === 'failed' && retries ? (
      <TraceDescription>
        <span className="text-destructive/80">
          {t('planRetried', { count: String(retries) })}
        </span>
      </TraceDescription>
    ) : null}
  </TraceLine>
)

export const AgentTracePlan = memo(function AgentTracePlan({
  step,
  sessionId,
}: {
  step: PlanStepPart
  sessionId: string
  /** 兼容旧签名（新设计为块状不需要） */
  isLast?: boolean
}) {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  // 完成步骤自动折叠：运行中只保留「进行中 + 待办」展开；整单完成后折叠为摘要行。
  // 点击摘要行可展开查看全部（长计划的降噪默认）。（v1.0.2 语义逐字保留）
  const [expanded, setExpanded] = useState(false)
  const doneCount = step.items.filter((item) => item.status === 'done').length
  const progress = step.items.length > 0 ? Math.round((doneCount / step.items.length) * 100) : 0
  const running = step.state === 'running'
  const finished = step.state === 'done'
  const cancelled = step.state === 'cancelled'
  const draftState = step.state === 'draft'
  const live = running || draftState
  // 官方开合语义 + 旧降噪策略的合体：draft/running 展开，done/cancelled 折叠；
  // 用户一旦点过就以用户为准。
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const open = userOpen ?? live
  // 折叠的已完成条数：运行中折叠 done；整单完成且未手动展开时折叠全部
  const collapsedDone = running && !expanded ? doneCount : finished && !expanded ? step.items.length : 0
  const visibleItems = expanded
    ? step.items
    : running
      ? step.items.filter((item) => item.status !== 'done')
      : finished
        ? []
        : step.items

  const headLine = (
    <TraceLine status={running ? 'running' : draftState ? 'pending' : undefined}>
      <TraceIcon>
        {running ? (
          <Diamond since={step.startedAt} />
        ) : finished ? (
          <CircleCheckIcon />
        ) : cancelled ? (
          <CircleXIcon />
        ) : (
          <ClipboardListIcon />
        )}
      </TraceIcon>
      <TraceTitle>{t('planCardTitle')}</TraceTitle>
      {/* draft：描述交给下方的 Confirmation 卡（不重复）；运行/完成显示真实进度 */}
      {draftState ? null : running || finished ? (
        <TraceDescription>
          {t('planProgress', { done: String(doneCount), total: String(step.items.length) })}
        </TraceDescription>
      ) : (
        <TraceDescription>{t('planCancelled')}</TraceDescription>
      )}
    </TraceLine>
  )

  if (draftState) {
    // الرسمي: طلب الموافقة بطاقة Confirmation خارج Trace — الأزرار ظاهرة دائماً
    return (
      <div className="flex flex-col gap-2">
        <Trace>
          {headLine}
          {step.title ? (
            <TraceLine className="opacity-70">
              <TraceIcon />
              <TraceTitle>{step.title}</TraceTitle>
            </TraceLine>
          ) : null}
        </Trace>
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
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing(false)}
              >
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
        {/* 计划步骤预览（draft：全部步骤可见，编号 + 文本） */}
        {step.items.length > 0 && !editing ? (
          <Trace className="opacity-90">
            {step.items.map((item, index) => (
              <PlanStepLine
                key={index}
                index={index}
                text={item.text}
                status={item.status}
                tools={item.tools}
                retries={item.retries}
                since={step.startedAt}
                t={t}
              />
            ))}
          </Trace>
        ) : null}
      </div>
    )
  }

  return (
    <Trace>
      <TraceCollapsible open={open} onOpenChange={setUserOpen}>
        <TraceCollapsibleTrigger>{headLine}</TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted>
          {/* 进度条：头行之下 —— 运行中流动，done 定格 100%（真实 aria 进度条保留） */}
          {running || finished ? (
            <div
              className="mb-2 flex items-center gap-2"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-500"
                  style={{ width: `${finished ? 100 : progress}%` }}
                />
              </div>
              <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {progress}%
              </span>
            </div>
          ) : null}
          {step.title ? (
            <div className="mb-1.5 truncate text-xs text-muted-foreground/80" title={step.title}>
              {step.title}
            </div>
          ) : null}
          {/* 折叠摘要行：N 项已完成 —— 点击展开全部步骤 */}
          {collapsedDone > 0 ? (
            <button
              type="button"
              className="mb-1 flex w-fit items-center gap-1.5 rounded-md px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => setExpanded(true)}
              aria-expanded={false}
            >
              <CircleCheckIcon className="size-3 text-green-600 dark:text-green-400" />
              {t('planCollapsedDone', { count: String(collapsedDone), total: String(step.items.length) })}
            </button>
          ) : null}
          {visibleItems.length > 0 ? (
            <Trace className="gap-1">
              {visibleItems.map((item) => {
                const index = step.items.indexOf(item)
                return (
                  <PlanStepLine
                    key={index}
                    index={index}
                    text={item.text}
                    status={item.status}
                    tools={item.tools}
                    retries={item.retries}
                    since={step.startedAt}
                    t={t}
                  />
                )
              })}
            </Trace>
          ) : null}
          {/* 展开状态下提供「收起」入口（与摘要行对位） */}
          {expanded && (running || finished) ? (
            <button
              type="button"
              className="mt-1 w-fit text-xs text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => setExpanded(false)}
            >
              {t('planCollapseSteps')}
            </button>
          ) : null}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
})
