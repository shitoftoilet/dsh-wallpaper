/**
 * dsh-wallpaper — 宿主侧（Host）半个插件。
 *
 * 三件事：
 * 1. 把本包登记为 Loader 条目，catalog 才会按 `package.json` 的 `dsh.client`
 *    把 `lib/client.js` 做成浏览器 bundle 并在 Web GUI 里加载。
 * 2. 导出 `Config`：DSH 的 settings 服务从「profile patch 里的插件 Config」投射出
 *    可写的设置命名空间。命名空间 id 就是本条目在 patch 里的 id（`dsh-wallpaper`），
 *    字段必须用 `.volatile()` 标成可热改，否则不会生成表单、前端 `set()` 会被拒绝。
 * 3. 注册视频壁纸的媒体接口（`/api/dsh-wallpaper/media`）：
 *    - `POST   ?name=xxx.mp4`  流式收一个视频，落到 `media/<16hex>.<ext>`
 *    - `GET    ?id=...`        支持 Range 的播放流（206 / 416）
 *    - `HEAD   ?id=...`        只回头信息
 *    - `DELETE ?id=...`        删除文件（幂等）
 *
 * Client 拿不到 Node 的 fs，写盘只能走 Host；这个接口用的是 DSH 内置文件上传插件
 * 同一套 `ctx.connection.fetch.register`（exact Fetch route，已认证 owner 才可访问）。
 */

import { randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, promises as fsp } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'

/** 设置命名空间（= profile patch 里的条目 id）。 */
export const SETTINGS_NAMESPACE = 'dsh-wallpaper'

/** 媒体接口路径。DSH 的 exact Fetch route 必须以 `/api/` 开头。 */
export const MEDIA_ROUTE = '/api/dsh-wallpaper/media'

/**
 * 上传接口。
 *
 * 必须和播放接口分成两个 exact path：DSH 的 `requestBody` 是**按路由**而不是按方法配置的，
 * 同一个路由声明 `'streaming'` 后，GET/HEAD 也会被 bridge 当成带流的请求，
 * 而 `new Request(url, { method: 'GET', body: stream })` 在 Node 里会直接抛
 * `Request with GET/HEAD method cannot have body`，表现为接口 400、视频格式错误。
 * 所以上传单独用 `/upload`（POST + streaming），播放/删除用 `/media`（GET/HEAD/DELETE + buffered）。
 */
export const UPLOAD_ROUTE = '/api/dsh-wallpaper/upload'

/** 视频文件目录：插件包内的 `media/`。 */
export const MEDIA_DIR = fileURLToPath(new URL('../media/', import.meta.url))

/** 单个视频的体积上限（字节）。超过就拒绝，避免一次上传把磁盘塞满。 */
export const MAX_MEDIA_BYTES = 512 * 1024 * 1024

/** 允许的视频扩展名 → Content-Type。 */
const VIDEO_TYPES = Object.freeze({
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
})

/** 落盘文件名的严格格式，挡住 `../` 之类的路径穿越。 */
const VIDEO_ID_PATTERN = /^[0-9a-f]{16}\.(mp4|m4v|webm|mov|ogv)$/

/** 铺放方式。 */
const FITS = ['cover', 'contain', 'fill', 'tile']

/**
 * 可写的设置字段。
 *
 * `imageUrl` 存的是本地图片的 data URL；视频不存 data URL，只存 `videoId`（media/ 下的文件名），
 * 因为视频动辄几十 MB，base64 之后会把设置文档撑爆。
 *
 * ⚠️ 这里的枚举与范围必须和 `lib/client.js` 的 `FITS` / `RANGES` 保持一致。
 * 两边不一致时，前端写入会被 schema **静默拒绝**：界面已按本地状态画好，
 * 只有刷新页面才看得出值回退了（曾因 `stretch` vs `fill` 踩过一次）。
 */
export const Config = z.object({
  imageUrl: z.string().default('').volatile(),
  mediaKind: z.union(['image', 'video']).default('image').volatile(),
  videoId: z.string().default('').volatile(),
  fit: z.union(FITS).default('cover').volatile(),
  dim: z.number().step(1).min(0).max(80).default(18).volatile(),
  // 0 = 原样的不透明界面，80 = 壁纸几乎完全透出。
  opacity: z.number().step(5).min(0).max(80).default(55).volatile(),
  blur: z.number().step(1).min(0).max(20).default(0).volatile(),
  scrim: z.number().step(5).min(0).max(100).default(60).volatile(),
})

/** Loader 条目标识。 */
export const name = 'dsh-wallpaper'

/** Host 侧需要 Connection 服务才能注册媒体接口。 */
export const inject = ['connection']

// ───────────────────────────── 媒体接口 ─────────────────────────────

/** 媒体目录不存在时创建。 */
function ensureMediaDir() {
  mkdirSync(MEDIA_DIR, { recursive: true })
}

/** JSON 响应。 */
function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  })
}

/** 成功响应，形状与 DSH 文件上传接口一致（`{ ok: true, value }`）。 */
function okResponse(value) {
  return jsonResponse(200, { ok: true, value })
}

/** 失败响应。 */
function failResponse(status, message, code = 'dsh-wallpaper/media') {
  return jsonResponse(status, { ok: false, error: { code, message } })
}

/**
 * 从上传时的 `name` 里取扩展名。
 * 只认白名单，且先 `basename` 去掉目录部分，避免 `../../x.mp4`。
 */
function extensionOf(name) {
  if (typeof name !== 'string' || name === '') return null
  const base = basename(name).toLowerCase()
  const ext = extname(base)
  return VIDEO_TYPES[ext] === undefined ? null : ext
}

