import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import {
  IconCloseOutline16,
  IconCodeOutline16,
  IconEyeOutline16,
  IconRefreshOutline16,
  IconRightUpOutline14,
  IconTerminalOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { PanelResizeHandle } from '../base/PanelResizeHandle.js'
import { usePanelResize } from '../base/panelResize.js'
import { useIsMobile } from '../../app/viewport.js'
import { formatBytes } from '../../services/chat/fileDelivery.js'
import { assembleProjectDocument, releaseProjectBlobs } from '../../services/preview/webPreview.js'
import { PreviewSkeleton } from './PreviewSkeleton.js'
import {
  appendConsoleLine,
  clearConsole,
  closeWebProject,
  reloadWebProject,
  setActiveProjectFile,
  setProjectDevice,
  setProjectFile,
  toggleConsole,
  useWebProject,
} from '../../services/preview/webProjectState.js'
import styles from './WebProjectPanel.module.css'

/**
 * Live Project Panel（v9.7.2）：
 * 多文件 Web 项目的实时预览画布 —— 文件树 + 沙盒 iframe（CSS/JS 内联组装）+
 * 设备视口（桌面 / 平板 / 手机）+ 真实 console 桥（log/warn/error 实时进入底栏）+
 * 面板内编辑（防抖提交，预览即时重载）。与 preview_run 工具共享同一组装引擎。
 */

const DeviceGlyph = ({ device }: { device: 'desktop' | 'tablet' | 'mobile' }) => {
  if (device === 'desktop') {
    return (
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
        <rect x="1.5" y="2.5" width="13" height="8.5" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M5.5 13.5h5M8 11v2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      </svg>
    )
  }
  if (device === 'tablet') {
    return (
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
        <rect x="3" y="1.8" width="10" height="12.4" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M7.2 12.2h1.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      <rect x="4.2" y="1.6" width="7.6" height="12.8" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M7.2 12.4h1.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    </svg>
  )
}

const timeLabel = (at: number): string => {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(
    date.getSeconds()
  ).padStart(2, '0')}`
}

export const WebProjectPanel = () => {
  const t = useTranslate()
  const project = useWebProject((state) => state.project)
  const reloadKey = useWebProject((state) => state.reloadKey)
  const consoleLines = useWebProject((state) => state.consoleLines)
  const consoleOpen = useWebProject((state) => state.consoleOpen)
  // v1.46.0（用户命令 «لما يكون يكتب كود ... بعد ما يكمل تختفي بيي انميشين احترافي
  // سكيلتون و يصهر تصميم او صفحه»）：智能体写入中 → 骨架屏常驻，不渲染半截文档；
  // 写入收敛（静默窗 / 回合结束）→ 提交最终文档 + 揭幕动画（fade + scale + blur）。
  const building = useWebProject((state) => state.building)
  const [view, setView] = useState<'preview' | 'edit'>('preview')
  const [frameLoading, setFrameLoading] = useState(true)
  const [editorDraft, setEditorDraft] = useState<string | null>(null)
  const linesRef = useRef<HTMLDivElement | null>(null)
  // 钩子序稳定：面板关闭时也保持同一顺序
  const isMobile = useIsMobile()
  const { width, dragging, onHandlePointerDown, resetWidth, nudgeWidth } = usePanelResize(
    'gemocode:panel-width-webproject',
    520
  )

  const activeFile = project?.files.find((file) => file.name === project.activeFile) ?? project?.files[0]
  // v1.46.0：构建序号 —— 每次收敛提交新文档 +1（iframe key 组成部分）
  const [buildSeq, setBuildSeq] = useState(0)
  const runId = `panel-${reloadKey}-b${buildSeq}`
  // v1.23.0（根修）：真实服务器模式 —— iframe 用真实 URL（相对路径 / ES modules /
  // 图片 / 字体 / 多页导航全原生解析）；serverBase 为空时回落 srcdoc 组装。
  const serverBase = project?.serverBase ?? null
  const serverSrc =
    serverBase && project
      ? `${serverBase}${serverBase.includes('?') ? '&' : '?'}gemoRun=${encodeURIComponent(runId)}`
      : ''

  // v1.46.0（黑白裸页根修）：文档只按「收敛快照」装配 —— building 期间文件持续
  // 变化但绝不进 iframe（半截 HTML 正是黑白裸页的来源）；收敛时取当前文件
  // 全量装配 + buildSeq+1 → iframe 重载 → 揭幕动画。非 building 期间的文件
  // 变化（面板内编辑 / 手动刷新）照旧即时装配。
  const files = project?.files
  const [settledDoc, setSettledDoc] = useState('')
  // v1.49.0（P6 — 卡死骨架根修）：装配产物为空（项目还没有可预览的 HTML）时
  // 如实呈现空态提示 —— 旧实现 settledDoc 恒为空 → iframe 永不渲染 → 骨架屏
  // 永久停留（用户报告 «preview شوف كيف مخرب» 的一条实根）。
  const [assembleEmpty, setAssembleEmpty] = useState(false)
  // v1.49.0（P7 — blob 泄漏根修）：每次成功装配释放上一份 runId 的 blob URL
  // （registerProjectBlobs 单调增长 → 长会话内存泄漏）。
  const previousRunRef = useRef('')
  useEffect(() => {
    if (!files || files.length === 0) {
      setSettledDoc('')
      setAssembleEmpty(false)
      return
    }
    if (building) {
      return
    }
    const doc = assembleProjectDocument(files, undefined, runId)?.doc ?? ''
    if (doc && doc !== settledDoc) {
      if (previousRunRef.current && previousRunRef.current !== runId) {
        releaseProjectBlobs(previousRunRef.current)
      }
      previousRunRef.current = runId
      setAssembleEmpty(false)
      setSettledDoc(doc)
      setBuildSeq((seq) => seq + 1)
      setFrameLoading(true)
    } else if (!doc) {
      setAssembleEmpty(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runId 只随 reloadKey/buildSeq 变化；settledDoc 只在此处写入
  }, [files, building, reloadKey])

  // console 桥：面板 iframe 的 postMessage → 底栏（runId 随重载更换，监听跟随）
  // v1.23.0：服务器模式的 runId 由 Service Worker 注入进 HTML —— 同一协议。
  useEffect(() => {
    if (!project || !settledDoc) {
      return
    }
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { source?: string; type?: string; runId?: string; level?: string; text?: string } | null
      if (!data || data.source !== 'gemo-preview' || data.runId !== runId) {
        return
      }
      if (data.type === 'log' && typeof data.text === 'string') {
        const level = data.level === 'error' || data.level === 'warn' || data.level === 'info' ? data.level : 'log'
        appendConsoleLine({ level, text: data.text, at: Date.now() })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [project, settledDoc, runId])

  // 预览重载进入加载态
  useEffect(() => {
    if (view === 'preview') {
      setFrameLoading(true)
    }
  }, [settledDoc, view])

  // v1.46.0：骨架三阶段 —— show（等待）→ exit（240ms 淡出收场）→ hidden（卸载）。
  // 就绪的一瞬 iframe 已在骨架下方开始揭幕动画，骨架淡出交出视觉焦点 ——
  // 用户命令的 «يختفي بيي انميشين احترافي سكيلتون و يصهر تصميم او صفحه»。
  const previewReady = !building && !frameLoading && Boolean(settledDoc)
  const [skeletonStage, setSkeletonStage] = useState<'show' | 'exit' | 'hidden'>('show')
  useEffect(() => {
    if (!previewReady) {
      setSkeletonStage('show')
      return
    }
    setSkeletonStage('exit')
    const timer = setTimeout(() => setSkeletonStage('hidden'), 260)
    return () => clearTimeout(timer)
  }, [previewReady])

  // 编辑草稿：700ms 防抖提交到项目 → 触发预览重载
  useEffect(() => {
    if (editorDraft === null || !activeFile) {
      return
    }
    const timer = setTimeout(() => {
      if (editorDraft !== activeFile.content) {
        setProjectFile(activeFile.name, editorDraft)
        reloadWebProject()
      }
    }, 700)
    return () => clearTimeout(timer)
  }, [editorDraft, activeFile])

  // 切换文件 / 项目时重置草稿
  useEffect(() => {
    setEditorDraft(null)
  }, [project?.entry, activeFile?.name])

  // console 打开时滚到底
  useEffect(() => {
    if (consoleOpen && linesRef.current) {
      linesRef.current.scrollTop = linesRef.current.scrollHeight
    }
  }, [consoleLines.length, consoleOpen])

  if (!project || !activeFile) {
    return null
  }

  const errorCount = consoleLines.filter((line) => line.level === 'error').length
  const warnCount = consoleLines.filter((line) => line.level === 'warn').length

  const openInNewTab = () => {
    // v1.23.0（根修）：服务器模式 → 真实项目 URL（可刷新、相对路径全对、
    // 就是项目本身的地址）；回落路径保留 blob 组装文档。
    if (serverSrc) {
      window.open(serverSrc, '_blank', 'noopener,noreferrer')
      return
    }
    const blob = new Blob([settledDoc], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const deviceClass =
    project.device === 'tablet' ? styles.frameTablet : project.device === 'mobile' ? styles.frameMobile : ''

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
        <div className={styles.title} title={project.title}>
          <span className={styles.titleText}>{project.title}</span>
          <span className={styles.titleCount}>
            {t('webProjectFileCount', { count: String(project.files.length) })}
          </span>
        </div>
        <div className={styles.deviceGroup} role="group" aria-label={t('webProjectViewport')}>
          {(['desktop', 'tablet', 'mobile'] as const).map((device) => (
            <button
              key={device}
              type="button"
              className={clsx(styles.deviceButton, project.device === device && styles.deviceButtonActive)}
              aria-pressed={project.device === device}
              aria-label={t(
                device === 'desktop'
                  ? 'webProjectDeviceDesktop'
                  : device === 'tablet'
                    ? 'webProjectDeviceTablet'
                    : 'webProjectDeviceMobile'
              )}
              title={t(
                device === 'desktop'
                  ? 'webProjectDeviceDesktop'
                  : device === 'tablet'
                    ? 'webProjectDeviceTablet'
                    : 'webProjectDeviceMobile'
              )}
              onClick={() => setProjectDevice(device)}
            >
              <DeviceGlyph device={device} />
            </button>
          ))}
        </div>
        <div className={styles.viewGroup} role="tablist" aria-label={t('webProjectPanelTitle')}>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'preview'}
            className={clsx(styles.viewButton, view === 'preview' && styles.viewButtonActive)}
            onClick={() => setView('preview')}
          >
            <IconEyeOutline16 />
            {t('artifactTabPreview')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'edit'}
            className={clsx(styles.viewButton, view === 'edit' && styles.viewButtonActive)}
            onClick={() => setView('edit')}
          >
            <IconCodeOutline16 />
            {t('artifactTabEdit')}
          </button>
        </div>
        <div className={styles.actions}>
          <IconButton
            icon={<IconRefreshOutline16 />}
            tooltip={t('artifactRefresh')}
            tooltipPlacement="bottom"
            aria-label={t('artifactRefresh')}
            onClick={reloadWebProject}
          />
          <IconButton
            icon={<IconRightUpOutline14 />}
            tooltip={t('artifactOpenNew')}
            tooltipPlacement="bottom"
            aria-label={t('artifactOpenNew')}
            onClick={openInNewTab}
          />
          <IconButton
            icon={<IconCloseOutline16 />}
            aria-label={t('close')}
            tooltipPlacement="bottom"
            onClick={closeWebProject}
          />
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.fileTree} role="list" aria-label={t('webProjectFiles')}>
          {project.files.map((file) => (
            <button
              key={file.name}
              type="button"
              role="listitem"
              className={clsx(styles.fileItem, file.name === activeFile.name && styles.fileItemActive)}
              title={`${file.name} · ${formatBytes(new TextEncoder().encode(file.content).length)}`}
              onClick={() => setActiveProjectFile(file.name)}
            >
              <span className={styles.fileDot} aria-hidden />
              <span className={styles.fileName}>{file.name}</span>
            </button>
          ))}
        </div>
        <div className={styles.mainArea}>
          {view === 'preview' ? (
            <div className={styles.previewArea}>
              {/* v1.46.0：写入中（building）或帧加载中 → 页面级骨架（浏览器栏 /
                  主视觉 / 文本行 / 卡片 + shimmer + Pegtop Loader）。就绪后骨架
                  240ms 淡出收场，iframe 以 fade+scale+blur 揭幕 —— 用户命令的
                  «سكيلتون احترافي … يختفي بي انميشين … تظهر تصميم او صفحه»。 */}
              {skeletonStage !== 'hidden' ? (
                <PreviewSkeleton exiting={skeletonStage === 'exit'} />
              ) : null}
              {/* v1.23.0（架构决定 · 实测校准）：面板 iframe 是沙盒 opaque origin ——
                  Chromium 不把沙盒帧请求派发给 Service Worker（实测 "Cannot GET /
                  __gemo-preview/..." 落到静态服务器 404）。所以面板一律用
                  projectRuntime 组装引擎的 srcdoc（全路径解析 + blob 资产 + 模块
                  打包 —— 实测多文件项目在隔离帧内完整渲染）；真实 URL 服务器
                  （serverBase）留给「新标签页打开」按钮 —— 顶级浏览上下文不受
                  沙盒限制，SW 完整服务（刷新/历史/多页导航/HMR）。 */}
              {/* v1.49.0（P3 — 白闪/卸载循环根修）：iframe 在 building 期间不再卸载 ——
                  旧实现每个文件写入都把 iframe 摘掉（骨架 → 白页 → 揭幕 循环震荡，
                  每个周期丢弃上一版好页面）。现在构建期间保留上一版好页面在骨架
                  下方，收敛时才换新文档 —— 视觉连续、零白闪。 */}
              {settledDoc ? (
                <iframe
                  key={runId}
                  className={clsx(
                    styles.frame,
                    deviceClass,
                    // v1.49.0（P8）：揭幕动画只在首次就绪播放 —— 每次重载都重放
                    // 480ms blur 揭幕是「渲染质量差」观感的来源；blur 7px → 2.5px
                    buildSeq <= 1 && styles.frameReveal,
                    frameLoading && styles.frameHidden
                  )}
                  title={project.title}
                  sandbox="allow-scripts allow-modals"
                  srcDoc={settledDoc}
                  onLoad={() => setFrameLoading(false)}
                />
              ) : skeletonStage === 'hidden' && assembleEmpty ? (
                <div className={styles.assembleEmpty}>{t('webProjectAssembleEmpty')}</div>
              ) : null}
            </div>
          ) : (
            <div className={styles.editArea}>
              <textarea
                className={styles.editTextarea}
                value={editorDraft ?? activeFile.content}
                spellCheck={false}
                onChange={(event) => setEditorDraft(event.target.value)}
                placeholder={t('artifactEditPlaceholder')}
              />
              <div className={styles.editHint}>{t('webProjectEditHint')}</div>
            </div>
          )}
        </div>
      </div>
      <div
        className={styles.consoleBar}
        role="button"
        tabIndex={0}
        aria-expanded={consoleOpen}
        onClick={toggleConsole}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            toggleConsole()
          }
        }}
      >
        <span className={clsx(styles.consoleToggle, consoleOpen && styles.consoleChevronOpen)} aria-hidden>
          <svg viewBox="0 0 14 14" width="12" height="12">
            <path d="M5 3.5L9.5 7 5 10.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <IconTerminalOutline16 />
        <span className={styles.consoleLabel}>{t('webProjectConsole')}</span>
        <span className={styles.consoleCount}>
          {errorCount > 0 ? (
            <span className={clsx(styles.consoleBadge, styles.consoleBadgeError)}>{errorCount}</span>
          ) : null}
          {warnCount > 0 ? (
            <span className={clsx(styles.consoleBadge, styles.consoleBadgeWarn)}>{warnCount}</span>
          ) : null}
          {errorCount === 0 && warnCount === 0 ? (
            <span className={clsx(styles.consoleBadge, styles.consoleBadgeIdle)}>
              {consoleLines.length > 0 ? consoleLines.length : '—'}
            </span>
          ) : null}
        </span>
        <span className={styles.consoleSpacer} />
        <button
          type="button"
          className={styles.consoleClear}
          aria-label={t('webProjectConsoleClear')}
          title={t('webProjectConsoleClear')}
          onClick={(event) => {
            event.stopPropagation()
            clearConsole()
          }}
        >
          <IconTrashOutline16 />
        </button>
      </div>
      {consoleOpen ? (
        <div className={styles.consoleBody}>
          <div className={styles.consoleLines} ref={linesRef}>
            {consoleLines.length === 0 ? (
              <div className={styles.consoleEmpty}>{t('webProjectConsoleEmpty')}</div>
            ) : (
              consoleLines.map((line, index) => (
                <div
                  key={`${line.at}-${index}`}
                  className={clsx(
                    styles.consoleLine,
                    line.level === 'error' && styles.consoleLineError,
                    line.level === 'warn' && styles.consoleLineWarn,
                    line.level === 'info' && styles.consoleLineInfo
                  )}
                >
                  <span className={styles.consoleLineTime}>{timeLabel(line.at)}</span>
                  <span>{line.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
      {/* v9.7.5：移除底部技术信息条（沙盒提示 / 文件名 · 字节数）——
          开发者信息不进最终用户界面；当前文件已在左侧文件树高亮，删除后预览区更大。 */}
    </aside>
  )
}
