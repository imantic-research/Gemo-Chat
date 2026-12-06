import { useTranslate } from '../../i18n/index.js'
import { memo, useEffect, useMemo, useReducer, useState } from 'react'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '../../services/markdown/highlight.js'
import {
  CodeBlock as CodeBlockShell,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from '@/components/ui/code-block.js'
import { Button } from '@/components/ui/button.js'
import { DownloadIcon, PlayIcon, WrapTextIcon, WandSparklesIcon } from 'lucide-react'
import {
  IconCheckOutline16,
  IconCloseOutline16,
} from '../base/icons.js'
import { showToast } from '../base/toastState.js'
// v1.1.0：行级 LCS diff 收敛到 utils/format.ts 的单一权威实现（与 ArtifactsPanel 同源）
import { diffLines } from '../../utils/format.js'
import { MermaidDiagram } from './MermaidDiagram.js'
import { isPluginEnabled, useIntegrations } from '../../services/integrations/store.js'
import { openArtifact, openLiveArtifact, settleLiveArtifact, type ArtifactKind } from '../artifacts/artifactsPanelState.js'
import { completeText } from '../../services/api/openai.js'
import { getActiveModelId, getProviderContext } from '../../services/providers/store.js'
import { applyCodeBlockEdit, useChatStore } from '../../services/chat/store/index.js'
import clsx from 'clsx'
import styles from './CodeBlock.module.css'

/** 可在 Artifacts 面板实时预览的语言 */
const previewKind = (infostring: string): ArtifactKind | null => {
  const lang = infostring.trim().toLowerCase()
  if (lang === 'html' || lang === 'htm') {
    return 'html'
  }
  if (lang === 'svg') {
    return 'svg'
  }
  // v1.46.0（统一画布）：markdown 也进预览 —— 模型写文档 / README / 报告时
  // 画布直接渲染成品，而不是让用户盯源码。
  if (lang === 'md' || lang === 'markdown' || lang === 'mdown' || lang === 'mkd') {
    return 'markdown'
  }
  // v1.47.0（统一画布 · 用户命令 «اي ملف يعمله داما لازم يضهر في preview»）：
  // infostring 里带文件名的块（```json data.json / ```py app.py …）按扩展名路由：
  // html/svg/md 照旧；其余真实文本扩展名 → code kind（高亮代码预览，同一路径）。
  // 这正是系统提示 FILE DELIVERY 契约的渲染端：模型交付的每个命名文件
  // 都会自动打开 Preview，绝不再「内容贴给你自己保存」。
  const infoParts = lang.split(/\s+/)
  const nameToken = infoParts.find(
    (token) =>
      token !== infoParts[0] &&
      /^[\w.@/-]+\.[a-z0-9]{1,8}$/i.test(token) &&
      !token.includes('=')
  )
  if (nameToken) {
    const ext = nameToken.split('.').pop()?.toLowerCase() ?? ''
    if (ext === 'html' || ext === 'htm') {
      return 'html'
    }
    if (ext === 'svg') {
      return 'svg'
    }
    if (ext === 'md' || ext === 'markdown' || ext === 'txt' || ext === 'text' || ext === 'rst' || ext === 'adoc') {
      return 'markdown'
    }
    const CODE_EXTS = new Set([
      'json', 'csv', 'tsv', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'sql', 'sh', 'bash',
      'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'css', 'scss', 'less', 'py', 'rb', 'go', 'rs',
      'java', 'kt', 'swift', 'c', 'h', 'cpp', 'cs', 'php', 'lua', 'r', 'vue', 'svelte', 'dart', 'log',
    ])
    if (CODE_EXTS.has(ext)) {
      return 'code'
    }
  }
  return null
}

/** ```diff 专属渲染：不再走 Prism 着色 —— 逐行符号解析（+ 新增 / − 删除 / @@ 变更域） */
const isDiffBlock = (infostring: string) => /^diff\b/i.test(infostring.trim())

type DiffLineKind = 'add' | 'del' | 'meta' | 'ctx'

const diffLineKind = (line: string): DiffLineKind => {
  if (line.startsWith('@@')) {
    return 'meta'
  }
  // +++ / --- 是文件头，不算增删行
  if (line.startsWith('+++') || line.startsWith('---')) {
    return 'meta'
  }
  if (line.startsWith('+')) {
    return 'add'
  }
  if (line.startsWith('-')) {
    return 'del'
  }
  return 'ctx'
}

const diffStats = (code: string): { added: number; removed: number } => {
  let added = 0
  let removed = 0
  for (const line of code.split('\n')) {
    const kind = diffLineKind(line)
    if (kind === 'add') {
      added += 1
    } else if (kind === 'del') {
      removed += 1
    }
  }
  return { added, removed }
}

/** Diff 视图：符号槽（+/−）+ 行背景（与 Artifacts 面板的 diff 同语言） */
const DiffView = ({ code }: { code: string }) => {
  const lines = useMemo(() => code.split('\n'), [code])
  return (
    <pre className="md-diff-pre">
      {lines.map((line, index) => {
        const kind = diffLineKind(line)
        return (
          <div key={index} className={`md-diff-line md-diff-${kind}`}>
            <span className="md-diff-gutter" aria-hidden>
              {kind === 'add' ? '+' : kind === 'del' ? '−' : ''}
            </span>
            <span className="md-diff-text">
              {kind === 'ctx' || kind === 'meta' ? line : line.slice(1)}
            </span>
          </div>
        )
      })}
    </pre>
  )
}

/** 从围栏信息串猜测文件名：```tsx src/app.tsx / title="app.tsx" */
const guessFilename = (infostring: string): string => {
  const raw = infostring.trim()
  if (!raw) {
    return 'snippet.txt'
  }
  const titleMatch = raw.match(/title=["']([^"']+)["']/i)
  if (titleMatch) {
    return titleMatch[1]
  }
  const tokens = raw.split(/\s+/)
  const maybe = tokens[1]
  if (maybe && /[.\\/]/.test(maybe) && !maybe.includes('=')) {
    return maybe.replace(/^\.?\//, '')
  }
  const ext =
    EXT_BY_LANG[tokens[0]?.toLowerCase() ?? ''] ??
    (tokens[0] ? tokens[0].toLowerCase().replace(/[^a-z0-9]/g, '') : 'txt')
  return `snippet.${ext || 'txt'}`
}

const EXT_BY_LANG: Record<string, string> = {
  typescript: 'ts',
  tsx: 'tsx',
  javascript: 'js',
  jsx: 'jsx',
  html: 'html',
  css: 'css',
  scss: 'scss',
  json: 'json',
  md: 'md',
  markdown: 'md',
  python: 'py',
  rust: 'rs',
  go: 'go',
  java: 'java',
  kotlin: 'kt',
  swift: 'swift',
  c: 'c',
  cpp: 'cpp',
  csharp: 'cs',
  php: 'php',
  ruby: 'rb',
  shell: 'sh',
  bash: 'sh',
  sql: 'sql',
  yaml: 'yml',
  yml: 'yml',
  xml: 'xml',
  svg: 'svg',
  vue: 'vue',
  svelte: 'svelte',
}

/** 剥掉模型可能包裹的代码围栏（AI 编辑返回完整文件时） */
const stripFences = (text: string): string => {
  const match = text.match(/^\s*```[\w-]*\r?\n([\s\S]*?)\r?\n?```\s*$/)
  return match ? match[1]! : text
}

// v1.1.0：本文件内的 diffLines 副本已删除 —— 单一实现在 utils/format.ts

/**
 * 代码块（v1.2.0 从根重建在 shadcn/ui CodeBlock 上）：
 * 圆角 16px 的 muted 面 + 头部（语言名 / Mermaid 开关 + 动作按钮）+ Prism 着色正文，
 * 长行默认横向滚动（官方语义），Wrap 切换换行；语言包按需加载，
 * 不支持或尚未加载的语言按纯文本显示；Mermaid 插件关闭时按普通代码展示。
 */
export const CodeBlock = memo(function CodeBlock({
  code,
  infostring,
  loading = false,
}: {
  code: string
  infostring: string
  loading?: boolean
}) {
  const t = useTranslate()
  const isMermaid = infostring.toLowerCase() === 'mermaid'
  const isDiff = isDiffBlock(infostring)
  const [showDiagram, setShowDiagram] = useState(true)
  // 官方 CodeBlock 语义：长行默认滚动，Wrap 切换换行
  const [wrap, setWrap] = useState(false)
  const kind = previewKind(infostring)
  // diff 增删统计：+N −M 胶囊（仅 diff 语言显示）
  const diffSummary = useMemo(
    () => (isDiff ? diffStats(code) : null),
    [isDiff, code]
  )
  // 插件开关控制 Mermaid 图表渲染与工件预览
  useIntegrations((state) => state.plugins)
  const mermaidEnabled = isPluginEnabled('plugin-mermaid')
  const mermaidActive = isMermaid && mermaidEnabled
  const artifactsEnabled = isPluginEnabled('plugin-artifacts')
  // 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
  const rerender = useReducer((n: number) => n + 1, 0)[1]
  const lang = getHighlightLang(infostring)
  const loaded = lang !== null && isHighlightLoaded(lang)
  useEffect(() => {
    if (lang === null || loaded) {
      return
    }
    let unmounted = false
    loadHighlight(lang).then(() => {
      if (!unmounted) {
        rerender()
      }
    })
    return () => {
      unmounted = true
    }
  }, [lang, loaded, rerender])

  // Live Canvas（v9.4）：模型正在流式写 html/svg 时自动打开画布；
  // v1.6.0 根修：entry 稳定 —— 旧实现把 code.length >> 10 拼进 entry，每 1KB
  // 换一次 entry → 整流期反复换 artifact / 重挂 iframe（半截文档 + 骨架闪跳）。
  // v1.49.0（P9）：entry 取前 24 字符且与激活门槛（code.length ≥ 24）对齐 ——
  // 旧实现 entry 用前 48 字符、门槛 24：第 24~48 字符之间 entry 每 delta 都在
  // 变 → 面板开头几次 openLiveArtifact 重初始化（v1.49.0 P1 骨架门虽遮住了
  // 视觉，但身份对齐后连状态抖动也消除）。门槛一过 entry 逐字节冻结。
  const liveEntry = useMemo(
    () => (kind ? `live-${kind}-${code.slice(0, 24).replace(/\s+/g, ' ')}` : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, code.length < 24 ? '' : code.slice(0, 24)]
  )
  useEffect(() => {
    if (!loading || !kind || !liveEntry || !artifactsEnabled || code.length < 24) {
      return
    }
    openLiveArtifact(liveEntry, {
      kind,
      language: infostring.trim().toLowerCase(),
      code,
    })
  }, [loading, liveEntry, kind, artifactsEnabled, code, infostring])
  // 流结束 → 320ms 后收尾（面板从 skeleton 切完整渲染）
  useEffect(() => {
    if (loading || !liveEntry) {
      return
    }
    settleLiveArtifact(liveEntry)
  }, [loading, liveEntry, code])

  // ---------- v9.7.2 AI 编辑：指令 → 完整更新代码 → 行级 diff 预览 → 应用 ----------
  // DeepSeek 专有协议不支持通用补全：诚实隐藏入口（与其余面板同一口径）。
  // v9.7.5 模式区分：Agent 会话的文件修改走 Diff 工具体系（edit_file / apply_patch，
  // 步骤卡展示 +/− 与预览），代码块 AI 编辑只属于普通对话（chat）—— 两个世界各司其职。
  // v1.1.0 修复：hook 必须无条件调用 —— 旧写法 `getProviderContext().kind !== 'deepseek' && useChatStore(...)`
  // 把 useChatStore 放在短路右侧，同一挂载期内切换服务商会改变 hook 调用数 →
  // React 抛 "Rendered fewer/more hooks" → 整个应用被错误边界吞掉。非响应式的
  // provider kind 现在与 hook 结果在条件外合并。
  const sessionIsChat = useChatStore((state) => {
    const session = state.activeId ? state.sessionCache[state.activeId] : undefined
    return session?.mode !== 'agent'
  })
  const aiAvailable = getProviderContext().kind !== 'deepseek' && sessionIsChat
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiResult, setAiResult] = useState<string | null>(null)
  const [appliedCode, setAppliedCode] = useState<string | null>(null)
  const displayCode = appliedCode ?? code
  const aiDiff = useMemo(
    () => (aiResult !== null && aiResult !== code ? diffLines(code, aiResult) : []),
    [aiResult, code]
  )
  const runAiEdit = async () => {
    if (!aiPrompt.trim() || aiBusy) {
      return
    }
    setAiBusy(true)
    setAiResult(null)
    try {
      const raw = await completeText(
        getProviderContext(),
        {
          model: getActiveModelId(),
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'You edit code precisely. Apply the user instruction to the code and return ONLY the complete updated code — no explanations, no markdown fences, keep everything else byte-identical.',
            },
            {
              role: 'user',
              content: `Code:\n\n${code}\n\nInstruction: ${aiPrompt.trim()}`,
            },
          ],
        },
        new AbortController().signal
      )
      const cleaned = stripFences(raw)
      if (cleaned.trim().length === 0 || cleaned === code) {
        showToast({ key: 'codeAiNoChange' })
      } else {
        setAiResult(cleaned)
      }
    } catch {
      showToast({ key: 'codeAiEditFailed' })
    } finally {
      setAiBusy(false)
    }
  }
  const applyAiResult = () => {
    if (aiResult === null) {
      return
    }
    const persisted = applyCodeBlockEdit(code, aiResult)
    setAppliedCode(aiResult)
    setAiOpen(false)
    setAiResult(null)
    setAiPrompt('')
    showToast({ key: persisted ? 'codeAiApplied' : 'codeAiAppliedView' })
  }

  const filename = guessFilename(infostring)
  const download = () => {
    const blob = new Blob([displayCode], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <CodeBlockShell className="md-code-block">
      <CodeBlockHeader>
        {mermaidActive ? (
          <div className="md-code-block-switch" aria-label={t('mermaidSwitchLabel')}>
            <button
              type="button"
              className={styles.button}
              aria-pressed={showDiagram}
              onClick={() => !showDiagram && setShowDiagram(true)}
            >
              {t('mermaidDiagram')}
            </button>
            <button
              type="button"
              className={styles.button}
              aria-pressed={!showDiagram}
              onClick={() => showDiagram && setShowDiagram(false)}
            >
              {t('mermaidCode')}
            </button>
          </div>
        ) : (
          <CodeBlockTitle>
            {infostring || 'text'}
            {diffSummary ? (
              <span className="md-diff-stats" aria-label={`+${diffSummary.added} -${diffSummary.removed}`}>
                <span className="md-diff-statAdd">+{diffSummary.added}</span>
                <span className="md-diff-statDel">−{diffSummary.removed}</span>
              </span>
            ) : null}
          </CodeBlockTitle>
        )}
        <CodeBlockActions>
          {/* v9.7.2 AI 编辑：流式中 / 无服务商不可用（仅本地对话流才隐藏） */}
          {onAiEditAvailable(aiAvailable, isMermaid, isDiff, loading, aiOpen) ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('codeAiEdit')}
              title={t('codeAiEdit')}
              disabled={aiBusy}
              onClick={() => {
                setAiOpen((open) => !open)
                setAiResult(null)
              }}
            >
              <WandSparklesIcon />
            </Button>
          ) : null}
          {kind && artifactsEnabled ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('artifactPreviewButton')}
              title={t('artifactPreviewButton')}
              onClick={() =>
                openArtifact(`${kind}-${displayCode.length}-${displayCode.slice(0, 32)}`, {
                  kind,
                  language: infostring.trim().toLowerCase(),
                  code: displayCode,
                })
              }
            >
              <PlayIcon />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('deliveryDownloadFile')}
            title={t('deliveryDownloadFile')}
            onClick={download}
          >
            <DownloadIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('codeWrapLines')}
            aria-pressed={wrap}
            title={t('codeWrapLines')}
            onClick={() => setWrap((value) => !value)}
          >
            <WrapTextIcon />
          </Button>
          <CodeBlockCopyButton value={displayCode} />
        </CodeBlockActions>
      </CodeBlockHeader>
      {/* AI 编辑指令栏 / diff 预览条 */}
      {aiOpen ? (
        <div className={styles.aiBar}>
          {aiResult === null ? (
            <>
              <input
                className={styles.aiInput}
                value={aiPrompt}
                disabled={aiBusy}
                placeholder={t('codeAiEditPlaceholder')}
                autoFocus
                onChange={(event) => setAiPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    void runAiEdit()
                  }
                }}
              />
              <button type="button" className={clsx(styles.aiButton, styles.aiButtonPrimary)} disabled={aiBusy || !aiPrompt.trim()} onClick={() => void runAiEdit()}>
                {aiBusy ? t('codeAiBusy') : t('codeAiApply')}
              </button>
              <button
                type="button"
                className={styles.aiButton}
                aria-label={t('close')}
                onClick={() => {
                  setAiOpen(false)
                  setAiPrompt('')
                }}
              >
                <IconCloseOutline16 />
              </button>
            </>
          ) : (
            <>
              <span className={styles.aiDiffHint}>
                {t('codeAiDiffHint', {
                  added: String(aiDiff.filter((line) => line.kind === 'add').length),
                  removed: String(aiDiff.filter((line) => line.kind === 'del').length),
                })}
              </span>
              <span className={styles.aiDiffSpacer} />
              <button type="button" className={clsx(styles.aiButton, styles.aiButtonPrimary)} onClick={applyAiResult}>
                <IconCheckOutline16 />
                {t('codeAiDiffApply')}
              </button>
              <button
                type="button"
                className={styles.aiButton}
                onClick={() => {
                  setAiResult(null)
                }}
              >
                {t('codeAiDiffDiscard')}
              </button>
            </>
          )}
        </div>
      ) : null}
      {aiOpen && aiResult !== null ? (
        <pre className="md-diff-pre">
          {aiDiff.map((line, index) => (
            <div key={index} className={`md-diff-line md-diff-${line.kind === 'same' ? 'ctx' : line.kind === 'add' ? 'add' : 'del'}`}>
              <span className="md-diff-gutter" aria-hidden>
                {line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ''}
              </span>
              <span className="md-diff-text">{line.text || ' '}</span>
            </div>
          ))}
        </pre>
      ) : mermaidActive && showDiagram ? (
        <MermaidDiagram code={displayCode} loading={loading} />
      ) : isDiff ? (
        <DiffView code={displayCode} />
      ) : (
        <CodeBlockContent wrap={wrap}>
          <span
            dangerouslySetInnerHTML={{
              __html: Prism.highlight(
                displayCode,
                Prism.languages[lang !== null && loaded ? lang : 'plaintext'],
                lang !== null && loaded ? lang : 'plaintext'
              ),
            }}
          />
        </CodeBlockContent>
      )}
    </CodeBlockShell>
  )
})

/** AI 编辑入口可用性（纯函数，避免 JSX 内长表达式） */
const onAiEditAvailable = (
  aiAvailable: boolean,
  isMermaid: boolean,
  isDiff: boolean,
  loading: boolean,
  aiOpen: boolean
): boolean => aiAvailable && !isMermaid && !isDiff && !loading && !aiOpen
