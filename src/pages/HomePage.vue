<script setup lang="ts">
import { FileSpreadsheet, ScanSearch, ShieldCheck, Download, LockKeyhole, Check } from '@lucide/vue'
import { app } from '../config/app'

const sampleRows = [
  ['이름', '김민수', '김*수'],
  ['연락처', '010-0000-1234', '010-****-1234'],
  ['이메일', 'sample@example.com', 's****@example.com'],
  ['식별번호', '900101-1000000', '******-*******'],
]
const features = [
  {
    icon: ScanSearch,
    title: '한국어 개인정보 탐지',
    text: '이름, 연락처, 주소와 같은 국내 업무 데이터의 패턴을 찾습니다.',
  },
  {
    icon: ShieldCheck,
    title: '업무에 맞는 가림 규칙',
    text: '열과 셀별로 마스킹, 삭제, 고정 문자열 또는 가명 치환을 적용합니다.',
  },
  {
    icon: FileSpreadsheet,
    title: '엑셀과 CSV 지원',
    text: '여러 시트와 한글 CSV를 읽고, 필요한 결과를 새 파일로 저장합니다.',
  },
]
const steps = [
  { icon: FileSpreadsheet, title: '파일 선택', text: 'XLSX 또는 CSV를 선택합니다.' },
  { icon: ScanSearch, title: '탐지 결과 확인', text: '시트별 탐지 유형과 샘플을 확인합니다.' },
  { icon: ShieldCheck, title: '가림 규칙 적용', text: '규칙을 수정하고 전후를 비교합니다.' },
  { icon: Download, title: '결과 저장', text: '검토한 결과를 XLSX 또는 CSV로 받습니다.' },
]
</script>
<template>
  <section class="hero">
    <div class="wrap hero-grid">
      <div>
        <div class="security-label"><LockKeyhole :size="15" /> 파일 업로드 없는 브라우저 처리</div>
        <h1>정보는 가리고,<br /><span>데이터의 가치는 남기다.</span></h1>
        <p>
          엑셀과 CSV의 개인정보를 자동으로 탐지하고 간편하게 마스킹하세요. 파일을 외부 서버로
          전송하지 않습니다.
        </p>
        <div class="actions">
          <RouterLink class="button primary" to="/workspace"
            ><FileSpreadsheet :size="18" /> 파일 처리 시작</RouterLink
          ><a class="button secondary" :href="app.samples.csv" download>샘플 CSV 받기</a>
        </div>
        <div class="requirements">
          <span><Check :size="15" /> XLSX · CSV</span><span><Check :size="15" /> 최대 20 MB</span
          ><span><Check :size="15" /> 무료 이용</span>
        </div>
      </div>
      <figure class="example">
        <figcaption>
          <span class="example-icon"><ShieldCheck :size="20" /></span
          ><span>마스킹 전후 비교<small>가상 데이터 예시</small></span>
        </figcaption>
        <table>
          <thead>
            <tr>
              <th scope="col">항목</th>
              <th scope="col">원본</th>
              <th scope="col">변환 결과</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="[label, before, after] in sampleRows" :key="label">
              <th scope="row">{{ label }}</th>
              <td>{{ before }}</td>
              <td>
                <code>{{ after }}</code>
              </td>
            </tr>
          </tbody>
        </table>
        <div class="example-foot">
          <LockKeyhole :size="14" /> 분석부터 다운로드까지 이 브라우저에서
        </div>
      </figure>
    </div>
  </section>
  <section class="wrap section">
    <h2>파일 공유 전, 필요한 정보만 가리세요</h2>
    <div class="feature-grid">
      <article v-for="item in features" :key="item.title">
        <component :is="item.icon" :size="23" />
        <h3>{{ item.title }}</h3>
        <p>{{ item.text }}</p>
      </article>
    </div>
  </section>
  <section class="steps-band">
    <div class="wrap section">
      <h2>사용 방법</h2>
      <ol class="feature-grid step-grid">
        <li v-for="item in steps" :key="item.title">
          <component :is="item.icon" :size="21" />
          <h3>{{ item.title }}</h3>
          <p>{{ item.text }}</p>
        </li>
      </ol>
    </div>
  </section>
  <section class="wrap section faq">
    <h2>자주 묻는 질문</h2>
    <details>
      <summary>어떤 파일을 처리할 수 있나요?</summary>
      <p>
        최대 20 MB의 XLSX와 CSV 파일을 처리할 수 있습니다. CSV는 UTF-8, UTF-8 BOM 및 CP949 계열
        인코딩을 지원합니다.
      </p>
    </details>
    <details>
      <summary>파일이나 가명 키가 어디에 저장되나요?</summary>
      <p>
        파일과 키는 현재 브라우저 작업의 메모리에서만 사용됩니다. 작업 초기화나 작업 공간을 벗어날
        때 해당 데이터 참조를 해제합니다.
      </p>
    </details>
    <details>
      <summary>변환 파일을 바로 공유해도 되나요?</summary>
      <p>
        자동 탐지에는 오탐과 미탐이 있을 수 있습니다. 미리보기와 잔존 후보를 확인하고 최종 파일을
        검토한 뒤 공유하세요.
      </p>
    </details>
    <details>
      <summary>원본 서식과 수식은 어떻게 되나요?</summary>
      <p>
        새 워크북에 셀 값을 옮깁니다. 수식은 검사한 캐시 값만 유지하며 차트, 이미지, 주석, 링크,
        원본 서식은 제거합니다.
      </p>
    </details>
    <RouterLink class="button primary" to="/workspace">무료로 시작하기</RouterLink>
  </section>
</template>
