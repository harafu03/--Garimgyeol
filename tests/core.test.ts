import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { zipSync } from 'fflate'
import { analyzeSheet, buildDetector, normalizeHeader } from '../src/core/detect'
import { exportResult, readFile, safeCsvCell } from '../src/core/files'
import { cellKey, newSettings } from '../src/core/model'
import { createPseudonyms, resolveRule, transformSheets } from '../src/core/transform'
import { limits } from '../src/config/app'
import type { Encoding } from '../src/core/csv'

const buffer = (text: string) => new TextEncoder().encode(text).buffer
const fixture =
  '고객명;mobile;email;배송지;주민번호;사업자번호;생년월일;메모\r\n김가림;010-0000-1234;demo@example.com;서울특별시 가상구 예시로 1;900101-1000000;123-45-67890;1990-01-01;"ID-123456,\n둘째 줄"\r\n김가림;01000001234;demo@example.com;;;;;00123\r\n'

describe('parsing, detection and transformation', () => {
  it('handles BOM, quoted newlines, type counts, residual candidates and a CSV round trip', async () => {
    const book = await readFile('fixture.csv', buffer('\ufeff' + fixture), 'auto')
    expect(book.delimiter).toBe(';')
    expect(book.sheets[0].rows[1][7]).toContain('\n')
    expect(book.sheets[0].rows[2][7]).toBe('00123')
    const settings = newSettings()
    settings.custom = 'ID-[0-9]{6}'
    settings.types.NAME = { mode: 'PSEUDONYM' }
    settings.types.CUSTOM = { mode: 'REPLACE', replacement: '합성' }
    settings.types.BUSINESS_NUMBER = { mode: 'DELETE' }
    const detect = buildDetector(settings.custom)
    const analysis = book.sheets.map((sheet) => analyzeSheet(sheet, settings, detect))
    expect(analysis[0].columns[0]).toMatchObject({ kind: 'NAME', confidence: 95 })
    expect(analysis[0].counts).toMatchObject({
      NAME: 2,
      MOBILE_PHONE: 2,
      EMAIL: 2,
      ADDRESS: 1,
      RESIDENT_ID: 1,
      BUSINESS_NUMBER: 1,
      BIRTH_DATE: 1,
      CUSTOM: 1,
    })
    const result = await transformSheets(book.sheets, analysis, settings, detect)
    expect(result.sheets[0].rows[1]).toEqual([
      'PERSON_001',
      '010-****-1234',
      'd****@example.com',
      '서울특별시 가상구',
      '******-*******',
      null,
      '1990-01-01',
      '합성,\n둘째 줄',
    ])
    expect(result.sheets[0].rows[2][0]).toBe('PERSON_001')
    expect(result.verification[0].counts).toMatchObject({ BIRTH_DATE: 1 })
    expect(book.sheets[0].rows[1][0]).toBe('김가림')
    const bytes = await exportResult(result.sheets, book.delimiter, {
      format: 'csv',
      sheetId: '1',
      includeHidden: false,
      includeHiddenCells: false,
    })
    const output = await readFile('output.csv', bytes, 'auto')
    expect(output.sheets[0].rows[2][7]).toBe('00123')
  })

  it.each(['auto', 'euc-kr'] satisfies Encoding[])(
    'decodes CP949 and detects tabs with %s',
    async (encoding) => {
      const bytes = Uint8Array.from([
        0xc0, 0xcc, 0xb8, 0xa7, 9, 0x49, 0x44, 10, 0xb0, 0xa1, 9, 0x30, 0x31,
      ])
      const book = await readFile('fixture.csv', bytes.buffer, encoding)
      expect(book.encoding).toBe('euc-kr')
      expect(book.delimiter).toBe('\t')
      expect(book.sheets[0].rows).toEqual([
        ['이름', 'ID'],
        ['가', '01'],
      ])
    },
  )

  it('uses contextual names and detects multiple patterns in notes', () => {
    const detect = buildDetector()
    expect(normalizeHeader(' Ｆｕｌｌ_Name ')).toBe('fullname')
    expect(detect('사과', 'NAME')).toEqual([])
    expect(detect('김가림')).toEqual([])
    expect(detect('김가림', 'NAME')[0].type).toBe('NAME')
    expect(detect('메모 02-000-1234 / demo@example.com / 192.0.2.1').map((m) => m.type)).toEqual([
      'PHONE',
      'EMAIL',
      'IP_ADDRESS',
    ])
    expect(detect('101동 123호')[0].type).toBe('DETAIL_ADDRESS')
    expect(detect('999.0.0.1')).toEqual([])
  })

  it('prioritizes cell over column, sheet, type and global policies', async () => {
    const settings = newSettings()
    settings.global = { mode: 'DELETE' }
    settings.types.NAME = { mode: 'FULL_MASK' }
    settings.sheets['1'] = { mode: 'PSEUDONYM', mask: '●' }
    settings.columns[cellKey('1', 0, 0)] = { mode: 'PARTIAL_MASK', start: 1 }
    settings.cells[cellKey('1', 1, 0)] = { mode: 'REPLACE', replacement: '✅' }
    expect(resolveRule(settings, '1', 0, 1, 'NAME')).toMatchObject({
      mode: 'REPLACE',
      replacement: '✅',
      mask: '●',
    })
    expect(resolveRule(settings, '1', 0, 2, 'NAME').mode).toBe('PARTIAL_MASK')
    expect(resolveRule(settings, '1', 1, 2, 'NAME').mode).toBe('PSEUDONYM')
    expect(resolveRule(settings, '2', 0, 2, 'NAME').mode).toBe('FULL_MASK')
    expect(resolveRule(settings, '2', 0, 2, 'EMAIL').mode).toBe('DELETE')
    const book = await readFile('fixture.csv', buffer('고객명\n김가림\n이가림'), 'auto')
    const detect = buildDetector()
    const result = await transformSheets(
      book.sheets,
      [analyzeSheet(book.sheets[0], settings, detect)],
      settings,
      detect,
    )
    expect(result.sheets[0].rows).toEqual([['고객명'], ['✅'], ['이●●']])
  })

  it('generates stable keyed tokens across independent files and normalizes telephone separators', async () => {
    const a = createPseudonyms('synthetic-test-key')
    const b = createPseudonyms('synthetic-test-key')
    const token = await a('010-0000-1234', 'MOBILE_PHONE', '', true)
    expect(token).toMatch(/^MOBILE_[a-f0-9]{16}$/)
    expect(await b('+82 10 0000 1234', 'MOBILE_PHONE', '', true)).toBe(token)
    expect(await b('01000001234', 'PHONE', 'MOBILE', true)).not.toBe(token)
    await expect(createPseudonyms('')('가상', 'NAME', '', true)).rejects.toThrow(/키/)
  })

  it('extends keyed identifier length on a truncated digest collision', async () => {
    let id = 0
    const subtle = {
      importKey: async () => ({}),
      sign: async () => {
        const digest = new Uint8Array(32)
        digest[8] = ++id
        return digest.buffer
      },
    } as unknown as SubtleCrypto
    const token = createPseudonyms('synthetic', subtle)
    expect(await token('김가림', 'NAME', '', true)).toMatch(/^PERSON_\w{16}$/)
    const longer = await token('이가림', 'NAME', '', true)
    expect(longer).toMatch(/^PERSON_\w{20}$/)
    expect(await token('이가림', 'NAME', '', true)).toBe(longer)
  })
})

