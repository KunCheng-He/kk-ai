# DSH 用户全局指令

适用：凡是 DSH 会话都生效的指令。项目内的 `AGENTS.md` 优先于本文件。

## 浏览器

用 `browser-skill` 调用浏览器后，不再使用的标签页与会话要**及时关闭**，释放电脑资源——不要留到收尾时统一清理。

**沙箱模式下 BSK 服务未启动时：** 若 `bsk status` 报 daemon 未就绪或 `chmod ~/.bsk: Operation not permitted`，不要改用 `/tmp` 等临时 `BSK_HOME` 另起一套；向用户申请权限后在沙箱外执行家目录的 `bsk`（`~/.local/bin/bsk daemon start`，保持 `BSK_HOME` 未设置、统一使用 `~/.bsk`）启动服务，再用普通权限验证 `bsk status` 与 `bsk browsers` 正常。

## dsh-image-gen 生图

**参数先对通道，再谈像素。** `generate_image` 的 `aspect_ratio` 只对 Google、xAI、订阅通道、ComfyUI 生效；智谱（zhipu）、OpenAI、Seedream、DashScope 一律用 `size` 直接写像素。给这些通道传 `aspect_ratio` 会被**静默忽略**，尺寸回落到通道默认值（智谱默认就是 1024×1024 方图），不会报错——只能靠核对返回值发现。

**像素要过供应商的整除规则。** 智谱 glm-image 要求边长 512–2880、**32 的整数倍**、总像素 ≤ 2^22。常用的 1080×1440 不是 32 的倍数，会被 400 拒绝；3:4 用 1056×1408（通道内置推荐值 1088×1472），9:16 用 960×1728。

**提示词里的「竖版 3:4」只是构图暗示，改不了画布。** 比例只认参数，别用文案兜底。

**出图后当场核对返回的尺寸**，不对立即重生成，不要等到交付后才发现。

**中文文字逐字核对。** AI 渲染中文标题容易错字缺笔；封面、海报这类文字关键的图，只让 AI 出底图，文字后期用稿定 / Canva 叠。

**不确定就先查。** 拿不准某个参数是否对该通道生效时，读工具描述或插件源码（`~/.dsh/profiles/<p>/node_modules/dsh-image-gen/lib/index.js`）里的尺寸表与参数分流逻辑，不要靠印象试错。
