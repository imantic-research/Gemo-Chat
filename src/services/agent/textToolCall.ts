/**
 * v1.24.2（text tool-call root fix · نصي أداة استدعاء محلّل الجذر）：
 * بعض النماذج المدرَّبة على بروتوكول أدوات نصي (MiMo v2.6 وغيرها، عبر بوابات
 * لا تحوّل استدعاءاتها إلى tool_calls منظمة) تكتب الاستدعاء داخل نص الردّ نفسه:
 *
 *   <tool_call><function=list_project_files><parameter=path>.</parameter></function></tool_call>
 *   <tool_call>{"name": "list_project_files", "arguments": {"path": "."}}</tool_call>
 *
 * الحلقة القديمة كانت تتعامل مع النص كله كجواب نهائي → العلامات الخام تُعرض
 * للمستخدم حرفيًا ولا يُنفَّذ شيء (النموذج «يقول إنه سيعمل» ولا يعمل).
 * هذا المحلّل هو الجذر الوحيد للعلاج:
 * - يستخرج الاستدعاءات من نص الردّ (الصيغتان A وB أعلاه، استدعاءات متعددة،
 *   تسامح مع الاقتطاع — إغلاق مفقود للوسوم)؛
 * - يتجاهل ما داخل أسوار كود ``` تمامًا (مثال توثيقي لا يُنفَّذ أبدًا)؛
 * - يعيد النص المنظَّف (العلامات الخام تُزال من الردّ الظاهر)؛
 * - الاستدعاءات الناتجة تدخل مسار التنفيذ المنظَّم نفسه (AgentToolCall) —
 *   الأداة الصحيحة تُنفَّذ، والاسم المخترع يصطدم برسالة «unknown tool»
 *   الموجِّهة فيعيد النموذج المحاولة بالاسم الصحيح.
 */

import type { AgentToolCall } from '../api/types.js'
import { repairModelJson } from './jsonRepair.js'

/** صيغة A: <tool_call> <function=NAME> <parameter=KEY>VALUE</parameter>… </function> </tool_call> */
/** تسامح الاقتطاع: </function> أو </tool_call> المفقود في نهاية البث يُقبَل (يُنهى بنهاية النص) */
const FUNC_CALL_RE = /<tool_call>\s*<function=([^>]*)>([\s\S]*?)(?:<\/function>\s*(?:<\/tool_call>|(?=\S)|$)|(?=$))/gi
const PARAM_RE = /<parameter=([^>]*)>([\s\S]*?)(?:<\/parameter>|(?=<\/function>)|$)/gi
/**
 * صيغة C (حية من v1.24.2 E2E): <function=NAME> بلا غلاف <tool_call> — نمط
 * apply_patch الخام (<function=apply_patch><parameter=diff>*** Begin Patch…) —
 * اسم يجب أن يبدو كاسم أداة حقيقي، والمناطق المستهلكة من الصيغتين A/B تُستثنى.
 */
const BARE_FUNC_RE = /<function=([A-Za-z][A-Za-z0-9_.-]{1,63})>([\s\S]*?)(?:<\/function>\s*(?:<\/tool_call>|(?=\S)|$)|(?=$))/gi

/** هل يبدو النص اسم أداة مشروع (حارس ضد الإيجابيات الخاطئة للصيغة العارية)؟ */
const looksLikeToolName = (name: string): boolean => /^[A-Za-z][A-Za-z0-9_.-]{1,63}$/.test(name)

/** أسوار كود: المحتوى داخل ``` أو ~~~ مثال/توثيق */
const FENCE_RE = /(?:```|~~~)[^\n]*\n[\s\S]*?(?:(?:```|~~~)|$)/g

/**
 * v1.24.3: تفرقة السور العارية عن المُعلَّمة. السور المُعلَّم (```html) توثيق —
 * محصَّن تمامًا. السور العاري (``` بلا لغة) الذي يحتوي علامات استدعاء أدوات هو
 * «اقتباس تسريب» حي (لقطة الإنتاج: صدى الخطأ مقتبس داخل سور عاري ظهر خامًا) —
 * يُفحص ويُنظَّف بالكامل. بدون هذا التفريق يبقى التسريب ظاهرًا للمستخدم.
 */
