import clsx from 'clsx'
import { memo } from 'react'
import type { AgentReason, AgentStageId, AgentTone, StatusIconName } from '../../services/agent/types.js'
import { REASON_PRESENTATION } from '../../services/agent/types.js'
import styles from './AnimatedIcons.module.css'

/**
 * Animated Icon Library —— Agent 状态图标库（用户指定的九种执行状态 + 完成）。
 * 全部为带动画的 SVG：绘制描线、脉冲、晃动等；颜色按语义色调走主题变量。
 * 状态文案三语（EN / AR / ZH）来自 Runtime Layer 3（REASON_PRESENTATION）。
 */

const Glyph = ({ name }: { name: StatusIconName }) => {
  switch (name) {
    case 'check':
      return (
        <>
          <circle cx="10" cy="10" r="8" className={styles.ring} />
          <path d="M6.2 10.4l2.6 2.6 5-5.6" className={styles.draw} />
        </>
      )
    case 'cancelled':
      return (
        <>
          <circle cx="10" cy="10" r="8" className={styles.ring} />
          <path d="M6.6 6.6l6.8 6.8M13.4 6.6l-6.8 6.8" className={styles.strokes} />
        </>
      )
    case 'interrupted':
      return (
        <>
          <path d="M11.4 2.4L5 11.4h3.6L8.6 17.6 15 8.6h-3.6z" className={styles.fills} />
          <path d="M3 3l14 14" className={styles.slash} />
        </>
      )
    case 'timeout':
      return (
        <>
          <circle cx="10" cy="10" r="8" className={styles.ring} />
          <path d="M10 6v4.2l2.8 1.8" className={styles.strokes} />
          <path d="M4.6 3.2l-1.4 1.4M15.4 3.2l1.4 1.4" className={styles.strokes} />
        </>
      )
    case 'provider':
      return (
        <>
          <rect x="3.4" y="3.4" width="13.2" height="5" rx="1.6" className={styles.strokesRect} />
          <rect x="3.4" y="11.6" width="13.2" height="5" rx="1.6" className={styles.strokesRect} />
          <circle cx="6.6" cy="5.9" r="0.9" className={styles.fills} />
          <circle cx="6.6" cy="14.1" r="0.9" className={styles.fills} />
          <circle cx="14.6" cy="3.4" r="1.8" className={styles.alertDot} />
        </>
      )
    case 'network':
      return (
        <>
          <path d="M3 9.4c1.8-2 4.2-3.2 7-3.2s5.2 1.2 7 3.2" className={styles.strokes} />
          <path d="M5.6 12c1.2-1.2 2.7-2 4.4-2s3.2 0.8 4.4 2" className={styles.strokes} />
          <circle cx="10" cy="15.2" r="1.3" className={styles.fills} />
          <path d="M3.4 3l13.2 13.2" className={styles.slash} />
        </>
      )
    case 'context':
      return (
        <>
          <rect x="2.6" y="5.4" width="14.8" height="9.2" rx="2.2" className={styles.strokesRect} />
          <path d="M5.6 8.2h2.2M5.6 11h5.8" className={styles.strokes} />
          <path d="M14.4 8.2h1.2M14.4 11h1.2" className={styles.strokesDim} />
        </>
      )
    case 'resource':
      return (
        <>
          <rect x="2.6" y="6.6" width="12" height="6.8" rx="1.8" className={styles.strokesRect} />
          <path d="M16 9v2" className={styles.strokes} />
          <path d="M4.6 8.4h3v3.2h-3z" className={styles.batteryLow} />
        </>
      )
    case 'aborted':
      return (
        <>
          <path
            d="M6.6 2.4h6.8L17.6 6.6v6.8l-4.2 4.2H6.6L2.4 13.4V6.6z"
            className={styles.strokesRect}
          />
          <path d="M7.4 7.4l5.2 5.2M12.6 7.4l-5.2 5.2" className={styles.strokes} />
        </>
      )
    case 'recovery':
      return (
        <>
          <path d="M15.8 8.6a6 6 0 1 0-1.4 5.2" className={styles.strokes} />
          <path d="M16 4v4.6h-4.6" className={styles.strokes} />
          <path d="M3.4 3l2.4 2.4M16.6 16.6l-2-2" className={styles.strokesDim} />
        </>
      )
    default:
      return null
  }
}

