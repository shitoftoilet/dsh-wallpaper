window.__ModuleLoader__.load({
	id: "dsh-wallpaper",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const React = require('react')
  const jsxRuntime = require('react/jsx-runtime')
  const storeModule = require('@deepseek-ai/dsh-client-store')
  const { useState, useEffect } = React
  const { jsx, jsxs } = jsxRuntime
  const { defineStore } = storeModule

  // ───────────────────────────── 常量 ─────────────────────────────

  /** 本插件拥有的设置命名空间（命名空间名与 Host 条目 id 一致）。 */
  const SETTINGS_NAMESPACE = 'dsh-wallpaper'
  /** 设置界面里的文案命名空间。 */
  const LOCALE_NS = 'dsh-wallpaper'
  /** 偏好字段。 */
  const FIELD_URL = 'imageUrl'
  const FIELD_KIND = 'mediaKind'
  const FIELD_VIDEO = 'videoId'
  const FIELD_FIT = 'fit'
  const FIELD_DIM = 'dim'
  const FIELD_OPACITY = 'opacity'
  const FIELD_BLUR = 'blur'
  const FIELD_SCRIM = 'scrim'
  /** 本插件的样式标签，卸载时整块移除。 */
  const STYLE_TAG_ID = 'dsh-wallpaper/styles.css'
  const LAYER_ID = 'dsh-wallpaper-root'
  const TINT_ID = 'dsh-wallpaper-tint'
  const VIDEO_ID = 'dsh-wallpaper-video'

  /**
   * 视频媒体接口（Host 注册的 exact Fetch route）。
   * 客户端把开头的 `/` 去掉，按 `document.baseURI` 解析成同源相对地址——
   * 这与 DSH 内置文件上传插件的做法一致。
   */
  const MEDIA_ROUTE = '/api/dsh-wallpaper/media'
  const MEDIA_PATH = MEDIA_ROUTE.slice(1)
  /** 上传是单独的 exact route：GET/HEAD 不能和 streaming 请求体共用一条路由。 */
  const UPLOAD_ROUTE = '/api/dsh-wallpaper/upload'
  const UPLOAD_PATH = UPLOAD_ROUTE.slice(1)
  /** 单个视频的体积上限，必须与 Host 的 MAX_MEDIA_BYTES 一致。 */
  const MAX_VIDEO_BYTES = 512 * 1024 * 1024
  /** 允许的扩展名与视频 MIME。 */
  const VIDEO_EXTS = Object.freeze(['.mp4', '.m4v', '.webm', '.mov', '.ogv'])
  const VIDEO_TYPES = /^video\/(mp4|webm|quicktime|x-m4v|ogg)$/i
  /** 落盘文件名格式，必须与 Host 的 VIDEO_ID_PATTERN 一致。 */
  const VIDEO_ID_PATTERN = /^[0-9a-f]{16}\.(mp4|m4v|webm|mov|ogv)$/

  /** 默认值：开着插件就能看到一点效果，但足够克制。 */
  const DEFAULTS = Object.freeze({
    imageUrl: '',
    mediaKind: 'image',
    videoId: '',
    fit: 'cover',
    dim: 18,
    opacity: 55,
    blur: 0,
    scrim: 60,
  })

  /** 各数值字段的范围。 */
  // 范围必须与 Host 侧 Config 的 min/max/step 一致，否则滑杆能拖到 schema 不接受的值。
  const RANGES = Object.freeze({
    dim: { min: 0, max: 80, step: 1 },
    opacity: { min: 0, max: 80, step: 5 },
    blur: { min: 0, max: 20, step: 1 },
    scrim: { min: 0, max: 100, step: 5 },
  })

  /** 图片铺放方式。 */
  // 枚举值必须与 Host 侧 Config 里的 z.union 完全一致，否则写入会被 schema 拒绝
  // （表现为「画面立刻变了，但刷新后回退」——见 lib/index.js）。
  const FITS = Object.freeze([
    { id: 'cover', labelKey: 'fit.cover' },
    { id: 'contain', labelKey: 'fit.contain' },
    { id: 'fill', labelKey: 'fit.fill' },
    { id: 'tile', labelKey: 'fit.tile' },
  ])

  // ───────────────────────────── 文案 ─────────────────────────────

  const zh = {
    'wallpaper.title': '壁纸',
    'wallpaper.description': '给 Harness 界面铺一张背景图或一段视频，面板会半透明磨砂透出它。',
    'wallpaper.pickImage': '选择图片',
    'wallpaper.replaceImage': '更换图片',
    'wallpaper.pickVideo': '选择视频',
    'wallpaper.replaceVideo': '更换视频',
    'wallpaper.picking': '处理中…',
    'wallpaper.useImage': '用图片壁纸',
    'wallpaper.useVideo': '用视频壁纸',
    'wallpaper.clear': '移除壁纸',
    'wallpaper.clearAll': '恢复全部默认',
    'wallpaper.none': '未设置：选择一张图片或一段视频即可铺满整个界面。',
    'wallpaper.hint': '提示：要从「聊天」页面开始把整个窗口铺满，请先在左侧随便点开一个会话。',
    'wallpaper.videoHint': '视频会复制到插件的 media/ 目录并静音循环；窗口失焦或隐藏时自动暂停。',
    'wallpaper.fit': '铺放方式',
    'fit.cover': '裁剪铺满',
    'fit.contain': '完整显示',
    'fit.fill': '拉伸铺满',
    'fit.tile': '平铺',
    'wallpaper.dim': '压暗壁纸',
    'wallpaper.dim.description': '深色主题下把照片压暗、浅色主题下提亮，让文字更清楚。',
    'wallpaper.opacity': '壁纸可见度',
    'wallpaper.opacity.description': '越高壁纸越透出来；拖回 0 就是原来的不透明界面。',
    'wallpaper.blur': '壁纸模糊',
    'wallpaper.scrim': '磨砂强度',
    'wallpaper.scrim.description': '磨砂越强，文字后的背景越糊、越好读。',
    'wallpaper.error.image': '读取这张图片失败，请换一张试试。',
    'wallpaper.error.video': '视频上传失败，请检查网络或换一个文件。',
    'wallpaper.error.tooLarge': '视频超过 512MB，请换一个小一点的。',
    'wallpaper.error.type': '这个视频格式浏览器放不了，请换 mp4 / webm / mov。',
  }
  const en = {
    'wallpaper.title': 'Wallpaper',
    'wallpaper.description': 'Paint the Harness UI over an image or video; panels let it show through a frosted layer.',
    'wallpaper.pickImage': 'Choose image',
    'wallpaper.replaceImage': 'Replace image',
    'wallpaper.pickVideo': 'Choose video',
    'wallpaper.replaceVideo': 'Replace video',
    'wallpaper.picking': 'Working…',
    'wallpaper.useImage': 'Use image',
    'wallpaper.useVideo': 'Use video',
    'wallpaper.clear': 'Remove wallpaper',
    'wallpaper.clearAll': 'Reset all',
    'wallpaper.none': 'None yet — pick an image or a video to fill the whole window.',
    'wallpaper.hint': 'Tip: open a conversation first so the wallpaper can fill the whole window.',
    'wallpaper.videoHint': 'The video is copied into the plugin media/ folder and loops muted; it pauses when the window loses focus or is hidden.',
    'wallpaper.fit': 'Fit',
    'fit.cover': 'Cover',
    'fit.contain': 'Contain',
    'fit.fill': 'Stretch',
    'fit.tile': 'Tile',
    'wallpaper.dim': 'Dim image',
    'wallpaper.dim.description': 'Darkens the image in dark themes and brightens it in light themes.',
    'wallpaper.opacity': 'Wallpaper visibility',
    'wallpaper.opacity.description': 'Higher lets more of the image through; 0 restores the plain opaque UI.',
    'wallpaper.blur': 'Image blur',
    'wallpaper.scrim': 'Frost',
    'wallpaper.scrim.description': 'More frost blurs what sits behind text.',
    'wallpaper.error.image': 'That image could not be read — try another one.',
    'wallpaper.error.video': 'The video could not be uploaded — check the connection or try another file.',
    'wallpaper.error.tooLarge': 'That video is larger than 512MB — try a smaller one.',
    'wallpaper.error.type': 'That video format cannot play in this browser — use mp4 / webm / mov.',
  }

  // ───────────────────────────── 样式 ─────────────────────────────

  const css = `
/* 壁纸层：固定在视口最底部，只负责画图。
   z-index 用负值，保证它落在所有正常流内容之下，不需要给每个面板补 z-index。 */
#${LAYER_ID} {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-position: center center;
  background-repeat: no-repeat;
  background-size: cover;
  transition: opacity .25s var(--ds-ease-in-out, ease);
}
/* 压暗/提亮层：只盖在壁纸上，不碰界面。 */
#${TINT_ID} {
  position: absolute;
  inset: 0;
  background: var(--dsh-wallpaper-dim-color, rgba(0, 0, 0, .18));
  transition: background-color .2s var(--ds-ease-in-out, ease);
}
body[data-ds-dark-theme] #${TINT_ID} {
  background: var(--dsh-wallpaper-dim-color-dark, rgba(0, 0, 0, .34));
}
/* 视频层：铺在压暗层下面，object-fit 由 paint 按 fit 设置。 */
#${VIDEO_ID} {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
  background: #000;
}

/* ── 关键：把根节点的底色让开 ──
   body 上有 \`background: var(--dsw-alias-bg-base)\` 这样一条规则（主题注入的），
   它是不透明的，会把 -1 层之外的任何东西都镀上一层底色，壁纸就完全看不见。
   所以壁纸开启时必须同时把 body/html 的底色清掉，光改 --dsw-alias-bg-base 不够：
   那个变量是在 body 上被读的，只在 _frame 上覆盖它不会影响 body 自己。 */
html[data-dsh-wallpaper="on"],
html[data-dsh-wallpaper="on"] body {
  background: transparent !important;
}

/* 磨砂：主框架保持透明，让壁纸从面板下面透出来。
   注意三栏容器自己也带底色（侧栏是 --dsw-specific-sidebar-fill），
   不清掉的话壁纸会被压在栏底色下面，只有玻璃面板那一层半透明是没用的。 */
html[data-dsh-wallpaper="on"] [class*="_frame"],
html[data-dsh-wallpaper="on"] [class*="_sidebarCol"],
html[data-dsh-wallpaper="on"] [class*="_centerCol"],
html[data-dsh-wallpaper="on"] [class*="_rightbarCol"],
html[data-dsh-wallpaper="on"] [class*="_bottomRow"] {
  background-color: transparent !important;
  background-image: none !important;
}

/* 会话/面板玻璃。
   取色用 --dsw-alias-bg-layer-2（面板本来的底色），alpha 越高越透、越低越实。
   alpha=0 时等价于原来的不透明面板，所以这一档永远安全。 */
html[data-dsh-wallpaper="on"] [data-dsh-wallpaper-glass] {
  position: relative;
  background-color: color-mix(
    in srgb,
    var(--dsw-alias-bg-layer-2, #2c2c2e) var(--dsh-wallpaper-glass-alpha, 55%),
    transparent
  );
  -webkit-backdrop-filter: blur(var(--dsh-wallpaper-glass-blur, 0px)) saturate(130%);
  backdrop-filter: blur(var(--dsh-wallpaper-glass-blur, 0px)) saturate(130%);
}

/* 中栏顶部的标题栏不要压出双层玻璃。 */
html[data-dsh-wallpaper="on"] [class*="_headerBlank"] { background: transparent; }

/* 设置行。 */
[data-dsh-wallpaper-row] {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 0;
  border-bottom: .5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
}
[data-dsh-wallpaper-row] .dw-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
[data-dsh-wallpaper-row] .dw-title { font-size: 14px; line-height: 22px; }
[data-dsh-wallpaper-row] .dw-desc {
  margin-top: 2px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
[data-dsh-wallpaper-row] .dw-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
[data-dsh-wallpaper-row] .dw-error {
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}
[data-dsh-wallpaper-row] .dw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
[data-dsh-wallpaper-row] .dw-button {
  box-sizing: border-box;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2, transparent);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  padding: 6px 12px;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}
[data-dsh-wallpaper-row] .dw-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
[data-dsh-wallpaper-row] .dw-button:disabled { color: var(--dsw-alias-label-caption); cursor: default; }
[data-dsh-wallpaper-row] .dw-button[data-primary] {
  border-color: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-state-business-primary);
}
[data-dsh-wallpaper-row] .dw-thumb {
  box-sizing: border-box;
  width: 100%;
  max-height: 148px;
  object-fit: cover;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1, transparent);
}
[data-dsh-wallpaper-row] .dw-control {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 56px;
  align-items: center;
  gap: 12px;
}
[data-dsh-wallpaper-row] .dw-label { color: var(--dsw-alias-label-secondary); font-size: 13px; }
[data-dsh-wallpaper-row] .dw-value {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
[data-dsh-wallpaper-row] .dw-slider { width: 100%; accent-color: var(--dsw-alias-state-business-primary); }
[data-dsh-wallpaper-row] .dw-select {
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  padding: 5px 8px;
  font: inherit;
  font-size: 13px;
}
`

  /**
   * 注入插件样式；返回清理函数（HMR 重载也安全）。
   */
  function installStyles() {
    if (typeof document === 'undefined') return () => {}
    let tag = document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_TAG_ID)}]`)
    if (tag === null) {
      tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-wallpaper'
      tag.dataset.pluginCss = STYLE_TAG_ID
      document.head.appendChild(tag)
    }
    tag.textContent = css
    return () => {
      tag.remove()
    }
  }

  // ───────────────────────────── 偏好读写 ─────────────────────────────

  /** 把线路值/默认值整理成合法的偏好集合。 */
  function normalize(section) {
    const source = section !== null && typeof section === 'object' ? section : {}
    const clamp = (value, fallback, range) => {
      const number = Number(value)
      if (!Number.isFinite(number)) return fallback
      return Math.min(range.max, Math.max(range.min, Math.round(number)))
    }
    const imageUrl = typeof source[FIELD_URL] === 'string' ? source[FIELD_URL] : DEFAULTS.imageUrl
    const mediaKind = source[FIELD_KIND] === 'video' ? 'video' : 'image'
    const videoId =
      typeof source[FIELD_VIDEO] === 'string' && VIDEO_ID_PATTERN.test(source[FIELD_VIDEO])
        ? source[FIELD_VIDEO]
        : DEFAULTS.videoId
    const fit = FITS.some((option) => option.id === source[FIELD_FIT]) ? source[FIELD_FIT] : DEFAULTS.fit
    return {
      imageUrl,
      mediaKind,
      videoId,
      fit,
      dim: clamp(source[FIELD_DIM], DEFAULTS.dim, RANGES.dim),
      opacity: clamp(source[FIELD_OPACITY], DEFAULTS.opacity, RANGES.opacity),
      blur: clamp(source[FIELD_BLUR], DEFAULTS.blur, RANGES.blur),
      scrim: clamp(source[FIELD_SCRIM], DEFAULTS.scrim, RANGES.scrim),
    }
  }

  /** 合并出要写回设置文档的字段。 */
  function fieldsOf(prefs) {
    const fields = {}
    fields[FIELD_URL] = prefs.imageUrl
    fields[FIELD_KIND] = prefs.mediaKind
    fields[FIELD_VIDEO] = prefs.videoId
    fields[FIELD_FIT] = prefs.fit
    fields[FIELD_DIM] = prefs.dim
    fields[FIELD_OPACITY] = prefs.opacity
    fields[FIELD_BLUR] = prefs.blur
    fields[FIELD_SCRIM] = prefs.scrim
    return fields
  }

  // ───────────────────────────── 视频接口 ─────────────────────────────

  /** 拼出视频播放地址（同源相对路径 + 查询参数）。 */
  function mediaUrl(videoId) {
    const query = new URLSearchParams({ id: videoId })
    return new URL(`${MEDIA_PATH}?${query.toString()}`, document.baseURI).href
  }

  /** 打开系统文件选择框；取消时返回 null。 */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = accept
      const finish = (file) => {
        resolve(file)
      }
      input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true })
      input.addEventListener('cancel', () => finish(null), { once: true })
      input.click()
    })
  }

  /** 视频扩展名是否在白名单里（浏览器给不出 MIME 时兜底）。 */
  function videoExtensionOf(name) {
    const lower = typeof name === 'string' ? name.toLowerCase() : ''
    for (const ext of VIDEO_EXTS) {
      if (lower.endsWith(ext)) return ext
    }
    return null
  }

  /**
   * 把视频流式上传到 Host 的 media/ 目录。
   * 返回落盘文件名（`<16hex>.<ext>`），写进设置的是它，不是绝对路径。
   */
  async function uploadVideo(file) {
    const query = new URLSearchParams({ name: file.name })
    const url = new URL(`${UPLOAD_PATH}?${query.toString()}`, document.baseURI).href
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
      credentials: 'include',
    })
    let payload = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
    if (!response.ok || payload === null || payload.ok !== true) {
      const message = payload?.error?.message ?? `upload failed (${String(response.status)})`
      throw new Error(message)
    }
    const videoId = payload?.value?.videoId
    if (typeof videoId !== 'string' || !VIDEO_ID_PATTERN.test(videoId)) {
      throw new Error('host returned an invalid video id')
    }
    return videoId
  }

  /** 删除 media/ 下的视频文件；失败只记日志，不挡用户操作。 */
  async function deleteVideo(videoId) {
    if (typeof videoId !== 'string' || !VIDEO_ID_PATTERN.test(videoId)) return
    try {
      const query = new URLSearchParams({ id: videoId })
      const url = new URL(`${MEDIA_PATH}?${query.toString()}`, document.baseURI).href
      await fetch(url, { method: 'DELETE', credentials: 'include' })
    } catch (error) {
      console.warn('[dsh-wallpaper] could not delete video', videoId, error)
    }
  }

  /** 读本地文件成 data URL。 */
  const readAsDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
      reader.onerror = () => reject(reader.error === null ? new Error('read failed') : reader.error)
      reader.readAsDataURL(file)
    })

  // ───────────────────────────── 图片处理 ─────────────────────────────

  /** 接受的图片 MIME。HEIC/SVG 之类浏览器画不出来的会被下面的解码步骤挡掉。 */
  const IMAGE_TYPES = /^image\/(png|jpeg|jpg|webp|gif|bmp|avif)$/i

  /** 壁纸最长边上限（px）。超过就等比缩小，避免把设置文档撑爆。 */
  const MAX_EDGE = 2560

  /** 编码成 WebP/JPEG 时的质量。 */
  const ENCODE_QUALITY = 0.9

  /**
   * 把用户选的文件变成可以铺的背景图 data URL。
   *
   * data URL 会连同设置一起写进 Host 的 JSON 文档，所以不能把原图直接塞进去：
   * 一张 4000×3000 的手机照片 base64 后接近 10MB，既拖慢每次读写，也可能被写请求拒绝。
   * 这里统一走一遍 canvas：先按最长边缩到 MAX_EDGE 以内，再按格式重新编码。
   *
   * @param file 用户选的 File。
   * @returns 可直接用于 `background-image: url(...)` 的 data URL。
   */
  async function fileToWallpaperUrl(file) {
    if (file === null || file === undefined) throw new Error('no file')
    if (file.type !== '' && !IMAGE_TYPES.test(file.type)) throw new Error(`unsupported type ${file.type}`)

    const raw = await readAsDataUrl(file)
    if (raw === '') throw new Error('empty image')

    // 小图（已经不大、也是稳妥格式）直接原样用，省一次重编码。
    const isVectorOrLossless = /^data:image\/(png|gif|webp);/i.test(raw)
    if (file.size <= 1_500_000 && isVectorOrLossless) return raw

    const bitmap = await loadBitmap(raw)
    const { width, height } = bitmap
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
      throw new Error('image has no size')
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height))
    const targetWidth = Math.max(1, Math.round(width * scale))
    const targetHeight = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('canvas unavailable')
    context.drawImage(bitmap.source, 0, 0, targetWidth, targetHeight)
    if (typeof bitmap.release === 'function') bitmap.release()

    // WebP 体积最小；浏览器不支持时 toDataURL 会退回 PNG，体积仍比原始照片小。
    const encoded = canvas.toDataURL('image/webp', ENCODE_QUALITY)
    if (typeof encoded !== 'string' || !encoded.startsWith('data:image/')) throw new Error('encode failed')
    return encoded
  }

  /**
   * 把 data URL 解码成可绘制的位图。
   * 优先 `createImageBitmap`（快、能拿到真实尺寸），否则退回 `Image`。
   *
   * @param dataUrl 图片的 data URL。
   * @returns `{ source, width, height, release? }`。
   */
  async function loadBitmap(dataUrl) {
    if (typeof createImageBitmap === 'function') {
      try {
        const response = await fetch(dataUrl)
        const blob = await response.blob()
        const bitmap = await createImageBitmap(blob)
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => {
            bitmap.close()
          },
        }
      } catch {
        // 某些浏览器对 SVG/data URL 的 fetch+bitmap 组合会失败，继续走 Image。
      }
    }
    const image = await new Promise((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('image decode failed'))
      element.src = dataUrl
    })
    return { source: image, width: image.naturalWidth, height: image.naturalHeight }
  }

  // ───────────────────────────── 设置行 store ─────────────────────────────

  /**
   * 设置行状态。
   * `defineStore(spec)` 返回的是一份「工厂规格」，直接交给 `ctx.slots.register({ store })`，
   * 由槽位框架负责实例化并把 `useStore` 塞给组件；写入口在注册项的 `inject(actions)` 里拿到。
   */
  function createRowStore() {
    return defineStore({
      init: () => ({
        imageUrl: DEFAULTS.imageUrl,
        mediaKind: DEFAULTS.mediaKind,
        videoId: DEFAULTS.videoId,
        fit: DEFAULTS.fit,
        dim: DEFAULTS.dim,
        opacity: DEFAULTS.opacity,
        blur: DEFAULTS.blur,
        scrim: DEFAULTS.scrim,
        picking: false,
        error: '',
      }),
      actions: {
        sync: (draft, prefs) => {
          draft.imageUrl = prefs.imageUrl
          draft.mediaKind = prefs.mediaKind
          draft.videoId = prefs.videoId
          draft.fit = prefs.fit
          draft.dim = prefs.dim
          draft.opacity = prefs.opacity
          draft.blur = prefs.blur
          draft.scrim = prefs.scrim
        },
        setPicking: (draft, picking) => {
          draft.picking = picking
        },
        setError: (draft, error) => {
          draft.error = error
        },
      },
    })
  }

  // ───────────────────────────── 设置行组件 ─────────────────────────────

  /**
   * 一条滑杆：拖动时只改本地草稿，松手（change）才写设置。
   */
  function Slider(props) {
    const { label, value, range, format, onCommit } = props
    const [draft, setDraft] = useState(value)
    useEffect(() => {
      setDraft(value)
    }, [value])
    const commit = () => {
      if (draft !== value) onCommit(draft)
    }
    return jsxs('div', {
      className: 'dw-control',
      children: [
        jsx('span', { className: 'dw-label', children: label }),
        jsx('input', {
          className: 'dw-slider',
          type: 'range',
          min: range.min,
          max: range.max,
          step: range.step,
          value: draft,
          'aria-label': label,
          onChange: (event) => {
            setDraft(Number(event.target.value))
          },
          onPointerUp: commit,
          onKeyUp: commit,
          onBlur: commit,
        }),
        jsx('span', { className: 'dw-value', children: format(draft) }),
      ],
    })
  }

  /**
   * 「设置 → 通用」里的壁纸行。
   * 槽位注入（inject）给到的是本行的动作：动作里拿得到设置表单，组件只负责调用。
   */
  function WallpaperRow(props) {
    const { t, useStore, pickImage, pickVideo, patch, reset, clear, switchMedia } = props
    const imageUrl = useStore((s) => s.imageUrl)
    const mediaKind = useStore((s) => s.mediaKind)
    const videoId = useStore((s) => s.videoId)
    const fit = useStore((s) => s.fit)
    const dim = useStore((s) => s.dim)
    const opacity = useStore((s) => s.opacity)
    const blur = useStore((s) => s.blur)
    const scrim = useStore((s) => s.scrim)
    const picking = useStore((s) => s.picking)
    const error = useStore((s) => s.error)

    const percent = (value) => `${String(Math.round(value))}%`
    const pixels = (value) => `${String(Math.round(value))}px`

    const hasImage = imageUrl !== ''
    const hasVideo = videoId !== ''
    const useVideo = mediaKind === 'video' && hasVideo
    const showPreview = useVideo || hasImage

    return jsxs('div', {
      'data-dsh-wallpaper-row': '',
      children: [
        jsxs('div', {
          className: 'dw-head',
          children: [
            jsxs('div', {
              children: [
                jsx('div', { className: 'dw-title', children: t('wallpaper.title') }),
                jsx('div', { className: 'dw-desc', children: t('wallpaper.description') }),
              ],
            }),
            jsxs('div', {
              className: 'dw-actions',
              children: [
                jsx('button', {
                  type: 'button',
                  className: 'dw-button',
                  'data-primary': useVideo ? undefined : '',
                  disabled: picking,
                  onClick: () => {
                    void pickImage()
                  },
                  children: picking
                    ? t('wallpaper.picking')
                    : hasImage
                      ? t('wallpaper.replaceImage')
                      : t('wallpaper.pickImage'),
                }),
                jsx('button', {
                  type: 'button',
                  className: 'dw-button',
                  'data-primary': useVideo ? '' : undefined,
                  disabled: picking,
                  onClick: () => {
                    void pickVideo()
                  },
                  children: picking
                    ? t('wallpaper.picking')
                    : hasVideo
                      ? t('wallpaper.replaceVideo')
                      : t('wallpaper.pickVideo'),
                }),
                hasImage || hasVideo
                  ? jsx('button', {
                      type: 'button',
                      className: 'dw-button',
                      disabled: picking,
                      onClick: () => {
                        void clear()
                      },
                      children: t('wallpaper.clear'),
                    })
                  : null,
                hasImage && hasVideo
                  ? jsx('button', {
                      type: 'button',
                      className: 'dw-button',
                      disabled: picking,
                      onClick: () => {
                        void switchMedia()
                      },
                      children: useVideo ? t('wallpaper.useImage') : t('wallpaper.useVideo'),
                    })
                  : null,
                jsx('button', {
                  type: 'button',
                  className: 'dw-button',
                  disabled: picking,
                  onClick: () => {
                    void reset()
                  },
                  children: t('wallpaper.clearAll'),
                }),
              ],
            }),
          ],
        }),
        showPreview
          ? useVideo
            ? jsx(
                'video',
                {
                  className: 'dw-thumb',
                  src: `${mediaUrl(videoId)}#t=0.1`,
                  muted: true,
                  playsInline: true,
                  preload: 'metadata',
                  onError: () => {
                    console.warn('[dsh-wallpaper] preview video could not load')
                  },
                },
              )
            : jsx('img', {
                className: 'dw-thumb',
                src: imageUrl,
                alt: t('wallpaper.title'),
                onError: () => {
                  // 读不出来就在控制台留痕；预览保留，方便用户发现图片失效。
                  console.warn('[dsh-wallpaper] preview could not load')
                },
              })
          : jsx('div', { className: 'dw-hint', children: t('wallpaper.none') }),
        error === ''
          ? null
          : jsx('div', { className: 'dw-error', children: t(`wallpaper.error.${error}`) }),
        jsxs('div', {
          className: 'dw-control',
          children: [
            jsx('span', { className: 'dw-label', children: t('wallpaper.fit') }),
            jsx('select', {
              className: 'dw-select',
              value: fit,
              'aria-label': t('wallpaper.fit'),
              onChange: (event) => {
                patch({ fit: event.target.value })
              },
              children: FITS.map((option) => jsx('option', { value: option.id, children: t(option.labelKey) }, option.id)),
            }),
            jsx('span', {}),
          ],
        }),
        jsx(Slider, {
          label: t('wallpaper.opacity'),
          value: opacity,
          range: RANGES.opacity,
          format: percent,
          onCommit: (value) => {
            patch({ opacity: value })
          },
        }),
        jsx(Slider, {
          label: t('wallpaper.scrim'),
          value: scrim,
          range: RANGES.scrim,
          format: percent,
          onCommit: (value) => {
            patch({ scrim: value })
          },
        }),
        jsx(Slider, {
          label: t('wallpaper.dim'),
          value: dim,
          range: RANGES.dim,
          format: percent,
          onCommit: (value) => {
            patch({ dim: value })
          },
        }),
        jsx(Slider, {
          label: t('wallpaper.blur'),
          value: blur,
          range: RANGES.blur,
          format: pixels,
          onCommit: (value) => {
            patch({ blur: value })
          },
        }),
        jsx('div', { className: 'dw-hint', children: useVideo ? t('wallpaper.videoHint') : t('wallpaper.hint') }),
      ],
    })
  }

  // ───────────────────────────── 插件主体 ─────────────────────────────

  /** 客户端插件需要哪些服务到位才激活。 */
  const inject = ['configForms', 'slots', 'locale', 'remote']

  /** 插件主体。 */
  const apply = (ctx) => {
    try {
      applyInner(ctx)
      document.documentElement.setAttribute('data-dsh-wallpaper-boot', 'ok')
    } catch (error) {
      globalThis.__DSH_WALLPAPER_ERROR__ = {
        message: error && error.message,
        stack: error && error.stack,
      }
      document.documentElement.setAttribute('data-dsh-wallpaper-boot', 'failed: ' + (error && error.message))
      throw error
    }
  }

  const applyInner = (ctx) => {
    ctx.effect(installStyles, 'dsh-wallpaper: stylesheet')
    ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh, en }), 'dsh-wallpaper: settings row dictionaries')

    const scope = ctx.configForms.get(SETTINGS_NAMESPACE)
    const rowStore = createRowStore()

    // 槽位实例化后会把 actions 交回来；在此之前（极短暂）用一个空实现兜底。
    let rowActions = { sync: () => {}, setPicking: () => {}, setError: () => {} }

    /** 当前偏好；设置文档还没就绪时用默认值。 */
    const readSection = () => {
      const snapshot = scope.getSnapshot()
      return normalize(snapshot === undefined || snapshot === null ? undefined : snapshot.value)
    }

    /**
     * 把偏好写进设置文档。
     * `configForms.get(ns)` 的写入口是 `host.set(field, value)`（每个字段一次，返回 Promise）；
     * 它是唯一会落盘并被 Host 接受的方式——直接改本地 store 只会让界面短暂变化。
     *
     * 两个要点：
     * 1. **只写真正变化的字段**。`imageUrl` 是几百 KB 的 base64，每次拖滑杆都把它重写一遍，
     *    等于把整个 patch 文件重写一次，既慢又白白磨损磁盘。
     * 2. **检查返回值**。`scope.set` 返回 false 表示 Host 拒绝了这次写入（比如枚举值不在
     *    schema 的 union 里），这种失败是静默的：界面已经按本地状态画好了，只有刷新才看得出回退。
     *    不检查就等于把问题藏起来，所以这里把失败的字段名显式报出来。
     */
    const writeFields = (prefs, previous) => {
      const fields = fieldsOf(prefs)
      const keys = Object.keys(fields).filter(
        (key) => previous === undefined || previous[key] !== fields[key],
      )
      if (keys.length === 0) return Promise.resolve({ ok: true, rejected: [] })
      const results = keys.map((key) => {
        try {
          return Promise.resolve(scope.set(key, fields[key])).then(
            (accepted) => ({ key, accepted: accepted !== false }),
            (error) => ({ key, accepted: false, error }),
          )
        } catch (error) {
          return Promise.resolve({ key, accepted: false, error })
        }
      })
      return Promise.all(results).then((settled) => {
        const rejected = settled.filter((item) => !item.accepted).map((item) => item.key)
        if (rejected.length > 0) {
          console.warn('[dsh-wallpaper] Host rejected settings write:', rejected.join(', '))
        }
        return { ok: rejected.length === 0, rejected }
      })
    }

    /**
     * 当前偏好的**唯一真实来源**。
     *
     * 以前每次 `patch()` 都从 `scope.getSnapshot()` 重读一遍再合并，看起来更"同步"，
     * 实际有个致命时序问题：刚选完的图片还没写回设置文档（或者写请求被 Host 拒绝）时，
     * 读到的还是**旧图**；这时再拖一下滑杆，`{ ...旧值, opacity }` 就把图片悄悄覆盖回去了。
     * 用户看到的就是"调个参数，图变回去了"。
     *
     * 所以状态以这里为准，`scope` 的快照只在启动时和外部改动时灌进来。
     */
    let current = readSection()

    /** 记下最新状态并返回它（不落盘）。 */
    const remember = (partial) => {
      current = normalize({ ...current, ...partial })
      return current
    }

    /** 把字段合入设置并落盘。 */
    const patch = (partial) => {
      const previous = current
      const next = remember(partial)
      rowActions.sync(next)
      paint(next)
      return writeFields(next, previous)
    }

    /** 全部恢复默认。 */
    const reset = async () => {
      const previous = current
      current = { ...DEFAULTS }
      rowActions.sync(current)
      paint(current)
      const result = await writeFields(current, previous)
      if (result.ok && previous.videoId !== '') await deleteVideo(previous.videoId)
      return result
    }

    /** 移除壁纸（图片和视频一起清掉，视频文件也删）。 */
    const clear = async () => {
      const previous = current
      const next = remember({ imageUrl: '', videoId: '', mediaKind: 'image' })
      rowActions.sync(next)
      rowActions.setError('')
      paint(next)
      const result = await writeFields(next, previous)
      // 先确认设置已经落盘，再删文件；否则写失败会留下「设置还指着文件、文件却没了」。
      if (result.ok && previous.videoId !== '') await deleteVideo(previous.videoId)
      return result
    }

    /** 在图片和视频之间切换（两边都存在时才由界面提供这个按钮）。 */
    const switchMedia = () => {
      if (current.imageUrl === '' || current.videoId === '') {
        return Promise.resolve({ ok: true, rejected: [] })
      }
      return patch({ mediaKind: current.mediaKind === 'video' ? 'image' : 'video' })
    }

    /** 让用户挑一张图片并立刻应用。 */
    const pickImage = async () => {
      rowActions.setPicking(true)
      rowActions.setError('')
      try {
        const file = await pickFile('image/*')
        if (file === null) return
        const url = await fileToWallpaperUrl(file)
        // 选图片时切回图片模式；已有的视频继续留在 media/，之后还能切回去。
        await patch({ imageUrl: url, mediaKind: 'image' })
      } catch (error) {
        console.warn('[dsh-wallpaper] could not read the chosen image', error)
        rowActions.setError('image')
      } finally {
        rowActions.setPicking(false)
      }
    }

    /** 让用户挑一段视频：上传到 Host，成功后再写设置。 */
    const pickVideo = async () => {
      rowActions.setPicking(true)
      rowActions.setError('')
      try {
        const file = await pickFile('video/*')
        if (file === null) return
        if (file.size > MAX_VIDEO_BYTES) {
          rowActions.setError('tooLarge')
          return
        }
        // Host 只接受白名单扩展名；浏览器给不出 MIME 时按扩展名兜底。
        if (videoExtensionOf(file.name) === null) {
          rowActions.setError('type')
          return
        }
        const previousVideo = current.videoId
        const videoId = await uploadVideo(file)
        const result = await patch({ mediaKind: 'video', videoId })
        if (result.ok && previousVideo !== '' && previousVideo !== videoId) {
          await deleteVideo(previousVideo)
        }
      } catch (error) {
        console.warn('[dsh-wallpaper] could not upload the chosen video', error)
        const message = error instanceof Error ? error.message : String(error)
        rowActions.setError(/larger than|413/i.test(message) ? 'tooLarge' : 'video')
      } finally {
        rowActions.setPicking(false)
      }
    }

    // 设置文档变化时同步到行组件（行组件第一次渲染前也要拿到值）。
    ctx.effect(
      () => {
        // 注意：这里不能同时做「绘制」。`paint` 用 const 声明在本效果之后，
        // 立即调用会踩进暂时性死区（TDZ），抛
        // `ReferenceError: Cannot access 'paint' before initialization`，
        // 整个插件条目激活失败——表现就是设置里什么都看不到。
        // 首次绘制交给下面 'dsh-wallpaper: layer projection' 那个效果。
        const sync = () => {
          // 外部（比如另一个窗口）改了设置：以磁盘为准，覆盖内存状态。
          current = readSection()
          rowActions.sync(current)
        }
        sync()
        return scope.subscribe(sync)
      },
      'dsh-wallpaper: settings adoption',
    )

    ctx.slots.inject('settings.general.item', () =>
      ctx.slots.register(
        {
          name: 'settings.general.item',
          id: 'wallpaper',
          order: 12,
          store: rowStore,
          locale: LOCALE_NS,
          inject: (actions) => {
            // 槽位框架把 store 的写入口交到这里：接住它，并立刻把当前设置灌进去。
            rowActions = actions
            try {
              actions.sync(current)
            } catch (error) {
              console.warn('[dsh-wallpaper] initial sync failed', error)
            }
            return { pickImage, pickVideo, patch, reset, clear, switchMedia }
          },
        },
        WallpaperRow,
      ),
    )

    // ───────────── 壁纸 DOM 层 ─────────────

    const ensureLayer = () => {
      if (typeof document === 'undefined') return null
      const body = document.body
      if (body === null) return null
      let layer = document.getElementById(LAYER_ID)
      if (layer === null) {
        layer = document.createElement('div')
        layer.id = LAYER_ID
        const tint = document.createElement('div')
        tint.id = TINT_ID
        layer.appendChild(tint)
        body.appendChild(layer)
      }
      return layer
    }

    const removeLayer = () => {
      if (typeof document === 'undefined') return
      const layer = document.getElementById(LAYER_ID)
      if (layer !== null) layer.remove()
      document.documentElement.removeAttribute('data-dsh-wallpaper')
    }

    /** 视频铺放方式：平铺对视频没有意义，退化成裁剪铺满。 */
    const videoObjectFit = (fit) => {
      if (fit === 'contain') return 'contain'
      if (fit === 'fill') return 'fill'
      return 'cover'
    }

    /**
     * 视频元素：必须插在压暗层**下面**，否则 tint 就盖不住视频了。
     * 同一个元素复用，换源时只改 src 并 load()，避免每次调滑杆都重建解码器。
     */
    const ensureVideo = (layer, src, fit) => {
      let video = document.getElementById(VIDEO_ID)
      if (video === null || !layer.contains(video)) {
        video = document.createElement('video')
        video.id = VIDEO_ID
        video.muted = true
        video.loop = true
        video.playsInline = true
        video.preload = 'auto'
        video.setAttribute('muted', '')
        video.setAttribute('loop', '')
        video.setAttribute('playsinline', '')
        video.setAttribute('disablepictureinpicture', '')
        video.addEventListener('error', () => {
          console.warn('[dsh-wallpaper] video could not load')
        })
        const tint = layer.querySelector(`#${TINT_ID}`)
        if (tint === null) layer.appendChild(video)
        else layer.insertBefore(video, tint)
      }
      if (video.dataset.dshSrc !== src) {
        video.dataset.dshSrc = src
        video.src = src
        video.load()
      }
      video.style.objectFit = videoObjectFit(fit)
      return video
    }

    /** 切回图片时把视频元素彻底卸掉，停止解码、释放文件句柄。 */
    const removeVideo = (layer) => {
      const video = layer.querySelector(`#${VIDEO_ID}`)
      if (video === null) return
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }

    /** 只在窗口可见且聚焦时播放；失焦/最小化时暂停，省电也省 GPU。 */
    function syncPlayback() {
      if (typeof document === 'undefined') return
      const video = document.getElementById(VIDEO_ID)
      if (video === null) return
      const active = document.documentElement.getAttribute('data-dsh-wallpaper') === 'on'
      if (active && !document.hidden && document.hasFocus()) {
        const promise = video.play()
        if (promise !== undefined && typeof promise.catch === 'function') promise.catch(() => {})
      } else {
        video.pause()
      }
    }

    /** 把偏好投射到 DOM（只写 CSS 变量/属性，不触发 React 渲染）。 */
    const paint = (prefs) => {
      if (typeof document === 'undefined') return
      const root = document.documentElement
      if (document.body === null) return
      const hasImage = prefs.imageUrl !== ''
      const hasVideo = prefs.videoId !== ''
      const useVideo = prefs.mediaKind === 'video' && hasVideo
      const hasContent = useVideo || hasImage
      root.setAttribute('data-dsh-wallpaper', hasContent ? 'on' : 'off')
      // 说明这里的 % 是「面板色」的权重，不是壁纸的可见度：
      // opacity=0  → 面板权重 100%（原样不透明）
      // opacity=80 → 面板权重 20%（壁纸基本完全透出）
      root.style.setProperty('--dsh-wallpaper-glass-alpha', `${String(100 - prefs.opacity)}%`)
      root.style.setProperty('--dsh-wallpaper-glass-blur', `${String(Math.round((prefs.scrim / 100) * 18))}px`)
      const dimAlpha = prefs.dim / 100
      // 浅色主题下界面是浅底，所以要**提亮**照片才不至于抢眼；深色主题则压暗。
      // 换句话说「压暗壁纸」这个滑杆在两个主题下的视觉效果相反，标签按深色主题命名。
      root.style.setProperty('--dsh-wallpaper-dim-color', `rgba(255, 255, 255, ${String(dimAlpha)})`)
      root.style.setProperty('--dsh-wallpaper-dim-color-dark', `rgba(0, 0, 0, ${String(Math.min(0.8, dimAlpha + 0.15))})`)
      if (!hasContent) {
        removeLayer()
        // 关掉时把之前打上的玻璃/保留标记清干净，否则面板会留着半透明的底。
        stripGlass()
        root.setAttribute('data-dsh-wallpaper', 'off')
        return
      }
      const layer = ensureLayer()
      if (layer === null) return
      if (useVideo) {
        layer.style.backgroundImage = 'none'
        layer.style.backgroundSize = ''
        layer.style.backgroundRepeat = ''
        ensureVideo(layer, mediaUrl(prefs.videoId), prefs.fit)
      } else {
        removeVideo(layer)
        layer.style.backgroundImage = `url(${JSON.stringify(prefs.imageUrl)})`
        layer.style.backgroundSize =
          prefs.fit === 'cover' ? 'cover' : prefs.fit === 'contain' ? 'contain' : prefs.fit === 'fill' ? '100% 100%' : 'auto'
        layer.style.backgroundRepeat = prefs.fit === 'tile' ? 'repeat' : 'no-repeat'
      }
      layer.style.filter = prefs.blur === 0 ? 'none' : `blur(${String(prefs.blur)}px)`
      // 模糊会把边缘露出底色，稍微放大一点盖住。
      layer.style.transform = prefs.blur === 0 ? 'none' : 'scale(1.04)'
      syncPlayback()
    }

    // 窗口失焦 / 切后台 / 最小化时暂停，回来再恢复。
    ctx.effect(
      () => {
        const onVisibility = () => syncPlayback()
        const onBlur = () => {
          const video = document.getElementById(VIDEO_ID)
          if (video !== null) video.pause()
        }
        const onFocus = () => syncPlayback()
        document.addEventListener('visibilitychange', onVisibility)
        window.addEventListener('blur', onBlur)
        window.addEventListener('focus', onFocus)
        return () => {
          document.removeEventListener('visibilitychange', onVisibility)
          window.removeEventListener('blur', onBlur)
          window.removeEventListener('focus', onFocus)
        }
      },
      'dsh-wallpaper: video playback',
    )

    /**
     * 给真正“有底色”的面板套玻璃。
     *
     * 不能按类名猜：中栏第一层往往是零尺寸的无名包装 div，标记打在它身上毫无作用，
     * 真正的背景色在更深的位置。所以这里直接按**计算出来的背景色**找：
     * 从各栏往下走，遇到第一个铺满、且底色不透明的节点就标记它（每栏只标记最先命中的一层，
     * 避免层层叠加把壁纸糊住）。
     *
     * 元素会在会话切换后重建，所以每次 flush 都重新扫一遍。
     */
    const decorate = () => {
      if (typeof document === 'undefined') return
      if (document.documentElement.getAttribute('data-dsh-wallpaper') !== 'on') return
      // 已经标记过的不重复处理；叶子面板的底色已经被我们覆盖，不需要再往下找。
      for (const host of document.querySelectorAll('[class*="_centerCol"], [class*="_rightbarCol"], [class*="_sidebarCol"]')) {
        if (host.querySelector('[data-dsh-wallpaper-glass]') !== null) continue
        const target = findPaintedChild(host)
        if (target !== null) target.setAttribute('data-dsh-wallpaper-glass', '')
      }
    }

    /**
     * 在容器里找第一个“真的有底色、且有体量”的节点。
     * @param host 容器元素（中栏/右栏/侧栏）。
     * @returns 命中的元素，找不到返回 null。
     */
    const findPaintedChild = (host) => {
      const queue = [...host.children]
      let guard = 0
      while (queue.length > 0 && guard < 200) {
        guard += 1
        const node = queue.shift()
        if (!(node instanceof HTMLElement)) continue
        if (node.hasAttribute('data-dsh-wallpaper-glass')) return null
        const rect = node.getBoundingClientRect()
        // 零尺寸包装层：继续往下钻。
        if (rect.width < 24 || rect.height < 24) {
          queue.push(...node.children)
          continue
        }
        const style = getComputedStyle(node)
        if (isPainted(style.backgroundColor)) return node
        // 这一层透明但有体量：它的孩子可能才是画底色的那一层。
        queue.push(...node.children)
      }
      return null
    }

    /** 这个背景色是否“真的不透明”（能挡住壁纸）。 */
    const isPainted = (color) => {
      if (typeof color !== 'string' || color === '' || color === 'transparent') return false
      const match = /^rgba?\(([^)]+)\)$/.exec(color)
      if (match === null) return false
      const parts = match[1].split(',').map((part) => Number(part.trim()))
      const alpha = parts.length >= 4 ? parts[3] : 1
      return Number.isFinite(alpha) && alpha > 0.02
    }

    /** 清掉玻璃标记（壁纸关掉时调用，避免面板留着半透明底）。 */
    const stripGlass = () => {
      if (typeof document === 'undefined') return
      for (const node of document.querySelectorAll('[data-dsh-wallpaper-glass]')) {
        node.removeAttribute('data-dsh-wallpaper-glass')
      }
    }

    // 偏好 → DOM 的唯一投射入口：设置变了就重画。
    ctx.effect(
      () => {
        const applyPrefs = () => {
          current = readSection()
          paint(current)
          decorate()
        }
        applyPrefs()
        const unsubscribe = scope.subscribe(applyPrefs)
        if (typeof MutationObserver === 'undefined') {
          return () => {
            unsubscribe()
            removeLayer()
          }
        }
        // 会话/面板切换会重建 DOM：用 observer 把新节点补上玻璃底色。
        let frame = 0
        const observer = new MutationObserver(() => {
          if (frame !== 0) return
          frame = requestAnimationFrame(() => {
            frame = 0
            decorate()
          })
        })
        observer.observe(document.body, { childList: true, subtree: true })
        return () => {
          observer.disconnect()
          if (frame !== 0) cancelAnimationFrame(frame)
          unsubscribe()
          removeLayer()
        }
      },
      'dsh-wallpaper: layer projection',
    )

    // 测试钩子：<input type=file> 没法用脚本点，自动验证时需要一条喂图的通道。
    // 只在全局显式开启（globalThis.__DSH_WALLPAPER_TEST__ = true）时才挂。
    if (globalThis.__DSH_WALLPAPER_TEST__ === true) {
      globalThis.__HOOK__ = {
        setImage: (url) => patch({ imageUrl: url, mediaKind: 'image' }),
        setVideo: (videoId) => patch({ mediaKind: 'video', videoId }),
        useImage: () => patch({ mediaKind: 'image' }),
        clear: () => clear(),
        patch: (fields) => patch(fields),
        read: () => current,
      }
    }
  }

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});


