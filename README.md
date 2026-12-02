# dsh-wallpaper —— DeepSeek Harness 壁纸插件

给 Harness 的 Web GUI 铺一张背景图或一段视频，界面面板变成半透明磨砂，壁纸整体透出来。

- 入口：**设置 → 通用设置 → 壁纸**（设置面板右上角「账号菜单 → 设置」）
- 能力：选图 / 选视频 / 铺放方式（裁剪铺满、完整显示、拉伸铺满、平铺）/ 壁纸可见度 / 磨砂强度 / 压暗壁纸 / 壁纸模糊 / 一键恢复默认
- 视频会复制到插件的 `media/` 目录，静音循环；窗口失焦或隐藏时自动暂停
- 配置持久化在 Harness 的宿主用户设置里，重启、换会话都在。

---

## 一、它是怎么接进去的

Harness 的插件分两半，这个插件两半都有：

| 半边 | 文件 | 作用 |
| --- | --- | --- |
| Host（宿主，Node 侧） | `lib/index.js` | 导出 `Config` schema，让设置命名空间可写；注册视频上传/播放/删除接口 |
| Client（浏览器侧） | `lib/client.js` | 真正的壁纸逻辑：注入 CSS、铺图片/视频层、在设置面板插一行 UI、写设置 |

两半通过 `package.json` 关联：

```json
"exports": {
  ".":        { "default": "./lib/index.js" },
  "./client": { "default": "./lib/client.js" }
},
"dsh": {
  "client": {
    "platform": "web",
    "inject": ["@deepseek-ai/dsh-client-ui-settings", "@deepseek-ai/dsh-client-ui-theme"]
  }
}
```

### 设置命名空间从哪来

这是最容易踩的一环。DSH 的 `settings` 服务会扫描当前 profile 的 loader 条目，对每条取它的 `Config` schema，投射出一个**可写的设置表单**：

- 命名空间 id **就是**条目在 `cordis.patch.yml` 里的 `id`（这里是 `dsh-wallpaper`）
- 只有标了 `.volatile()` 的字段才会进表单，也只有它们能被前端 `set()` 写入
- Host 侧不导出 `Config`，前端写入会被拒绝，而且**不会报错**，看起来一切正常，只是刷新后回到默认值

```js
export const Config = z.object({
  imageUrl: z.string().default('').volatile(),
  mediaKind: z.union(['image', 'video']).default('image').volatile(),
  videoId: z.string().default('').volatile(),
  fit: z.union(['cover', 'contain', 'fill', 'tile']).default('cover').volatile(),
  dim: z.number().step(1).min(0).max(80).default(18).volatile(),
  // …
})
```

### 前端怎么读写

```js
const scope = ctx.configForms.get('dsh-wallpaper')

scope.getSnapshot().value    // 当前设置值
scope.subscribe(cb)          // 设置变化
await scope.set(field, value) // ← 唯一有效写入方式；返回 Host 是否接受
```

`scope.set` 返回 `Promise<boolean>`，`false` 表示 Host 拒了。别静默吞掉它。

### 设置面板那一行 UI

通过槽位（slot）注册到通用设置里：

```js
ctx.slots.inject('settings.general.item', () =>
  ctx.slots.register(
    {
      name: 'settings.general.item',
      id: 'wallpaper',
      order: 12,
      store: createRowStore(),   // defineStore 的返回值，原样传进去
      locale: LOCALE_NS,
      inject: (actions) => {
        // 槽位框架把 store 的写入口交到这里
        rowActions = actions
        actions.sync(readSection())
        return { pickImage, patch, reset }  // 这些会作为 props 传给组件
      },
    },
    WallpaperRow,
  ),
)
```

`defineStore(spec)` 返回的是**工厂规格对象** `{ spec, create }`，不是 store 实例。它不能当函数调用，不能当实例用，只能原样交给 `ctx.slots.register({ store })`，由槽位框架实例化。写入口在 `inject` 回调的参数里拿到。

组件里这样读：

```js
function WallpaperRow({ useStore, pickImage, patch, reset, t }) {
  const { imageUrl, fit, opacity } = useStore((s) => s)
  // …
}
```

---

## 二、安装

```powershell
# 1. 把插件链进 profile（把 D:/plugins/dsh-wallpaper 换成你的实际目录）
dsh plugin --profile desktop add link:D:/plugins/dsh-wallpaper
```

> 注意：`dsh plugin add` 会把路径写进 `package.json`。如果路径含中文且你用 PowerShell 手工改过文件，请用 Node 或编辑器（UTF-8 无 BOM）写，PowerShell 的 `Set-Content -Encoding utf8` 和 here-string 会把中文写成乱码。

