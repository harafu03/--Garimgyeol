import Papa from 'papaparse'
import { limits } from '../config/app'
import type { Workbook } from './model'

export type Encoding = 'auto' | 'utf-8' | 'euc-kr'

export function readCsv(bytes: Uint8Array<ArrayBuffer>, encoding: Encoding): Workbook {
  if (bytes.includes(0)) throw new Error('CSV 텍스트에서 바이너리 데이터가 발견되었습니다.')
  let used = encoding === 'auto' ? 'utf-8' : encoding
  let input: string
  try {
    input = new TextDecoder(used, { fatal: true }).decode(bytes)
  } catch {
    if (encoding !== 'auto') throw new Error('선택한 인코딩으로 파일을 읽을 수 없습니다.')
    used = 'euc-kr'
    try {
      input = new TextDecoder(used, { fatal: true }).decode(bytes)
    } catch {
      throw new Error('UTF-8 또는 CP949 형식의 CSV 파일을 선택하세요.')
    }
  }
  const rows: string[][] = []
  let width = 0
  let delimiter = ','
  let failure = ''
  Papa.parse<string[]>(input, {
    delimitersToGuess: [',', '\t', ';'],
    step(result, parser) {
      const row = result.data
      if (result.errors.some((error) => error.type === 'Quotes'))
        failure = 'CSV 따옴표 구조가 손상되었습니다.'
      width = Math.max(width, row.length)
      if (
        width > limits.columns ||
        rows.length >= limits.rows + 1 ||
        width * (rows.length + 1) > limits.cells + limits.columns
      )
        failure = 'CSV 데이터가 처리 한도를 초과했습니다.'
      if (row.some((value) => value.length > limits.cellLength))
        failure = '셀 문자열이 너무 깁니다.'
      if (failure) {
        parser.abort()
        return
      }
      delimiter = result.meta.delimiter || delimiter
      rows.push(row)
    },
  })
  if (failure) throw new Error(failure)
  if (/[\r\n]$/.test(input) && rows.at(-1)?.length === 1 && rows.at(-1)?.[0] === '') rows.pop()
  if (rows.length > limits.rows || rows.length * width > limits.cells)
    throw new Error('CSV 데이터가 처리 한도를 초과했습니다.')
  if (!rows.some((row) => row.some((value) => value.trim())))
    throw new Error('데이터가 없는 CSV입니다.')
  return {
    delimiter,
    encoding: used,
    sheets: [
      {
        id: '1',
        name: 'CSV',
        rows,
        width,
        hidden: false,
        hiddenRows: [],
        hiddenColumns: [],
        warnings: [],
      },
    ],
  }
}
