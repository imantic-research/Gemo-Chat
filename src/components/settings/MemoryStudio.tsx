import { useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import {
  addMemory,
  clearAllMemory,
  removeMemory,
  useMemoryBank,
  type MemoryEntry,
} from '../../services/memory/store.js'
import { Button } from '../base/Button.js'
import { IconBrain } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.js'
import styles from './MemoryStudio.module.css'

/**
 * Memory（v1.40.0 重建）：ChatGPT「Saved Memory」式的安静页面。
 * 标题 + 副标题 + 计数徽章；记忆卡片列表（轻量行内渲染，无 HTML 注入）；
 * 顶部内联添加（store 的 addMemory 支持手动添加，如实提供）；
 * 单条删除与清空全部均走二次确认（shadcn AlertDialog，与 Sider 同款）。
 * 旧 Memory Studio 的技能 / 学到的决策 / 会话上下文 / 复盘建议分区不属记忆服务，
 * 一并移除（技能在 Plugin Center、项目上下文在 My Gemo 各有归宿）。
 */

/** 手动添加的归类与可信度：用户显式写下的事实默认归 preference（0.9 基础分） */
const MANUAL_CATEGORY = 'preference' as const

/** 最短 8 字：与 store 的 addMemory 校验一致（<8 直接 disabled） */
const MIN_MEMORY_CHARS = 8
const MAX_MEMORY_CHARS = 600

/** 交错入场上限：条目再多，最后一张卡片也在 ~180ms 内落定 */
const STAGGER_MAX = 12

/** 行内轻量格式：**粗体** / *斜体* / `代码`；其余一律按纯文本渲染（React 转义，无 HTML 注入） */
const EMPHASIS_SPLIT = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g

const renderInline = (text: string): ReactNode[] =>
  text.split(EMPHASIS_SPLIT).map((part, index) => {
    // split 带捕获组：奇数下标是命中的强调片段
    if (index % 2 === 0) {
      return part
    }
    if (part.startsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`')) {
      return <code key={index} className={styles.inlineCode}>{part.slice(1, -1)}</code>
    }
    return <em key={index}>{part.slice(1, -1)}</em>
  })

/** Markdown 结构行：# / ## / ### 标题、- • 列表项、其余正文段落（逐行解析，无 HTML 注入） */
const HEADING_SPLIT = /^(#{1,3})\s+(.*)$/
const LIST_SPLIT = /^[-•]\s+(.*)$/

const MemoryContent = ({ content }: { content: string }) => (
  <div className={styles.cardText}>
    {content.split('\n').map((line, index) => {
      const heading = HEADING_SPLIT.exec(line)
      if (heading) {
        const level = heading[1].length
        return (
          <p
            key={index}
            className={clsx(
              styles.mdHeading,
              level === 1 && styles.mdH1,
              level === 2 && styles.mdH2,
              level === 3 && styles.mdH3
            )}
          >
            {renderInline(heading[2])}
          </p>
        )
      }
      const listItem = LIST_SPLIT.exec(line)
      if (listItem) {
        return (
          <p key={index} className={styles.mdListItem}>
            <span className={styles.mdBullet} aria-hidden>•</span>
            <span>{renderInline(listItem[1])}</span>
          </p>
        )
      }
      return (
        <p key={index} className={styles.cardLine}>
          {renderInline(line)}
        </p>
      )
    })}
  </div>
)

export const MemoryStudio = () => {
  const t = useTranslate()
  const entries = useMemoryBank((state) => state.entries)
  const [draft, setDraft] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<MemoryEntry | null>(null)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)

  const trimmed = draft.trim()
  const canSave = trimmed.length >= MIN_MEMORY_CHARS

  const submitMemory = () => {
    if (!canSave) {
      return
    }
    const result = addMemory(trimmed, MANUAL_CATEGORY, { source: 'user', baseScore: 0.9 })
    if (result === 'rejected-sensitive') {
      showToast({ key: 'memoryRejectedSensitive', type: 'error' })
      return
    }
    if (result === 'rejected-invalid') {
      showToast({ key: 'memoryRejectedInvalid', type: 'error' })
      return
    }
    // added / duplicate-refreshed / merged / conflict-*：均已落库，如实反馈
    if (result === 'conflict-replaced') {
      showToast({ key: 'memoryConflictReplaced' })
    } else if (result === 'conflict-kept-pinned') {
      showToast({ key: 'memoryPinnedKept' })
    } else {
      showToast({ key: 'memorySaved' })
    }
    setDraft('')
  }

  return (
    <div className={styles.panel}>
      <header className={styles.pageHead}>
        <div className={styles.headingText}>
          <h3 className={styles.title}>{t('memoryTitle')}</h3>
          <p className={styles.subtitle}>{t('memoryPanelSubtitle')}</p>
        </div>
        <span className={styles.countBadge}>{t('memoryCount', { count: entries.length })}</span>
      </header>

      {/* 内联添加：store 的 addMemory 支持手动条目，这里如实提供 */}
      <div className={styles.addRow}>
        <input
          className={styles.memoryInput}
          value={draft}
          maxLength={MAX_MEMORY_CHARS}
          placeholder={t('memoryAddPlaceholder')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && canSave) {
              submitMemory()
            }
          }}
        />
        <Button variant="primary" size="s" disabled={!canSave} onClick={submitMemory}>
          {t('memoryAddAction')}
        </Button>
      </div>

      {entries.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <IconBrain width={20} height={20} />
          </span>
          <span className={styles.emptyTitle}>{t('memoryEmptyTitle')}</span>
          <span className={styles.emptyBody}>{t('memoryEmptyBody')}</span>
        </div>
      ) : (
        <ul className={styles.memoryList}>
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              className={styles.memoryItem}
              style={{ '--stagger': Math.min(index, STAGGER_MAX) } as CSSProperties}
            >
              <MemoryContent content={entry.content} />
              <button
                type="button"
                className={styles.memoryDelete}
                aria-label={t('memoryDeleteAction')}
                title={t('memoryDeleteAction')}
                onClick={() => setDeleteTarget(entry)}
              >
                <svg viewBox="0 0 12 12" aria-hidden>
                  <path
                    d="M3 3l6 6M9 3l-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      {entries.length > 0 ? (
        <div className={styles.footerActions}>
          <Button variant="dangerOutlined" size="m" onClick={() => setClearConfirmOpen(true)}>
            {t('memoryClearAll')}
          </Button>
        </div>
      ) : null}

      {/* 单条删除确认（shadcn AlertDialog，与 Sider 删除确认同款） */}
      {deleteTarget ? (
        <AlertDialog
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              setDeleteTarget(null)
            }
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>{t('delete')}</AlertDialogTitle>
              <AlertDialogDescription>{deleteTarget.content}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  removeMemory(deleteTarget.id)
                  setDeleteTarget(null)
                }}
              >
                {t('memoryDeleteAction')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}

      {/* 清空全部确认 */}
      {clearConfirmOpen ? (
        <AlertDialog open onOpenChange={setClearConfirmOpen}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>{t('memoryClearConfirmTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{t('memoryClearConfirmBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  clearAllMemory()
                  showToast({ key: 'memoryCleared' })
                  setClearConfirmOpen(false)
                }}
              >
                {t('memoryClearAll')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  )
}
