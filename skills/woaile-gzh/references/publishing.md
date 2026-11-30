# C2 发布：浏览器粘贴正文的操作手册

> 阶段 6 执行时读。发布器（`scripts/publisher/`，JS）负责：uploadimg 正文图 → 替换 URL → 封面永久素材 → draft/add 建草稿壳 → 写出 `发布预览.html`。本文件负责剩下的浏览器步骤：把 HTML 粘贴进草稿编辑器并保存。
> 手法来源：2026-11-30《AI操作浏览器：腾讯 BrowserSkill》公众号文章完整跑批实测。

## 流程

1. `prepare` 成功后拿到 `media_id` 与 `html_path`（含已上传 mmbiz 图片 URL 的完整 HTML）。
2. 浏览器打开公众号后台 → 草稿箱 → 该草稿的编辑页。
3. 把 `html_path` 的内容粘贴进正文编辑器（下方手法）。
4. 核对：图片数量、`img.src` 是否为 `https://mmbiz.qpic.cn` 开头、正文字数（`innerText.length`）。
5. 填摘要（不要指望自动抓取），点「保存为草稿」。
6. 向主 Agent 回报：保存成功、图片数、字数、异常项。

## 已验证的编辑器手法

- **编辑器定位**：微信新版编辑器是 ProseMirror，正文在 `.rich_media_content.autoTypeSetting24psection .ProseMirror`。页面上有两个 ProseMirror，**index 1 才是正文**。
- **写入富文本**：构造 `DataTransfer`，`setData('text/html', html)`，再在编辑器上 `dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))`。
- **长 HTML 分段**：单次 evaluate 传 ~21KB 没问题；再大就在 `</p>` 或 `</section>` 边界切分逐段粘贴，保证无损。可先装一个 `window.__paste = (html) => {...}`，之后每段调一次。
- **进度核对**：写入后 `innerText.length` 就是当前字数。
- **React 受控输入框（摘要框）**：直接赋值无效，用原生 setter：`Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, text)`，再 dispatch `input` 和 `change` 事件。
- **触发保存**：`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === '保存为草稿').click()`。
- **图片真上传的判据**：`img.src` 以 `https://mmbiz.qpic.cn` 开头，且 `naturalWidth > 0`（0 表示还没加载）。

## 待实测假设（首次真实发布时逐项验证）

1. **占位草稿可覆盖**：draft/add 用占位正文建出的草稿，编辑器能正常打开，粘贴后占位被替换、保存生效。
2. **mmbiz URL 被保留**：粘贴的 HTML 中 `img src` 已是 uploadimg 返回的 mmbiz URL，编辑器直接保留、不重新抓取上传。**这是 C2 的核心假设。**
3. **字号基准一致**：主题外层已对齐 17px / 1.6，与微信粘贴后的重写基准一致。

任一假设不成立：停下报告主 Agent，不要带着不确定状态继续。假设 2 失败时的降级路径见下。

## 已知坑与降级

- **扩展安全提示**：微信后台会弹「当前使用的浏览器插件存在安全隐患」，点「我知道了」可继续。若升级为硬拦截，换无扩展浏览器人工粘贴 `发布预览.html`。
- **文件上传被禁**：浏览器扩展不允许向文件选择器注入文件（设计边界，不是配置问题）。C2 的图片已走 API，正常不需要上传；**假设 2 失败需要人工传图时**：正文用可辨识占位标记（如 `<p>__IMG__</p>`），把「第几个占位 → 哪个文件」列成清单交用户手动上传，试两次不通就转人工，不反复试。
- **操作台账冻结**：一次结果不确定的操作（如失败的上传）之后，后续写操作可能被冻结（`prior tool ... ended with an uncertain side effect`）。先查台账状态、再 sync 核对页面真实结果，确认后才 resolve；**不要盲目重试**。
- **浏览器 CLI 的 PATH**：`~/.local/bin` 等常在默认 PATH 外，每个新 shell 都要自己配好环境，不依赖上一个执行者 export 过的东西。
- **微信重写外层容器**：粘贴后最外层容器的字体声明会被替换成微信基准（17px / 1.6 / mp-quote 字体栈）；内层显式样式（气泡标题、代码高亮、金句色、SVG 装饰）实测全部保留。主题已对齐外层基准，预览与产出一致。