```powershell
# 2. 在 profile 的 cordis.patch.yml 末尾追加条目
```

```yaml
- insert:
    - id: dsh-wallpaper
      name: "dsh-wallpaper"
```

```powershell
# 3. 装依赖（插件需要 @deepseek-ai/schemastery）
dsh plugin --profile desktop install
```

插件自带了 `vendor/`：`schemastery`（及其依赖 `cosmokit`）和 `dsh.client.inject` 要解析的 `dsh-client-ui-settings` / `dsh-client-ui-theme` 都从 Harness 的 `app.asar` 里原样解出来，所以**不依赖 profile 的 npm 安装，也不依赖任何网络**。`node_modules/@deepseek-ai/` 下四个 junction 指向 `vendor/` 即可：

```powershell
$root = "D:\plugins\dsh-wallpaper"
$dst  = "$root\node_modules\@deepseek-ai"
New-Item -ItemType Directory -Path $dst -Force
cmd /c mklink /J "$dst\schemastery"            "$root\vendor\schemastery"
cmd /c mklink /J "$dst\cosmokit"               "$root\vendor\cosmokit"
cmd /c mklink /J "$dst\dsh-client-ui-settings" "$root\vendor\dsh-client-ui-settings"
cmd /c mklink /J "$dst\dsh-client-ui-theme"    "$root\vendor\dsh-client-ui-theme"
```

> `app.asar` 是单个归档文件，普通 Node/PowerShell 都**读不了**里面的目录。要么用 Electron 的 asar 层解，要么像本仓库这样按 asar header 的 `offset`/`size` 直接定位文件切出来（这是本机一次性提取脚本干的活，没有随仓库上传）。别指望 `Test-Path "...\app.asar\dsh\node_modules\..."` 能返回 true——它永远是 false。

```powershell
# 4. 重启 Harness（desktop profile 只能由 Electron 应用启动，CLI 碰不了）
```

重启后打开 **设置 → 通用设置**，应能看到「壁纸」一行。看不到时先查 `cordis.patch.yml` 里的 `insert` 条目还在不在——见下文「loader 条目丢失」。

### 卸载

```powershell
dsh plugin --profile desktop remove dsh-wallpaper
```

然后从 `cordis.patch.yml` 里删掉那两行 `insert` 块，重启 Harness。

---

## 三、渲染层设计

```
┌─ #dsh-wallpaper-root（position:fixed; inset:0; z-index:-1）── 背景图
│  └─ #dsh-wallpaper-tint  ── 压暗蒙层（浅色主题白、深色主题黑）
└─ 原有界面（面板半透明磨砂透出壁纸）
```

关键做法：

1. **让外壳透明**。这一条比看起来复杂得多，是**唯一真正决定壁纸能否被看见**的地方，我在这里踩了最深的坑。Harness 的底色分三个层次，三层都得清掉，少一层壁纸就完全看不见：

   | 层 | 哪来的 | 清法 |
   | --- | --- | --- |
   | `html` / `body` | 主题注入的 `body { background: var(--dsw-alias-bg-base) }` | `background: transparent !important` |
   | `[class*="_frame"]` | 主框架 | 同上 |
   | `[class*="_sidebarCol"]` 等三栏容器 | 侧栏是 `--dsw-specific-sidebar-fill`（实测 `rgb(27,27,28)`） | 同上 |

   特别注意：**只在 `_frame` 上覆盖 `--dsw-alias-bg-base` 变量是无效的**。那个变量是在 `body` 上被读的，把 `_frame` 里的同名变量改成 `transparent`，`body` 自己那份毫发无伤，照旧铺一层不透明的 `#151517`。壁纸层 `z-index:-1` 躲在所有内容之下，就被这层底色彻底糊住——滑杆能动、变量能变、`data-dsh-wallpaper` 也是 `on`，但屏幕上一点反应都没有。

2. **给面板做玻璃**。面板节点打上 `data-dsh-wallpaper-glass` 属性，CSS 里用
   ```css
   background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) var(--dsh-wallpaper-glass-alpha), transparent);
   backdrop-filter: blur(var(--dsh-wallpaper-glass-blur));
   ```
   取色**必须**用 `--dsw-alias-bg-layer-2`（面板本来的底色 `#2c2c2e`），不能用 `--dsw-alias-bg-base`——后者是画在 `body` 上的，拿它做玻璃会得到错误的颜色。
3. **只写 CSS 变量，不碰 React**。所有档位（透明度/磨砂/压暗/模糊）都落到 `document.documentElement.style` 的四个自定义属性上，改一次值全站跟着变，不触发 React 重渲染。
4. **DOM 重建后自动补属性**。会话切换、面板开关都会重建节点，所以用 `MutationObserver` 监听 `document.body`（`childList + subtree`），下一帧重新扫一遍需要打标记的节点。

