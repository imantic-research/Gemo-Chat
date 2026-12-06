import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { stopReply, useChatStore } from '../../services/chat/store/index.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { hasOpenModals } from '../base/Modal.js'
import { useCommandPalette } from '../palette/paletteState.js'
import { IconStopFill16 } from '../base/icons.js'
import styles from './StopPill.module.css'

/**
 * 生成中悬浮停止胶囊：停止图标 + 文案 + 计时 + Esc 键提示（移动端隐藏键提示）。
 * 挂载即本轮生成开始，内部计时；Esc 全局停止（避让弹窗、命令面板与文本编辑）。
 */
export const StopPill = ({ sessionId }: { sessionId: string }) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const [elapsed, setElapsed] = useState(0)
  const startedAtRef = useRef(Date.now())

  useEffect(() => {
    startedAtRef.current = Date.now()
    setElapsed(0)
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000))
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const stop = () => {
    stopReadAloud()
    stopReply(sessionId)
  }

  // Esc 停止生成：弹窗 / 命令面板打开时不抢占，正在编辑文本（如改写消息）时交还给编辑框
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || hasOpenModals() || useCommandPalette.getState().open) {
        return
      }
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('[role="dialog"], [role="menu"]'))
      ) {
        return
      }
      stop()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
    // stop 引用 sessionId；sessionId 不变时监听器只挂一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  const minutes = Math.floor(elapsed / 60)
  const seconds = elapsed % 60
  const timer = `${minutes}:${String(seconds).padStart(2, '0')}`

  return (
    <div className={styles.wrapper}>
      <button
        type="button"
        className={styles.pill}
        aria-label={t('stopGenerating')}
        onClick={stop}
      >
        <span className={styles.stopIcon}>
          <IconStopFill16 />
        </span>
        <span className={styles.label}>{t('stopGenerating')}</span>
        <span className={clsx(styles.timer, elapsed === 0 && styles.timerMuted)}>{timer}</span>
        {!isMobile ? <span className={styles.esc}>Esc</span> : null}
      </button>
    </div>
  )
}

/** 会话页专用：仅在当前会话流式生成时渲染 */
export const SessionStopPill = ({ sessionId }: { sessionId: string }) => {
  const streaming = useChatStore((state) => Object.hasOwn(state.streaming, sessionId))
  if (!streaming) {
    return null
  }
  return <StopPill sessionId={sessionId} />
}
