import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { limits } from '../config/app'
import { newSettings, type Settings, type SheetStats } from '../core/model'
import type { Encoding } from '../core/csv'
import type { Message, Request, Response } from '../workers/protocol'

export const useWorkspace = defineStore('workspace', () => {
  const file = shallowRef<File>()
  const busy = ref(false)
  const percent = ref(0)
  const status = ref('')
  const error = ref('')
  const analysis = shallowRef<SheetStats[]>([])
  const settings = ref<Settings>(newSettings())
  let worker: Worker | undefined
  let serial = 0
  let pending: ((error: Error) => void) | undefined
  const urls = new Set<string>()

  function stop() {
    serial++
    worker?.terminate()
    worker = undefined
    pending?.(new Error('작업이 취소되었습니다.'))
    pending = undefined
    busy.value = false
    for (const url of urls) URL.revokeObjectURL(url)
    urls.clear()
  }
  function reset() {
    stop()
    file.value = undefined
    analysis.value = []
    settings.value = newSettings()
    status.value = ''
    percent.value = 0
    error.value = ''
  }
  function cancel() {
    reset()
    status.value = '작업이 취소되었습니다. 파일을 다시 선택할 수 있습니다.'
  }
  function request(data: Request, transfer: Transferable[] = []) {
    if (busy.value) return Promise.resolve(undefined)
    const id = ++serial
    busy.value = true
    error.value = ''
    percent.value = 0
    status.value = '작업을 시작합니다.'
    try {
      worker ??= new Worker(new URL('../workers/processing.worker.ts', import.meta.url), {
        type: 'module',
      })
    } catch {
      error.value = '파일 처리 작업을 시작할 수 없습니다.'
      busy.value = false
      return Promise.resolve(undefined)
    }
    const current = worker
    return new Promise<Exclude<Response, { type: 'PROGRESS_UPDATED' | 'ERROR_OCCURRED' }>>(
      (resolve, reject) => {
        pending = reject
        current.onmessage = ({ data: message }: MessageEvent<Message<Response>>) => {
          if (message.id !== id || id !== serial) return
          if (message.type === 'PROGRESS_UPDATED') {
            percent.value = message.percent
            status.value = message.message
          } else if (message.type === 'ERROR_OCCURRED') reject(new Error(message.message))
          else resolve(message)
        }
        current.onerror = (event) => {
          event.preventDefault()
          reject(new Error('파일 처리 작업을 계속할 수 없습니다. 파일을 다시 선택하세요.'))
        }
        current.postMessage({ ...data, id }, transfer)
      },
    )
      .then((response) => {
        if (id !== serial) return
        percent.value = 100
        status.value = '완료'
        if (response.type === 'ANALYSIS_COMPLETED') analysis.value = response.analysis
        return response
      })
      .catch((reason: Error) => {
        if (id === serial) {
          error.value = reason.message
          status.value = '처리 오류'
        }
      })
      .finally(() => {
        if (id === serial) {
          busy.value = false
          pending = undefined
        }
      })
  }
  async function load(selected: File, encoding: Encoding) {
    reset()
    if (!/\.(xlsx|csv)$/i.test(selected.name)) {
      error.value = 'XLSX 또는 CSV 파일을 선택하세요.'
      return
    }
    if (selected.size > limits.bytes) {
      error.value = '20 MB 이하의 파일을 선택하세요.'
      return
    }
    file.value = selected
    const id = ++serial
    busy.value = true
    status.value = '파일을 읽고 있습니다.'
    let buffer: ArrayBuffer
    try {
      buffer = await selected.arrayBuffer()
    } catch {
      if (id === serial) {
        error.value = '파일을 읽을 수 없습니다.'
        busy.value = false
      }
      return
    }
    if (id !== serial) return
    busy.value = false
    return request(
      { type: 'LOAD_FILE', name: selected.name, buffer, encoding, settings: snapshot() },
      [buffer],
    )
  }
  function snapshot(): Settings {
    return JSON.parse(JSON.stringify(settings.value))
  }
  function download(buffer: ArrayBuffer, format: 'csv' | 'xlsx') {
    const mime =
      format === 'csv'
        ? 'text/csv;charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    const url = URL.createObjectURL(new Blob([buffer], { type: mime }))
    urls.add(url)
    const link = document.createElement('a')
    link.href = url
    const basename = file.value?.name.replace(/\.[^.]+$/, '') || 'data'
    link.download = `${basename}_masked.${format}`
    link.click()
    window.setTimeout(() => {
      if (urls.delete(url)) URL.revokeObjectURL(url)
    }, 1000)
  }
  return {
    file,
    busy,
    percent,
    status,
    error,
    analysis,
    settings,
    reset,
    cancel,
    load,
    request,
    snapshot,
    download,
  }
})
