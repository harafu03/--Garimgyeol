import { Inflate, zipSync } from 'fflate'
import { limits } from '../config/app'

const invalid = () => new Error('손상되었거나 지원하지 않는 XLSX 압축 구조입니다.')
const excessive = () => new Error('XLSX 압축 해제 한도를 초과했습니다.')
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i
})

export function inspectZip(
  bytes: Uint8Array<ArrayBuffer>,
  inspect: (name: string, xml: string) => string | undefined,
) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (i: number) => view.getUint16(i, true)
  const u32 = (i: number) => view.getUint32(i, true)
  let end = bytes.length - 22
  while (
    end >= Math.max(0, bytes.length - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)
  )
    end--
  if (
    end < Math.max(0, bytes.length - 65557) ||
    u32(end + 4) !== 0 ||
    u16(end + 8) !== u16(end + 10)
  )
    throw invalid()
  const count = u16(end + 10)
  if (!count || count > limits.archiveEntries) throw excessive()
  const central = u32(end + 16)
  if (central + u32(end + 12) !== end) throw invalid()
  const names = new Set<string>()
  const verified: Record<string, Uint8Array> = Object.create(null)
  const encoder = new TextEncoder()
  const ranges: [number, number][] = []
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let position = central
  let declared = 0
  let actual = 0
  for (let entry = 0; entry < count; entry++) {
    if (position + 46 > end || u32(position) !== 0x02014b50) throw invalid()
    const flags = u16(position + 8)
    if (flags & 1) throw new Error('암호화된 엑셀은 잠금을 해제한 뒤 다시 저장하세요.')
    const method = u16(position + 10)
    const checksum = u32(position + 16)
    const compressed = u32(position + 20)
    const size = u32(position + 24)
    const nameLength = u16(position + 28)
    const next = position + 46 + nameLength + u16(position + 30) + u16(position + 32)
    const local = u32(position + 42)
    if (
      next > end ||
      local + 30 > central ||
      u32(local) !== 0x04034b50 ||
      u16(local + 6) !== flags ||
      u16(local + 8) !== method ||
      (method !== 0 && method !== 8) ||
      u16(local + 26) !== nameLength
    )
      throw invalid()
    const name = decoder.decode(bytes.subarray(position + 46, position + 46 + nameLength))
    if (
      names.has(name) ||
      !name ||
      /[\\\0]|^\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(name) ||
      name !== decoder.decode(bytes.subarray(local + 30, local + 30 + nameLength))
    )
      throw invalid()
    names.add(name)
    const start = local + 30 + nameLength + u16(local + 28)
    if (start + compressed > central) throw invalid()
    ranges.push([local, start + compressed])
    declared += size
    if (declared > limits.expandedBytes) throw excessive()
    let length = 0
    let crc = 0xffffffff
    const isXml = /\.(xml|rels)$/i.test(name)
    const xmlDecoder = new TextDecoder('utf-8', { fatal: true })
    const parts: string[] = []
    const consume = (chunk: Uint8Array<ArrayBuffer>) => {
      length += chunk.length
      actual += chunk.length
      if (actual > limits.expandedBytes || length > size) throw excessive()
      for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
      if (isXml) parts.push(xmlDecoder.decode(chunk, { stream: true }))
    }
    if (method === 0) consume(bytes.subarray(start, start + compressed))
    else {
      const inflater = new Inflate(consume)
      for (let i = 0; i < compressed; i += 2048) {
        const offset = Math.min(compressed, i + 2048)
        inflater.push(bytes.subarray(start + i, start + offset), offset === compressed)
      }
    }
    if (length !== size || (crc ^ 0xffffffff) >>> 0 !== checksum) throw invalid()
    if (isXml) {
      const xml = inspect(name, parts.join('') + xmlDecoder.decode())
      if (xml !== undefined) verified[name] = encoder.encode(xml)
    }
    position = next
  }
  ranges.sort((a, b) => a[0] - b[0])
  if (
    ranges.some(([start], index) => index > 0 && start < ranges[index - 1][1]) ||
    position !== end ||
    !names.has('[Content_Types].xml') ||
    !names.has('xl/workbook.xml')
  )
    throw invalid()
  return zipSync(verified, { level: 0 })
}
