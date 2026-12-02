import { expect, test } from '@playwright/test'

for (const size of [1000, 10000, 50000]) {
  test(`measures CSV processing for ${size} rows × 10 columns`, async ({
    page,
    context,
    browser,
  }) => {
    await page.goto('/workspace')
    const records = ['고객명,연락처,이메일,주소,주문ID,우편번호,품목,수량,메모,상태']
    for (let i = 0; i < size - 1; i++) {
      records.push(
        `김가림,010-0000-${String(i % 10000).padStart(4, '0')},demo${i}@example.test,서울특별시 가상구 예시로 1,DEMO-${i},00100,테스트 상품,1,합성 데이터,완료`,
      )
    }
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    const memory = async () =>
      (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize')
        ?.value ?? 0
    const before = await memory()
    const file = Buffer.from(records.join('\n'))
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'benchmark.csv', mimeType: 'text/csv', buffer: file })
    const parse = page.getByText(/읽기 및 검사 .*초/)
    await expect(parse).toBeVisible({ timeout: 30000 })
    const parseTime = (await parse.innerText()).match(/[\d.]+초/)?.[0]
    await page.getByRole('button', { name: '규칙 설정', exact: true }).click()
    await page.getByRole('button', { name: '규칙 적용 및 결과 보기' }).click()
    const transform = page.getByText(/변환 및 재검사 .*초/)
    await expect(transform).toBeVisible({ timeout: 30000 })
    const transformTime = (await transform.innerText()).match(/[\d.]+초/)?.[0]
    const after = await memory()
    await page.getByRole('button', { name: '작업 초기화' }).click()
    await cdp.send('HeapProfiler.collectGarbage')
    const reset = await memory()
    const mib = (n: number) => (n / 1024 / 1024).toFixed(2)
    console.log(
      `Chromium ${browser.version()} | ${size} × 10 | ${file.length} B | load+scan ${parseTime} | transform+verify ${transformTime} | page JS heap MiB ${mib(before)} → ${mib(after)} → ${mib(reset)}`,
    )
  })
}
