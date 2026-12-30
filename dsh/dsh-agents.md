## browser-skill

用 `browser-skill` 调用浏览器后，不再使用的标签页与会话要**及时关闭**，释放电脑资源——不要留到收尾时统一清理。

**bsk 路径（PATH）：** 本机 `bsk` 位于 `/Users/kk/.local/bin/bsk`，但该目录不保证出现在 PATH 中。DSH 每条 bash 命令都是全新的非登录 shell，前一条命令里的 `export` 不会保留。每次通过 bash 工具使用 `bsk`（包括 `bsk close`、重试和后台任务）时，必须在同一条 bash 调用内先执行 `export PATH="/Users/kk/.local/bin:$PATH"`，再调用 `bsk`；也可以直接调用绝对路径 `/Users/kk/.local/bin/bsk`。不要依赖上一次命令留下的 PATH。

## dsh-image-gen 生图

**参数先对通道，再谈像素。** 插件已说明：DashScope 的 `aspect_ratio` 会映射到 1K 档像素，只有要精确尺寸时才用 `size`；`openai-compat` 的 `generate_image` 也会按配置表映射 `aspect_ratio`。智谱、官方 OpenAI、Seedream 才是不认 `aspect_ratio` 的通道：不传 `size` 时会静默回落到插件默认尺寸（智谱/OpenAI 1024×1024、Seedream 2K）。ComfyUI 只有带 `{{width}}/{{height}}` 占位符的 workflow 才接受比例/尺寸。`size` 可以是像素，也可以是 Seedream 的档位或 OpenAI 的 `auto`。

**智谱像素要过整除规则。** glm-image 自定义尺寸需为 32 的倍数、总像素 ≤ 2^22；当前官方指南的边长范围是 512–2048。优先直接用插件内置推荐值：3:4 用 1088×1472、9:16 用 960×1728；1080×1440 这类非 32 倍数尺寸会被 400 拒绝。

**提示词里的「竖版 3:4」只是构图暗示，改不了画布。** 比例只认参数，别用文案兜底。

**出图后当场核对返回的尺寸**，不对立即重生成，不要等到交付后才发现。

**中文文字逐字核对。** AI 渲染中文标题容易错字缺笔；封面、海报这类文字关键的图，只让 AI 出底图，文字后期用稿定 / Canva 叠。

**不确定就先查。** 拿不准某个参数是否对该通道生效时，读工具描述或插件源码（`~/.dsh/profiles/<p>/node_modules/dsh-image-gen/lib/index.js`）里的尺寸表与参数分流逻辑，不要靠印象试错。
