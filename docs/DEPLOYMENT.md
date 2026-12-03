# 정적 배포

Node.js 24에서 의존성을 설치한 뒤 검증합니다.

```bash
npm ci
npm run lint
npm run coverage
VITE_SITE_URL=https://example.com npm run build
npx playwright install --with-deps chromium
npm run e2e
```

정적 호스트의 **사이트 루트**에 `dist/`를 제공합니다. Cloudflare Pages 프로젝트를 사용할 경우 빌드 명령은 `npm run build`, 출력 디렉터리는 `dist`입니다. `VITE_SITE_URL`은 실제 HTTPS 출처로 설정합니다. 앱은 루트 기준 자산 경로를 쓰므로 서브디렉터리 배포에는 베이스 경로 설정이 필요합니다.

`/guide/`, `/privacy/`, `/terms/`, `/workspace/`의 디렉터리 인덱스를 서비스합니다. `404.html`을 실패 응답에 연결하면 앱에서도 잘못된 경로를 안내합니다. 빌드가 공개 경로에 canonical·Open Graph·사이트맵을 넣고 작업 경로의 HTML에는 noindex를 넣습니다.

`public/_headers` 형식을 지원하지 않는 호스트라면 같은 보안 응답 헤더를 호스팅 설정에서 적용합니다. CSP는 문서뿐 아니라 Worker 스크립트 응답에도 적용합니다.

`/health.json`은 HTTP 및 버전 접근 상태를 모니터링하는 자원입니다. 실제 파일 처리 정상 여부는 브라우저 테스트로 확인합니다. GitHub Actions는 품질 검사 통과 후 `garimgyeol-static` 아티팩트를 생성합니다. CI에서 배포 도메인 메타데이터를 생성하려면 저장소 변수 `VITE_SITE_URL`을 설정합니다. 배포는 승인된 환경의 별도 단계에서 수행합니다.