### 玻璃打在哪个节点上：不能靠类名猜

第一版按类名找（`_centerCol` 的直接子元素），结果标记全打在**零尺寸的无名包装 div** 上（`w:0, h:0`），一点效果没有——真正的背景色在更深的位置。

现在改成按**计算出来的背景色**找：从每栏往下广度优先，跳过零尺寸包装层，遇到第一个「有体量（≥24×24）且底色 alpha > 0.02」的节点就标记它。每栏只标记最先命中的一层，避免层层叠加把壁纸糊住。

实测命中：

- 侧栏 → `_2H3hWW_root`（280×907）
- 中栏 → `Dc7zOa_root`（1294×907）
- 右栏 → `_emptyTabHost`（708×907）

### 透明度的方向：`opacity` 是「壁纸可见度」，不是面板不透明度

`color-mix(in srgb, 面板色 N%, transparent)` 里的百分比是**面板色自己的权重**：

- `N = 100%` → 面板全实心，壁纸完全看不见
- `N = 0%` → 面板全透明，壁纸完全露出

而设置项 `opacity` 的语义是「壁纸透出多少」（0 = 原样的不透明界面，80 = 壁纸几乎完全透出），正好相反。所以写入时取补数：

```js
root.style.setProperty('--dsh-wallpaper-glass-alpha', `${100 - prefs.opacity}%`)
```

**这三处极易写反**：CSS 变量名（叫 alpha，实际是面板权重）、滑杆标签、代码注释。第一版就写反了——滑杆拖到 0 反而面板消失、拖到 85 反而最实，文案却写着「越高壁纸越透出来」。像素数据同样能证伪：纯红壁纸、`opacity` 设 45% 时左栏只到 `rgb(52,0,0)`，说明面板当时有 45% 是实心的。

### 枚举与范围必须和 Host schema 逐字一致

`lib/client.js` 的 `FITS` / `RANGES` 与 `lib/index.js` 的 `Config` 是两份独立声明，不一致时 Host 会**静默拒绝**写入：

- `stretch` vs `fill` 的 union 不一致 → 选「拉伸铺满」画面立刻变了，刷新后回退
- `opacity` 上限 85 vs 100 → 滑杆能拖到 schema 不接受的值

拒绝是静默的，因为界面早已按本地状态画好了。所以：

1. 两份声明同步改，改完用 schemastery 跑一遍边界值实测
2. `writeFields` **必须检查返回值**（`scope.set` 返回 `false` 表示拒绝），把被拒字段打到 console

顺带一个隐蔽的坑：给字段加上 `step(5)` 之后，`.default(62)` 这种非 5 倍数的默认值会让**整个配置校验失败**。默认值也得跟着对齐。

### 只写变化的字段

原来的 `writeFields` 每次把六个字段全写一遍，包括几百 KB 的 `imageUrl` base64——拖一下滑杆就等于重写整个 patch 文件。现在拿新旧值比一遍，只提交真正变化的字段；没有变化就直接返回，连请求都不发。

### 关于 data URL 与图片压缩

选图走 `<input type="file">` → `FileReader` → data URL → 写进设置。好处是不用管文件路径、不依赖任何后端接口；代价是设置文档会变大。

所以选完图**不会直接原样塞进去**，中间过一道 canvas：

1. 校验 MIME（只认 png/jpeg/webp/gif/bmp/avif）
2. 最长边超过 `MAX_EDGE`（2560px）就等比缩小
3. 统一重编码成 WebP，质量 0.9

实测一张 3000×2000 的 JPEG 照片，处理后落到 2560×1707、**24KB**。这一步很关键——手机拍的原图 base64 后接近 10MB，每次读写设置都要搬运这么多字节，还容易被写请求拒掉。

优先用 `createImageBitmap`（快、能拿到真实尺寸），失败时退回 `new Image()`，因为某些浏览器对 SVG/data URL 的 fetch 组合会失败。

---

## 四、踩过的坑

