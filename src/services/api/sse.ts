/**
 * SSE（text/event-stream）解析，按 WHATWG 规范实现：
 * https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation
 *
 * 字节流 → UTF-8 解码 → 按 CRLF / LF / CR 切行 → 字段累积 → 空行派发事件。
 * 注释行（如服务端保活的 `: keep-alive`）直接忽略；`retry` 只对 EventSource 重连有意义，这里不处理。
 */

export type ServerSentEvent = {
  /** `event` 字段，缺省为 `message` */
  event: string
  /** 多行 `data` 以 `\n` 连接 */
  data: string
  /** 最近一次 `id` 字段 */
  lastEventId: string
}

const LINE_BREAK = /\r\n|\r|\n/g

export class ServerSentEventDecoder {
  private buffer = ''
  private data = ''
  private hasData = false
  private eventType = ''
  private lastEventId = ''

  /** 输入一段已解码的文本，返回其中完整的事件 */
  push(text: string): ServerSentEvent[] {
    this.buffer += text
    const events: ServerSentEvent[] = []
    let lineStart = 0
    LINE_BREAK.lastIndex = 0
    for (let match = LINE_BREAK.exec(this.buffer); match; match = LINE_BREAK.exec(this.buffer)) {
      // 结尾的 CR 可能是 CRLF 的前半，等下一段再判断
      if (match[0] === '\r' && LINE_BREAK.lastIndex === this.buffer.length) {
        break
      }
      const event = this.processLine(this.buffer.slice(lineStart, match.index))
      if (event) {
        events.push(event)
      }
      lineStart = LINE_BREAK.lastIndex
    }
    this.buffer = this.buffer.slice(lineStart)
    return events
  }

  /** 流结束：结尾的 CR 是完整的换行，其余未以空行结尾的事件按规范丢弃 */
  end(): ServerSentEvent[] {
    const event = this.buffer.endsWith('\r') ? this.processLine(this.buffer.slice(0, -1)) : null
    this.buffer = ''
    this.data = ''
    this.hasData = false
    this.eventType = ''
    return event ? [event] : []
  }

  private processLine(line: string): ServerSentEvent | null {
    if (line === '') {
      return this.dispatch()
    }
    if (line.startsWith(':')) {
      return null
    }
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) {
      value = value.slice(1)
    }
    switch (field) {
      case 'data':
        this.data = this.hasData ? `${this.data}\n${value}` : value
        this.hasData = true
        break
      case 'event':
        this.eventType = value
        break
      case 'id':
        if (!value.includes('\0')) {
          this.lastEventId = value
        }
        break
      default:
        break
    }
    return null
  }

  private dispatch(): ServerSentEvent | null {
    const event: ServerSentEvent | null = this.hasData
      ? { event: this.eventType || 'message', data: this.data, lastEventId: this.lastEventId }
      : null
    this.data = ''
    this.hasData = false
    this.eventType = ''
    return event
  }
}

/**
 * 逐个产出字节流中的 SSE 事件；流读完即结束。
 * 中止或调用方提前退出时取消读取以释放连接，不依赖底层网络把中止传到响应体。
 * v1.6.0（根修 M4）：读空闲超时 —— 旧实现 reader.read() 会为一条既不报错也不
 * 关闭的僵死连接永久阻塞（会话卡在 streaming，网络自动重试永不触发）。
 * 现在每个 chunk 重置计时器，超过 idleTimeoutMs 无字节即抛错（转为可恢复错误）。
 * v1.48.4（用户命令 «صلح مشكله تعليق ستريم»）：空闲上限 120s → 60s —— 僵死连接
 * 在 1 分钟内被判定（旧值用户要白等 2 分钟）；超时仍走 networkAutoRetry 自动重发
 * （timeout 属于 isRecoverableNetworkError），已收过内容则如实报错 + 可重试。
 */
export const DEFAULT_SSE_IDLE_TIMEOUT_MS = 60_000

export async function* readServerSentEvents(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
  idleTimeoutMs: number = DEFAULT_SSE_IDLE_TIMEOUT_MS
): AsyncGenerator<ServerSentEvent> {
  const reader = stream.getReader()
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const onAbort = () => {
    reader.cancel(signal?.reason).catch(() => {})
    // 唤醒可能正阻塞在 reader.read() 的等待（计时器路径）
    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
  }
  signal?.addEventListener('abort', onAbort, { once: true })
  // TextDecoder 默认会去掉开头的 BOM；stream: true 保证多字节字符跨分片时不被截断
  const textDecoder = new TextDecoder()
  const decoder = new ServerSentEventDecoder()
  let finished = false
  const idleReject = (message: string) =>
    new Promise<never>((_, reject) => {
      idleTimer = setTimeout(() => {
        idleTimer = null
        // v1.20.1（顺序修复）：必须先 reject 再 cancel —— 旧实现先 cancel，挂起的
        // reader.read() 会被 cancel 以 {done:true} 立刻结算并在 Promise.race 中抢先
        // 胜出 → 循环把「空闲超时」误判成「流正常结束」→ 静默 return（上层收到
        // interrupted / 空回复，而不是预期的可恢复超时错误）。
        reject(new Error(message))
        reader.cancel().catch(() => {})
      }, idleTimeoutMs)
    })
  try {
    for (;;) {
      // 读空闲超时：任一 chunk 到达即重置计时器
      const { done, value } = await Promise.race([
        reader.read(),
        idleReject(
          `SSE stream idle: no data received for ${Math.round(idleTimeoutMs / 1000)}s — the connection appears stalled.`
        ),
      ])
      if (idleTimer) {
        clearTimeout(idleTimer)
        idleTimer = null
      }
      if (done) {
        finished = true
        yield* decoder.push(textDecoder.decode())
        yield* decoder.end()
        return
      }
      yield* decoder.push(textDecoder.decode(value, { stream: true }))
    }
  } finally {
    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
    signal?.removeEventListener('abort', onAbort)
    if (!finished) {
      reader.cancel().catch(() => {})
    }
    reader.releaseLock()
  }
}
