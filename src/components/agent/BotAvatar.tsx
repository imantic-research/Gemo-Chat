import clsx from 'clsx'
import { memo } from 'react'
import type { AgentPhase, AgentToolName } from '../../services/agent/types.js'
import { useSettings } from '../../services/settings.js'
import styles from './BotAvatar.module.css'

/**
 * Animated AI Avatar（对齐用户上传的 Meta AI 图标风格：圆润像素感 + 双眼）：
 * - SVG 角色 —— clover（橙·四叶草）/ pill（紫·胶囊）/ cloud（橙·云朵）/ star（绿·星星）；
 * - 图片化身 —— Agent 专家（personas.ts）使用用户上传的 Meta AI 图标，同样随阶段运动。
 * 七个运行阶段驱动不同性格动画：idle 呼吸眨眼、planning 歪头思考、working 蹦跳环绕、
 * streaming 快速点头打字、waiting 眯眼打盹、done 开心弹跳、blocked 抖动告警。
 * 全部 SVG + CSS 动画，任意主题下均清晰（描边随主题变量）。
 */

export type BotCharacter = 'clover' | 'pill' | 'cloud' | 'star'

export const BOT_CHARACTERS: { id: BotCharacter; labelKey: 'botCharacterClover' | 'botCharacterPill' | 'botCharacterCloud' | 'botCharacterStar' }[] = [
  { id: 'clover', labelKey: 'botCharacterClover' },
  { id: 'pill', labelKey: 'botCharacterPill' },
  { id: 'cloud', labelKey: 'botCharacterCloud' },
  { id: 'star', labelKey: 'botCharacterStar' },
]

type Eyes = 'normal' | 'up' | 'half' | 'happy' | 'x'

const phaseEyes = (phase: AgentPhase): Eyes =>
  phase === 'waiting'
    ? 'half'
    : phase === 'done'
      ? 'happy'
      : phase === 'blocked'
        ? 'x'
        : phase === 'planning'
          ? 'up'
          : 'normal'

const Body = ({ character }: { character: BotCharacter }) => {
  switch (character) {
    case 'pill':
      return (
        <g className={styles.bodyShape}>
          <circle cx="32" cy="19" r="9.5" className={styles.fillPill} />
          <rect x="14.5" y="20" width="35" height="28" rx="13.5" className={styles.fillPill} />
        </g>
      )
    case 'cloud':
      return (
        <g className={styles.bodyShape}>
          <circle cx="22" cy="36" r="12" className={styles.fillCloud} />
          <circle cx="37" cy="31" r="15" className={styles.fillCloud} />
          <circle cx="49" cy="40" r="9" className={styles.fillCloud} />
          <rect x="21" y="36" width="29" height="14" rx="7" className={styles.fillCloud} />
        </g>
      )
    case 'star':
      return (
        <g className={styles.bodyShape}>
          <path
            d="M32 8c2.2 0 4.1 1.4 4.8 3.5l2.6 7.6 8-1.6c2.3-.5 4.6.7 5.5 2.8.9 2.2.1 4.7-1.8 6l-6.6 4.6 4.1 7c1.2 2 .8 4.6-1 6.2-1.8 1.6-4.4 1.7-6.3.2L34.8 40l-.4 11.8c-.1 2.4-2 4.2-4.4 4.2s-4.3-1.8-4.4-4.2L25.2 40l-6.5 4.3c-1.9 1.5-4.5 1.4-6.3-.2-1.8-1.6-2.2-4.2-1-6.2l4.1-7-6.6-4.6c-1.9-1.3-2.7-3.8-1.8-6 .9-2.1 3.2-3.3 5.5-2.8l8 1.6 2.6-7.6C27.9 9.4 29.8 8 32 8z"
            className={styles.fillStar}
          />
        </g>
      )
    case 'clover':
    default:
      return (
        <g className={styles.bodyShape}>
          <circle cx="23.5" cy="25" r="12.5" className={styles.fillClover} />
          <circle cx="40.5" cy="25" r="12.5" className={styles.fillClover} />
          <circle cx="23.5" cy="41" r="12.5" className={styles.fillClover} />
          <circle cx="40.5" cy="41" r="12.5" className={styles.fillClover} />
        </g>
      )
  }
}

const Eyes_ = ({ kind }: { kind: Eyes }) => {
  if (kind === 'happy') {
    return (
      <g className={styles.eyes}>
        <path d="M24.5 34.5c1.2-1.6 3.6-1.6 4.8 0" className={styles.eyeStroke} />
        <path d="M34.7 34.5c1.2-1.6 3.6-1.6 4.8 0" className={styles.eyeStroke} />
      </g>
    )
  }
  if (kind === 'x') {
    return (
      <g className={styles.eyes}>
        <g className={styles.eyeX}>
          <path d="M23.4 31.4l4.4 4.4M27.8 31.4l-4.4 4.4" className={styles.eyeStroke} />
        </g>
        <g className={styles.eyeX}>
          <path d="M33.6 31.4l4.4 4.4M38 31.4l-4.4 4.4" className={styles.eyeStroke} />
        </g>
      </g>
    )
  }
  const scaleY = kind === 'half' ? 0.42 : 1
  return (
    <g className={styles.eyes}>
      <ellipse cx="26.4" cy="33.6" rx="3.4" ry={3.4 * scaleY} className={styles.eyeWhite} style={{ transformOrigin: '26.4px 33.6px' }} />
      <ellipse cx="37.6" cy="33.6" rx="3.4" ry={3.4 * scaleY} className={styles.eyeWhite} style={{ transformOrigin: '37.6px 33.6px' }} />
      {kind === 'half' ? null : (
        <>
          <circle cx="27.4" cy="32.6" r="1.2" className={styles.eyePupil} />
          <circle cx="38.6" cy="32.6" r="1.2" className={styles.eyePupil} />
        </>
      )}
    </g>
  )
}

