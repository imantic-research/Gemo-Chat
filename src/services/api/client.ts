import { translate, type TranslationMessage } from '../../i18n/index.js'
import { readMessageEvent } from './parseEvent.js'
import { readServerSentEvents } from './sse.js'
import type {
  ApiErrorBody,
  CreateMessageRequest,
  FileObject,
  FilePurpose,
  MessageStreamEvent,
} from './types.js'

/** 构建期 API 地址，默认 https://api.deepseek.com；本地开发支持开发服务器代理 */
export const API_ORIGIN = __API_ORIGIN__
/** Anthropic 兼容接口的前缀 */
const ANTHROPIC_BASE_URL = `${API_ORIGIN}/anthropic/v1`
/** 引用 Files API 上传的图片、调用 Anthropic 兼容 Files API 时必须携带 */
const FILES_BETA = 'files-api-2025-04-14'

export type ApiErrorKind =
  /** 非 2xx 响应 */
  | 'http'
  /** 流中返回的错误帧（如等待生成超时），随后连接关闭 */
  | 'stream'
  /** 请求没有到达服务端（断网、跨域被拦截等） */
  | 'network'
  /** 流在 message_stop 之前结束 */
  | 'interrupted'
  /** 响应不符合协议（如非 SSE 响应） */
  | 'protocol'
  /** v1.20.1（用户规格 Phase 4）：超时 —— 与 network 分离，连接建立 / 首响应 /
   *  流空闲三类超时在报错文案里如实区分（不再笼统报「网络错误」） */
  | 'timeout'

export class ApiError extends Error {
  readonly localMessage?: TranslationMessage
  /** v9.5.1：服务端 Retry-After 头（毫秒）；限流恢复直接读取 */
  readonly retryAfterMs?: number
  /** v1.48.4（401 根修）：响应体里服务商/Worker 的机器可读错误类型 ——
   *  Gemo Worker 鉴权拒绝是 'auth_session'（会话身份问题），上游服务商
   *  401 原样透传（无此标记）。据此区分「重新登录」与「换 API Key」。 */
  readonly serverType?: string

  constructor(
    readonly kind: ApiErrorKind,
    message: string | TranslationMessage,
    readonly status?: number,
    retryAfterMs?: number,
    serverType?: string
  ) {
    super(typeof message === 'string' ? message : translate(message.key, message.params))
    this.name = 'ApiError'
    this.localMessage = typeof message === 'string' ? undefined : message
    this.retryAfterMs = retryAfterMs
    this.serverType = serverType
  }
}

const isErrorBody = (value: unknown): value is ApiErrorBody =>
  typeof value === 'object' &&
  value !== null &&
  'error' in value &&
  typeof (value as ApiErrorBody).error?.message === 'string'

const readErrorResponse = async (
  response: Response,
  kind: 'http' | 'protocol' = 'http',
  fallback = response.statusText
): Promise<ApiError> => {
  const text = await response.text().catch(() => '')
  let message = text || fallback
  // v1.48.4（401 根修）：捕获机器可读的 error.type（Gemo Worker 鉴权拒绝 = auth_session）
  let serverType: string | undefined
  try {
    const body: unknown = JSON.parse(text)
    if (isErrorBody(body)) {
      message = body.error.message
      serverType = typeof body.error.type === 'string' && body.error.type ? body.error.type : undefined
    }
  } catch {
    // 非 JSON 响应体直接展示原文
  }
  // v9.5.1：携带 Retry-After 头（秒数或 HTTP 日期）供限流恢复读取
  const retryAfterRaw = response.headers.get('retry-after')
  let retryAfterMs: number | undefined
  if (retryAfterRaw) {
    const seconds = Number(retryAfterRaw)
    if (Number.isFinite(seconds) && seconds >= 0) {
      retryAfterMs = seconds * 1000
    } else {
      const date = Date.parse(retryAfterRaw)
      if (Number.isFinite(date)) {
        retryAfterMs = Math.max(0, date - Date.now())
      }
    }
  }
  return new ApiError(kind, message, response.status, retryAfterMs, serverType)
}

export const request = async (url: string, init: RequestInit): Promise<Response> => {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (init.signal?.aborted) {
      throw error
    }
    // v1.20.1（用户规格 7 · Failed to fetch 精确诊断）：浏览器把 CORS / DNS / TLS /
    // 连接拒绝 / 断网全部折叠成一个不可辨认的 TypeError("Failed to fetch")。
    // 这里按环境信号做诚实的二分：明确离线 → offline；其余 → 「请求未到达服务端
    // （跨域拦截 / DNS / TLS / 连接拒绝）」，绝不笼统报「服务商离线」，绝不泄露 Key。
    throw classifyNetworkFailure(error)
  }
  if (!response.ok) {
    throw await readErrorResponse(response)
  }
  return response
}

