import clsx from 'clsx'
// v1.59.0（用户命令 «ازل من جذور نظام تصميم ذاك تبع الايقونات… استعمل ايقونه هذه»）：
// 技能图标系统从根重建 —— 旧的「每技能一枚彩色 lucide 徽记」规格表（SKILL_STYLE、
// SkillGlyphId、skillGlyphOf）整体删除。新语言 = Mistral 同款极简 Flat：
// 所有技能共用同一枚 FlaskConical（锥形瓶，路径原文来自用户命令，已入
// base/icons.tsx）线稿，置于贴近底色的深色圆角方形容器（squircle）内，
// 极淡描边、无渐变无阴影。App / MCP 品牌瓦片保留不变。
import { FlaskConicalIcon } from '../base/icons.js'
import type { ConnectionApp } from '../../services/integrations/appConnections.js'
import { APP_ICON_TONE, ConnectionAppIcon, type IconTone } from '../settings/connectionIcons.js'
import styles from './IconTile.module.css'

/**
 * 集成图标瓦片（v11 —— 全站统一「柔彩底 + 品牌色细线」图标语言，
 * 与输入框 @ 工具面板的 COMPOSER_TOOLS 瓦片同一家族）。
 * - App / MCP：品牌色细线徽记（见 settings/connectionIcons.tsx）；
 * - Skill：每技能一枚彩色徽记瓦片（24 网格精绘，几何对齐、语义明确）；
 * - 浅色主题 = 品牌色 13% 柔彩底 + 品牌色描线；深色主题 = 半透明色玻璃 + 提亮描线；
 * - 1px 内侧高光 + 极轻接触阴影（IconTile.module.css）；
 * - 尺寸统一（24 / 34 / 38 / 44 / 52），徽标随容器档位缩放。
 * 用于 Plugin Center、输入框插件芯片 —— 一个图标家族，绝不混搭。
 */

export type TileSize = 24 | 34 | 38 | 44 | 52

const DEFAULT_TONE: IconTone = { color: '#3964fe', inverted: '#94a7ff' }

/** 瓦片内联样式：注入浅 / 深两个主题的品牌色调 */
const tileVars = (tone: IconTone): React.CSSProperties =>
  ({
    '--tile-color': tone.color,
    '--tile-color-inverted': tone.inverted,
  }) as React.CSSProperties

/** 应用瓦片：官方服务徽记（Gmail / GitHub / Notion …） */
export const AppIconTile = ({ app, size = 38 }: { app: ConnectionApp; size?: TileSize }) => (
  <span
    className={clsx(styles.tile, styles[`tile_${size}`])}
    style={tileVars(APP_ICON_TONE[app] ?? DEFAULT_TONE)}
    aria-hidden
  >
    <ConnectionAppIcon app={app} />
  </span>
)

// ---------- MCP 服务器品牌瓦片（目录 + 自定义） ----------

