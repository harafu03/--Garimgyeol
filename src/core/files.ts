import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { limits } from '../config/app'
import { readCsv, type Encoding } from './csv'
import { readXlsx } from './xlsx'
import { valueText, type Sheet, type Value } from './model'

export async function readFile(name: string, buffer: ArrayBuffer, encoding: Encoding) {
  if (buffer.byteLength === 0) throw new Error('비어 있는 파일입니다.')
  if (buffer.byteLength > limits.bytes) throw new Error('20 MB 이하의 파일을 선택하세요.')
  const bytes = new Uint8Array(buffer)
  if (/\.xlsx$/i.test(name)) return readXlsx(bytes)
  if (/\.csv$/i.test(name)) return readCsv(bytes, encoding)
  throw new Error('XLSX 또는 CSV 파일을 선택하세요.')
}

export function safeCsvCell(value: Value | undefined): string | number | boolean {
  if (typeof value === 'number' || typeof value === 'boolean') return value
  const text = valueText(value)
  if (/^-\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) return text
  const prefix = text.match(/^[\s\p{Cc}\p{Cf}]*/u)?.[0] ?? ''
  return /[\t\r\n]/.test(prefix) || /^[=+@\-＝＋＠－]/.test(text.slice(prefix.length))
    ? "'" + text
    : text
}

export interface ExportOptions {
  format: 'csv' | 'xlsx'
  sheetId: string
  includeHidden: boolean
  includeHiddenCells: boolean
}

export async function exportResult(
  sheets: Sheet[],
  delimiter: string,
  options: ExportOptions,
): Promise<ArrayBuffer> {
  const available = sheets.filter((sheet) => !sheet.hidden || options.includeHidden)
  if (!available.length) throw new Error('내보낼 시트를 선택하세요.')
  const data = (sheet: Sheet) => {
    const hiddenRows = new Set(options.includeHiddenCells ? [] : sheet.hiddenRows)
    const hiddenColumns = new Set(options.includeHiddenCells ? [] : sheet.hiddenColumns)
    const columns = Array.from({ length: sheet.width }, (_, i) => i).filter(
      (i) => !hiddenColumns.has(i),
    )
    return sheet.rows.flatMap((row, i) =>
      hiddenRows.has(i) ? [] : [columns.map((col) => row[col] ?? null)],
    )
  }
  if (options.format === 'csv') {
    const sheet = available.find(({ id }) => id === options.sheetId)
    if (!sheet) throw new Error('CSV로 내보낼 시트를 선택하세요.')
    return new TextEncoder().encode(
      '\ufeff' +
        Papa.unparse(
          data(sheet).map((row) => row.map(safeCsvCell)),
          { delimiter },
        ),
    ).buffer
  }
  const target = new ExcelJS.Workbook()
  target.creator = 'DataMask KR'
  // Generic worksheet names prevent leaking identifiers embedded in source tab names.
  for (const sheet of available) {
    const worksheet = target.addWorksheet('Sheet ' + sheet.id)
    worksheet.addRows(data(sheet))
  }
  const output = await target.xlsx.writeBuffer()
  return Uint8Array.from(new Uint8Array(output as unknown as ArrayBuffer)).buffer
}