describe('safe files', () => {
  it.each([' =1+1', '+a', '-SUM(1)', '@a', '\ttext', '\rtext', '\ntext', '\u200b=1', '＝1'])(
    'escapes %j during CSV export',
    (value) => {
      expect(safeCsvCell(value)).toBe("'" + value)
    },
  )
  it('preserves normal text, identifiers and negative numbers', () => {
    expect(['001', '-10.5', '', null, -10].map(safeCsvCell)).toEqual(['001', '-10.5', '', '', -10])
  })
  it('rejects improper input, excessive expansions and regex constructs', async () => {
    await expect(readFile('x.csv', buffer(''), 'auto')).rejects.toThrow(/비어/)
    await expect(readFile('x.exe', buffer('test'), 'auto')).rejects.toThrow(/XLSX/)
    await expect(readFile('x.csv', buffer('a\0b'), 'auto')).rejects.toThrow(/바이너리/)
    await expect(readFile('x.csv', buffer('title,cell\n"unclosed'), 'auto')).rejects.toThrow(
      /따옴표/,
    )
    await expect(
      readFile('x.csv', buffer('a'.repeat(limits.cellLength + 1)), 'auto'),
    ).rejects.toThrow(/문자열/)
    await expect(readFile('x.xlsx', buffer('PKwrong'), 'auto')).rejects.toThrow(/압축 구조/)
    const limitArchive = zipSync({ 'xl/workbook.xml': new Uint8Array(1) })
    const archiveView = new DataView(limitArchive.buffer)
    const central = archiveView.getUint32(limitArchive.length - 6, true)
    archiveView.setUint32(central + 24, limits.expandedBytes + 1, true)
    await expect(readFile('x.xlsx', Uint8Array.from(limitArchive).buffer, 'auto')).rejects.toThrow(
      /압축 해제 한도/,
    )
    expect(() => buildDetector('(a)\\1')).toThrow(/정규표현식/)
    expect(() => buildDetector('x'.repeat(257))).toThrow(/256/)
    expect(buildDetector('(a+)+b')('a'.repeat(4096))).toEqual([])
  })

  it('rebuilds worksheets and strips hidden data, note, metadata, hyperlinks and active formulas', async () => {
    const input = new ExcelJS.Workbook()
    input.creator = 'synthetic metadata'
    const visible = input.addWorksheet('source-sensitive-title')
    visible.addRows([
      ['메모', '숨김열'],
      ['숨김행', 'secret'],
      ['가상값', 'secret'],
    ])
    visible.getRow(2).hidden = true
    visible.getColumn(2).hidden = true
    visible.getCell('A3').note = 'synthetic note'
    visible.getCell('A4').value = { text: '링크 제목', hyperlink: 'https://example.test/synthetic' }
    visible.getCell('A5').value = { formula: '1+1', result: 2 }
    visible.getCell('A6').value = { formula: '2+2' }
    visible.getCell('A7').value = new Date('2000-01-01T00:00:00Z')
    visible.mergeCells('A8:B8')
    visible.getCell('A8').value = '가상 병합'
    const hidden = input.addWorksheet('hidden')
    hidden.state = 'veryHidden'
    hidden.addRow(['hidden sheet'])
    const bytes = Uint8Array.from(new Uint8Array(await input.xlsx.writeBuffer())).buffer
    const book = await readFile('x.xlsx', bytes, 'auto')
    expect(book.sheets).toHaveLength(2)
    expect(book.sheets[0].hiddenRows).toEqual([1])
    expect(book.sheets[0].hiddenColumns).toEqual([1])
    expect(book.sheets[0].warnings.join(' ')).toMatch(/병합.*주석.*하이퍼링크.*수식/)
    expect(book.sheets[1].hidden).toBe(true)
    const out = await exportResult(book.sheets, ',', {
      format: 'xlsx',
      sheetId: '1',
      includeHidden: false,
      includeHiddenCells: false,
    })
    const reloaded = new ExcelJS.Workbook()
    await reloaded.xlsx.load(out as unknown as ExcelJS.Buffer)
    expect(reloaded.creator).toBe('DataMask KR')
    expect(reloaded.worksheets.map((s) => s.name)).toEqual(['Sheet 1'])
    const ws = reloaded.worksheets[0]
    expect(Array.from(ws.getColumn(1).values as ExcelJS.CellValue[])).toEqual([
      undefined,
      '메모',
      '가상값',
      '링크 제목',
      2,
      undefined,
      new Date('2000-01-01T00:00:00Z'),
      '가상 병합',
    ])
    expect(ws.columnCount).toBe(1)
    expect(ws.getCell('A2').note).toBeUndefined()
    const hiddenCsv = await exportResult(book.sheets, ',', {
      format: 'csv',
      sheetId: '2',
      includeHidden: true,
      includeHiddenCells: true,
    })
    expect(new TextDecoder().decode(hiddenCsv)).toBe('hidden sheet')
  })
})