/** MCP 服务品牌简绘（官方形状的细线重绘，保留品牌色） */
const McpGlyph = ({ id, name }: { id?: string; name: string }) => {
  const key = (id ?? name).toLowerCase()
  if (key.includes('github')) {
    return <ConnectionAppIcon app="github" />
  }
  if (key.includes('context7')) {
    // Context7 官方标识：粗「7」+ 青色短划（渐变描边简化为单色 + 辅色，保持识别度）
    return (
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
        <path
          d="M7.5 6.8h9.1c-.2 4.6-1.9 7.9-4.9 9.8"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M13.5 11.4h2.8" stroke="#2dd4bf" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    )
  }
  if (key.includes('deepwiki')) {
    // DeepWiki：摊开的书页（Wiki 气质的清晰线译）
    return (
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
        <path
          d="M12 6.5C10 5.1 7.2 4.7 4.2 5.5v11.8c3-.8 5.8-.4 7.8 1.1 2-1.5 4.8-1.9 7.8-1.1V5.5c-3-.8-5.8-.4-7.8 1zM12 6.5v11.9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (key.includes('microsoft') || key.includes('learn')) {
    // Microsoft Learn：官方四格改为描线（与细线家族统一，四色保留）
    return (
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
        <rect x="3.5" y="3.5" width="7.6" height="7.6" rx="1.7" stroke="#F25022" strokeWidth="1.5" />
        <rect x="12.9" y="3.5" width="7.6" height="7.6" rx="1.7" stroke="#7FBA00" strokeWidth="1.5" />
        <rect x="3.5" y="12.9" width="7.6" height="7.6" rx="1.7" stroke="#00A4EF" strokeWidth="1.5" />
        <rect x="12.9" y="12.9" width="7.6" height="7.6" rx="1.7" stroke="#FFB900" strokeWidth="1.5" />
      </svg>
    )
  }
  if (key.includes('cloudflare')) {
    // Cloudflare：官方橙色云 + 双横划（简化保真）
    return (
      <svg viewBox="0 0 24 24" width={19} height={19} fill="none" aria-hidden>
        <path
          d="M17.6 19H9.1a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M8.4 13.2h3.3M8.4 16.4h7.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (key.includes('zapier')) {
    // Zapier：官方八角星芒（asterisk 的线译）
    return (
      <svg viewBox="0 0 24 24" width={19} height={19} fill="none" aria-hidden>
        <path
          d="M12 3.3v17.4M3.3 12h17.4M6 6l12 12M18 6 6 18"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (key.includes('hugging')) {
    return <ConnectionAppIcon app="huggingface" />
  }
  if (key.includes('firecrawl')) {
    // Firecrawl：火苗 + 内焰（克制的单色线译）
    return (
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
        <path
          d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  // 未识别的自定义 MCP 服务器：中性的「服务器栈」徽记（品牌蓝）
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
      <rect x="3.4" y="4.3" width="17.2" height="6.3" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="3.4" y="13.4" width="17.2" height="6.3" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M6.7 7.45h.01M6.7 16.55h.01"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** MCP 品牌色调（与 McpGlyph 的分支一一对应） */
const MCP_TONE = (id?: string, name?: string): IconTone => {
  const key = (id ?? name ?? '').toLowerCase()
  if (key.includes('github')) {
    return APP_ICON_TONE.github
  }
  if (key.includes('context7')) {
    return { color: '#17181D', inverted: '#E7E9EE' }
  }
  if (key.includes('deepwiki')) {
    return { color: '#2563EB', inverted: '#7CA9F8' }
  }
  if (key.includes('microsoft') || key.includes('learn')) {
    return { color: '#0078D4', inverted: '#7CB9F2' }
  }
  if (key.includes('cloudflare')) {
    return { color: '#F6821F', inverted: '#FFA85C' }
  }
  if (key.includes('zapier')) {
    return { color: '#FF4F00', inverted: '#FF8A5C' }
  }
  if (key.includes('hugging')) {
    return APP_ICON_TONE.huggingface
  }
  if (key.includes('firecrawl')) {
    return { color: '#F59E0B', inverted: '#FBBF24' }
  }
  return DEFAULT_TONE
}

/** MCP 服务器瓦片：按名称匹配品牌简绘 */
export const McpIconTile = ({
  id,
  name,
  size = 38,
}: {
  id?: string
  name: string
  size?: TileSize
}) => (
  <span
    className={clsx(styles.tile, styles[`tile_${size}`])}
    style={tileVars(MCP_TONE(id, name))}
    aria-hidden
  >
    <McpGlyph id={id} name={name} />
  </span>
)

// ---------- 技能瓦片（v1.59.0：全技能统一 FlaskConical squircle） ----------

/**
 * 技能瓦片（Mistral Skills 同款语言）：
 * - 容器：圆角方形（squircle），底色与主题底色同族的深灰（浅色主题 = 中性
 *   layer-2，深色主题 = 近黑 + 极淡白描边），Flat 无阴影；
 * - 图形：FlaskConical 线稿，off-white（深色主题）/中性灰（浅色主题）；
 * - 尺寸统一走 tile_* 档位（24 / 34 / 38 / 44 / 52）。
 */
export const SkillIconTile = ({ size = 34 }: { size?: TileSize }) => (
  <span className={clsx(styles.tile, styles.skillTile, styles[`tile_${size}`])} aria-hidden>
    <FlaskConicalIcon aria-hidden />
  </span>
)