| 现象 | 原因 | 解法 |
| --- | --- | --- |
| `web boot: 1 entry did not activate` + `dsh-wallpaper: failed` | `apply()` 里抛了异常，真实错误被吞 | 临时包一层 try/catch 把 `error.stack` 存到 `globalThis.__X__`，用 CDP 读出来 |
| `SyntaxError: Unexpected token 'export'` | `lib/client.js` 不能用 ESM 语法 | 必须是 `window.__ModuleLoader__.load({ id, factory: (require) => { var module={exports:{}}; ... return module.exports } })` 形式 |
| `ReferenceError: module is not defined` | 自己写了 `module.exports =` | 同上，`module` 只在 factory 内部存在 |
| `TypeError: store is not a function` | 以为 `defineStore()` 返回可用实例 | 它返回工厂规格，原样传给 `ctx.slots.register({ store })` |
| 滑杆拖动后界面变了，刷新又回去了 | 写了本地 store，没写 Host | 必须 `await scope.set(field, value)` |
| 设置行完全不出现 | Host 没导出 `Config`，命名空间不存在 | 见上文「设置命名空间从哪来」 |
| **重启后设置里整行「壁纸」消失** | profile 的 `cordis.patch.yml` 里 `- insert:` 条目被删掉，只剩同 id 的 config 覆盖块 | 补回 insert、完全退出重启；见「loader 条目丢失」 |
| `Cannot find package '@deepseek-ai/schemastery'` | 插件目录没有依赖 | 建 junction 指向宿主运行时的真实目录 |
| Host 警告 `Unexpected token ''` | `package.json` 带 BOM | 用 `write` 工具或 `[System.IO.File]::WriteAllText(path, text, UTF8Encoding($false))` 写文件，别用 `Set-Content -Encoding utf8` |
| patch 里 `- insert:` 不生效 | 普通条目的插入必须写成 `insert:` 列表，不能直接平铺 | 见安装第 2 步 |
| **设置里整个插件消失、界面完全没反应** | `apply()` 里抛了异常，或 `dsh.client.inject` 的包解析不到，条目被静默丢弃 | 见下面两节 |
| `ReferenceError: Cannot access 'X' before initialization` | **暂时性死区**：`const` 声明的函数在后面，前面就同步调用了 | 见「TDZ 与插件消失」 |

### ⚠️ TDZ 与插件消失（本次最大的坑）

DSH 对插件激活失败的处理非常安静，控制台只有一行：

```
web boot: 1 entry did not activate
dsh-wallpaper: failed
```

`failed` 后面**不带任何原因**。真实异常被吞掉了，界面上完全看不出问题——表现就是「设置里什么都没有，壁纸完全没反应」。

最隐蔽的触发方式是**暂时性死区**：

```js
const apply = (ctx) => {
  ctx.effect(() => {
    const sync = () => {
      paint(current)      // ← paint 还没初始化
    }
    sync()                // ← 立即执行，踩进 TDZ
  })
  // ...
  const paint = (prefs) => { /* const 声明在下面 */ }
}
```

`paint` 用 `const` 声明在 `sync()` 之后，`sync()` 同步调用时它还在暂时性死区里，于是抛 `ReferenceError: Cannot access 'paint' before initialization`，整个条目激活失败。

**排查手法**：在 `apply()` 外面包一层 try/catch，把错误存到全局变量，再从浏览器控制台读：

```js
const apply = (ctx) => {
  try {
    applyInner(ctx)
  } catch (error) {
    globalThis.__DSH_WALLPAPER_ERROR__ = { message: error.message, stack: error.stack }
    throw error
  }
}
```

之后在控制台看 `globalThis.__DSH_WALLPAPER_ERROR__`，就能拿到真实的 message 和 stack。**没有这一步只能瞎猜。**

规则：`apply()` 里同步调用的函数，必须在调用点**之前**用 `const` 声明，或写成 `function` 声明（会提升）。延迟调用的（`ctx.effect` 回调、事件处理器）不受限制。

### ⚠️ inject 声明的包必须能被解析

`package.json` 里的这段：

```json
"dsh.client": {
  "platform": "web",
  "inject": ["@deepseek-ai/dsh-client-ui-settings", "@deepseek-ai/dsh-client-ui-theme"]
}
```

`inject` 写的是**包名**，DSH 会去解析它们。内置的 78 个插件也这么写，但它们本身就在 `app.asar` 内，天然可解析。

**第三方插件不在其中。** 插件放在 `D:\plugins\…` 时，Node 从插件目录逐级向上找 `node_modules`，永远走不到 `app.asar` 内部，于是：

```
@deepseek-ai/dsh-client-ui-settings -> MODULE_NOT_FOUND
@deepseek-ai/dsh-client-ui-theme    -> MODULE_NOT_FOUND
```

**解析失败不会报错到界面上，整个 Loader 条目直接不激活**——表现就是「设置里什么都没有，壁纸完全没反应」，日志里可能只留一行 `dsh-wallpaper: failed`，看不到原因。

解法：把这两个包从 `app.asar` 解到 `vendor/`，再用 junction 链到插件的 `node_modules/@deepseek-ai/` 下。目录结构见文末「文件清单」，四个 vendor 包现在都是这么接的。

