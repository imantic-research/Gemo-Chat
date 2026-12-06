import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import {
  IconCloseOutline16,
  IconCodeOutline16,
  IconCopyOutline16,
  IconDownloadOutline16,
  IconEyeOutline16,
  IconRefreshOutline16,
  IconRightUpOutline14,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { PanelResizeHandle } from '../base/PanelResizeHandle.js'
import { usePanelResize } from '../base/panelResize.js'
import { useIsMobile } from '../../app/viewport.js'
import { showToast } from '../base/toastState.js'
import { copyText } from '../../utils/clipboard.js'
// v1.1.0：行级 LCS diff 收敛到 utils/format.ts 的单一权威实现（与 CodeBlock 同源）
import { diffLines, type DiffLine } from '../../utils/format.js'
// v1.46.0（统一画布）：markdown 进预览（应用内渲染器，同一画布同一路径）
import { Markdown } from '../markdown/Markdown.js'
// v1.46.0（统一画布）：幻灯片运行时 —— slide 类 HTML 自动获得导航/全屏/导出 PDF
import { injectDeckRuntime } from '../../services/preview/deckRuntime.js'
// v1.46.0：打印/导出 PDF（lucide 图标 —— 用户铁律：不自绘图标）
import { Printer } from 'lucide-react'
import { PreviewSkeleton } from './PreviewSkeleton.js'
import {
  closeArtifacts,
  currentArtifactCode,
  discardArtifactDraft,
  dismissLiveArtifact,
  editArtifactCode,
  LIVE_PREVIEW_SETTLE_MS,
  requestArtifactEdit,
  saveArtifactVersion,
  useArtifactsPanel,
} from './artifactsPanelState.js'
import styles from './ArtifactsPanel.module.css'

/**
 * Canvas 2.0（v9.5.1 极简版）：
 * - 三标签：Preview（沙盒渲染）/ Edit（直接编辑 + AI 修订）/ Code（行号只读 + Diff）；
 * - Diff：当前版本与上一版本的行级对比（新增绿 / 删除红）；
 * - AI 修订：指令栏 → 流式回写 → 自动成版本；操作区保留刷新 / 新窗口 / 下载 / 复制。
 * 头部保持极简（用户要求）：无文件名 / 无版本链 / 无视口切换。
 * 响应式：窄屏头部自动换行，绝不重叠。
 * v1.40.0 预览实时根修：流式写入期间预览不再被骨架屏挡住 —— iframe 常驻挂载，
 * 增长内容按 LIVE_PREVIEW_SETTLE_MS 防抖节奏进入文档（实时可见，又不逐字符
 * 重载文档）；settle（增量停止）后立即提交最终文档。旧实现（v1.6.0）流式期间
 * 只渲染骨架、且 settle 依赖 CodeBlock 生命周期 —— 组件中途卸载时面板永久卡在
 * 骨架屏（用户报告「预览不显示 / 有时完全不显示」的根源）。
 */

type Tab = 'preview' | 'edit' | 'code'

// v1.49.0（P1 — «الابيض» 白屏根修）：文档是否已有「可渲染的正文」。流式期间旧
// 实现在 <head>/<style> 还在增长时就把近空文档提交进 iframe —— onLoad 一触发
// 骨架就退场，用户盯着纯白矩形看完整段流。现在骨架持有到 body 出现实质内容。
const docHasRenderableBody = (doc: string): boolean => {
  if (!doc) {
    return false
  }
  const bodyMatch = /<body[^>]*>/i.exec(doc)
  const tail = bodyMatch
    ? doc.slice((bodyMatch.index ?? 0) + bodyMatch[0].length)
    : (doc.split(/<\/head>/i)[1] ?? doc)
  const visible = tail
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  return visible.trim().length > 0
}

// v1.1.0：本文件内的 diffLines / DiffLine 副本已删除 —— 单一实现在 utils/format.ts

export const ArtifactsPanel = () => {
  const t = useTranslate()
  const artifact = useArtifactsPanel((state) => state.artifact)
  const aiBusy = useArtifactsPanel((state) => state.aiBusy)
  // v1.40.0 预览实时根修：流式写入期间面板渲染固定节奏的增长文档（liveDoc）——
  // 边写边看；增量停止（settleLiveArtifact 增量防抖到期）后提交最终文档。
  const liveStreaming = useArtifactsPanel((state) => state.liveStreaming)
  const [reloadKey, setReloadKey] = useState(0)
  const [tab, setTab] = useState<Tab>('preview')
  const [frameLoading, setFrameLoading] = useState(true)
  const [showDiff, setShowDiff] = useState(false)
  // v9.6.1 Resizable Panels：钩子必须在早退之前（面板关闭时也保持同一钩子序）
  const isMobile = useIsMobile()
  const { width, dragging, onHandlePointerDown, resetWidth, nudgeWidth } = usePanelResize(
    'gemocode:panel-width-artifacts',
    440
  )
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiApplied, setAiApplied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  // v1.40.0：流式期间实际进入 iframe 的文档 —— 固定节奏的增长快照；
  // 非流式时与 srcDoc 逐字镜像（收尾 / 手动 artifact / AI 修订回写零延迟）。
  const [liveDoc, setLiveDoc] = useState('')
  const srcDocRef = useRef('')

  const code = useMemo(() => (artifact ? currentArtifactCode(artifact) : ''), [artifact])
  // v1.54.0（用户规格 · 参考图「白色预览面」）：文件名单一来源 = artifact.entry
  const fileName = artifact?.entry.split('/').pop() || t('artifactPanelTitle')
  const dirty = artifact?.draft !== null && artifact !== null

  // 切换 artifact / 版本 / 刷新时重新进入加载态。v1.40.0：draft 不再进依赖 ——
  // 流式增量只走 liveDoc 节奏通道，绝不把已可见的预览打回骨架屏。
  useEffect(() => {
    if (tab === 'preview') {
      setFrameLoading(true)
    }
  }, [artifact?.entry, artifact?.activeVersion, artifact?.versions.length, reloadKey, tab])

  // SVG 片段与缺 <html> 的片段包进完整文档；href 解析相对基点用 about:srcdoc
  // v1.46.0：HTML 幻灯片（.slide ≥2）注入 Gemo Deck Runtime（导航/全屏/打印 PDF）
  //   —— 同一画布同一路径，无 slide 迹象的 HTML 一字节不动。
  const srcDoc = useMemo(() => {
    if (!artifact) {
      return ''
    }
    if (artifact.kind === 'svg') {
      return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;display:grid;place-items:center;background:transparent}svg{max-width:100%;max-height:100vh}</style></head><body>${code}</body></html>`
    }
    if (artifact.kind === 'markdown') {
      return ''
    }
    // v1.47.0：code kind（带文件名的非预渲染文本文件）不走 iframe —— Preview 标签
    // 直接渲染高亮代码视图（见下方 content 分支），srcDoc 保持空即可。
    if (artifact.kind === 'code') {
      return ''
    }
    const full = /<html[\s>]/i.test(code)
      ? code
      : `<!doctype html><html><head><meta charset="utf-8"></head><body>${code}</body></html>`
    return injectDeckRuntime(full)
  }, [artifact, code])

  // v1.40.0：切换 artifact 时先清掉上一份文档 —— 新入口的 iframe 绝不闪旧内容。
  // 必须声明在下方流式节奏 effect 之前（effect 按声明序执行）。
  useEffect(() => {
    setLiveDoc('')
  }, [artifact?.entry])

  // 最新文档镜像：流式节奏提交时读取（interval 不依赖 srcDoc —— 不会逐 delta 重建）
  useEffect(() => {
    srcDocRef.current = srcDoc
  })

  // v1.40.0 预览实时根修：流式写入期间 iframe 按固定节奏（LIVE_PREVIEW_SETTLE_MS）
  // 提交增长文档 —— 内容实时可见，又不逐字符重载文档；进入流式时先对齐当前内容
  // （静默间隙恢复时不回退）。收尾（settleLiveArtifact 增量防抖到期 → liveStreaming
  // = false）后 displayDoc 直接镜像最终 srcDoc，完成渲染零等待。
  useEffect(() => {
    if (!liveStreaming) {
      return
    }
    setLiveDoc(srcDocRef.current)
    const interval = setInterval(() => setLiveDoc(srcDocRef.current), LIVE_PREVIEW_SETTLE_MS)
    return () => clearInterval(interval)
  }, [liveStreaming, artifact?.entry])

  // v1.49.0（P1）：骨架三阶段（与 WebProjectPanel 同语言）—— 骨架持有到
  // 「文档出现可渲染正文」为止（不再是第一个空壳 onLoad 就退场）；就绪后
  // 240ms 淡出收场，页面已在骨架下方完成渲染 —— 零白屏、零跳变。
  const displayDoc = liveStreaming ? liveDoc : srcDoc
  const previewBooting = frameLoading || (liveStreaming && !docHasRenderableBody(displayDoc))
  const [skeletonStage, setSkeletonStage] = useState<'show' | 'exit' | 'hidden'>('show')
  const previewReady = !previewBooting && docHasRenderableBody(displayDoc)
  useEffect(() => {
    if (!previewReady) {
      setSkeletonStage('show')
      return
    }
    setSkeletonStage('exit')
    const timer = setTimeout(() => setSkeletonStage('hidden'), 260)
    return () => clearTimeout(timer)
  }, [previewReady])

  const codeLines = useMemo(() => code.split('\n'), [code])

  // v1.40.0：iframe 实际加载的文档 = displayDoc（上方 P1 块定义：流式用固定节奏的
  // 增长快照 liveDoc，非流式直接用最终 srcDoc —— 手动编辑 / AI 修订回写 / 版本同步
  // 全部零延迟）。

  const diff = useMemo<DiffLine[]>(() => {
    if (!artifact || !showDiff) {
      return []
    }
    const previous =
      artifact.activeVersion > 0 ? artifact.versions[artifact.activeVersion - 1]?.code ?? '' : ''
    return diffLines(previous, code)
  }, [artifact, code, showDiff])

  const openInNewTab = () => {
    if (!artifact) {
      return
    }
    const blob = new Blob([srcDoc], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const download = () => {
    if (!artifact) {
      return
    }
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download =
      artifact.kind === 'svg'
        ? 'artifact.svg'
        : artifact.kind === 'html'
          ? 'artifact.html'
          : artifact.kind === 'markdown'
            ? 'artifact.md'
            : `artifact.${artifact.language || 'txt'}`
    link.click()
    URL.revokeObjectURL(url)
  }

  /** v1.46.0：打印 / 导出 PDF —— 对 HTML（含幻灯片）调用沙盒帧自身的打印；
   *  幻灯片运行时的 @media print 保证一页一张、1280×720。 */
  const printFrame = () => {
    try {
      frameRef.current?.contentWindow?.focus()
      frameRef.current?.contentWindow?.print()
    } catch {
      showToast({ key: 'copyFailed', type: 'error' })
    }
  }

  if (!artifact) {
    return null
  }

  const applyAi = async () => {
    if (!aiPrompt.trim() || aiBusy) {
      return
    }
    setAiApplied('idle')
    const ok = await requestArtifactEdit(aiPrompt)
    setAiApplied(ok ? 'ok' : 'fail')
    if (ok) {
      setAiPrompt('')
    }
  }

  return (
    <aside
      className={clsx(styles.panel, dragging && styles.panelResizing)}
      style={isMobile ? undefined : { width, maxWidth: 'none' }}
    >
      {!isMobile ? (
        <PanelResizeHandle
          dragging={dragging}
          onPointerDown={onHandlePointerDown}
          onReset={resetWidth}
          onNudge={nudgeWidth}
        />
      ) : null}
      <div className={styles.header}>
        {/* v1.54.0（用户规格 · 参考图）：文件名回到头部（左），作为预览面的标题；
            右侧动作不变。旧极简头没有名字，同一面板里分不清在看哪个文件。 */}
        <div className={styles.fileLine} title={artifact.entry}>
          <span className={styles.fileName}>{fileName}</span>
        </div>
        <div className={styles.titleRow}>
          <div className={styles.tabs} role="tablist" aria-label={t('artifactPanelTitle')}>
            <button type="button" role="tab" aria-selected={tab === 'preview'} className={styles.tab} onClick={() => setTab('preview')}>
              <span className={styles.tabIcon}><IconEyeOutline16 /></span>
              {t('artifactTabPreview')}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'edit'} className={styles.tab} onClick={() => setTab('edit')}>
              <span className={styles.tabIcon}><IconCodeOutline16 /></span>
              {t('artifactTabEdit')}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'code'} className={styles.tab} onClick={() => setTab('code')}>
              <span className={styles.tabIcon}><IconCodeOutline16 /></span>
              {t('artifactTabCode')}
            </button>
          </div>
          <div className={styles.actions}>
            {/* v1.54.0：代码开关（参考图右侧 <> 图标）—— 预览 ⇄ 代码一键切换 */}
            <IconButton
              icon={<IconCodeOutline16 />}
              tooltip={tab === 'code' ? t('artifactTabPreview') : t('artifactTabCode')}
              tooltipPlacement="bottom"
              aria-label={tab === 'code' ? t('artifactTabPreview') : t('artifactTabCode')}
              aria-pressed={tab === 'code'}
              onClick={() => setTab(tab === 'code' ? 'preview' : 'code')}
            />
            {artifact.kind === 'html' ? (
              <IconButton icon={<Printer size={15} strokeWidth={1.8} />} tooltip={t('artifactPrintPdf')} tooltipPlacement="bottom" aria-label={t('artifactPrintPdf')} onClick={printFrame} />
            ) : null}
            <IconButton icon={<IconRightUpOutline14 />} tooltip={t('artifactOpenNew')} tooltipPlacement="bottom" aria-label={t('artifactOpenNew')} onClick={openInNewTab} />
            <IconButton icon={<IconRefreshOutline16 />} tooltip={t('artifactRefresh')} tooltipPlacement="bottom" aria-label={t('artifactRefresh')} onClick={() => setReloadKey((key) => key + 1)} />
            <IconButton icon={<IconDownloadOutline16 />} tooltip={t('artifactDownload')} tooltipPlacement="bottom" aria-label={t('artifactDownload')} onClick={download} />
            <IconButton
              icon={<IconCopyOutline16 />}
              tooltip={t('copy')}
              tooltipPlacement="bottom"
              aria-label={t('copy')}
              onClick={async () => {
                if (await copyText(code)) {
                  showToast({ key: 'copied' })
                } else {
                  showToast({ key: 'copyFailed' })
                }
              }}
            />
            <IconButton
              icon={<IconCloseOutline16 />}
              aria-label={t('close')}
              tooltipPlacement="bottom"
              onClick={() => {
                dismissLiveArtifact(artifact.entry)
                closeArtifacts()
              }}
            />
          </div>
        </div>
        {/* 编辑未保存提示（保存 / 丢弃）—— 仅在改动时出现，平时完全隐藏 */}
        {tab === 'edit' && dirty ? (
          <div className={styles.draftBar}>
            <span className={styles.draftHint}>{t('artifactDraftHint')}</span>
            <button type="button" className={styles.draftSave} onClick={saveArtifactVersion}>
              {t('artifactVersionSave')}
            </button>
            <button type="button" className={styles.draftDiscard} onClick={discardArtifactDraft}>
              {t('artifactVersionDiscard')}
            </button>
          </div>
        ) : null}
        {tab === 'code' ? (
          <button
            type="button"
            className={clsx(styles.diffToggle, showDiff && styles.diffToggleActive)}
            aria-pressed={showDiff}
            onClick={() => setShowDiff((value) => !value)}
          >
            {t('artifactDiff')}
          </button>
        ) : null}
      </div>
      <div className={styles.content}>
        {tab === 'preview' && artifact.kind === 'markdown' ? (
          /* v1.46.0（统一画布）：markdown 预览 —— 应用内渲染器直出成品文档，
           * 沙盒 iframe（无网络/无主题上下文）的替代路径；同一画布同一路径。 */
          <div className={styles.canvasArea}>
            <div className={styles.markdownView}>
              <Markdown content={code} loading={false} cacheKey={`canvas-${artifact.entry}-${artifact.activeVersion}`} disableLink={false} />
            </div>
          </div>
        ) : tab === 'preview' && artifact.kind === 'code' ? (
          /* v1.47.0（统一画布）：code 文件预览 —— 高亮代码视图（行号），
           * 同一画布同一路径；Edit / Code / 下载 / AI 修订与其它 kind 完全一致。 */
          <div className={styles.canvasArea}>
            <div className={styles.codeView}>
              <div className={styles.codeStats}>
                {t('artifactCodeLines', { count: String(codeLines.length) })}
              </div>
              <pre className={styles.codePre}>
                <code>
                  {codeLines.map((line, index) => (
                    <span key={index} className={styles.codeLine}>
                      <span className={styles.lineNumber}>{index + 1}</span>
                      <span className={styles.lineContent}>{line || ' '}</span>
                    </span>
                  ))}
                </code>
              </pre>
            </div>
          </div>
        ) : tab === 'preview' ? (
          <div className={styles.canvasArea}>
            <div className={clsx(styles.canvas, !frameLoading && styles.canvasReady)}>
              {/* v1.40.0 预览实时根修：iframe 常驻挂载，流式写入期间渲染固定节奏的
                  增长文档（liveDoc）—— 用户看着页面边写边长；settle 后立即提交
                  最终文档。
                  v1.49.0（P1）：骨架持有到「文档出现可渲染正文」（docHasRenderableBody）
                  —— 旧实现第一个空壳 onLoad 就退场 → 白屏看完整段流；就绪后骨架
                  240ms 淡出收场（exit 动画与 WebProjectPanel 同语言）。
                  v9.7.5：页面级骨架（浏览器栏 / 主视觉 / 文本行 / 卡片 + shimmer 扫光） */}
              {skeletonStage !== 'hidden' ? <PreviewSkeleton exiting={skeletonStage === 'exit'} /> : null}
              <iframe
                ref={frameRef}
                key={`${artifact.entry}-${artifact.activeVersion}-${artifact.versions.length}-${reloadKey}`}
                className={clsx(styles.frame, frameLoading && styles.frameHidden)}
                title={t('artifactTabPreview')}
                sandbox="allow-scripts allow-modals"
                srcDoc={displayDoc}
                onLoad={() => setFrameLoading(false)}
              />
            </div>
          </div>
        ) : tab === 'edit' ? (
          <div className={styles.editArea}>
            <textarea
              className={styles.editTextarea}
              value={code}
              spellCheck={false}
              onChange={(event) => editArtifactCode(event.target.value)}
              placeholder={t('artifactEditPlaceholder')}
            />
            {/* AI 修订栏：指令 → 流式回写为新版本 */}
            <div className={styles.aiBar}>
              <input
                className={styles.aiInput}
                value={aiPrompt}
                disabled={aiBusy}
                placeholder={t('artifactAiPromptPlaceholder')}
                onChange={(event) => setAiPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    void applyAi()
                  }
                }}
              />
              <button type="button" className={clsx(styles.aiApply, aiBusy && styles.aiBusy)} disabled={aiBusy || !aiPrompt.trim()} onClick={() => void applyAi()}>
                {aiBusy ? t('artifactAiBusy') : t('artifactAiApply')}
              </button>
            </div>
            {aiApplied === 'fail' ? <div className={styles.aiNoteError}>{t('artifactAiFailed')}</div> : null}
          </div>
        ) : showDiff ? (
          <div className={styles.codeView}>
            <pre className={styles.codePre}>
              <code>
                {diff.map((line, index) => (
                  <span key={index} className={clsx(styles.codeLine, line.kind === 'add' && styles.diffAdd, line.kind === 'del' && styles.diffDel)}>
                    <span className={styles.lineNumber}>{line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : index + 1}</span>
                    <span className={styles.lineContent}>{line.text || ' '}</span>
                  </span>
                ))}
              </code>
            </pre>
          </div>
        ) : (
          <div className={styles.codeView}>
            <div className={styles.codeStats}>
              {t('artifactCodeLines', { count: String(codeLines.length) })}
            </div>
            <pre className={styles.codePre}>
              <code>
                {codeLines.map((line, index) => (
                  <span key={index} className={styles.codeLine}>
                    <span className={styles.lineNumber}>{index + 1}</span>
                    <span className={styles.lineContent}>{line || ' '}</span>
                  </span>
                ))}
              </code>
            </pre>
          </div>
        )}
      </div>
      {/* v9.7.5：移除底部技术信息条（Rendered in a sandbox… / 语言 · 大小）——
          那是开发者信息，不属于最终用户体验；删除后预览区自动占满全部剩余空间。 */}
    </aside>
  )
}