/** 状态覆盖层：轨道环 / 完成环 / 警示环 / 思绪点 / zZ / 对勾气泡（SVG 与图片化身共用） */
const PhaseOverlay = ({ phase }: { phase: AgentPhase }) => (
  <svg viewBox="0 0 64 64" className={styles.overlaySvg} aria-hidden>
    {phase === 'working' || phase === 'streaming' ? <circle cx="32" cy="32" r="29" className={styles.orbit} /> : null}
    {phase === 'done' ? <circle cx="32" cy="32" r="29" className={styles.doneRing} /> : null}
    {phase === 'blocked' ? <circle cx="32" cy="32" r="29" className={styles.blockRing} /> : null}
    {phase === 'planning' ? (
      <g className={styles.thinkDots}>
        <circle cx="48" cy="12" r="2.4" className={styles.thinkDot} />
        <circle cx="53" cy="18" r="1.8" className={styles.thinkDot} />
        <circle cx="46" cy="20" r="1.4" className={styles.thinkDot} />
      </g>
    ) : null}
    {phase === 'waiting' ? (
      <g className={styles.zzz}>
        <text x="46" y="18" className={styles.zText}>z</text>
        <text x="52" y="12" className={styles.zText}>z</text>
      </g>
    ) : null}
    {phase === 'done' ? (
      <g className={styles.donePop}>
        <circle cx="50" cy="14" r="8.5" className={styles.doneBubble} />
        <path d="M46.4 14.2l2.6 2.6 4.8-5" className={styles.doneCheck} />
      </g>
    ) : null}
  </svg>
)

export const BotAvatar = memo(function BotAvatar({
  phase = 'idle',
  size = 'md',
  character,
  image,
  className,
}: {
  phase?: AgentPhase
  size?: 'xs' | 'sm' | 'md' | 'lg'
  character?: BotCharacter
  /** 图片化身（Agent 专家的 Meta AI 图标）：同样随阶段做性格动画 */
  image?: string
  className?: string
}) {
  const saved = useSettings((state) => state.botCharacter)
  const kind = character ?? saved
  return (
    <span
      className={clsx(
        styles.avatar,
        styles[`size_${size}`],
        styles[`phase_${phase}`],
        className
      )}
      aria-hidden
    >
      {image ? (
        <>
          <span className={styles.imageBody}>
            <img className={styles.imageImg} src={image} alt="" draggable={false} />
          </span>
          <PhaseOverlay phase={phase} />
        </>
      ) : (
        <svg viewBox="0 0 64 64" className={styles.svg}>
          <g className={styles.body}>
            <Body character={kind} />
          </g>
          <Eyes_ kind={phaseEyes(phase)} />
          {phase === 'working' || phase === 'streaming' ? <circle cx="32" cy="32" r="29" className={styles.orbit} /> : null}
          {phase === 'done' ? <circle cx="32" cy="32" r="29" className={styles.doneRing} /> : null}
          {phase === 'blocked' ? <circle cx="32" cy="32" r="29" className={styles.blockRing} /> : null}
          {phase === 'planning' ? (
            <g className={styles.thinkDots}>
              <circle cx="48" cy="12" r="2.4" className={styles.thinkDot} />
              <circle cx="53" cy="18" r="1.8" className={styles.thinkDot} />
              <circle cx="46" cy="20" r="1.4" className={styles.thinkDot} />
            </g>
          ) : null}
          {phase === 'waiting' ? (
            <g className={styles.zzz}>
              <text x="46" y="18" className={styles.zText}>z</text>
              <text x="52" y="12" className={styles.zText}>z</text>
            </g>
          ) : null}
          {phase === 'done' ? (
            <g className={styles.donePop}>
              <circle cx="50" cy="14" r="8.5" className={styles.doneBubble} />
              <path d="M46.4 14.2l2.6 2.6 4.8-5" className={styles.doneCheck} />
            </g>
          ) : null}
        </svg>
      )}
    </span>
  )
})

// ---------- 工具化身（每个 Agent 工具固定角色 + 工具徽标，如「每个代理有自己的头像」） ----------

