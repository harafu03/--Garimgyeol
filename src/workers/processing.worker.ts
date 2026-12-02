import { limits } from '../config/app'
import { analyzeSheet, buildDetector } from '../core/detect'
import { exportResult, readFile } from '../core/files'
import { cellKey, valueText, type Workbook, type Settings, type SheetStats } from '../core/model'
import { transformSheets } from '../core/transform'
import type { Message, Preview, Request, Response } from './protocol'

let book: Workbook | undefined
let analysis: SheetStats[] = []
let result: Awaited<ReturnType<typeof transformSheets>> | undefined
let busy = false
let cachedDetector: { pattern: string; run: ReturnType<typeof buildDetector> } | undefined
function getDetector(pattern: string) {
  if (cachedDetector?.pattern !== pattern) cachedDetector = { pattern, run: buildDetector(pattern) }
  return cachedDetector.run
}

self.onmessage = async ({ data }: MessageEvent<Message<Request>>) => {
  const send = (response: Response, transfer: Transferable[] = []) =>
    self.postMessage({ ...response, id: data.id }, { transfer })
  if (busy) {
    send({ type: 'ERROR_OCCURRED', message: '다른 작업이 진행 중입니다.' })
    return
  }
  busy = true
  const start = performance.now()
  const progress = (percent: number, message: string) =>
    send({ type: 'PROGRESS_UPDATED', percent, message })
  function analyze(settings: Settings) {
    if (!book) throw new Error('먼저 파일을 선택하세요.')
    const detector = getDetector(settings.custom)
    result = undefined
    analysis = book.sheets.map((sheet, index, sheets) => {
      progress(
        30 + Math.round((65 * index) / sheets.length),
        `${index + 1}/${sheets.length} 시트를 검사하고 있습니다.`,
      )
      return analyzeSheet(sheet, settings, detector, (fraction) => {
        progress(
          30 + Math.round((65 * (index + fraction)) / sheets.length),
          `${index + 1}/${sheets.length} 시트를 검사하고 있습니다.`,
        )
      })
    })
    send({
      type: 'ANALYSIS_COMPLETED',
      analysis,
      encoding: book.encoding,
      delimiter: book.delimiter,
      milliseconds: performance.now() - start,
    })
  }
  try {
    switch (data.type) {
      case 'LOAD_FILE':
        progress(15, '파일 형식을 확인하고 읽고 있습니다.')
        book = await readFile(data.name, data.buffer, data.encoding)
        analyze(data.settings)
        break
      case 'ANALYZE_FILE':
        analyze(data.settings)
        break
      case 'TRANSFORM_FILE': {
        if (!book) throw new Error('먼저 파일을 선택하세요.')
        result = undefined
        progress(5, '변환 정책을 적용하고 있습니다.')
        result = await transformSheets(
          book.sheets,
          analysis,
          data.settings,
          getDetector(data.settings.custom),
          progress,
        )
        send({
          type: 'TRANSFORM_COMPLETED',
          changed: result.changed,
          verification: result.verification,
          milliseconds: performance.now() - start,
        })
        break
      }
      case 'GET_PREVIEW': {
        const sheet = book?.sheets.find((item) => item.id === data.sheetId)
        if (!sheet) throw new Error('시트를 찾을 수 없습니다.')
        const transformed = result?.sheets.find((item) => item.id === data.sheetId)
        const matches = (r: number) =>
          data.filter === 'ALL' ||
          Array.from({ length: sheet.width }, (_, c) =>
            result?.types[cellKey(sheet.id, r, c)]?.includes(
              data.filter as Exclude<typeof data.filter, 'ALL'>,
            ),
          ).some(Boolean)
        const indices = Array.from(sheet.rows.keys()).filter(matches)
        const columns = Array.from({ length: sheet.width }, (_, col) => col).slice(
          data.columnPage * 12,
          (data.columnPage + 1) * 12,
        )
        const rows: Preview['rows'] = indices
          .slice(data.page * limits.preview, (data.page + 1) * limits.preview)
          .map((index) => ({
            index,
            cells: columns.map((col) => {
              const key = cellKey(sheet.id, index, col)
              const original = valueText(sheet.rows[index][col])
              return {
                col,
                original,
                result: transformed ? valueText(transformed.rows[index][col]) : original,
                changed: result?.modified.has(key) ?? false,
                types: result?.types[key] ?? [],
              }
            }),
          }))
        send({
          type: 'PREVIEW_UPDATED',
          preview: { rows, total: indices.length, width: sheet.width },
        })
        break
      }
      case 'EXPORT_FILE': {
        if (!book || !result) throw new Error('내보내기 전에 변환을 실행하세요.')
        progress(25, '다운로드 파일을 생성하고 있습니다.')
        const buffer = await exportResult(result.sheets, book.delimiter, data.options)
        send({ type: 'EXPORT_COMPLETED', buffer }, [buffer])
        break
      }
    }
  } catch (error) {
    send({
      type: 'ERROR_OCCURRED',
      message:
        error instanceof Error && /[가-힣]/.test(error.message)
          ? error.message
          : '파일 구조가 손상되었거나 처리 중 오류가 발생했습니다.',
    })
  } finally {
    busy = false
  }
}
