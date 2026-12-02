import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'

test('transforms and downloads a CSV without sending data or keeping it in storage', async ({
  page,
  context,
}) => {
  const requests: { url: string; body: string | null; method: string }[] = []
  const failures: string[] = []
  context.on('request', (req) =>
    requests.push({ url: req.url(), body: req.postData(), method: req.method() }),
  )
  page.on('pageerror', (error) => failures.push(error.message))
  await page.goto('/')
  await page.getByRole('link', { name: '파일 처리 시작' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'synthetic-private-filename.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      '이름,이메일,메모\n김가림,synthetic@example.test,"<img src=x onerror=alert(1)>"\n김가림,other@example.test,=1+1',
    ),
  })
  await expect(page.getByRole('heading', { name: '탐지 결과' })).toBeVisible()
  await page.getByRole('button', { name: '규칙 설정', exact: true }).click()
  await page.getByLabel('이름 유형', { exact: true }).selectOption('NAME')
  await page.getByLabel('이름 변환 방식', { exact: true }).selectOption('KEYED_PSEUDONYM')
  await page.getByText('전역 · 시트 · 유형별 규칙과 사용자 패턴').click()
  await page.getByLabel('가명처리 키').fill('synthetic-secret-key')
  await page.getByRole('button', { name: '규칙 적용 및 결과 보기' }).click()
  await expect(page.getByRole('heading', { name: '결과 미리보기' })).toBeVisible()
  await expect(page.getByText('s****@example.test', { exact: true })).toBeVisible()
  await expect(page.locator('img[src=x]')).toHaveCount(0)
  await page.getByRole('button', { name: '2행 3열 편집' }).click()
  await page.getByLabel('결과 직접 입력').fill('검토 완료')
  await page.getByRole('button', { name: '셀 값 적용' }).click()
  await expect(page.getByText('검토 완료', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '다운로드 설정' }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV 다운로드' }).click()
  const download = await waiting
  expect(download.suggestedFilename()).toBe('synthetic-private-filename_masked.csv')
  const path = await download.path()
  const contents = await readFile(path!, 'utf8')
  expect(contents).toContain('검토 완료')
  expect(contents).toContain("'=1+1")
  expect(contents.match(/PERSON_[a-f0-9]{16}/g)).toHaveLength(2)
  expect(new Set(contents.match(/PERSON_[a-f0-9]{16}/g)).size).toBe(1)
  expect(contents).not.toContain('김가림')
  await page.getByRole('button', { name: '작업 초기화' }).click()
  await expect(page.getByRole('heading', { name: '파일 선택' })).toBeVisible()
  await expect(page.getByText('synthetic-private-filename.csv')).toHaveCount(0)
  expect(
    await page.evaluate(async () => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      cache: await caches.keys(),
      indexedDb: await indexedDB.databases(),
    })),
  ).toEqual({ local: [], session: [], cache: [], indexedDb: [] })
  expect(failures).toEqual([])
  for (const request of requests) {
    expect(request.method).toBe('GET')
    expect(request.url).toMatch(/^http:\/\/127\.0\.0\.1:4173\//)
    expect(JSON.stringify(request)).not.toMatch(
      /synthetic-private-filename|synthetic-secret-key|synthetic%40example|synthetic@example|%EA%B9%80%EA%B0%80%EB%A6%BC|김가림/,
    )
  }
})

test('cancels stale work and exports selected XLSX sheets', async ({ page }) => {
  await page.goto('/workspace')
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex, nofollow')
  await page.locator('input[type=file]').setInputFiles({
    name: 'large.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('이름,메모\n' + '김가림,내용\n'.repeat(49500)),
  })
  await page.getByRole('button', { name: '작업 취소' }).click()
  await expect(page.getByRole('status')).toContainText('취소')
  await page.locator('input[type=file]').setInputFiles('public/samples/customers.xlsx')
  await expect(page.getByRole('heading', { name: '탐지 결과' })).toBeVisible()
  await page.getByLabel('워크시트').selectOption('2')
  await page.getByRole('button', { name: '규칙 설정', exact: true }).click()
  await page.getByRole('button', { name: '규칙 적용 및 결과 보기' }).click()
  await expect(page.getByText('김*림', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '다운로드 설정' }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'XLSX 다운로드' }).click()
  const download = await waiting
  const bytes = await readFile((await download.path())!)
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(bytes as unknown as ExcelJS.Buffer)
  expect(book.worksheets).toHaveLength(2)
  expect(book.worksheets[1].getCell('A2').value).toBe('김*림')
})
