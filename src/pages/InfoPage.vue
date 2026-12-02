<script setup lang="ts">
import { useRoute } from 'vue-router'
const route = useRoute()
</script>
<template>
  <article class="wrap section prose">
    <h1>{{ route.meta.title }}</h1>
    <template v-if="route.name === 'guide'">
      <ol>
        <li>XLSX 또는 CSV 파일을 선택합니다. 한글이 깨지면 CP949/EUC-KR로 다시 읽습니다.</li>
        <li>시트를 선택하고 헤더 행을 지정합니다. 헤더가 없으면 0을 선택합니다.</li>
        <li>열별 샘플과 후보를 검토하고 변환 방식과 유형을 조정합니다.</li>
        <li>
          결과 미리보기에서 셀을 클릭하면 예외 규칙과 결과 값을 설정할 수 있습니다. 편집 후 규칙을
          다시 적용합니다.
        </li>
        <li>잔존 후보와 숨김 영역을 확인하고 결과를 다운로드합니다.</li>
      </ol>
      <p>최대 20 MB, 20개 시트, 시트당 50,000행과 200열, 전체 표 영역 500,000셀을 지원합니다.</p>
    </template>
    <template v-else-if="route.name === 'privacy'">
      <h2>브라우저 메모리에서 처리</h2>
      <p>
        파일명, 셀, 결과, 사용자 정의 패턴과 가명 키는 파일 작업에만 사용합니다. 서버에 업로드하거나
        브라우저 영구 저장소에 보관하지 않습니다.
      </p>
      <h2>테마와 작업 종료</h2>
      <p>
        선택한 밝기 테마만 로컬 저장소에 저장합니다. 작업을 초기화하거나 작업 화면에서 나가면 작업
        스레드를 종료하고 관련 데이터 참조를 해제합니다. 브라우저 메모리의 물리적 삭제 시점은
        브라우저가 관리합니다.
      </p>
      <p>다운로드한 파일과 브라우저의 다운로드 기록은 사용자의 기기에서 관리됩니다.</p>
    </template>
    <template v-else-if="route.name === 'terms'">
      <h2>공유 전 결과 검토</h2>
      <p>
        자동 탐지에는 오탐과 미탐이 있을 수 있으며 변환 뒤에도 개인정보가 남을 수 있습니다. 부분
        마스킹과 가명 치환 이후에도 개인을 식별할 가능성이 있습니다. 사용자가 공유 전 결과와 이용
        목적에 적용되는 요건을 확인해야 합니다.
      </p>
      <h2>파일 지원 범위</h2>
      <p>
        원본 서식, 문서 메타데이터, 차트, 첨부 객체 및 활성 수식을 유지하지 않습니다. 수식 캐시가
        없으면 해당 셀을 비웁니다. 숨김 데이터는 기본 내보내기에서 빠집니다.
      </p>
    </template>
    <p v-else>주소를 확인하거나 홈으로 돌아가세요.</p>
    <RouterLink class="button primary" :to="route.meta.private ? '/' : '/workspace'">{{
      route.meta.private ? '홈으로' : '작업 시작'
    }}</RouterLink>
  </article>
</template>