type Segment = { code: boolean; bareFence: boolean; text: string; start: number }

/** تقسيم النص إلى مقاطع (كود/نثر) مع إحداثياتها المطلقة */
const splitByFences = (text: string): Segment[] => {
  const segments: Segment[] = []
  let last = 0
  for (const match of text.matchAll(FENCE_RE)) {
    const opening = (match[0] ?? '').split('\n')[0] ?? ''
    const bareFence = /^(```|~~~)\s*$/.test(opening)
    if (match.index > last) {
      segments.push({ code: false, bareFence: false, text: text.slice(last, match.index), start: last })
    }
    segments.push({ code: true, bareFence, text: match[0], start: match.index ?? 0 })
    last = (match.index ?? 0) + match[0].length
  }
  if (last < text.length) {
    segments.push({ code: false, bareFence: false, text: text.slice(last), start: last })
  }
  return segments.length > 0 ? segments : [{ code: false, bareFence: false, text, start: 0 }]
}

/** قيمة الوسم النصية → JSON حقيقي إن كانت كائن/مصفوفة صالحة، وإلا سلسلة كما هي */
const coerceParameterValue = (raw: string): unknown => {
  const value = raw.trim()
  if (/^[{[]/.test(value)) {
    try {
      return JSON.parse(value) as unknown
    } catch {
      // v1.24.3: JSON معطوب بنمط النموذج (اقتباسات داخلية غير مرقأة) — إصلاح متسامح
      const repaired = repairModelJson(value)
      if (repaired !== undefined && typeof repaired === 'object' && repaired !== null) {
        return repaired
      }
      /* ليست JSON قابلة للإصلاح — تبقى سلسلة */
    }
  }
  return raw
}

/** استخراج معاملات الصيغة A → JSON arguments نصي */
const parseFunctionParams = (body: string): string => {
  const params: Record<string, unknown> = {}
  for (const match of body.matchAll(PARAM_RE)) {
    const key = (match[1] ?? '').trim()
    if (key) {
      params[key] = coerceParameterValue(match[2] ?? '')
    }
  }
  return JSON.stringify(params)
}

/** استخراج JSON متوازن الأقواس (تقفز غير الجشعة فوق التداخل) من بداية position */
const extractBalancedJson = (text: string, openIndex: number): string | null => {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = openIndex; i < text.length; i += 1) {
    const char = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }
    if (char === '"') {
      inString = true
    } else if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return text.slice(openIndex, i + 1)
      }
    }
  }
  return null
}

let textCallSeq = 0

export type TextToolCallScan = {
  /** الاستدعاءات المستخرجة (جاهزة لمسار التنفيذ المنظَّم) */
  calls: AgentToolCall[]
  /** النص بعد إزالة مناطق الاستدعاء الخام (الأسوار تُحفظ كما هي) */
  cleaned: string
}

/**
 * الفحص الوحيد: استخراج الاستدعاءات النصية من الردّ + تنظيف الردّ من العلامات.
 * لا شيء يُنفَّذ هنا — النتيجة تُمرَّر للمستهلك (حلقة الوكيل) ليقرر التنفيذ.
 */
export const scanTextToolCalls = (text: string): TextToolCallScan => {
  const calls: AgentToolCall[] = []
  const regions: [number, number][] = []
  for (const segment of splitByFences(text)) {
    // v1.24.3: السور المُعلَّم (```html) توثيق — محصّن تمامًا. السور العاري
    // الذي يحمل استدعاءات حقيقية يُفحص أدناه ويُزال كاملًا عند العثور عليها.
    if (segment.code && !segment.bareFence) {
      continue
    }
    const callsBeforeSegment = calls.length
    // الصيغة B أولًا (JSON) — ثم الصيغة A (function=/parameter=) على المتبقي
    const consumed = new Set<[number, number]>()
    for (const match of segment.text.matchAll(/\s*(?=\{)/gi)) {
      const openIndex = (match.index ?? 0) + match[0].length
      const json = extractBalancedJson(segment.text, openIndex)
      if (!json) {
        continue
      }
      // v1.24.3: JSON معطوب بنمط النموذج (اقتباسات داخلية غير مرقأة في محتوى
      // write_file) — الإصلاح المتسامح يكسر حلقة الرفض/الصدى من جذرها
      let parsed: { name?: unknown; arguments?: unknown } | undefined
      try {
        parsed = JSON.parse(json) as { name?: unknown; arguments?: unknown }
      } catch {
        const repaired = repairModelJson(json)
        parsed =
          repaired && typeof repaired === 'object' && !Array.isArray(repaired)
            ? (repaired as { name?: unknown; arguments?: unknown })
            : undefined
      }
      if (!parsed) {
        continue
      }
      const name = typeof parsed.name === 'string' ? parsed.name.trim() : ''
      if (!name) {
        continue
      }
      // v1.24.3: حارس التكرار — مطابقة عرض صفري لنفس القوس (أو JSON متداخل
      // سبق استخراجه) لا تدفع الاستدعاء مرتين: التداخل مع أي منطقة مكتشفة يُتخطى
      const startHere = match.index ?? 0
      const endHere = openIndex + json.length
      if (regions.some(([rStart, rEnd]) => startHere < rEnd && rStart < endHere)) {
        continue
      }
        const args =
          typeof parsed.arguments === 'string'
            ? parsed.arguments
            : JSON.stringify(parsed.arguments ?? {})
        textCallSeq += 1
        calls.push({ id: `textcall_${Date.now()}_${textCallSeq}`, name, arguments: args })
        const end = openIndex + json.length
        consumed.add([match.index ?? 0, end])
        regions.push([segment.start + (match.index ?? 0), segment.start + end])
    }
    for (const match of segment.text.matchAll(FUNC_CALL_RE)) {
      const start = match.index ?? 0
      const end = start + match[0].length
      const overlapping = [...consumed].some(([cStart, cEnd]) => start < cEnd && cStart < end)
      if (overlapping) {
        continue
      }
      const name = (match[1] ?? '').trim()
      if (!name) {
        continue
      }
      textCallSeq += 1
      calls.push({
        id: `textcall_${Date.now()}_${textCallSeq}`,
        name,
        arguments: parseFunctionParams(match[2] ?? ''),
      })
      consumed.add([start, end])
      regions.push([segment.start + start, segment.start + end])
    }
    // الصيغة C: <function=NAME> عارية بلا غلاف — آخر أولوية (كل ما استهلكته A/B يُستثنى)
    for (const match of segment.text.matchAll(BARE_FUNC_RE)) {
      const start = match.index ?? 0
      const end = start + match[0].length
      const overlapping = [...consumed].some(([cStart, cEnd]) => start < cEnd && cStart < end)
      if (overlapping) {
        continue
      }
      const name = (match[1] ?? '').trim()
      // إثبات استدعاء حقيقي: وجود وسوم معاملات — نثر عادي يذكر <function=x> بلا
      // معاملات يُترك كما هو (لا تنفيذ، لا إزالة نص المستخدم)
      if (!looksLikeToolName(name) || !/<parameter=/i.test(match[2] ?? '')) {
        continue
      }
      textCallSeq += 1
      calls.push({
        id: `textcall_${Date.now()}_${textCallSeq}`,
        name,
        arguments: parseFunctionParams(match[2] ?? ''),
      })
      regions.push([segment.start + start, segment.start + end])
    }
    // v1.24.3: سور عاري أفرَد استدعاءات حقيقية = اقتباس تسريب كامل — يُزال
    // بأسواره (لا يبقى قشرة سور فارغة في الردّ الظاهر)
    if (segment.code && segment.bareFence && calls.length > callsBeforeSegment) {
      regions.push([segment.start, segment.start + segment.text.length])
    }
  }
  // التنظيف: إزالة المناطق المكتشفة فقط (نثر الاستدعاء) — كل ما عداه يبقى حرفيًا
  let cleaned = text
  if (regions.length > 0) {
    let result = ''
    let cursor = 0
    for (const [start, end] of [...regions].sort((a, b) => a[0] - b[0])) {
      if (start < cursor) {
        continue
      }
      result += text.slice(cursor, start)
      cursor = end
    }
    result += text.slice(cursor)
    // فواصل ذيل متسربة بعد الإزالة (مسافات/أسطر فارغة قبل نهاية الردّ)
    cleaned = result.replace(/\n{3,}$/, '\n\n')
  }
  return { calls, cleaned }
}