/**
 * v1.20.1（用户规格 7）：网络层失败的诚实分类。浏览器安全模型不给原始失败原因，
 * 但可辨认的信号仍然存在：AbortError（主动取消，原样上抛）、离线状态（navigator.onLine）、
 * TimeoutError（AbortSignal.timeout）。分类结果用于用户可读的诊断（description 永远
 * 不含 URL 查询参数之外的敏感信息 —— API Key 只出现在 Authorization 头，从不入错文）。
 */
export const classifyNetworkFailure = (error: unknown): ApiError => {
  if (error instanceof ApiError) {
    return error
  }
  if (error instanceof DOMException || (error instanceof Error && error.name === 'AbortError')) {
    // 主动取消（调用方 signal）—— 由上层按取消语义处理，这里只包装不判性
    return new ApiError('network', error instanceof Error ? error.message : String(error))
  }
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  if (offline) {
    return new ApiError(
      'network',
      'The device is offline — the request never left this machine (DNS / connection cannot start while offline).'
    )
  }
  const raw = error instanceof Error ? error.message : String(error)
  return new ApiError(
    'network',
    `${raw} — the request did not reach the server. ` +
      'In a browser this is usually one of: CORS blocking (the provider does not allow browser calls), DNS resolution failure, TLS certificate failure, or connection refused. ' +
      'The provider itself may be perfectly online.',
  )
}

const anthropicHeaders = (apiKey: string, beta: boolean): Record<string, string> => ({
  // DeepSeek 兼容接口的鉴权方式，也可使用 Authorization: Bearer。
  'x-api-key': apiKey,
  // Files API 和通过 file_id 引用图片时必传；纯文本聊天无需携带。
  ...(beta ? { 'anthropic-beta': FILES_BETA } : {}),
})

/** 用 GET /models 校验 API Key（不产生费用） */
export const verifyApiKey = async (apiKey: string, signal?: AbortSignal): Promise<void> => {
  await request(`${API_ORIGIN}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  })
}

/**
 * POST /anthropic/v1/files 上传附件（不设过期时间，会话里的历史附件一直可用）。
 * purpose 为 null 时不传该字段（图片）；purpose 必须排在 file 之前。
 */
export const uploadFile = async (
  apiKey: string,
  file: File,
  purpose: FilePurpose | null,
  signal?: AbortSignal
): Promise<FileObject> => {
  const form = new FormData()
  if (purpose) {
    form.append('purpose', purpose)
  }
  form.append('file', file)
  const response = await request(`${ANTHROPIC_BASE_URL}/files`, {
    method: 'POST',
    headers: anthropicHeaders(apiKey, true),
    body: form,
    signal,
  })
  return (await response.json()) as FileObject
}

// v1.1.0：删除遗留的孤立注释 —— DELETE /files/{file_id} 的实现早已移除（删除在
// 服务端完成，attachments.ts 的说明文档里指了外部入口），注释却还在宣称它存在。

const hasFile = (body: CreateMessageRequest) =>
  body.messages.some(
    (message) =>
      typeof message.content !== 'string' &&
      message.content.some((block) => block.type === 'image' || block.type === 'document')
  )

/**
 * POST /anthropic/v1/messages（stream: true），逐个产出流式事件，收到 message_stop 时结束。
 * ping、保活注释与无法解析的内容不产出；中止请求时抛出 signal 的 AbortError。
 */
export async function* streamMessage(
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const response = await request(`${ANTHROPIC_BASE_URL}/messages`, {
    method: 'POST',
    headers: {
      ...anthropicHeaders(apiKey, hasFile(body)),
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  })
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw await readErrorResponse(response, 'protocol', '')
  }
  // v1.57.0：SSE 计时僵死（字节空闲 / 事件僵死 —— keep-alive 注释不救活后者）
  // 统一归入可恢复 timeout，与 OpenAI 兼容路径同一恢复语义（自动重发/如实报错）。
  try {
    for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
      let payload: unknown
      try {
        payload = JSON.parse(data)
      } catch {
        if (eventName !== 'error') {
          continue
        }
      }
      if (isErrorBody(payload)) {
        throw new ApiError('stream', payload.error.message)
      }
      if (eventName === 'error') {
        throw new ApiError('stream', data)
      }
      const event = readMessageEvent(payload)
      if (!event) {
        continue
      }
      yield event
      if (event.type === 'message_stop') {
        return
      }
    }
  } catch (error) {
    if (signal.aborted || error instanceof ApiError) {
      throw error
    }
    const message = error instanceof Error ? error.message : String(error)
    if (/SSE stream (idle|event-stall)/i.test(message)) {
      throw new ApiError('timeout', `Stream stalled (SSE ${/event-stall/i.test(message) ? 'event-stall' : 'idle'} timeout). ${message}`)
    }
    throw error
  }
  // 服务端没有提供错误内容时保持为空，不推测断流原因。
  throw new ApiError('interrupted', '')
}