/** 单个状态图标（带动画） */
export const StatusIcon = memo(function StatusIcon({
  name,
  tone = 'neutral',
  size = 16,
}: {
  name: StatusIconName
  tone?: AgentTone
  size?: number
}) {
  return (
    <span
      className={clsx(styles.icon, styles[`tone_${tone}`], (name === 'timeout' || name === 'resource') && styles.wiggle)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 20 20" className={styles.svg}>
        <Glyph name={name} />
      </svg>
    </span>
  )
})

/** 原因 → 状态图标 */
export const ReasonIcon = ({ reason }: { reason: AgentReason }) => (
  <StatusIcon name={REASON_PRESENTATION[reason].icon} tone={REASON_PRESENTATION[reason].tone} />
)

/** 运行中指示（步骤卡 / 阶段行用，v9.6.4）：Particle Orbit ——
 *  小粒子绕中心公转：内核呼吸 + 内轨双粒子顺时针 + 外轨单粒子逆时针，
 *  细轨道环极淡（只作视觉引导）。替换旧版「三点波浪」。 */
export const RunningDots = () => (
  <span className={styles.orbit} aria-hidden>
    <svg viewBox="0 0 16 16" className={styles.orbitSvg}>
      {/* 轨道环（极淡，视觉引导） */}
      <circle cx="8" cy="8" r="6.3" className={styles.orbitPath} />
      <circle cx="8" cy="8" r="3.8" className={styles.orbitPathFaint} />
      {/* 中心核：呼吸 */}
      <circle cx="8" cy="8" r="1.5" className={styles.orbitCore} />
      {/* 内轨：两颗对置粒子（顺时针，快） */}
      <g className={styles.orbitG1}>
        <circle cx="8" cy="4.2" r="1.05" className={styles.orbitParticle} />
        <circle cx="8" cy="11.8" r="1.05" className={styles.orbitParticleDim} />
      </g>
      {/* 外轨：单粒子（逆时针，慢） */}
      <g className={styles.orbitG2}>
        <circle cx="8" cy="1.7" r="0.85" className={styles.orbitParticle} />
      </g>
    </svg>
  </span>
)

// ---------- Phase Icons（2026 动效规范：呼吸 / 描线 / 轨道，随主题色调） ----------

export type PhaseIconName =
  | 'thinking'
  | 'searching'
  | 'writing'
  | 'planning'
  | 'executing'
  | 'reading'
  | 'delivering'
  | 'connecting'

const PHASE_GLYPH: Partial<Record<PhaseIconName, React.ReactNode>> = {
  /** 思考：脑回路 —— 三段弧线依次呼吸发亮（神经脉冲感） */
  thinking: (
    <>
      <path d="M10 3.2c-2.4 0-3.8 1.6-3.8 3.2 0 1.4.8 2.2 1.8 2.6" className={styles.phMind1} />
      <path d="M10 3.2c2.4 0 3.8 1.6 3.8 3.2 0 1.4-.8 2.4-1.9 2.7" className={styles.phMind2} />
      <path d="M7.9 9c-.7.5-1 1.3-1 2 0 1.8 1.4 3.1 3.1 3.1s3.1-1.3 3.1-3.1c0-.7-.3-1.5-1-2" className={styles.phMind3} />
      <circle cx="10" cy="12.5" r="1.1" className={styles.phCore} />
    </>
  ),
  /** 搜索：雷达 —— 外环扫描旋转 + 中心点呼吸 */
  searching: (
    <>
      <circle cx="9" cy="9" r="5.4" className={styles.phRing} />
      <path d="M13.1 13.1l3.9 3.9" className={styles.phScanHandle} />
      <path d="M9 5.2a3.8 3.8 0 0 0-3.8 3.8" className={styles.phScan} />
      <circle cx="9" cy="9" r="1.2" className={styles.phCore} />
    </>
  ),
  /** 写作：笔尖 —— 书写轨迹描线 + 笔身轻微浮动 */
  writing: (
    <>
      <path d="M9.2 3.4l7.4 7.4" className={styles.phPen} />
      <path d="M4.2 15.8l1.3-4.5 9-9a1.6 1.6 0 0 1 2.3 0l1.2 1.2a1.6 1.6 0 0 1 0 2.3l-9 9z" className={styles.phPen} />
      <path d="M3.4 17.2c.8.2 1.6.1 2.2-.4" className={styles.phInk} />
    </>
  ),
  /** 规划：清单 —— 三行依次点亮 + 勾选描线 */
  planning: (
    <>
      <path d="M3.6 5.2h1.2M6.4 5.2h9.6" className={styles.phList1} />
      <path d="M3.6 9.6h1.2M6.4 9.6h9.6" className={styles.phList2} />
      <path d="M3.6 14h1.2M6.4 14h6.4" className={styles.phList3} />
      <path d="M14.6 13.2l1.6 1.6 2.6-3" className={styles.phTick} />
    </>
  ),
  /** 执行：齿轮轨道 —— 双环反向旋转（运行中的机械感） */
  executing: (
    <>
      <circle cx="10" cy="10" r="6.2" className={styles.phOrbitA} />
      <circle cx="10" cy="10" r="3.4" className={styles.phOrbitB} />
      <circle cx="10" cy="10" r="1.1" className={styles.phCore} />
    </>
  ),
  /** 交付：包裹起飞 —— 箱体描线 + 上升轨迹（v9.0 文件交付 / 3D Work） */
  delivering: (
    <>
      <path d="M6.4 9.2l3.6-1.8 3.6 1.8v3.8l-3.6 1.8-3.6-1.8z" className={styles.phBox} />
      <path d="M6.4 9.2l3.6 1.8 3.6-1.8M10 11v4" className={styles.phBoxSeam} />
      <path d="M4 5.2l1-1.8M8.4 3.4l1-1.8M14.2 4.6l1.4-1.4" className={styles.phLift} />
    </>
  ),
  /** 连接：插头对接 —— 双侧滑入 + 电流脉冲（v9.0 Plugin Center 连接中） */
  connecting: (
    <>
      <path d="M4 8V6.4a2.4 2.4 0 0 1 2.4-2.4H8" className={styles.phPlug} />
      <path d="M16 8V6.4a2.4 2.4 0 0 0-2.4-2.4H12" className={styles.phPlug} />
      <path d="M4 8h2.4v4.6a2 2 0 0 0 2 2h3.2a2 2 0 0 0 2-2V8H16" className={styles.phPlug} />
      <path d="M8.6 10.4h2.8" className={styles.phSpark} />
    </>
  ),
}

/** 阶段图标：thinking / searching / writing / planning / executing（带动画） */
export const PhaseIcon = memo(function PhaseIcon({
  name,
  tone = 'progress',
  size = 16,
}: {
  name: PhaseIconName
  tone?: AgentTone
  size?: number
}) {
  if (name === 'reading') {
    return (
      <span className={clsx(styles.icon, styles[`tone_${tone}`])} style={{ width: size, height: size }} aria-hidden>
        <svg viewBox="0 0 20 20" className={styles.svg}>
          <path d="M4 3.6h7.2a2 2 0 0 1 2 2v10.8H6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M6.6 7.2h4.4M6.6 10h4.4M6.6 12.8h2.8" className={styles.phPageLines} fill="none" strokeWidth="1.2" strokeLinecap="round" stroke="currentColor" />
        </svg>
      </span>
    )
  }
  return (
    <span className={clsx(styles.icon, styles[`tone_${tone}`])} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 20 20" className={styles.svg}>
        {PHASE_GLYPH[name]}
      </svg>
    </span>
  )
})

// ---------- v9.5.1 Execution Stage Icons（06–13）----------
// 用户指定的 Rive 资产（*.riv）在项目中不存在，也未引入 Rive 运行时 ——
// 按规范降级为既有动画技术（内联 SVG + CSS keyframes），轻量且与现有视觉语言一致。

const STAGE_GLYPH: Record<AgentStageId, React.ReactNode> = {
  /** 05 Planning（v9.7.0）：清单起草 —— 分段线稿 + 逐项浮现（与 Plan 卡同语言） */
  planning: (
    <>
      <rect x="3.4" y="2.6" width="13.2" height="14.8" rx="2.6" className={styles.stRing} />
      <path d="M6.4 6.4h7.2" className={styles.stLine1} />
      <path d="M6.4 10h7.2" className={styles.stLine2} />
      <path d="M6.4 13.6h4.4" className={styles.stStrokes} />
    </>
  ),
  /** 06 Tool Selection：放大镜发现 —— 镜片内扫描弧 + 光点脉冲（discovery / search） */
  tool_selection: (
    <>
      <circle cx="9" cy="9" r="5.2" className={styles.stRing} />
      <path d="M13.2 13.2l3.6 3.6" className={styles.stStrokes} />
      <path d="M6 9a3 3 0 0 1 3-3" className={styles.stSweep} />
      <circle cx="9" cy="9" r="1" className={styles.stCore} />
    </>
  ),
  /** 07 Permission Check：盾牌扫描 —— 盾形描线 + 上下扫过的扫描线（shield scan） */
  permission_check: (
    <>
      <path d="M10 2.8l5.6 2.2v4.2c0 3.4-2.3 6.2-5.6 7.4-3.3-1.2-5.6-4-5.6-7.4V5z" className={styles.stRing} />
      <path d="M6.2 8.6h7.6" className={styles.stScanLine} />
    </>
  ),
  /** 08 Tool Execution：终端活动 —— 提示符 + 闪烁光标 + 输出行浮现（terminal） */
  tool_execution: (
    <>
      <rect x="2.8" y="3.8" width="14.4" height="12.4" rx="2.4" className={styles.stRing} />
      <path d="M6 8.2l2.2 2.2L6 12.6" className={styles.stStrokes} />
      <path d="M9.8 12.4h4.2" className={styles.stStrokes} />
      <path d="M9.8 8h1.4" className={styles.stCursor} />
    </>
  ),
  /** 08D Delegation（v9.7.0）：委派 —— 主体节点派生分支节点（Multi-Agent 真实委派时出现） */
  delegation: (
    <>
      <circle cx="6" cy="6.4" r="2.6" className={styles.stRing} />
      <path d="M8.2 8.4l4.4 4.4" className={styles.stStrokes} />
      <circle cx="14.2" cy="14.6" r="2.2" className={styles.stPupil} />
      <circle cx="15.4" cy="4.6" r="1.5" className={styles.stCore} />
    </>
  ),
  /** 09 Observation：Lucide ScanEye（用户指定）—— 取景框 + 扫描瞳孔；
   *  24 网格路径按 20/24 缩放嵌入，几何保持 Lucide 原样不变形；
   *  进行中播放 stScanLine 扫描动画，完成后静态 */
  observation: (
    <>
      <g transform="scale(0.8333)">
        <path
          d="M3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"
          className={styles.stRing}
        />
        <circle cx="12" cy="12" r="1" className={styles.stCore} />
        <path
          d="M18.944 12.33a1 1 0 0 0 0-.66a7.5 7.5 0 0 0-13.888 0a1 1 0 0 0 0 .66a7.5 7.5 0 0 0 13.888 0"
          className={styles.stPupil}
        />
      </g>
    </>
  ),
  /** 10 Evaluation（v9.7.5 用户指定 Lucide ScanFace）：取景框 + 面部扫描 ——
   *  24 网格路径按 20/24 缩放嵌入，几何保持 Lucide 原样不变形；
   *  进行中取景框描线 + 眼点脉冲（stFaceDot），完成后静态 */
  evaluation: (
    <>
      <g transform="scale(0.8333)">
        <path
          d="M3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"
          className={styles.stRing}
        />
        <path d="M8 14s1.5 2 4 2s4-2 4-2" className={styles.stStrokes} />
        <path d="M9 9h.01M15 9h.01" className={styles.stFaceDot} />
      </g>
    </>
  ),
  /** 10J Judge（v9.7.5 用户指定 Lucide Scale）：天平裁决 ——
   *  24 网格路径按 20/24 缩放嵌入，几何保持 Lucide 原样不变形；
   *  进行中天平托盘以 stPupil 微微摆动（称量中），完成后静态定格 */
  judgment: (
    <>
      <g transform="scale(0.8333)">
        <path d="M12 3v18" className={styles.stRing} />
        <path d="M3 7h2c2 0 5-1 7-2c2 1 5 2 7 2h2" className={styles.stRing} />
        <g className={styles.stPupil}>
          <path d="m16 16l3-8l3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1" className={styles.stStrokes} />
          <path d="M2 16l3-8l3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1" className={styles.stStrokes} />
        </g>
        <path d="M7 21h10" className={styles.stDraw} />
      </g>
    </>
  ),
  /** 11 Error Recovery：扳手修复 —— 扳手绕缺口轮转动（wrench repair） */
  error_recovery: (
    <>
      <path d="M15.8 8.6a6 6 0 1 0-1.4 5.2" className={styles.stStrokes} />
      <path d="M16 4v4.6h-4.6" className={styles.stStrokes} />
      <g className={styles.stWrench}>
        <path d="M8.2 8.2l3.6 3.6" className={styles.stStrokes} />
        <path d="M7 6.6a1.7 1.7 0 0 1 2.4 0l1.6 1.6a1.7 1.7 0 0 1-2.4 2.4L7 9z" className={styles.stRing} />
      </g>
    </>
  ),
  /** 12 Verification：盾牌勾选 —— 盾形 + 对勾描线绘入（shield check） */
  verification: (
    <>
      <path d="M10 2.8l5.6 2.2v4.2c0 3.4-2.3 6.2-5.6 7.4-3.3-1.2-5.6-4-5.6-7.4V5z" className={styles.stRing} />
      <path d="M7 10l2.1 2.1 4-4.4" className={styles.stDraw} />
    </>
  ),
  /** 13 Final Response（Result）：消息浮现 —— 气泡描线 + 内部文字行依序点亮（message reveal） */
  final_response: (
    <>
      <path d="M3.6 4.4h12.8a1.6 1.6 0 0 1 1.6 1.6v6.4a1.6 1.6 0 0 1-1.6 1.6H9l-3.6 2.6v-2.6H3.6A1.6 1.6 0 0 1 2 12.4V6a1.6 1.6 0 0 1 1.6-1.6z" className={styles.stRing} />
      <path d="M6 8h8" className={styles.stLine1} />
      <path d="M6 11h5.2" className={styles.stLine2} />
    </>
  ),
  /** 15 Completion（v9.7.0）：任务收尾 —— 奖章圆环 + 中央对勾（真实 done 落定时出现） */
  completion: (
    <>
      <circle cx="10" cy="10" r="7.4" className={styles.stRing} />
      <path d="M6.6 10.4l2.3 2.3 4.5-5" className={styles.stDraw} />
    </>
  ),
}

/** 执行阶段图标（06–13）：active 时播放动画，完成后静态 */
export const StageIcon = memo(function StageIcon({
  stage,
  tone = 'progress',
  size = 15,
  animated = true,
}: {
  stage: AgentStageId
  tone?: AgentTone
  size?: number
  animated?: boolean
}) {
  return (
    <span
      className={clsx(styles.icon, styles[`tone_${tone}`], !animated && styles.stStill)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 20 20" className={styles.svg}>
        {STAGE_GLYPH[stage]}
      </svg>
    </span>
  )
})
