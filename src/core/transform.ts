import { limits } from '../config/app'
import {
  cellKey,
  valueText,
  type Kind,
  type Match,
  type Mode,
  type Progress,
  type Rule,
  type Settings,
  type Sheet,
  type SheetStats,
} from './model'
import type { DetectorFn } from './detect'

const fullTypes: Kind[] = [
  'RESIDENT_ID',
  'FOREIGNER_ID',
  'BUSINESS_NUMBER',
  'BANK_ACCOUNT',
  'CREDIT_CARD',
  'PASSPORT',
  'VEHICLE_NUMBER',
  'IP_ADDRESS',
  'CUSTOM',
]
const defaultMode = (kind: Kind): Mode => {
  if (kind === 'UNKNOWN' || kind === 'BIRTH_DATE') return 'KEEP'
  if (kind === 'ADDRESS') return 'REMOVE_DETAIL'
  if (kind === 'DETAIL_ADDRESS') return 'DELETE'
  return fullTypes.includes(kind) ? 'FULL_MASK' : 'PARTIAL_MASK'
}

export function resolveRule(
  settings: Settings,
  sheet: string,
  column: number,
  row: number,
  kind: Kind,
): Rule & { mode: Mode } {
  const result: Rule & { mode: Mode } = { mode: defaultMode(kind) }
  for (const rule of [
    settings.global,
    settings.types[kind],
    settings.sheets[sheet],
    settings.columns[cellKey(sheet, 0, column)],
    settings.cells[cellKey(sheet, row, column)],
  ]) {
    if (!rule) continue
    Object.assign(result, rule)
    if (!rule.mode || rule.mode === 'AUTO') {
      if (rule.mode === 'AUTO') result.mode = defaultMode(kind)
    }
  }
  return result
}

function maskText(value: string, rule: Rule, kind: Kind, full: boolean) {
  const char = Array.from(rule.mask || '*')[0]
  if (full) return value.replace(/[^\s.-]/gu, () => char)
  if (rule.start !== undefined || rule.end !== undefined) {
    const units = Array.from(value)
    const start = Math.min(units.length, Math.max(0, rule.start ?? 0))
    const end = Math.min(units.length - start, Math.max(0, rule.end ?? 0))
    return (
      units.slice(0, start).join('') +
      char.repeat(units.length - start - end) +
      units.slice(units.length - end).join('')
    )
  }
  if (kind === 'EMAIL' && value.includes('@'))
    return value.slice(0, 1) + char.repeat(4) + value.slice(value.indexOf('@'))
  if (kind === 'PHONE' || kind === 'MOBILE_PHONE') {
    const parts =
      /^((?:\+82[ -]?10|01[016789]|02|0[3-6][1-5]|070|050[2-8]|080)[ -]?)(\d{3,4})([ -]?\d{4})$/.exec(
        value,
      )
    if (parts) return parts[1] + char.repeat(parts[2].length) + parts[3]
  }
  const units = Array.from(value)
  if (kind === 'NAME' && units.length > 1)
    return (
      units[0] + char.repeat(Math.max(1, units.length - 2)) + (units.length > 2 ? units.at(-1) : '')
    )
  return char.repeat(units.length)
}

const prefixes: Partial<Record<Kind, string>> = {
  NAME: 'PERSON',
  EMAIL: 'EMAIL',
  PHONE: 'PHONE',
  MOBILE_PHONE: 'MOBILE',
  ADDRESS: 'ADDRESS',
}

export function createPseudonyms(secret: string, cryptoApi: SubtleCrypto = crypto.subtle) {
  const enc = new TextEncoder()
  const tokens = new Map<string, string>()
  const owners = new Map<string, string>()
  const counters = new Map<string, number>()
  let imported: Promise<CryptoKey> | undefined
  return async (value: string, kind: Kind, prefixInput: string | undefined, keyed: boolean) => {
    let normalized = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
    if (
      [
        'PHONE',
        'MOBILE_PHONE',
        'RESIDENT_ID',
        'FOREIGNER_ID',
        'BUSINESS_NUMBER',
        'CREDIT_CARD',
        'BANK_ACCOUNT',
      ].includes(kind)
    ) {
      if (kind === 'MOBILE_PHONE') normalized = normalized.replace(/^\+82[ -]?/, '0')
      normalized = normalized.replace(/[^\d]/g, '') || normalized
    }
    const prefix = prefixInput?.trim() || prefixes[kind] || kind
    const input = JSON.stringify([kind, normalized])
    const identity = JSON.stringify([keyed, prefix, input])
    const existing = tokens.get(identity)
    if (existing) return existing
    let token: string
    if (keyed) {
      if (!secret.trim()) throw new Error('키 기반 가명 치환에 사용할 키를 입력하세요.')
      imported ??= cryptoApi.importKey(
        'raw',
        enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      )
      const digest = new Uint8Array(await cryptoApi.sign('HMAC', await imported, enc.encode(input)))
      const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
      let length = 16
      do {
        token = prefix + '_' + hex.slice(0, length)
        length += 4
        if (length > 68 && owners.has(token))
          throw new Error('가명 식별자 충돌이 발생했습니다. 다른 키를 사용하세요.')
      } while (owners.has(token))
    } else {
      let counter = counters.get(prefix) ?? 0
      do {
        token = prefix + '_' + String(++counter).padStart(3, '0')
      } while (owners.has(token))
      counters.set(prefix, counter)
    }
    owners.set(token, identity)
    tokens.set(identity, token)
    return token
  }
}

