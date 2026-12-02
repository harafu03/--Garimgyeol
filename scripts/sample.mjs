import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { readFile } from 'node:fs/promises'

const book = new ExcelJS.Workbook()
book.creator = 'DataMask KR'
const content = await readFile('public/samples/customers.csv', 'utf8')
book.addWorksheet('가상 주문').addRows(Papa.parse(content, { skipEmptyLines: true }).data)
book.addWorksheet('가상 상담').addRows([
  ['고객명', '메모'],
  ['김가림', '테스트 연락처 010-0000-1234'],
  ['이예시', '테스트 메일 example@example.net'],
])
await book.xlsx.writeFile('public/samples/customers.xlsx')