验证全部可解析：

```js
const { createRequire } = require('module')
const req = createRequire('…/node_modules/dsh-wallpaper/lib/index.js')
req.resolve('@deepseek-ai/dsh-client-ui-settings')  // 能解析出来才算过
```

> 踩坑记录：这个问题是跑 `dsh plugin add/remove` 做实验之后才出现的。pnpm 重建 `node_modules` 时把原本的解析路径冲掉了。**别在真实 profile 上反复 add/remove 做实验**，要么用一次性 profile，要么直接验证解析链。

### ⚠️ loader 条目丢失：设置里整行「壁纸」消失

2026-12-01 晚遇到的一次：之前一直好用，某次重启后 `设置 → 通用` 里找不到「壁纸」，界面也没有壁纸。`package.json` 的 `link:` 依赖、`node_modules\dsh-wallpaper` 的 junction、`vendor/` 全都还在——**包没丢，丢的是 loader 条目**。

根因在 profile 的 patch 里。`~/.dsh/profiles/desktop/cordis.patch.yml` 中负责把插件挂进 loader 的这段被删掉了：

```yaml
- insert:
    - id: dsh-wallpaper
      name: "dsh-wallpaper"
```

只剩一个同 id 的 config 覆盖块：

```yaml
- id: dsh-wallpaper
  name: dsh-wallpaper
  config:
    imageUrl: ""
    fit: cover
    # …
```

config 覆盖只对**已经存在的条目**改配置。没有 `insert` 就没有条目 → Host 不加载 → 没有 `dsh-wallpaper` 设置命名空间 → client bundle 也不进启动清单 → 设置页那一行不存在。**「有 config 覆盖」不等于「有条目」**，这是最容易看走眼的地方。两个同 id 的块本身不冲突：一个负责建条目，一个负责灌配置，但 `insert` 必须在前面。

排查顺序（从外到内）：

1. **确认跑的是哪个 profile。** 主进程命令行里带 profile 路径：
   ```powershell
   Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe'" |
     Where-Object { $_.CommandLine -notmatch '--type=' } |
     Select-Object ProcessId, CommandLine
   ```
   正常会看到 `C:\Users\<你>\.dsh\profiles\desktop`。如果实际跑的是 `web` 或别的 profile，改错文件等于白改。
2. **看 patch 里有没有真正的 insert 条目。**
   ```powershell
   Select-String -Path "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml" -Pattern '^- insert:'
   ```
   文件头注释里也有 “insert lists” 几个字，按行首 `- insert:` 匹配才不会误判。
3. **确认包层没坏。** `package.json` 里有 `"dsh-wallpaper": "link:D:/plugins/dsh-wallpaper"`，且 `node_modules\dsh-wallpaper` 是指向插件目录的 junction，就不需要重装。
4. **动文件前先备份。**
   ```powershell
   Copy-Item "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml" `
     "$env:TEMP\cordis.patch.backup.yml" -Force
   ```

修复三步：

1. 在 config 覆盖块**之前**补回 `insert` 块（顺序不能反，覆盖要打在条目上）；
2. 校验 YAML：条目数应从 8 变 9、无 BOM、`insert` 在 `dsh-wallpaper` 覆盖之前；
3. **完全退出** Harness（只关窗口不算，托盘图标也要退出），再重新启动。

改完顺手验三样，任何一项失败都别急着重启：

```powershell
python -c "import yaml,os; p=os.path.expanduser('~/.dsh/profiles/desktop/cordis.patch.yml'); print('entries:', len(yaml.safe_load(open(p,encoding='utf-8'))))"
node -e "import('file:///G:/试验区/wallpaper/dsh-wallpaper/lib/index.js').then(m=>console.log(Object.keys(m)))"
node -e "const fs=require('fs'); new Function(fs.readFileSync('G:/试验区/wallpaper/dsh-wallpaper/lib/client.js','utf8')); console.log('client ok')"
```

**为什么会丢**：这次是 22:32 的一次 patch 改写把 `insert` 删了，同一份文件里的配置也回到了默认值（`imageUrl` 清空，patch 当时从 179KB 掉到 6KB）。`dsh plugin add` 只改 `package.json` 的依赖，不会自动写 `insert`；`dsh plugin remove` 也只管依赖，不会帮你清理 patch——两边各管一半，中间这段最容易断。

修复后重新选过图、调过滑杆，配置写回后 `insert` 仍然在（条目数依旧是 9）。这说明正常的 `scope.set` 落盘**不会**删条目，之前是外部改写或实验操作弄丢的，不用每次改设置都提心吊胆。

**预防**：任何「清理 / 重装 / 换 profile 做实验」之后，按行首 grep 一遍 `- insert:`；动 patch 前先备份；卸载时 `insert` 块和 `package.json` 依赖一起处理。

**配置被清空的情况**：`insert` 补回来后，如果 `config.imageUrl` 是空的，设置行会出现但显示「未设置」，重新选一张图即可。之前那张图的 data URL 如果备份过 patch，可以从备份里把 `imageUrl` 那一行整行取回来（单行超长 base64，别手改断行）。

### 调试小技巧

CDP 里跑脚本验证最快：

```js
// 读 Host 是否接受了写入
await scope.set('opacity', 35)   // true = 接受