it('retains area codes in unformatted telephone numbers and applies explicit column rules', async () => {
  const book = await readFile(
    'test.csv',
    buffer('전화번호,주문ID\n020001234,DEMO-001\n02-000-1234,A&B'),
    'auto',
  )
  const settings = newSettings()
  settings.columns[cellKey('1', 0, 1)] = { mode: 'FULL_MASK' }
  const detect = buildDetector()
  const result = await transformSheets(
    book.sheets,
    [analyzeSheet(book.sheets[0], settings, detect)],
    settings,
    detect,
  )
  expect(result.sheets[0].rows).toEqual([
    ['전화번호', '주문ID'],
    ['02***1234', '****-***'],
    ['02-***-1234', '***'],
  ])
})

it('drops defined names before the workbook is created and refuses out-of-bounds merge ranges', async () => {
  const book = new ExcelJS.Workbook()
  book.addWorksheet('Example').addRow(['합성'])
  book.definedNames.add('Example!$A$1', 'synthetic_range')
  const bytes = Uint8Array.from(new Uint8Array(await book.xlsx.writeBuffer())).buffer
  expect((await readFile('names.xlsx', bytes, 'auto')).sheets[0].rows).toEqual([['합성']])
  const parts = zipSync({
    '[Content_Types].xml': new TextEncoder().encode('<Types/>'),
    'xl/workbook.xml': new TextEncoder().encode('<workbook/>'),
    'xl/worksheets/sheet1.xml': new TextEncoder().encode(
      '<worksheet><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells></worksheet>',
    ),
  })
  await expect(readFile('invalid.xlsx', Uint8Array.from(parts).buffer, 'auto')).rejects.toThrow(
    /XLSX 행 또는 열 한도/,
  )
})

it('bounds expansion from repeated custom replacements before exporting a workbook', async () => {
  const book = await readFile('test.csv', buffer('메모\n' + 'x'.repeat(4096)), 'auto')
  const settings = newSettings()
  settings.custom = 'x'
  settings.types.CUSTOM = { mode: 'REPLACE', replacement: '가'.repeat(256) }
  const detect = buildDetector(settings.custom)
  const stats = book.sheets.map((sheet) => analyzeSheet(sheet, settings, detect))
  await expect(transformSheets(book.sheets, stats, settings, detect)).rejects.toThrow(/32,767자/)
})
