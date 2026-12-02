// Host 媒体接口的离线单测：上传 -> Range 读取 -> HEAD -> 删除。
// 运行：node test/test-media.mjs
import { Readable } from 'node:stream'
import { randomBytes } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const hostModule = fileURLToPath(new URL('../lib/index.js', import.meta.url))
const m = await import(pathToFileURL(hostModule).href)

const routes = []
const ctx = {
  effect(fn, label) {
    const dispose = fn()
    routes.push({ label, dispose })
    return dispose
  },
  connection: {
    fetch: {
      register(route) {
        routes.push({ label: 'route', route })
        return () => {}
      },
    },
  },
}

m.apply(ctx)
const uploadRoute = routes.find((item) => item.route?.path === m.UPLOAD_ROUTE)?.route
const mediaRoute = routes.find((item) => item.route?.path === m.MEDIA_ROUTE)?.route
if (!uploadRoute || !mediaRoute) throw new Error('routes not registered')
console.log('routes:', uploadRoute.path, uploadRoute.requestBody, '|', mediaRoute.path, mediaRoute.requestBody)

const uploadBase = 'http://local' + m.UPLOAD_ROUTE
const mediaBase = 'http://local' + m.MEDIA_ROUTE
const bytes = Buffer.from(randomBytes(256))

// 1. upload
const upload = new Request(`${uploadBase}?name=demo.mp4`, {
  method: 'POST',
  headers: { 'content-type': 'application/octet-stream' },
  body: Readable.toWeb(Readable.from([bytes])),
  duplex: 'half',
})
const upRes = await uploadRoute.fetch(upload)
const upBody = await upRes.json()
console.log('upload:', upRes.status, JSON.stringify(upBody))
if (upBody.ok !== true) process.exit(1)
const id = upBody.value.videoId

// 2. full GET
const getRes = await mediaRoute.fetch(new Request(`${mediaBase}?id=${id}`))
const full = await getRes.arrayBuffer()
console.log('get:', getRes.status, getRes.headers.get('content-type'), getRes.headers.get('accept-ranges'), full.byteLength)
if (full.byteLength !== bytes.length) throw new Error('full body size mismatch')

// 3. range GET
const rangeRes = await mediaRoute.fetch(new Request(`${mediaBase}?id=${id}`, { headers: { range: 'bytes=10-19' } }))
const part = await rangeRes.arrayBuffer()
console.log('range:', rangeRes.status, rangeRes.headers.get('content-range'), part.byteLength)
if (rangeRes.status !== 206 || part.byteLength !== 10) throw new Error('range failed')

// 4. HEAD
const headRes = await mediaRoute.fetch(new Request(`${mediaBase}?id=${id}`, { method: 'HEAD' }))
console.log('head:', headRes.status, headRes.headers.get('content-length'))

// 5. invalid id
const badRes = await mediaRoute.fetch(new Request(`${mediaBase}?id=../x.mp4`))
console.log('bad id:', badRes.status)

// 6. delete
const delRes = await mediaRoute.fetch(new Request(`${mediaBase}?id=${id}`, { method: 'DELETE' }))
console.log('delete:', delRes.status, JSON.stringify(await delRes.json()))
const goneRes = await mediaRoute.fetch(new Request(`${mediaBase}?id=${id}`))
console.log('after delete:', goneRes.status)