// 看渲染结果
document.documentElement.getAttribute('data-dsh-wallpaper')  // "on" / "off"
document.getElementById('dsh-wallpaper-root')                // 图层是否存在
getComputedStyle(document.querySelector('[data-dsh-wallpaper-glass]')).backdropFilter
```

`<input type=file>` 脚本点不动，验证渲染层时可以在 `apply()` 末尾临时挂一个 `globalThis.__HOOK__ = { setImage: (url) => patch({ imageUrl: url }) }`，用 data URL 直接喂图，验完删掉。

### ⚠️ 别用 DOM 属性代替像素

这一条是用一整轮返工换来的教训。

下面这些「证据」全部可以在**界面完全看不见壁纸**的时候成立：

- `data-dsh-wallpaper === "on"`
- 图层元素存在、`background-image` 有值
- CSS 变量确实变了（滑杆拖动实时生效）
- 有 N 个节点带上了 `data-dsh-wallpaper-glass`

我最初就是靠这几条宣布「验证通过」，结果实际用起来透明度毫无反应——因为壁纸被 `body` 的底色整个糊住，上面每一条都照样为真。

**验证渲染必须回到像素**。可靠做法：

1. 铺一张**纯色高饱和**壁纸（比如 `#ff0000`），任何混合都藏不住。
2. 用 `Page.captureScreenshot` 截图，自己解 PNG（IHDR/IDAT，注意反滤波要完整实现）采样固定坐标。
3. 判据是颜色通道的相对关系，不是绝对值：纯红壁纸下，`r` 必须明显大于 `g` 和 `b`。

实测数据（1574×907 视口，纯红壁纸）：

| 位置 | 修复前 | 修复后 |
| --- | --- | --- |
| 左栏 (94,454) | `rgb(8,8,9)` 没有红色 | `rgb(52,0,0)` 红色透出 |
| 右栏 (1385,454) | `rgb(34,5,5)` 勉强 | `rgb(52,0,0)` 红色透出 |
| 中栏 (787,454) | `rgb(44,44,46)` 被对话框挡住 | 需关掉对话框再采样 |

采样时注意**先关掉模态框**：设置面板关闭确认、更新提示之类都会盖在页面中央，中栏中心点采到的是对话框的 `#2c2c2e`，很容易误判成「面板还是不透明」。

---

## 五、当前验证状态

在临时 profile（`web`）上跑通的完整链路：

- ✅ Host 条目加载无警告，`Config` schema 正确导出（`volatile: true`）
- ✅ 设置行渲染：标题、说明、选图按钮、4 个滑杆、铺放方式下拉
- ✅ 滑杆拖动 → `scope.set` → Host 接受（返回 `true`）→ CSS 变量立刻变
- ✅ **刷新后设置保持**（写 35/45 → 刷新后仍是 35%/45%）
- ✅ **真实选图全流程**：`File` → 校验 → 缩放 → WebP 编码 → 写设置 → 图层铺开 → 面板套玻璃；按钮正确切换成「更换 / 移除壁纸」
- ✅ **移除壁纸**：图层删除、`data-dsh-wallpaper` 归 `off`、玻璃标记清零
- ✅ 「恢复全部默认」清空图片、移除图层、变量回默认
- ✅ **像素级验证**：纯红壁纸在左右两栏都真实可见（见上一节表格）
- ✅ **桌面 profile 实际使用**：patch 里存过真实 WebP 壁纸和 `dim 49 / opacity 45 / blur 3 / scrim 40`，选图、滑杆、持久化都跑通过
- ✅ **2026-12-01 修复 insert 条目丢失后**：完全退出重启，设置行恢复

桌面 profile 的实际使用确认已完成。

---

## 六、视频壁纸（已实现并验证）

