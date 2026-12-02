import { RE2JS } from 're2js'
import { limits, scoring } from '../config/app'
import {
  valueText,
  type Kind,
  type Match,
  type Settings,
  type Sheet,
  type SheetStats,
} from './model'

export const normalizeHeader = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const headers: Partial<Record<Kind, string>> = {
  NAME: '이름 성명 고객명 주문자 수령인 담당자 name fullname customername recipient',
  MOBILE_PHONE: '연락처 휴대폰 핸드폰 휴대전화 휴대전화번호 mobile mobilephone cellphone',
  PHONE: '전화번호 전화 일반전화 phone telephone phonenumber',
  EMAIL: '이메일 이메일주소 email emailaddress 메일 전자우편',
  ADDRESS: '주소 배송지 배송주소 address shippingaddress',
  DETAIL_ADDRESS: '상세주소 주소2 address2 detailaddress',
  RESIDENT_ID: '주민번호 주민등록번호 residentid rrn',
  FOREIGNER_ID: '외국인등록번호 foreignerid',
  BUSINESS_NUMBER: '사업자번호 사업자등록번호 businessnumber businessregistrationnumber',
  BANK_ACCOUNT: '계좌번호 계좌 accountnumber bankaccount',
  CREDIT_CARD: '카드번호 신용카드번호 cardnumber creditcard',
  PASSPORT: '여권번호 passport passportnumber',
  VEHICLE_NUMBER: '차량번호 자동차번호 platenumber',
  BIRTH_DATE: '생년월일 생일 birthdate dateofbirth dob',
  IP_ADDRESS: 'ip ip주소 ipaddress',
}
const byHeader = new Map(
  Object.entries(headers).flatMap(([kind, words]) =>
    words.split(' ').map((word) => [word, kind as Kind] as const),
  ),
)
const surnames =
  /^(?:남궁|황보|제갈|선우|독고|사공|서문|동방|[김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕옥육인맹제모탁국어은편용예봉빈경사부감복태목형])/u
const commonWords = new Set([
  '서울',
  '고객',
  '사과',
  '한국',
  '주소',
  '전화',
  '관리자',
  '주문자',
  '담당자',
  '홍보',
  '안내',
  '성명',
  '이름',
])
const isName = (value: string) =>
  /^[가-힣]{2,5}$/.test(value) && surnames.test(value) && !commonWords.has(value)
const digit = (value: string) => value.replace(/\D/g, '')
const luhn = (value: string) =>
  [...digit(value)].reverse().reduce((total, ch, i) => {
    const n = Number(ch) * (i % 2 ? 2 : 1)
    return total + (n > 9 ? n - 9 : n)
  }, 0) %
    10 ===
  0