export async function transformSheets(
  sheets: Sheet[],
  analysis: SheetStats[],
  settings: Settings,
  detect: DetectorFn,
  progress: Progress = () => {},
) {
  const pseudonym = createPseudonyms(settings.key)
  const result: Sheet[] = []
  const total = sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0)
  let processed = 0
  let changed = 0
  let characters = 0
  const types: Record<string, Kind[]> = {}
  const modified = new Set<string>()
  async function apply(value: string, rule: Rule & { mode: Mode }, kind: Kind) {
    switch (rule.mode) {
      case 'PARTIAL_MASK':
        return maskText(value, rule, kind, false)
      case 'FULL_MASK':
        return maskText(value, rule, kind, true)
      case 'DELETE':
        return ''
      case 'REPLACE':
        return rule.replacement ?? '[가림]'
      case 'PSEUDONYM':
      case 'KEYED_PSEUDONYM':
        return pseudonym(value, kind, rule.prefix, rule.mode === 'KEYED_PSEUDONYM')
      case 'REMOVE_DETAIL': {
        const region = value
          .match(/^(?:[가-힣\d·]+(?:시|도|군|구|읍|면|동|리)(?=\s)\s*){1,7}/)?.[0]
          .trim()
        return region ?? '[주소 가림]'
      }
      default:
        return value
    }
  }
  for (const [index, sheet] of sheets.entries()) {
    const rows: Sheet['rows'] = []
    const header = (settings.headers[sheet.id] ?? 1) - 1
    for (const [r, row] of sheet.rows.entries()) {
      const output = row.slice()
      for (let c = 0; c < sheet.width; c++) {
        const text = valueText(row[c])
        const key = cellKey(sheet.id, r, c)
        const ruleCell = settings.cells[key]
        const ruleCol = settings.columns[cellKey(sheet.id, 0, c)]
        const explicit = ruleCell?.kind ?? (r !== header ? ruleCol?.kind : undefined)
        const hint =
          explicit ?? (r !== header ? analysis[index].columns[c]?.kind : 'UNKNOWN') ?? 'UNKNOWN'
        let matches: Match[] = text ? detect(text, hint) : []
        const wholeCell =
          explicit || ruleCell?.mode || (r !== header && ruleCol?.mode && !matches.length)
        if (wholeCell && text)
          matches = [{ type: explicit ?? hint, start: 0, end: text.length, confidence: 100 }]
        if (matches.length) types[key] = [...new Set(matches.map((m) => m.type))]
        let outputText = ''
        if (Object.hasOwn(settings.edits, key)) outputText = settings.edits[key]
        else if (matches.length) {
          let cursor = 0
          for (const match of matches) {
            const value = text.slice(match.start, match.end)
            const rule = resolveRule(settings, sheet.id, c, r, match.type)
            outputText += text.slice(cursor, match.start)
            outputText += rule.mode === 'KEEP' ? value : await apply(value, rule, match.type)
            cursor = match.end
          }
          outputText += text.slice(cursor)
        } else outputText = text
        if (outputText.length > limits.cellLength)
          throw new Error('변환된 셀이 32,767자를 초과합니다. 치환 문자열이나 규칙을 줄이세요.')
        characters += outputText.length
        if (characters > limits.resultCharacters)
          throw new Error('변환 결과가 처리 한도를 초과했습니다.')
        if (outputText !== text) {
          output[c] = outputText || null
          changed++
          modified.add(key)
        }
      }
      rows.push(output)
      if (++processed % 500 === 0)
        progress(Math.round((85 * processed) / total), '개인정보를 변환하고 있습니다.')
    }
    result.push({ ...sheet, rows })
  }
  progress(90, '잔존 개인정보 후보를 검사하고 있습니다.')
  const verification = result.map((sheet, index) =>
    analyzeVerification(sheet, analysis[index], settings, detect),
  )
  return { sheets: result, changed, modified, types, verification }
}

function analyzeVerification(
  sheet: Sheet,
  analysis: SheetStats,
  settings: Settings,
  detect: DetectorFn,
) {
  const counts: Partial<Record<Kind, number>> = {}
  let cells = 0
  for (const [r, row] of sheet.rows.entries())
    row.forEach((value, c) => {
      const matches = detect(
        valueText(value),
        r === (settings.headers[sheet.id] ?? 1) - 1
          ? undefined
          : (settings.columns[cellKey(sheet.id, 0, c)]?.kind ?? analysis.columns[c]?.kind),
      )
      if (matches.length) cells++
      for (const match of matches) counts[match.type] = (counts[match.type] ?? 0) + 1
    })
  return { id: sheet.id, cells, counts }
}
