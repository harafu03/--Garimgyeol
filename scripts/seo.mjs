import { mkdir, readFile, writeFile } from 'node:fs/promises'

const production = process.env.VITE_SITE_URL?.trim()
const origin = production ? new URL(production).origin : ''
const html = (await readFile('dist/index.html', 'utf8')).replace(
  /connect-src 'self' ws:\/\/localhost:5173 ws:\/\/127\.0\.0\.1:5173/,
  "connect-src 'none'",
)
const pages = [
  ['', '엑셀 개인정보 마스킹', '엑셀과 CSV의 개인정보를 브라우저에서 탐지하고 가리는 무료 도구'],
  ['guide', '사용 안내', '파일 선택부터 안전한 결과 다운로드까지 작업 방법을 확인하세요.'],
  ['privacy', '개인정보 처리 안내', '파일 처리 위치와 작업 데이터의 보관 방식을 확인하세요.'],
  ['terms', '이용 안내', '지원 범위와 자동 탐지 결과를 검토할 때 주의할 점을 확인하세요.'],
  ['workspace', '파일 작업', '엑셀 및 CSV 개인정보 처리 작업 공간', true],
  ['404', '페이지를 찾을 수 없음', '주소를 확인하거나 홈으로 돌아가세요.', true],
]
for (const [path, title, description, privatePage] of pages) {
  const pageTitle = title + ' | DataMask KR'
  const meta = privatePage
    ? '<meta name="robots" content="noindex, nofollow">'
    : origin
      ? `<link rel="canonical" href="${origin}/${path}"><meta property="og:url" content="${origin}/${path}">`
      : ''
  const output = html
    .replace(/<title>.*?<\/title>/, '<title>' + pageTitle + '</title>')
    .replace(/(name="description" content=")[^"]*/, '$1' + description)
    .replace(/(property="og:title" content=")[^"]*/, '$1' + pageTitle)
    .replace(/(property="og:description" content=")[^"]*/, '$1' + description)
    .replace('</head>', meta + '</head>')
  if (path && path !== '404') await mkdir('dist/' + path, { recursive: true })
  await writeFile(
    path === '404' ? 'dist/404.html' : 'dist/' + (path ? path + '/' : '') + 'index.html',
    output,
  )
}
const sitemap = origin
  ? pages
      .filter(([, , , privatePage]) => !privatePage)
      .map(([path]) => `<url><loc>${origin}/${path}</loc></url>`)
      .join('')
  : ''
await writeFile(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemap}</urlset>\n`,
)
await writeFile(
  'dist/robots.txt',
  'User-agent: *\nAllow: /\n' + (origin ? `Sitemap: ${origin}/sitemap.xml\n` : ''),
)
