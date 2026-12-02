import ExcelJS from 'exceljs'
import { SaxesParser } from 'saxes'
import { limits } from '../config/app'
import { inspectZip } from './zip'
import type { Sheet, Value, Workbook } from './model'

function address(ref: string) {
  const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref)
  if (!match) throw new Error('잘못된 XLSX 셀 좌표입니다.')
  const column = [...match[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
  const row = Number(match[2])
  if (row > limits.rows || column > limits.columns)
    throw new Error('XLSX 행 또는 열 한도를 초과했습니다.')
  return { row, column }
}

export async function readXlsx(bytes: Uint8Array<ArrayBuffer>): Promise<Workbook> {
  if ([0xd0, 0xcf, 0x11, 0xe0].every((byte, i) => bytes[i] === byte))
    throw new Error('암호화된 엑셀이거나 구형 XLS 파일입니다. 잠금 해제 후 XLSX로 저장하세요.')
  if (bytes[0] !== 80 || bytes[1] !== 75) throw new Error('올바른 XLSX 파일을 선택하세요.')
  let storedCells = 0
  let sheetCount = 0
  let mergeCells = 0
  let declaredSheets = 0
  let merges = 0
  const comments = new Set<number>()
  const hyperlinks = new Set<number>()
  const verified = inspectZip(bytes, (name, xml) => {
    const relation = /^xl\/worksheets\/_rels\/sheet(\d{1,6})\.xml\.rels$/.exec(name)
    if (relation && /relationships\/comments["']/.test(xml)) comments.add(Number(relation[1]))
    const sheetPart = /^xl\/worksheets\/sheet[1-9]\d{0,5}\.xml$/.test(name)
    const workbookPart = name === 'xl/workbook.xml'
    const supported =
      sheetPart ||
      workbookPart ||
      /^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml))$/.test(
        name,
      )
    if (!supported) {
      if (/xl\/worksheets\/sheet\d+\.xml/.test(name))
        throw new Error('지원하지 않는 시트 경로입니다.')
      return undefined
    }
    if (sheetPart && ++sheetCount > limits.sheets) throw new Error('XLSX 시트 한도를 초과했습니다.')
    let rowCount = 0
    let col = 0
    const parser = new SaxesParser()
    parser.on('doctype', () => {
      throw new Error('지원하지 않는 XLSX XML 선언입니다.')
    })
    const omitted: [number, number][] = []
    let skipStart = -1
    let skipDepth = 0
    parser.on('opentagstart', (tag) => {
      if (skipDepth) skipDepth++
      else if (workbookPart && tag.name === 'definedNames') {
        skipStart = xml.lastIndexOf('<', parser.position - 1)
        skipDepth = 1
      }
    })
    parser.on('closetag', () => {
      if (skipDepth && --skipDepth === 0) omitted.push([skipStart, parser.position])
    })
    parser.on('opentag', ({ name: tag, attributes: a }) => {
      if (workbookPart && tag === 'sheet') {
        if (++declaredSheets > limits.sheets || !/^\d{1,6}$/.test(a.sheetId ?? ''))
          throw new Error('XLSX 시트 정보가 처리 한도를 초과했습니다.')
      }
      if (!sheetPart) return
      if (tag === 'hyperlinks') hyperlinks.add(Number(/sheet(\d+)/.exec(name)?.[1]))
      if (tag === 'row') {
        col = 0
        if (
          ++rowCount > limits.rows ||
          (a.r && (!/^\d{1,5}$/.test(a.r) || Number(a.r) > limits.rows))
        )
          throw new Error('XLSX 행 한도를 초과했습니다.')
      }
      if (tag === 'c') {
        if (++storedCells > limits.cells || ++col > limits.columns)
          throw new Error('XLSX 셀 한도를 초과했습니다.')
        if (a.r) address(a.r)
      }
      if (
        tag === 'col' &&
        (!/^\d{1,3}$/.test(a.min ?? '') ||
          !/^\d{1,3}$/.test(a.max ?? '') ||
          Number(a.min) < 1 ||
          Number(a.max) > limits.columns ||
          Number(a.max) < Number(a.min))
      )
        throw new Error('XLSX 열 정의가 한도를 초과했습니다.')
      if (tag === 'mergeCell') {
        const [first, last] = (a.ref ?? '').split(':').map(address)
        if (!first || !last || last.row < first.row || last.column < first.column)
          throw new Error('잘못된 병합 범위입니다.')
        mergeCells += (last.row - first.row + 1) * (last.column - first.column + 1)
        if (++merges > 2000 || mergeCells > limits.cells)
          throw new Error('XLSX 병합 셀 한도를 초과했습니다.')
      }
    })
    parser.write(xml).close()
    return omitted.reduceRight((part, [start, end]) => part.slice(0, start) + part.slice(end), xml)
  })
  const source = new ExcelJS.Workbook()
  await source.xlsx.load(verified as unknown as ExcelJS.Buffer, {
    ignoreNodes: [
      'hyperlinks',
      'drawing',
      'picture',
      'tableParts',
      'conditionalFormatting',
      'dataValidations',
      'extLst',
    ],
  })
  if (!source.worksheets.length || source.worksheets.length > limits.sheets)
    throw new Error('XLSX 시트 수가 처리 범위를 벗어났습니다.')
  let total = 0
  const sheets = source.worksheets.map((ws, index): Sheet => {
    const rows: Value[][] = Array.from({ length: ws.rowCount }, () => [])
    const width = ws.columnCount
    total += rows.length * width
    if (total > limits.cells || width > limits.columns || rows.length > limits.rows)
      throw new Error('XLSX 셀 한도를 초과했습니다.')
    const warnings = new Set<string>()
    const hiddenRows: number[] = []
    const hiddenColumns = (ws.columns ?? []).flatMap((column, i) => (column.hidden ? [i] : []))
    if (ws.model.merges.length)
      warnings.add('병합 셀은 왼쪽 위의 값만 유지하며 병합 서식은 제거합니다.')
    if (comments.has(ws.id)) warnings.add('셀 메모와 주석은 검사 및 내보내기에서 제외합니다.')
    if (hyperlinks.has(ws.id)) warnings.add('하이퍼링크 대상은 검사 및 내보내기에서 제외합니다.')
    ws.eachRow({ includeEmpty: true }, (row, number) => {
      if (row.hidden) hiddenRows.push(number - 1)
      row.eachCell((cell, column) => {
        if (cell.type === ExcelJS.ValueType.Merge) return
        const value = cell.value
        let safe: Value = null
        if (
          value instanceof Date ||
          typeof value === 'string' ||
          typeof value === 'number' ||
          typeof value === 'boolean'
        )
          safe = value
        else if (value && 'richText' in value)
          safe = value.richText.map((part) => part.text).join('')
        else if (value && 'hyperlink' in value) {
          safe = value.text
          warnings.add('하이퍼링크 대상은 검사 및 내보내기에서 제외합니다.')
        } else if (value && ('formula' in value || 'sharedFormula' in value)) {
          const result = value.result
          if (
            result instanceof Date ||
            typeof result === 'string' ||
            typeof result === 'boolean' ||
            (typeof result === 'number' && Number.isFinite(result))
          )
            safe = result
          warnings.add(
            '수식은 검사 가능한 캐시 값만 유지합니다. 캐시 값은 최신 계산과 다를 수 있습니다.',
          )
          if (safe === null) warnings.add('검사 가능한 결과가 없는 수식 셀은 비웁니다.')
        } else if (value) warnings.add('지원하지 않는 셀 값과 오류 값은 비웁니다.')
        if (typeof safe === 'string' && safe.length > limits.cellLength)
          throw new Error('셀 문자열이 너무 깁니다.')
        rows[number - 1][column - 1] = safe
      })
    })
    return {
      id: String(index + 1),
      name: ws.name,
      rows,
      width,
      hidden: ws.state !== 'visible',
      hiddenRows,
      hiddenColumns,
      warnings: [...warnings],
    }
  })
  if (
    !sheets.some((sheet) =>
      sheet.rows.some((row) => row.some((value) => value != null && value !== '')),
    )
  )
    throw new Error('데이터가 없는 XLSX입니다.')
  return { sheets, encoding: '', delimiter: ',' }
}
