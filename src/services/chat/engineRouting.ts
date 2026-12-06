/**
 * Engine Routing（v1.0.2 · 用户拍板：模式只随按钮变）。
 *
 * v9.0 的 Smart Routing（按文本打分自动切换 chat/agent）已整体移除 ——
 * 实测用户反馈：人在 Chat 模式发「帮我做个文件」会被静默拉进 Agent 管线，
 * 模式「自己变」违背预期。现在：
 * - Chat / Agent 完全由输入区的模式按钮决定（setSessionEngineMode 按钮落点）；
 * - 会话 mode = 'chat' → 每轮都是干净的单轮聊天；mode = 'agent' → 每轮都是完整智能体管线；
 * - 唯一的例外：用户手打显式指令 @agent（本轮强制智能体，只对这一条消息生效），
 *   这是用户自己的动作，不算「自动切换」；
 * - 历史遗留的 mode = 'auto'（旧版本持久化的会话）按 'chat' 处理，绝不猜测意图。
 */

export type EngineChoice = 'chat' | 'agent'

/** 引擎模式：按钮二态（chat / agent）；'auto' 仅作为旧数据的兼容值读入 */
export type EngineMode = 'auto' | EngineChoice

/** 显式指令：用户手打 @agent / @tools / @3d 时，本轮强制走智能体（用户显式动作） */
const EXPLICIT_AGENT_COMMAND = /@(?:agent|tools?|3d)\b/i

/** 会话轮引擎解析：按钮锁定 > 用户手打 @agent > 显式默认 Chat。
 * 绝不做文本意图猜测 —— 模式只随按钮变。 */
export const resolveEngineForTurn = (
  sessionMode: 'chat' | 'agent' | 'auto' | undefined,
  override: EngineMode,
  text: string,
  _hints?: unknown
): EngineChoice => {
  // 手动覆盖（@agent 指令注入的一次性覆盖）优先
  if (override === 'agent') {
    return 'agent'
  }
  if (override === 'chat') {
    return 'chat'
  }
  // 会话锁定：Agent 按钮点亮 → 智能体管线；Chat / 旧 auto → 聊天管线
  if (sessionMode === 'agent') {
    return 'agent'
  }
  // 用户手打显式 @agent / @tools / @3d：本轮强制智能体（下一条消息自动回到按钮状态）
  if (EXPLICIT_AGENT_COMMAND.test(text.trim())) {
    return 'agent'
  }
  return 'chat'
}
