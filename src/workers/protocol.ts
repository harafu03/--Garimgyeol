import type { Encoding } from '../core/csv'
import type { ExportOptions } from '../core/files'
import type { Kind, Settings, SheetStats } from '../core/model'

export interface PreviewCell {
  col: number
  original: string
  result: string
  types: Kind[]
  changed: boolean
}
export interface Preview {
  rows: { index: number; cells: PreviewCell[] }[]
  total: number
  width: number
}
export type Request =
  | { type: 'LOAD_FILE'; name: string; buffer: ArrayBuffer; encoding: Encoding; settings: Settings }
  | { type: 'ANALYZE_FILE' | 'TRANSFORM_FILE'; settings: Settings }
  | { type: 'GET_PREVIEW'; sheetId: string; page: number; columnPage: number; filter: Kind | 'ALL' }
  | { type: 'EXPORT_FILE'; options: ExportOptions }
export type Response =
  | { type: 'PROGRESS_UPDATED'; percent: number; message: string }
  | {
      type: 'ANALYSIS_COMPLETED'
      analysis: SheetStats[]
      encoding: string
      delimiter: string
      milliseconds: number
    }
  | {
      type: 'TRANSFORM_COMPLETED'
      changed: number
      verification: { id: string; cells: number; counts: Partial<Record<Kind, number>> }[]
      milliseconds: number
    }
  | { type: 'PREVIEW_UPDATED'; preview: Preview }
  | { type: 'EXPORT_COMPLETED'; buffer: ArrayBuffer }
  | { type: 'ERROR_OCCURRED'; message: string }
export type Message<T> = T & { id: number }