/** 把请求体流式写进临时文件，成功后再原子改名。 */
async function saveUpload(request) {
  const url = new URL(request.url)
  const name = url.searchParams.get('name')
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (contentType !== 'application/octet-stream') {
    return failResponse(415, 'content type must be application/octet-stream')
  }
  const contentLength = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(contentLength) && contentLength > MAX_MEDIA_BYTES) {
    return failResponse(413, `video is larger than ${MAX_MEDIA_BYTES} bytes`)
  }
  const ext = extensionOf(name)
  if (ext === null) return failResponse(415, 'unsupported video type (accept .mp4/.m4v/.webm/.mov/.ogv)')
  if (request.body === null) return failResponse(400, 'request body is empty')

  ensureMediaDir()
  const stem = randomBytes(8).toString('hex')
  const fileName = `${stem}${ext}`
  const finalPath = join(MEDIA_DIR, fileName)
  const tempPath = join(MEDIA_DIR, `${fileName}.tmp`)
  const writer = createWriteStream(tempPath)

  let bytes = 0
  let tooLarge = false
  try {
    const body = Readable.fromWeb(request.body)
    for await (const chunk of body) {
      bytes += chunk.length
      if (bytes > MAX_MEDIA_BYTES) {
        tooLarge = true
        body.destroy()
        break
      }
      if (!writer.write(chunk)) {
        await new Promise((resolve, reject) => {
          writer.once('drain', resolve)
          writer.once('error', reject)
        })
      }
    }
    if (tooLarge) throw new Error('too large')
    await new Promise((resolve, reject) => {
      writer.end(resolve)
      writer.once('error', reject)
    })
    await fsp.rename(tempPath, finalPath)
    return okResponse({ videoId: fileName, bytes })
  } catch (error) {
    writer.destroy()
    await fsp.rm(tempPath, { force: true }).catch(() => {})
    if (tooLarge) return failResponse(413, `video is larger than ${MAX_MEDIA_BYTES} bytes`)
    const message = error instanceof Error ? error.message : String(error)
    return failResponse(500, `upload failed: ${message}`)
  }
}

/** 解析单段 Range；返回 `{ start, end }`，不合法返回 null。 */
function parseRange(header, size) {
  if (typeof header !== 'string') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (match === null) return null
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isFinite(suffix) || suffix <= 0) return null
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(rawStart)
  const end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null
  return { start, end }
}

/** GET/HEAD：按 Range 返回视频流。 */
async function streamVideo(request) {
  const url = new URL(request.url)
  const id = url.searchParams.get('id') ?? ''
  if (!VIDEO_ID_PATTERN.test(id)) return failResponse(400, 'invalid video id')
  const filePath = join(MEDIA_DIR, id)
  const ext = extname(id).toLowerCase()
  const contentType = VIDEO_TYPES[ext]
  let size
  try {
    size = (await fsp.stat(filePath)).size
  } catch {
    return failResponse(404, 'video not found')
  }

  const baseHeaders = {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=604800, immutable',
    'x-content-type-options': 'nosniff',
    'content-disposition': `inline; filename="${id}"`,
  }

  if (request.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: { ...baseHeaders, 'content-length': String(size) },
    })
  }

  const rangeHeader = request.headers.get('range')
  if (rangeHeader === null || rangeHeader === '') {
    return new Response(Readable.toWeb(createReadStream(filePath)), {
      status: 200,
      headers: { ...baseHeaders, 'content-length': String(size) },
    })
  }

  const range = parseRange(rangeHeader, size)
  if (range === null) {
    return new Response(null, {
      status: 416,
      headers: { ...baseHeaders, 'content-range': `bytes */${size}` },
    })
  }
  const { start, end } = range
  return new Response(Readable.toWeb(createReadStream(filePath, { start, end })), {
    status: 206,
    headers: {
      ...baseHeaders,
      'content-range': `bytes ${String(start)}-${String(end)}/${String(size)}`,
      'content-length': String(end - start + 1),
    },
  })
}

/** DELETE：删除一个视频文件，文件不存在也算成功（幂等）。 */
async function deleteVideo(request) {
  const url = new URL(request.url)
  const id = url.searchParams.get('id') ?? ''
  if (!VIDEO_ID_PATTERN.test(id)) return failResponse(400, 'invalid video id')
  await fsp.rm(join(MEDIA_DIR, id), { force: true })
  return okResponse({ deleted: true })
}

/** 媒体接口总入口：按 method 分发。 */
async function handleMediaRequest(request) {
  try {
    const method = request.method.toUpperCase()
    if (method === 'POST') return await saveUpload(request)
    if (method === 'GET' || method === 'HEAD') return await streamVideo(request)
    if (method === 'DELETE') return await deleteVideo(request)
    return new Response(null, {
      status: 405,
      headers: { allow: 'GET, HEAD, POST, DELETE' },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return failResponse(500, `media route failed: ${message}`)
  }
}

// ───────────────────────────── 插件主体 ─────────────────────────────

/**
 * 注册媒体接口；`apply()` 里没有别的服务要搭建。
 */
export function apply(ctx) {
  ensureMediaDir()
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: UPLOAD_ROUTE,
        methods: ['POST'],
        requestBody: 'streaming',
        fetch: handleMediaRequest,
      }),
    'dsh-wallpaper: upload route',
  )
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: MEDIA_ROUTE,
        methods: ['GET', 'HEAD', 'DELETE'],
        requestBody: 'buffered',
        fetch: handleMediaRequest,
      }),
    'dsh-wallpaper: media route',
  )
}