const business = (value: string) => {
  const d = [...digit(value)].map(Number)
  return (
    (10 -
      (([1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((n, weight, i) => n + d[i] * weight, 0) +
        Math.floor((d[8] * 5) / 10)) %
        10)) %
      10 ===
    d[9]
  )
}
const resident = (value: string) => {
  const d = [...digit(value)].map(Number)
  return (
    (11 - (d.slice(0, 12).reduce((n, curr, i) => n + curr * ((i % 8) + 2), 0) % 11)) % 10 === d[12]
  )
}
const validDate = (year: number, month: number, day: number) => {
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}
const dateId = (value: string) => {
  const d = digit(value)
  return validDate(
    (/[1256]/.test(d[6]) ? 1900 : 2000) + Number(d.slice(0, 2)),
    Number(d.slice(2, 4)),
    Number(d.slice(4, 6)),
  )
}
interface Detector {
  type: Kind
  pattern: RegExp
  validate?: (value: string) => boolean
  checksum?: (value: string) => boolean
  hint?: boolean
}
const detectors: Detector[] = [
  { type: 'EMAIL', pattern: /(?<![\w.*%+-])[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/gi },
  {
    type: 'MOBILE_PHONE',
    pattern: /(?<![\d-])(?:01[016789][ -]?|\+82[ -]?10[ -]?)\d{3,4}[ -]?\d{4}(?![\d-])/g,
  },
  {
    type: 'PHONE',
    pattern: /(?<![\d-])(?:02|0[3-6][1-5]|070|050[2-8]|080)[ -]?\d{3,4}[ -]?\d{4}(?![\d-])/g,
  },
  {
    type: 'RESIDENT_ID',
    pattern: /(?<!\d)\d{6}[ -]?[1-4]\d{6}(?!\d)/g,
    validate: dateId,
    checksum: resident,
  },
  { type: 'FOREIGNER_ID', pattern: /(?<!\d)\d{6}[ -]?[5-8]\d{6}(?!\d)/g, validate: dateId },
  {
    type: 'ADDRESS',
    pattern:
      /(?<![가-힣])(?:서울|부산|대구|인천|광주|대전|울산|세종|제주|경기|강원|충북|충남|전북|전남|경북|경남|충청[남북]|전라[남북]|경상[남북])(?:특별자치도|특별자치시|특별시|광역시|도)?(?:[ \t]+[가-힣\d·]{1,25}(?:시|군|구|읍|면|동|리)){0,6}[ \t]+[가-힣\d·]{1,30}(?:대로|로|길|동|리)[ \t]+\d{1,5}(?:-\d{1,5})?(?:번지)?(?:[ ,]+(?:[가-힣A-Z\d-]{1,15}(?:동|층|호)|지하[ \t]?\d+)){0,4}/g,
  },
  {
    type: 'ADDRESS',
    pattern:
      /^(?:[가-힣]{1,20}(?:시|군|구|읍|면|동|리)[ \t]+){0,5}[가-힣\d·]{1,30}(?:대로|로|길|동|리)[ \t]+\d{1,5}(?:-\d{1,5})?(?:번지)?(?:[ ,]+[가-힣A-Z\d-]{1,15}(?:동|층|호)){0,4}$/g,
    hint: true,
  },
  {
    type: 'DETAIL_ADDRESS',
    pattern:
      /(?<![\d가-힣])(?:[A-Z]?\d{1,5}동[ \t]*)?(?:\d{1,5}호|지하[ \t]?\d{1,3}층|\d{1,3}층)(?![가-힣\d])/g,
  },
  { type: 'BUSINESS_NUMBER', pattern: /(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g, checksum: business },
  { type: 'BUSINESS_NUMBER', pattern: /^\d{10}$/g, checksum: business, hint: true },
  { type: 'CREDIT_CARD', pattern: /(?<![\d-])(?:\d{4}[ -]){3}\d{4}(?![\d-])/g, checksum: luhn },
  { type: 'CREDIT_CARD', pattern: /^\d{13,19}$/g, checksum: luhn, hint: true },
  {
    type: 'BANK_ACCOUNT',
    pattern: /^[\d -]{8,24}$/g,
    validate: (v) => digit(v).length >= 8 && digit(v).length <= 18,
    hint: true,
  },
  { type: 'PASSPORT', pattern: /\b[A-Z]\d{3}[A-Z\d]\d{4}\b/g, hint: true },
  { type: 'VEHICLE_NUMBER', pattern: /(?<!\d)\d{2,3}[가-힣][ \t]?\d{4}(?!\d)/g },
  {
    type: 'BIRTH_DATE',
    pattern: /^(?:19|20)\d{2}[.\-/ ]?\d{2}[.\-/ ]?\d{2}(?:T00:00:00\.000Z)?$/g,
    validate: (v) => {
      const d = digit(v)
      return validDate(+d.slice(0, 4), +d.slice(4, 6), +d.slice(6, 8))
    },
    hint: true,
  },
  {
    type: 'IP_ADDRESS',
    pattern: /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g,
    validate: (v) => v.split('.').every((part) => +part <= 255),
  },
]

export function buildDetector(custom = '') {
  if (custom.length > 256) throw new Error('사용자 패턴은 256자 이하여야 합니다.')
  let expression: RE2JS | undefined
  try {
    if (custom) expression = RE2JS.compile(custom)
  } catch {
    throw new Error('지원하지 않는 정규표현식입니다. 역참조와 전후방 탐색은 사용할 수 없습니다.')
  }
  const cache = new Map<string, Match[]>()
  return (text: string, hint: Kind = 'UNKNOWN'): Match[] => {
    if (!text || !text.trim()) return []
    const key = hint + '\0' + text
    const cached = cache.get(key)
    if (cached) return cached
    const matches: Match[] = []
    for (const item of detectors) {
      if (item.hint && hint !== item.type) continue
      item.pattern.lastIndex = 0
      for (const m of text.matchAll(item.pattern)) {
        if (item.validate && !item.validate(m[0])) continue
        matches.push({
          type: item.type,
          start: m.index,
          end: m.index + m[0].length,
          confidence:
            (item.checksum ? 80 + (item.checksum(m[0]) ? scoring.checksum : 0) : scoring.pattern) +
            (hint === item.type ? 5 : 0),
        })
      }
    }
    const trimmed = text.trim()
    if (hint === 'NAME' && isName(trimmed))
      matches.push({
        type: 'NAME',
        start: text.indexOf(trimmed),
        end: text.indexOf(trimmed) + trimmed.length,
        confidence: 80,
      })
    if (expression && text.length <= limits.customInput) {
      const matcher = expression.matcher(text)
      while (matcher.find()) {
        if (matcher.end() > matcher.start())
          matches.push({
            type: 'CUSTOM',
            start: matcher.start(),
            end: matcher.end(),
            confidence: 95,
          })
      }
    }
    const selected: Match[] = []
    // Choose non-overlapping intervals in a single pass, including overlapping custom patterns.
    matches.sort((a, b) => a.start - b.start || b.end - a.end || b.confidence - a.confidence)
    for (const match of matches) {
      if (!selected.length || match.start >= selected[selected.length - 1].end) selected.push(match)
    }
    if (cache.size < 8000 && text.length <= 256) cache.set(key, selected)
    return selected
  }
}
export type DetectorFn = ReturnType<typeof buildDetector>

export function analyzeSheet(
  sheet: Sheet,
  settings: Settings,
  detect: DetectorFn,
  progress?: (fraction: number) => void,
): SheetStats {
  const header = settings.headers[sheet.id] ?? 1
  const columns = Array.from({ length: sheet.width }, (_, i) => {
    const name = header ? valueText(sheet.rows[header - 1]?.[i]) || `열 ${i + 1}` : `열 ${i + 1}`
    const hint = byHeader.get(normalizeHeader(name)) ?? 'UNKNOWN'
    const totals = new Map<Kind, number>()
    const samples: string[] = []
    let nonempty = 0
    for (const [row, values] of sheet.rows.entries()) {
      if (row === header - 1) continue
      const text = valueText(values[i])
      if (!text.trim()) continue
      nonempty++
      if (samples.length < 3 && !samples.includes(text.slice(0, 120)))
        samples.push(text.slice(0, 120))
      for (const type of new Set(
        detect(text, hint)
          .filter(
            (match) =>
              text.slice(0, match.start).trim() === '' && text.slice(match.end).trim() === '',
          )
          .map((match) => match.type),
      ))
        totals.set(type, (totals.get(type) ?? 0) + 1)
    }
    progress?.((0.6 * (i + 1)) / sheet.width)
    const [candidate, total] = [...totals].sort((a, b) => b[1] - a[1])[0] ?? ['UNKNOWN', 0]
    const kind = hint === 'UNKNOWN' ? candidate : hint
    const confidence =
      hint === 'UNKNOWN'
        ? Math.round((scoring.pattern * total) / Math.max(nonempty, 1))
        : Math.round(
            scoring.header +
              (scoring.hintedPattern * (totals.get(hint) ?? 0)) / Math.max(nonempty, 1),
          )
    return {
      name,
      kind: confidence >= scoring.minimum ? kind : ('UNKNOWN' as Kind),
      confidence,
      samples,
    }
  })
  let scanned = 0,
    detected = 0,
    occurrences = 0,
    review = 0,
    customSkipped = 0
  const counts: SheetStats['counts'] = {}
  for (const [r, row] of sheet.rows.entries()) {
    if (r % 1000 === 0) progress?.(0.6 + (0.4 * r) / sheet.rows.length)
    row.forEach((value, i) => {
      const text = valueText(value)
      if (!text.trim()) return
      scanned++
      if (settings.custom && text.length > limits.customInput) customSkipped++
      const matches = detect(text, r === header - 1 ? undefined : columns[i]?.kind)
      if (matches.length) detected++
      for (const match of matches) {
        occurrences++
        counts[match.type] = (counts[match.type] ?? 0) + 1
        if (match.confidence < scoring.review || match.type === 'BIRTH_DATE') review++
      }
    })
  }
  const warnings = [...sheet.warnings]
  if (customSkipped)
    warnings.push(`긴 셀 ${customSkipped}개에는 사용자 정의 패턴을 적용하지 않았습니다.`)
  return {
    id: sheet.id,
    name: sheet.name,
    hidden: sheet.hidden,
    hiddenRows: sheet.hiddenRows.length,
    hiddenColumns: sheet.hiddenColumns.length,
    rows: sheet.rows.length,
    columns,
    scanned,
    detected,
    occurrences,
    review,
    counts,
    warnings,
  }
}
