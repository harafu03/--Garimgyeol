<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { Download, FileSpreadsheet, LockKeyhole, UploadCloud } from '@lucide/vue'
import { app, limits } from '../config/app'
import { cellKey, labels, modes, type Kind, type Rule } from '../core/model'
import type { Encoding } from '../core/csv'
import { useWorkspace } from '../stores/workspace'
import type { Preview, Response } from '../workers/protocol'
import RuleEditor from '../components/RuleEditor.vue'

const store = useWorkspace()
const steps = ['파일 선택', '개인정보 탐지', '변환 규칙 설정', '결과 확인', '다운로드']
const step = ref(0)
const sheetId = ref('')
const encoding = ref<Encoding>('auto')
const detectedEncoding = ref('')
const delimiter = ref('')
const analysisTime = ref(0)
let analyzedSettings = ''
function analysisKey() {
  return JSON.stringify([store.settings.headers, store.settings.custom])
}
const result = ref<Extract<Response, { type: 'TRANSFORM_COMPLETED' }>>()
const preview = ref<Preview>()
const page = ref(0)
const columnPage = ref(0)
const filter = ref<Kind | 'ALL'>('ALL')
const view = ref<'compare' | 'original' | 'result'>('compare')
const selected = ref<{ row: number; col: number }>()
const edited = ref('')
const typePolicy = ref<Kind>('NAME')
const includeHidden = ref(false)
const includeHiddenCells = ref(false)
const exportSheet = ref('')
const dragging = ref(false)
const sheet = computed(() => store.analysis.find((item) => item.id === sheetId.value))
const csv = computed(() => /\.csv$/i.test(store.file?.name ?? ''))
const verification = computed(
  () => result.value?.verification.reduce((sum, item) => sum + item.cells, 0) ?? 0,
)
const exportable = computed(() =>
  store.analysis.filter((item) => !item.hidden || includeHidden.value),
)
const selectedKey = computed(
  () => selected.value && cellKey(sheetId.value, selected.value.row, selected.value.col),
)
const stats = computed(() =>
  store.analysis.reduce(
    (sum, item) => ({
      rows: sum.rows + item.rows,
      columns: sum.columns + item.columns.length,
      scanned: sum.scanned + item.scanned,
      detected: sum.detected + item.detected,
      occurrences: sum.occurrences + item.occurrences,
      review: sum.review + item.review,
    }),
    { rows: 0, columns: 0, scanned: 0, detected: 0, occurrences: 0, review: 0 },
  ),
)
const counts = computed(() =>
  Object.entries(labels).flatMap(([key, label]) => {
    const value = store.analysis.reduce((total, item) => total + (item.counts[key as Kind] ?? 0), 0)
    return value ? [{ key, label, value }] : []
  }),
)
const format = (n: number) => n.toLocaleString('ko-KR')
const score = (n: number) => (n >= 85 ? '높음' : n >= 60 ? '확인 권장' : n > 0 ? '불확실' : '없음')
const sheetRule = computed<Rule>({
  get: () => store.settings.sheets[sheetId.value] ?? {},
  set: (value) => {
    store.settings.sheets[sheetId.value] = value
  },
})
const typeRule = computed<Rule>({
  get: () => store.settings.types[typePolicy.value] ?? {},
  set: (value) => {
    store.settings.types[typePolicy.value] = value
  },
})
const activeCellRule = computed<Rule>({
  get: () => (selectedKey.value ? (store.settings.cells[selectedKey.value] ?? {}) : {}),
  set: (value) => {
    if (selectedKey.value) store.settings.cells[selectedKey.value] = value
  },
})
function clearView() {
  result.value = undefined
  preview.value = undefined
  selected.value = undefined
  page.value = 0
  columnPage.value = 0
  filter.value = 'ALL'
}
function reset(cancel = false) {
  if (cancel) store.cancel()
  else store.reset()
  clearView()
  step.value = 0
  sheetId.value = ''
  exportSheet.value = ''
  includeHidden.value = false
  includeHiddenCells.value = false
  detectedEncoding.value = ''
  delimiter.value = ''
  encoding.value = 'auto'
  analyzedSettings = ''
  edited.value = ''
}
onUnmounted(() => store.reset())
async function load(file?: File) {
  if (!file) return
  const choice = encoding.value
  reset()
  encoding.value = choice
  const response = await store.load(file, choice)
  if (response?.type === 'ANALYSIS_COMPLETED') {
    detectedEncoding.value = response.encoding
    delimiter.value = response.delimiter
    analyzedSettings = analysisKey()
    analysisTime.value = response.milliseconds
    sheetId.value = store.analysis[0].id
    exportSheet.value = store.analysis.find((item) => !item.hidden)?.id ?? ''
    step.value = 1
  }
}
function fileInput(event: Event) {
  const input = event.target as HTMLInputElement
  void load(input.files?.[0])
  input.value = ''
}
function drop(event: DragEvent) {
  dragging.value = false
  void load(event.dataTransfer?.files[0])
}
async function analyze() {
  clearView()
  const response = await store.request({ type: 'ANALYZE_FILE', settings: store.snapshot() })
  if (response?.type === 'ANALYSIS_COMPLETED') {
    analyzedSettings = analysisKey()
    analysisTime.value = response.milliseconds
  }
}
function colRule(index: number) {
  return store.settings.columns[cellKey(sheetId.value, 0, index)]
}
function updateColumn(index: number, rule: Rule) {
  const key = cellKey(sheetId.value, 0, index)
  store.settings.columns[key] = { ...store.settings.columns[key], ...rule }
  clearView()
}
async function updatePreview() {
  selected.value = undefined
  const response = await store.request({
    type: 'GET_PREVIEW',
    sheetId: sheetId.value,
    page: page.value,
    columnPage: columnPage.value,
    filter: filter.value,
  })
  if (response?.type === 'PREVIEW_UPDATED') preview.value = response.preview
}
function filterChange() {
  page.value = 0
  void updatePreview()
}
function paginate(offset: number, columns = false) {
  const current = columns ? columnPage : page
  current.value += offset
  void updatePreview()
}
async function sheetChange() {
  page.value = 0
  columnPage.value = 0
  if (step.value === 3) await updatePreview()
}
async function transform() {
  clearView()
  if (analyzedSettings !== analysisKey()) {
    await analyze()
    if (analyzedSettings !== analysisKey()) return
  }
  const response = await store.request({ type: 'TRANSFORM_FILE', settings: store.snapshot() })
  if (response?.type === 'TRANSFORM_COMPLETED') {
    result.value = response
    step.value = 3
    await updatePreview()
  }
}
function selectCell(row: number, col: number, value: string) {
  selected.value = { row, col }
  edited.value = value
}
async function applyCell(edit: boolean) {
  const key = selectedKey.value
  if (!key) return
  if (edit) store.settings.edits[key] = edited.value
  else delete store.settings.edits[key]
  await transform()
}
async function move(target: number) {
  if (target > 2 && !result.value) return
  if (target === 2 && step.value > 2) clearView()
  step.value = target
  if (target === 3) await updatePreview()
}
function toggleHidden() {
  if (!exportable.value.some((item) => item.id === exportSheet.value))
    exportSheet.value = exportable.value[0]?.id ?? ''
}
async function download(output: 'csv' | 'xlsx') {
  const response = await store.request({
    type: 'EXPORT_FILE',
    options: {
      format: output,
      sheetId: exportSheet.value,
      includeHidden: includeHidden.value,
      includeHiddenCells: includeHiddenCells.value,
    },
  })
  if (response?.type === 'EXPORT_COMPLETED') store.download(response.buffer, output)
}
</script>
<template>
  <div class="wrap workspace">
    <div class="work-heading">
      <div>
        <h1>파일 작업 공간</h1>
        <p><LockKeyhole :size="15" /> 원본 파일과 가명 키는 브라우저 안에서만 처리됩니다.</p>
      </div>
      <button v-if="store.file" class="button secondary" @click="reset()">작업 초기화</button>
    </div>
    <nav class="progress-nav" aria-label="작업 단계">
      <button
        v-for="(label, i) in steps"
        :key="label"
        type="button"
        :aria-current="i === step ? 'step' : undefined"
        :disabled="store.busy || (i > 0 && !sheet) || (i > 2 && !result)"
        @click="move(i)"
      >
        <span>{{ i + 1 }}</span>{{ label }}
      </button>
    </nav>
    <div v-if="store.busy" class="status" role="status">
      <div>
        <strong>{{ store.status }}</strong><progress :value="store.percent" max="100" /><span
          >{{ store.percent }}%</span
        >
      </div>
      <button class="button secondary" @click="reset(true)">작업 취소</button>
    </div>
    <p v-else-if="store.status && store.status !== '완료' && !store.error" role="status">
      {{ store.status }}
    </p>
    <p v-if="store.error" class="warning" role="alert">{{ store.error }}</p>
    <fieldset class="stage" :disabled="store.busy">
      <template v-if="step === 0">
        <h2>파일 선택</h2>
        <div
          class="dropzone"
          :class="{ dragging }"
          @dragover.prevent="dragging = true"
          @dragleave="dragging = false"
          @drop.prevent="drop"
        >
          <span class="upload-icon"><UploadCloud :size="27" /></span>
          <strong>파일을 여기로 끌어다 놓으세요</strong>
          <p>XLSX 또는 CSV · 최대 20 MB</p>
          <label class="button primary file-button"
            >파일 선택<input
              type="file"
              accept=".csv,.xlsx"
              aria-label="파일 선택"
              @change="fileInput"
          /></label>
        </div>
        <div class="actions">
          <label
            >CSV 인코딩<select v-model="encoding">
              <option value="auto">자동 감지</option>
              <option value="utf-8">UTF-8</option>
              <option value="euc-kr">CP949 / EUC-KR</option>
            </select></label
          ><button
            v-if="store.file && csv"
            type="button"
            class="button secondary"
            @click="load(store.file)"
          >
            다시 읽기</button
          ><a :href="app.samples.csv" download>샘플 CSV</a
          ><a :href="app.samples.xlsx" download>샘플 XLSX</a>
        </div>
      </template>
      <div v-if="store.file" class="file-strip">
        <FileSpreadsheet :size="19" /><strong>{{ store.file.name }}</strong
        ><span>{{ format(store.file.size) }} B</span
        ><span v-if="csv && detectedEncoding"
          >{{ detectedEncoding.toUpperCase() }} · {{ delimiter === '\t' ? '탭' : delimiter }}</span
        >
      </div>
      <template v-if="sheet && step > 0">
        <div class="toolbar" v-if="step < 4">
          <label
            >워크시트<select v-model="sheetId" @change="sheetChange">
              <option v-for="item in store.analysis" :key="item.id" :value="item.id">
                {{ item.name }}{{ item.hidden ? ' (숨김)' : '' }}
              </option>
            </select></label
          >
          <label v-if="step < 3"
            >헤더 행 (없음: 0)<input
              type="number"
              min="0"
              :max="sheet.rows"
              :value="store.settings.headers[sheetId] ?? 1"
              @change="
                (e) => {
                  const v = (e.target as HTMLInputElement).valueAsNumber
                  if (Number.isInteger(v) && v >= 0 && v <= (sheet?.rows ?? 0)) {
                    store.settings.headers[sheetId] = v
                    analyze()
                  }
                }
              "
          /></label>
        </div>
        <template v-if="step === 1">
          <h2>탐지 결과</h2>
          <div class="metrics">
            <div
              v-for="[name, value] in [
                ['워크시트', store.analysis.length],
                ['행 / 열 합계', format(stats.rows) + ' / ' + format(stats.columns)],
                ['검사 셀', stats.scanned],
                ['탐지 셀', stats.detected],
                ['탐지 건', stats.occurrences],
                ['확인 권장 건', stats.review],
              ]"
              :key="name"
            >
              <strong>{{ typeof value === 'number' ? format(value) : value }}</strong><span>{{
                name
              }}</span>
            </div>
          </div>
          <p class="muted">
            읽기 및 검사 {{ (analysisTime / 1000).toFixed(2) }}초 · 한 셀에서 여러 항목이 탐지될 수
            있습니다.
          </p>
          <ul v-if="counts.length" class="tags">
            <li v-for="item in counts" :key="item.key">
              {{ item.label }} {{ format(item.value) }}
            </li>
          </ul>
          <div v-else class="status">
            자동 탐지 후보가 없습니다. 규칙을 직접 지정할 수 있습니다.
          </div>
          <p v-if="!csv" class="notice">
            셀 값을 검사합니다. 서식, 메타데이터, 차트, 이미지, 문서 객체와 외부 연결은 검사 및
            내보내기에서 제외합니다.
          </p>
          <p v-if="sheet.hidden || sheet.hiddenRows || sheet.hiddenColumns" class="warning">
            숨김 시트 {{ sheet.hidden ? '해당' : '일반' }} · 숨김 행 {{ sheet.hiddenRows }}개 · 숨김
            열 {{ sheet.hiddenColumns }}개. 다운로드에서 포함 여부를 선택하세요.
          </p>
          <ul v-if="sheet.warnings.length" class="warning">
            <li v-for="warning in sheet.warnings" :key="warning">{{ warning }}</li>
          </ul>
          <div class="actions">
            <button class="button secondary" @click="move(0)">이전</button
            ><button class="button primary" @click="move(2)">규칙 설정</button>
          </div>
        </template>
        <template v-if="step === 2">
          <h2>변환 규칙 설정</h2>
          <p class="muted">
            셀, 열, 시트, 개인정보 유형, 전역 순으로 적용합니다. 탐지 신뢰도는 검토를 돕는 내부
            점수입니다.
          </p>
          <div class="table-wrap">
            <table class="rules">
              <thead>
                <tr>
                  <th scope="col">열 · 샘플</th>
                  <th scope="col">발견 유형</th>
                  <th scope="col">신뢰도</th>
                  <th scope="col">유형 지정 / 변환 방식</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(column, i) in sheet.columns" :key="i">
                  <th scope="row">
                    <span>{{ column.name }}</span>
                    <details v-if="column.samples.length">
                      <summary>샘플 {{ column.samples.length }}개</summary>
                      <ul>
                        <li v-for="sample in column.samples" :key="sample">{{ sample }}</li>
                      </ul>
                    </details>
                  </th>
                  <td>{{ labels[column.kind] }}</td>
                  <td>
                    {{ score(column.confidence) }}
                    <small v-if="column.confidence">({{ column.confidence }})</small>
                  </td>
                  <td>
                    <div class="row-fields">
                      <select
                        :aria-label="column.name + ' 유형'"
                        :value="colRule(i)?.kind ?? ''"
                        @change="
                          (e) =>
                            updateColumn(i, {
                              kind: ((e.target as HTMLSelectElement).value || undefined) as
                                Kind | undefined,
                            })
                        "
                      >
                        <option value="">자동 탐지</option>
                        <option v-for="(label, key) in labels" :key="key" :value="key">
                          {{ label }}
                        </option>
                      </select>
                      <select
                        :aria-label="column.name + ' 변환 방식'"
                        :value="colRule(i)?.mode ?? ''"
                        @change="
                          (e) =>
                            updateColumn(i, {
                              mode: ((e.target as HTMLSelectElement).value ||
                                undefined) as Rule['mode'],
                            })
                        "
                      >
                        <option value="">상위 정책 따르기</option>
                        <option v-for="(label, key) in modes" :key="key" :value="key">
                          {{ label }}
                        </option>
                      </select>
                    </div>
                    <details>
                      <summary>열별 세부 규칙</summary>
                      <RuleEditor
                        :model-value="colRule(i) ?? {}"
                        @update:model-value="updateColumn(i, $event)"
                      />
                    </details>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <details class="advanced">
            <summary>전역 · 시트 · 유형별 규칙과 사용자 패턴</summary>
            <h3>전역 기본값</h3>
            <RuleEditor v-model="store.settings.global" />
            <h3>현재 시트</h3>
            <RuleEditor v-model="sheetRule" />
            <h3>유형별 정책</h3>
            <label
              >유형<select v-model="typePolicy">
                <option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option>
              </select></label
            ><RuleEditor v-model="typeRule" />
            <div class="fields">
              <label
                >사용자 정의 정규표현식<input
                  v-model="store.settings.custom"
                  placeholder="예: ID-[0-9]{6}"
                  maxlength="256" /></label
              ><label
                >가명처리 키<input
                  v-model="store.settings.key"
                  type="password"
                  autocomplete="off"
                  maxlength="1024" /></label
              ><button class="button secondary" @click="analyze">탐지 다시 실행</button>
            </div>
            <p class="muted">
              사용자 정의 패턴은 4,096자 이하의 셀에 검사합니다. 같은 키와 규칙을 사용하면 서로 다른
              파일에서도 가명 식별자를 맞출 수 있습니다.
            </p>
          </details>
          <div class="actions">
            <button class="button secondary" @click="move(1)">이전</button
            ><button class="button primary" @click="transform">규칙 적용 및 결과 보기</button>
          </div>
        </template>
        <template v-if="step === 3 && result">
          <h2>결과 미리보기</h2>
          <p>
            변경 {{ format(result.changed) }}셀 · 잔존 후보 {{ format(verification) }}셀 · 변환 및
            재검사 {{ (result.milliseconds / 1000).toFixed(2) }}초
          </p>
          <div class="toolbar">
            <label
              >보기<select v-model="view">
                <option value="compare">전후 비교</option>
                <option value="original">원본</option>
                <option value="result">변환 결과</option>
              </select></label
            ><label
              >개인정보 유형<select v-model="filter" @change="filterChange">
                <option value="ALL">전체</option>
                <option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option>
              </select></label
            >
          </div>
          <div v-if="preview" class="table-wrap">
            <table>
              <caption class="sr-only">
                변환 전후 데이터
              </caption>
              <thead>
                <tr>
                  <th scope="col">행</th>
                  <th v-for="cell in preview.rows[0]?.cells" :key="cell.col" scope="col">
                    {{ cell.col + 1 }}열 · {{ sheet.columns[cell.col]?.name }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in preview.rows" :key="row.index">
                  <th scope="row">{{ row.index + 1 }}</th>
                  <td v-for="cell in row.cells" :key="cell.col" :class="{ changed: cell.changed }">
                    <button
                      class="cell"
                      :aria-label="`${row.index + 1}행 ${cell.col + 1}열 편집`"
                      @click="selectCell(row.index, cell.col, cell.result)"
                    >
                      <span
                        v-if="view !== 'result'"
                        :class="{ before: view === 'compare' && cell.changed }"
                        >{{ cell.original || '—' }}</span
                      >
                      <strong v-if="view === 'result' || (view === 'compare' && cell.changed)">{{
                        cell.result || '—'
                      }}</strong>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="!preview.total" class="notice">선택한 유형에 해당하는 행이 없습니다.</p>
          </div>
          <div v-if="preview" class="paging">
            <button class="button secondary" :disabled="page === 0" @click="paginate(-1)">
              이전 행</button
            ><span
              >{{ page + 1 }} /
              {{ Math.max(1, Math.ceil(preview.total / limits.preview)) }} 페이지</span
            ><button
              class="button secondary"
              :disabled="(page + 1) * limits.preview >= preview.total"
              @click="paginate(1)"
            >
              다음 행
            </button>
            <button
              v-if="preview.width > 12"
              class="button secondary"
              :disabled="columnPage === 0"
              @click="paginate(-1, true)"
            >
              이전 열</button
            ><button
              v-if="preview.width > 12"
              class="button secondary"
              :disabled="(columnPage + 1) * 12 >= preview.width"
              @click="paginate(1, true)"
            >
              다음 열
            </button>
          </div>
          <div v-if="selected" class="edit">
            <h3>{{ selected.row + 1 }}행 {{ selected.col + 1 }}열 편집</h3>
            <RuleEditor v-model="activeCellRule" kind />
            <div class="actions">
              <label>결과 직접 입력<input v-model="edited" :maxlength="limits.cellLength" /></label
              ><button class="button secondary" @click="applyCell(false)">셀 규칙 적용</button
              ><button class="button primary" @click="applyCell(true)">셀 값 적용</button
              ><button class="button secondary" @click="selected = undefined">닫기</button>
            </div>
          </div>
          <div class="actions">
            <button class="button secondary" @click="move(2)">규칙 수정</button
            ><button class="button primary" @click="move(4)">다운로드 설정</button>
          </div>
        </template>
        <template v-if="step === 4 && result">
          <h2>결과 다운로드</h2>
          <p>변경 {{ format(result.changed) }}셀 · 잔존 후보 {{ format(verification) }}셀</p>
          <p class="warning">
            탐지 누락 가능성이 있습니다. 결과에 남은 정보와 공유 범위를 확인하세요. 부분 마스킹이나
            가명 변환 뒤에도 개인을 식별할 수 있습니다.
          </p>
          <ul v-if="verification" class="tags">
            <li v-for="item in result.verification.filter((v) => v.cells)" :key="item.id">
              {{ store.analysis.find((s) => s.id === item.id)?.name }} {{ item.cells }}셀 ·
              {{
                Object.entries(item.counts)
                  .map(([kind, count]) => labels[kind as Kind] + ' ' + count)
                  .join(', ')
              }}
            </li>
          </ul>
          <p class="notice">
            XLSX는 값만 담은 새 시트를 생성합니다. 시트 이름은 새로 지정되며 원본 파일에는 변경이
            없습니다. CSV의 수식 위험 문자열은 텍스트로 저장됩니다.
          </p>
          <div class="checkboxes">
            <label v-if="store.analysis.some((item) => item.hidden)"
              ><input v-model="includeHidden" type="checkbox" @change="toggleHidden" /> 숨김 시트
              포함 (표시 상태로 저장)</label
            ><label v-if="store.analysis.some((item) => item.hiddenRows || item.hiddenColumns)"
              ><input v-model="includeHiddenCells" type="checkbox" /> 숨김 행과 열 포함 (표시 상태로
              저장)</label
            >
          </div>
          <label
            >CSV로 저장할 시트<select v-model="exportSheet">
              <option value="" disabled>시트 선택</option>
              <option v-for="item in exportable" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select></label
          >
          <div class="actions">
            <button class="button primary" :disabled="!exportable.length" @click="download('xlsx')">
              <Download :size="17" /> XLSX 다운로드</button
            ><button class="button secondary" :disabled="!exportSheet" @click="download('csv')">
              <Download :size="17" /> CSV 다운로드
            </button>
          </div>
          <div class="actions">
            <button class="button secondary" @click="move(3)">미리보기로 돌아가기</button
            ><button class="button secondary" @click="reset()">새 파일 처리</button>
          </div>
        </template>
      </template>
    </fieldset>
  </div>
</template>
