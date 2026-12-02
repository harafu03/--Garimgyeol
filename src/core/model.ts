export const labels = {
  NAME: '한국인 이름',
  MOBILE_PHONE: '휴대전화',
  PHONE: '일반 전화',
  EMAIL: '이메일',
  RESIDENT_ID: '주민등록번호',
  FOREIGNER_ID: '외국인등록번호',
  ADDRESS: '주소',
  DETAIL_ADDRESS: '상세주소',
  BUSINESS_NUMBER: '사업자등록번호',
  BANK_ACCOUNT: '계좌번호',
  CREDIT_CARD: '카드번호',
  PASSPORT: '여권번호',
  VEHICLE_NUMBER: '차량번호',
  BIRTH_DATE: '생년월일',
  IP_ADDRESS: 'IP 주소',
  CUSTOM: '사용자 정의',
  UNKNOWN: '미분류',
} as const
export type Kind = keyof typeof labels
export const sensitiveIdentifiers: Kind[] = ['BUSINESS_NUMBER', 'IP_ADDRESS']
export const modes = {
  AUTO: '기본 정책',
  KEEP: '유지',
  PARTIAL_MASK: '부분 마스킹',
  FULL_MASK: '전체 마스킹',
  DELETE: '삭제',
  REPLACE: '문자열 치환',
  PSEUDONYM: '가명 치환',
  KEYED_PSEUDONYM: '키 기반 가명',
  REMOVE_DETAIL: '상세주소 제거',
} as const
export type Mode = keyof typeof modes
export type Value = string | number | boolean | Date | null
export interface Sheet {
  id: string
  name: string
  rows: Value[][]
  width: number
  hidden: boolean
  hiddenRows: number[]
  hiddenColumns: number[]
  warnings: string[]
}
export interface Workbook {
  sheets: Sheet[]
  delimiter: string
  encoding: string
}
export interface Match {
  type: Kind
  start: number
  end: number
  confidence: number
}
export interface Column {
  name: string
  kind: Kind
  confidence: number
  samples: string[]
}
export interface SheetStats {
  id: string
  name: string
  hidden: boolean
  hiddenRows: number
  hiddenColumns: number
  rows: number
  columns: Column[]
  scanned: number
  detected: number
  occurrences: number
  review: number
  counts: Partial<Record<Kind, number>>
  warnings: string[]
}
export interface Rule {
  mode?: Mode
  kind?: Kind
  mask?: string
  replacement?: string
  prefix?: string
  start?: number
  end?: number
}
export interface Settings {
  headers: Record<string, number>
  columns: Record<string, Rule>
  cells: Record<string, Rule>
  sheets: Record<string, Rule>
  types: Partial<Record<Kind, Rule>>
  global: Rule
  custom: string
  key: string
  edits: Record<string, string>
}
export const newSettings = (): Settings => ({
  headers: {},
  columns: {},
  cells: {},
  sheets: {},
  types: {},
  global: {},
  custom: '',
  key: '',
  edits: {},
})
export const valueText = (value: Value | undefined): string =>
  value instanceof Date ? value.toISOString() : String(value ?? '')
export const cellKey = (sheet: string, row: number, col: number) => `${sheet}:${row}:${col}`
export type Progress = (percent: number, message: string) => void
