/**
 * v1.22.3 · SiderModeMenu（用户规格：ChatGPT 桌面版同款 —— 参考截图逐项复刻）：
 *
 * 侧栏顶部的模式选择器（取代 v1.22.2 放在发送框里的 ModeSelector 胶囊 ——
 * 用户命令「زيله من صندوق ارسال غير مكانه」：发送框不是它的家）。
 *
 * 结构与参考图完全对齐：
 *   顶部胶囊：「Gemo」(主文字色) + 当前模式名（着色）+ chevron ▾；
 *   下拉面板（锚定胶囊下缘，向下展开）：
 *     · 内嵌浅灰圆角卡 —— 两个模式行：模式名（着色大字）+ 一行灰色描述 +
 *       选中行右侧的深色勾（draw-in）；
 *         Chat —— For everyday conversation（品牌蓝）
 *         Work —— For getting work done（引擎强调色 = 原 Agent，同管线同持久化）
 *
 *   v1.22.4（用户命令「رجعهم وين كانوا」）：面板里的 Plugins / My Gemo 目的地行
 *   已删除 —— 这两枚入口不是模式菜单的东西，用户明确「ما قتلك ان تلمسهم」：
 *   它们连同各自的图标回到侧栏主导航原位（Sider.tsx navSection）。
 *
 * 状态真实源与 Composer 完全同一（v1.0.2 契约）：会话 = session.mode，
 * 新对话 = 草稿 agent 旗标；提交 = setDraftAgent + setSessionEngineMode +
 * 模式提示音。悬停 / ↑↓ 只移动高亮，绝不提交 —— 点击 / Enter 才提交。
 *
 * 动画（v1.22.3 用户命令「زيل ضبابيه」）：无模糊 —— 160ms 淡入 + 升 6px 开启，
 * 120ms 反向关闭；prefers-reduced-motion 停帧。
 */

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { ChevronDownIcon } from 'lucide-react'
import { anchoredFloatingStyle, useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { useTranslate } from '../../i18n/index.js'
import { setSessionEngineMode, useChatStore } from '../../services/chat/store/index.js'
import { EMPTY_DRAFT, setDraftAgent, useDrafts } from '../../services/chat/drafts.js'
import { playSound } from '../../services/sounds.js'
import styles from './SiderModeMenu.module.css'

/** 引擎模式：'chat' = 普通对话引擎；'agent' = Work（原 Agent）引擎 */
export type SiderEngineMode = 'chat' | 'agent'

/** 选中勾（draw-in —— 与完成时刻的 checkmark 同一绘制语言） */
const CheckMark = () => (
  <span className={styles.rowCheck}>
    <svg viewBox="0 0 16 16" width={16} height={16} fill="none" aria-hidden>
      <path
        className={styles.checkDraw}
        d="M3.2 8.6l3.2 3.2 6.4-7.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
)

export const SiderModeMenu = () => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  // 高亮位：只控制视觉焦点（悬停 / 键盘导航），提交必须显式点击或 Enter
  const [highlight, setHighlight] = useState(0)
  // 状态真实源与 Composer 同一契约：会话 = session.mode（摘要列表常驻内存），
  // 新对话（activeId = null）= 草稿 agent 旗标（首条消息发送时移植）
  const sessionId = useChatStore((state) => state.activeId)
  const sessionMode = useChatStore((state) => {
    if (sessionId === null) {
      return null
    }
    const summary = state.sessions.find((item) => item.id === sessionId)
    return summary?.mode ?? state.sessionCache[sessionId]?.mode ?? null
  })
  // 新对话（无会话记录）：真实源是 null 键的草稿 agent 旗标（与 Composer 同一契约）
  const draftAgent = useDrafts((state) => (state.drafts.get(null) ?? EMPTY_DRAFT).agent)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const mode: SiderEngineMode =
    sessionId === null ? (draftAgent ? 'agent' : 'chat') : sessionMode === 'agent' ? 'agent' : 'chat'

  // 定位：锚定顶部胶囊下缘向下展开（参考图同位）；触发 ref 由钩子持有并绑到按钮
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLButtonElement, HTMLDivElement>(
    open,
    { side: 'bottom', align: 'start', offset: 6, maxHeight: 420, minSpace: 220 }
  )
  useDismiss(open, [anchorRef, floatingRef], () => setOpen(false), { captureEscape: true })

  const rows = [
    { id: 'chat' as const, name: t('modeNameChat'), desc: t('modeDescChat'), tone: styles.toneChat },
    { id: 'agent' as const, name: t('modeNameWork'), desc: t('modeDescWork'), tone: styles.toneWork },
  ]
  const activeIndex = rows.findIndex((row) => row.id === mode)

  useEffect(() => {
    if (open) {
      setHighlight(activeIndex < 0 ? 0 : activeIndex)
      floatingRef.current?.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const commit = (next: SiderEngineMode) => {
    if (next !== mode) {
      // v1.0.7 模式提示音 + 草稿移植 + 会话引擎旗标（与旧 Composer 按钮同一管线）
      playSound('mode')
      setDraftAgent(sessionId, next === 'agent')
      if (sessionId !== null) {
        setSessionEngineMode(sessionId, next)
      }
    }
    setOpen(false)
  }

  return (
    <>
      {/* v1.47.0（用户命令 «افصل كلمه Gemo عن اختيار Work or chat او زل الإطار اللي
          يضهر في gemo chat يخرب»）：品牌字「Gemo」独立于模式胶囊 —— 无底框无按钮；
          模式胶囊只承载当前模式名 + chevron，同一下拉锚点，行为零变化。 */}
      <span className={styles.brand}>
        <span className={styles.brandWord}>{t('appName')}</span>
        <button
          ref={anchorRef}
          type="button"
          className={clsx(styles.trigger, open && styles.triggerOpen)}
          aria-label={t('modeSelectorLabel')}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={importingHistory}
          onClick={() => setOpen((value) => !value)}
        >
          <span className={clsx(styles.triggerMode, mode === 'chat' ? styles.toneChat : styles.toneWork)}>
            {mode === 'chat' ? t('modeNameChat') : t('modeNameWork')}
          </span>
          <ChevronDownIcon className={styles.triggerChevron} aria-hidden />
        </button>
      </span>
      {open
        ? createPortal(
            <div
              ref={floatingRef as React.RefObject<HTMLDivElement>}
              className={styles.sheet}
              style={anchoredFloatingStyle(position)}
              role="menu"
              aria-label={t('modeSelectorLabel')}
              tabIndex={-1}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setHighlight((index) => (index + 1) % rows.length)
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setHighlight((index) => (index - 1 + rows.length) % rows.length)
                } else if (event.key === 'Enter' || event.key === 'Tab') {
                  event.preventDefault()
                  commit(rows[highlight]?.id ?? mode)
                }
              }}
            >
              {/* 模式卡：浅灰内嵌圆角卡（参考图同构）—— 大字着色模式名 + 灰描述 + 深勾 */}
              <div className={styles.modeCard} role="listbox" aria-label={t('modeSelectorLabel')}>
                {rows.map((row, index) => (
                  <button
                    key={row.id}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={clsx(
                      styles.modeRow,
                      index === highlight && styles.modeRowActive
                    )}
                    style={{ animationDelay: `${index * 24}ms` }}
                    onMouseEnter={() => setHighlight(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => commit(row.id)}
                  >
                    <span className={styles.modeText}>
                      <span className={clsx(styles.modeName, row.tone)}>{row.name}</span>
                      <span className={styles.modeDesc}>{row.desc}</span>
                    </span>
                    {index === activeIndex ? <CheckMark /> : null}
                  </button>
                ))}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