const TOOL_CHARACTER: Partial<Record<AgentToolName, BotCharacter>> = {
  web_search: 'cloud',
  read_link: 'pill',
  image_generate: 'star',
  python_run: 'clover',
  write_file: 'pill',
  run_js: 'star',
  list_project_files: 'cloud',
  read_project_file: 'clover',
  web_download: 'cloud',
  // 插件工具：云朵（外部服务）
  github_search: 'cloud',
  github_read_file: 'cloud',
  gdrive_search: 'cloud',
  gdrive_read_file: 'cloud',
  gmail_search: 'cloud',
  gmail_read: 'cloud',
  notion_search: 'cloud',
  onedrive_search: 'cloud',
  onedrive_read: 'cloud',
  slack_search: 'cloud',
}

const ToolGlyph = ({ tool }: { tool: AgentToolName }) => {
  switch (tool) {
    case 'web_search':
      return (
        <>
          <circle cx="5" cy="5" r="3.4" className={styles.glyphStroke} />
          <path d="M7.8 7.8L10.4 10.4" className={styles.glyphStroke} />
        </>
      )
    case 'read_link':
      return (
        <>
          <path d="M2.6 3.4h4.2M2.6 5.6h4.2M2.6 7.8h2.6" className={styles.glyphStroke} />
          <path d="M8.4 3l2.2 2.4-2.2 2.4" className={styles.glyphStroke} />
        </>
      )
    case 'image_generate':
      return (
        <>
          <rect x="1.6" y="2.2" width="8" height="6.4" rx="1.4" className={styles.glyphStroke} />
          <circle cx="4" cy="4.4" r="0.9" className={styles.glyphFill} />
          <path d="M2.4 7.6l2.4-2.2 2 1.8 1.6-1.4 1.6 1.8" className={styles.glyphStroke} />
        </>
      )
    case 'python_run':
      return (
        <>
          <path d="M5.4 1.8c-2 0-2.6 1-2.6 2v1.4h3.8v.8H2c-1.2 0-2.2.8-2.2 2.4 0 1.6 1 2.4 2.2 2.4h1.2V9.4c0-1.4 1-2.2 2.4-2.2h2.6c1.2 0 2-.8 2-2V3.8c0-1.4-1-2-2.4-2H5.4z" transform="translate(1 1)" className={styles.glyphStroke} />
          <circle cx="4.6" cy="3.8" r="0.7" className={styles.glyphFill} />
        </>
      )
    case 'write_file':
      return (
        <>
          <path d="M3 1.8h4.4L9.4 3.8v6.4H3z" className={styles.glyphStroke} />
          <path d="M7 1.8v2.2h2.4" className={styles.glyphStroke} />
          <path d="M4.4 6.4h3.6M4.4 8h2.4" className={styles.glyphStroke} />
        </>
      )
    case 'run_js':
      return (
        <>
          <path d="M4.2 3.4L1.8 6l2.4 2.6" className={styles.glyphStroke} />
          <path d="M7.8 3.4L10.2 6l-2.4 2.6" className={styles.glyphStroke} />
          <path d="M6.6 2.6L5.4 9.4" className={styles.glyphStroke} />
        </>
      )
    case 'list_project_files':
      return (
        <>
          <path d="M1.8 2.6h8.4v6.8H1.8z" className={styles.glyphStroke} />
          <path d="M1.8 4.6h8.4" className={styles.glyphStroke} />
          <path d="M3.4 6.6h2.6M7.4 6.6h1.2" className={styles.glyphStroke} />
        </>
      )
    case 'read_project_file':
      return (
        <>
          <path d="M3 1.8h4.4L9.4 3.8v6.4H3z" className={styles.glyphStroke} />
          <path d="M7 1.8v2.2h2.4" className={styles.glyphStroke} />
          <circle cx="6.2" cy="6.8" r="1.8" className={styles.glyphStroke} />
          <path d="M7.6 8.2l1.4 1.4" className={styles.glyphStroke} />
        </>
      )
    case 'web_download':
      return (
        <>
          <path d="M1.8 2.2h8.4v5.6H1.8z" className={styles.glyphStroke} />
          <path d="M5 3.4v2.6" className={styles.glyphStroke} />
          <path d="M3.9 5l1.1 1.1L6.1 5" className={styles.glyphStroke} />
          <path d="M3.2 9.4h5.6" className={styles.glyphStroke} />
        </>
      )
    default:
      return null
  }
}

/** 工具化身：Bot 角色 + 右下角工具徽标（聊天时间线里「每个代理自己的图像」） */
export const ToolAvatar = memo(function ToolAvatar({
  tool,
  active = false,
  size = 'sm',
}: {
  tool: AgentToolName
  active?: boolean
  size?: 'xs' | 'sm' | 'md'
}) {
  return (
    <span className={clsx(styles.toolAvatar, styles[`toolSize_${size}`], active && styles.toolActive)} aria-hidden>
      <BotAvatar phase={active ? 'working' : 'idle'} size="xs" character={TOOL_CHARACTER[tool] ?? 'cloud'} />
      <span className={styles.toolBadge}>
        <svg viewBox="0 0 12 12" className={styles.toolBadgeSvg}>
          <ToolGlyph tool={tool} />
        </svg>
      </span>
    </span>
  )
})