> 状态（2026-12-02）：代码完成，隔离 `wallpaper-test` web profile 的真实文件选择框、上传、播放、切换、移除全部跑通；桌面 profile 的 patch 里已经出现 `mediaKind: video` 和桌面端自己上传的视频文件（写入时间晚于代码完成时间），桌面端的上传/落盘/设置写入链路已经走通。若桌面窗口里没有立刻看到，完全退出（含托盘）再启动一次即可。
>
> 代码位置：Host `lib/index.js`；Client `lib/client.js`。仓库自带 `test/test-media.mjs`；真实文件选择框回归用的 CDP 脚本属于本机一次性调试，未随仓库上传。

### 6.1 最终实现（和最初设计不同的地方）

| 项目 | 最终做法 |
| --- | --- |
| 存哪 | `media/<16hex>.<ext>`，**扩展名保留**（mp4 / m4v / webm / mov / ogv） |
| 设置字段 | `mediaKind: 'image' \| 'video'`、`videoId: '<16hex>.<ext>'`；`imageUrl` 保留 |
| 上传 | `POST /api/dsh-wallpaper/upload?name=xxx.mp4`，`requestBody: 'streaming'`，512MB 上限 |
| 播放 | `GET/HEAD /api/dsh-wallpaper/media?id=...`，支持单段 Range（206 / 416），带 `Accept-Ranges: bytes` |
| 删除 | `DELETE /api/dsh-wallpaper/media?id=...`，幂等 |
| 上传落盘 | 先写 `<id>.<ext>.tmp`，收完 `rename`；失败/超限删 tmp |
| 图层 | `#dsh-wallpaper-root` 内 `<video muted loop playsinline preload="auto">`，插在 tint 层**下面** |
| 省电 | `visibilitychange` / `blur` 暂停，`focus` / 可见恢复；`play()` 的 Promise 有 catch |
| 移除 | 先写设置成功，再 DELETE 文件；换视频时删旧文件；切图片不删视频（还能切回来） |

`videoId` 直接存带扩展名的文件名，而不是旧设计里的「文件名主体」。这样 `Content-Type`、删除接口的路径校验都能从同一个字符串推出来，不需要再维护 sidecar。

### 6.2 ⚠️ 关键坑：`requestBody` 是按路由配置的，不是按方法

DSH 的 `ctx.connection.fetch.register()` 里，`requestBody: 'streaming'` 是**整条 exact route** 的属性。`createSharedFetchHandler` 的 `requestBodyMode()` 只按 pathname 查路由，不区分 GET/POST：

```js
const route = this.fetchRoutes.get(url.pathname)
return route?.methods.has(method) === true ? route.requestBody : 'buffered'
```

所以如果上传和播放共用一条 `/api/dsh-wallpaper/media`，并声明 `streaming`，GET 也会被 bridge 当成带流的请求：

```js
new Request(url, { method: 'GET', body: Readable.toWeb(req), duplex: 'half' })
// TypeError: Request with GET/HEAD method cannot have body
```

异常发生在进入我们的 handler **之前**，`host-webserver` 捕获后回一个**空 400**；页面里看到的就是 `<video>` 报 `MEDIA_ELEMENT_ERROR: Format error`，很容易误判成编码或 Content-Type 问题。

最终拆成两条 exact route：

```
POST /api/dsh-wallpaper/upload          requestBody: 'streaming'
GET/HEAD/DELETE /api/dsh-wallpaper/media requestBody: 'buffered'
```

上传单独走 `/upload`；播放/删除走 `/media`，`buffered` 对没有请求体的 GET/HEAD 是安全的。这个 bug 已在隔离环境复现并修掉。

### 6.3 已验证（隔离 web profile，`wallpaper-test`）

Host 侧：

- ✅ 两条路由注册成功，`apply()` 不再报错
- ✅ 上传：`POST /upload?name=copy.mp4`，1,054,224 字节 → `200 {"ok":true,"value":{"videoId":"..."}}`
- ✅ Range：`GET /media?id=...` + `Range: bytes=0-1` → `206`，`Content-Range: bytes 0-1/1054224`，body 2 字节
- ✅ 播放：1925×1080，`readyState=4`，`paused=false`，`currentTime` 持续增长，`video.error=null`
- ✅ 失焦/聚焦：`blur` → `paused=true`；`focus` → `paused=false`
- ✅ 非法 id → 400；不存在的文件 → 404；DELETE 幂等

设置行 / 真实文件选择框：

