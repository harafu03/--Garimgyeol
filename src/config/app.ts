export const app = {
  name: 'DataMask KR',
  description: '엑셀과 CSV의 개인정보를 브라우저에서 탐지하고 가리는 무료 도구',
  samples: { csv: '/samples/customers.csv', xlsx: '/samples/customers.xlsx' },
}
export const limits = {
  bytes: 20 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  archiveEntries: 512,
  rows: 50_000,
  columns: 200,
  cells: 500_000,
  sheets: 20,
  cellLength: 32_767,
  resultCharacters: 32_000_000,
  customInput: 4096,
  preview: 20,
}
export const scoring = {
  header: 62,
  pattern: 92,
  hintedPattern: 33,
  checksum: 5,
  review: 85,
  minimum: 60,
}
