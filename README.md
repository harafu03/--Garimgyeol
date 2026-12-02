# DataMask KR

엑셀과 CSV 파일의 개인정보를 브라우저에서 탐지하고 가리는 무료 한국어 웹서비스입니다. 고객 명단과 업무 데이터를 공유하기 전에 원본과 변환 결과를 비교하고, 검토한 값을 새 파일로 내려받을 수 있습니다.

## 로컬 실행

Node.js 24를 권장하며 22.12 이상이 필요합니다.

```bash
npm ci
npm run dev -- --host 0.0.0.0
```

Codespaces에서는 포트 5173을 열어 접속합니다. 저장소의 [가상 주문 CSV](public/samples/customers.csv)와 [다중 시트 XLSX](public/samples/customers.xlsx)로 바로 확인할 수 있습니다.

## 작업 흐름

1. 최대 20 MB의 XLSX 또는 CSV 파일을 선택합니다. CSV는 UTF-8, BOM, CP949 계열 문자와 쉼표·탭·세미콜론을 지원합니다.
2. 워크시트별로 헤더를 지정하고 탐지 건수, 후보 셀과 확인이 필요한 항목을 검토합니다.
3. 부분·전체 마스킹, 삭제, 고정 문자열, 순번 가명 또는 HMAC 가명을 적용합니다. 전역·유형·시트·열·셀의 규칙과 직접 편집을 사용할 수 있습니다.
4. 페이지별로 원본과 변환 결과를 비교하고 잔존 후보와 숨김 데이터 포함 여부를 확인합니다.
5. XLSX 또는 UTF-8 BOM CSV를 저장합니다. 다시 작업하려면 초기화합니다.

파일과 키는 메모리에서만 처리합니다. 브라우저 영구 저장소에는 밝기 테마만 저장합니다. 자동 탐지는 오탐과 미탐이 가능하며 결과 공유 전 검토가 필요합니다.

## 구조와 기술

Vue 3, TypeScript, Vite, Pinia, Vue Router, Tailwind CSS, Lucide를 사용합니다. ExcelJS와 Papa Parse는 Worker에서 파일을 읽고 생성합니다. 정규표현식은 내장 검출기와 RE2JS 사용자 패턴으로 나뉩니다. 키 기반 치환은 Web Crypto HMAC-SHA-256으로 계산합니다.

```text
파일 → 검증된 파서 → Worker 탐지 → 정책 적용 → 재검사 → 신규 XLSX/CSV
                              Vue UI ↕ 통계와 페이지 단위 미리보기
```

시트당 50,000행과 200열, 전체 500,000셀과 20시트를 처리합니다. XLSX는 압축 해제 64 MiB와 512개 ZIP 엔트리 등 추가 제한을 적용합니다. 새 XLSX의 탭 이름은 일반 이름으로 바뀌며 서식, 병합, 원본 메타데이터, 이미지, 차트, 주석과 링크는 제외합니다. 수식의 경우 검사 가능한 캐시 값만 유지합니다. 숨김 영역은 기본 다운로드에서 제외합니다.

## 테스트

```bash
npm run lint
npm run typecheck
npm run coverage
npm run build
npx playwright install --with-deps chromium
npm run e2e
npm audit --audit-level=moderate
```

## 배포

`VITE_SITE_URL=https://배포도메인 npm run build`로 생성한 `dist/`를 정적 호스트의 루트에 올립니다. HTTPS를 사용합니다. 자세한 내용은 [배포 가이드](docs/DEPLOYMENT.md)를 참고하세요.

## 문서

- [프로젝트 명세](docs/PROJECT.md)
- [아키텍처](docs/ARCHITECTURE.md)
- [개인정보 및 보안 설계](docs/SECURITY.md)
- [위협 모델](docs/THREAT_MODEL.md)
- [테스트 결과](docs/TEST_REPORT.md)
- [개발 로드맵](docs/ROADMAP.md)