- ✅ 「设置 → 通用设置 → 壁纸」行存在，视频模式按钮为 `[选择图片] [更换视频] [移除壁纸] [恢复全部默认]`
- ✅ 视频缩略图 `<video preload="metadata">`，`readyState=4`，无 `error`
- ✅ **真实文件选择框**选 1,054,224 字节 mp4：上传成功，图层 `<video>` 自动播放，1925×1080、`readyState=4`、`paused=false`
- ✅ 点「更换视频」再选一次：生成新 id，旧文件被删除，新视频继续播放
- ✅ 点「选择图片」选 68 字节 PNG：`mediaKind` 切回 `image`，行按钮变成 `[更换图片] [选择视频] ...`，视频文件保留
- ✅ 图片和视频同时存在时多出 `[用视频壁纸] / [用图片壁纸]`，来回切换后视频恢复播放
- ✅ 点「移除壁纸」：`imageUrl` / `videoId` 清空、`mediaKind` 回 `image`、图层删除、当前视频文件被 DELETE；只留下原始测试样本
- ✅ 图片回归：原有 `imageUrl → background-image` 路径仍正常

桌面端证据：

- ✅ 桌面 profile 的 `cordis.patch.yml` 里已经出现 `mediaKind: video` + 一个由桌面端选择的 `videoId`
- ✅ 对应文件在 `media/` 中存在，约 1.0MB，写入时间晚于代码完成时间；用测试服务以 `Range` 流读取，可解析出 1280×720、3.92 秒、`readyState=4`、无 `error`
- ✅ 该文件不是隔离测试生成的副本（测试副本都是 1,054,224 字节），说明桌面端已经实际走完「选视频 → 上传落盘 → 写设置」链路；需要时完全退出重启即可让窗口重新加载

### 6.4 桌面端最终确认（可选）

1. 桌面窗口如果仍显示旧界面：完全退出（含托盘）再启动，确认设置行视频缩略图和播放。
2. 手动确认一次「用图片壁纸 / 用视频壁纸」切换，以及「移除壁纸」后 `media/` 中的对应文件消失。
3. 可选增强（尚未实现）：上传进度百分比、4K/分辨率限制、启动时清理残留 `.tmp`、上传失败时清理刚生成的新文件。

### 6.5 复现测试环境（可直接用）

测试 profile：`%USERPROFILE%\.dsh\profiles\wallpaper-test`（从 `web` 复制，已 link 插件；patch 是 video-only 示例）。

```powershell
& '<DSH 安装目录>\resources\runtime\cli\bin\dsh.cmd' wallpaper-test --no-open --port 3456
```

启动后终端会打印带 token 的 URL；再用 Edge 无头 + CDP 打开：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --remote-debugging-port=9333 --user-data-dir="$env:TEMP\dsh-wallpaper-edge" --no-first-run --disable-gpu 'http://127.0.0.1:3456/?token=<上一步打印的 token>'
```

真实文件选择框回归需要本地 CDP 辅助脚本（`cdp.mjs` / `cdp-setup.mjs` / `cdp-pick2.mjs`），这些是一次性调试脚本，没有随仓库上传。仓库只带不依赖浏览器的 Host 单测：

```powershell
node test/test-media.mjs
```

### 6.6 已知限制

| 限制 | 说明 |
| --- | --- |
| 视频平铺无意义 | `fit=tile` 对视频退化成 `cover` |
| 没有上传进度 | 只有「处理中…」，大文件时用户看不到百分比 |
| 没有分辨率/码率限制 | 4K 视频会持续吃 GPU；目前只限 512MB |
| 单视频 | 不支持播放列表/多视频轮播 |
| `media/` 在插件目录内 | 重装/移动插件目录可能丢视频；设置里只存文件名，丢了会 404 |
| 多窗口 | 每个窗口各自解码、各自播放 |
| `.tmp` 清理 | 上传失败会删；进程崩溃时可能残留，启动清理还没做 |

---

## 七、文件清单

```
dsh-wallpaper/
├── .gitignore            # 排除 media/、node_modules/、tmp/log
├── package.json          # exports["."] + exports["./client"] + dsh.client
├── README.md
├── lib/
│   ├── index.js          # Host 半：Config schema + 视频上传/播放/删除接口
│   └── client.js         # Client 半：图片/视频壁纸全部逻辑
├── test/
│   └── test-media.mjs    # Host 媒体接口单测（上传/Range/HEAD/删除）
├── media/                # 视频文件（运行时生成，<16hex>.<ext>，不提交）
├── vendor/               # 从 app.asar 解出的依赖（自包含，离线可用）
│   ├── schemastery/
│   ├── cosmokit/
│   ├── dsh-client-ui-settings/
│   └── dsh-client-ui-theme/
└── node_modules/@deepseek-ai/   # junction → vendor/（本地运行用，不提交）
    ├── schemastery
    ├── cosmokit
    ├── dsh-client-ui-settings
    └── dsh-client-ui-theme
```

`media/` 保存用户选择的视频，属于运行时数据，不进入 Git；`node_modules/` 是指向 `vendor/` 的本地 junction，也不进入 Git。克隆后按上面的 `mklink /J` 命令重建即可。
