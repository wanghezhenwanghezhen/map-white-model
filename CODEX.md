# 将单地块白模任务交给 Codex

适用于已经能执行 Node.js、可读写本次工单目录、由宿主提供 Three.js 和导出器的 Codex 任务。无需全局安装、启动 MCP 或更改前端。先看工单是否使用下文的文件格式。若执行环境只有文本回复能力，或不能接收脚本且无法访问 GitHub，这条接法无法执行。

## 可复制的任务补充说明

放在单次白模任务的补充要求中，保留原有设计要求。两份脚本可预先放入允许读取的任务目录。只在执行设备上读取工单。

```text
请处理当前单地块白模工单，遵守工单原有输入、输出和验收要求。只在本次任务目录内工作，保留原始输入、场地、导出脚本与已有模型。不要上传工单、读取密钥或另行调用付费 API。
在工单根目录使用 Node.js 22.13+。优先使用已有的以下两个脚本，否则在允许联网时下载到本次临时子目录。先逐个核对 SHA256，校验失败或文件不可用时说明缺项并停止。下列命令中的脚本和中间文件请使用实际路径。
https://github.com/wanghezhenwanghezhen/map-data-import/releases/download/v1.1.0/work-order.mjs
SHA256 11d090affc4001a2c0f8854e051f3cc38e277c6874a9368000e2c531be74faea
https://github.com/wanghezhenwanghezhen/map-white-model/releases/download/v1.1.0/work-order-model.mjs
SHA256 1c398b3af2a6f06c79f48ac3210f8f14676a51dc0befecf137b0bb9722690420
1. 运行 node work-order.mjs --inspect，读取 job.json 和 output/recipe.json。若只有任务文本和配方，将本次非敏感设计要求另存 brief.txt，给导入命令加 --input brief.txt，给白模命令加 --job brief.txt。不得虚构原工单 ID。
2. 根据当前需求、实际参考、已有核验资料和场地边界，按返回的 designGuide 自行写 design.json。照抄 binding，填写最终地图朝向的 entrance 和各分体 members。以地块西北角为原点，rect 为向东、向南、宽、深，单位米。逐项注明依据与试排假设。核对退线、净高、数量、连接和水域，冲突时列出待决项。
3. 运行 node work-order.mjs --design design.json --out source.json，再运行 node work-order-model.mjs --input source.json --check。通过后去掉 --check 执行。存在底模、旧输出或返修要求时，两次白模命令都加 --out 新候选目录，保留底模并按工单要求审阅合并，不能直接覆盖或把候选当成最终成果。
4. 检查 output/model.mjs 和 output/manifest.json。仅在已获授权、绑定生产助手且工单要求导出时执行原有 node export.mjs，核对真实导出结果。离线或未绑定时只报候选状态。返回已完成项、设计假设、缺项和导出状态。
```

## 文件约定

- 工单根目录含 `job.json` 和 `output/recipe.json`。也可用 `--input snapshot.json` 和 `--job snapshot.json` 指定同一份快照。文本回退只生成本地研究编号，无法恢复真实邻接、版本和地块身份。
- 工单读取 `input.mapId`、`input.inputRevision` 和 `input.block`。单个 `place` 地块需有 ID、名称和公制 x、y、w、h。邻地和道路可在 `input.neighbors` 的东南西北四个数组内提供。上游只需提供已授权的公开或内部资料，两个脚本都不会请求网络。
- 配方需有 `format: 1`、`stage: "white"`、与地块一致的 `width` 和 `depth`，以及 `land` 和 `water` 多边形数组。每个区域包含外圈 `outer` 和孔洞数组 `holes`，使用局部二维米坐标。只支持有效、互不重叠的同类面域及 0、90、180、270 度顺时针旋转。
- Codex 负责把文字约束转为具体设计。脚本核验修订、尺寸、矩形包络、陆地、水域和已有文件。退距、连通关系及建筑语义须另行对照原任务。圆柱按外接矩形保守避让，跨水桥梁和不规则精细形体需另行设计。
- 白模模块默认导出 `async function build(THREE, ctx)`，返回 Group。地块中心为平面原点，X 向东、Y 向上、Z 向南。陆面在 Y = 0.18 米。模块反算旋转前的坐标，由宿主统一旋转一次。地形和导出器由宿主管理。入口清单仅含 `entrance` 一个键，取最终地图方向 north、east、south、west 或 none。
- 使用已安装的完整包时，可把 `node work-order.mjs` 和 `node work-order-model.mjs` 分别换成 `map-import-order` 和 `map-white-order`。相同输出可重复运行。工单、配方或设计变更后重新检查，另存新版。

## 本地试跑

下面是自建的 16 × 9 米小展亭示例。只在新的空目录中试跑，将两个校验过的脚本放入该目录。保存下列两份输入。

`job.json`

```json
{"stage":"white","mode":"create","input":{"mapId":"demo","inputRevision":"r1","block":{"id":"p","kind":"place","name":"小展亭","x":20,"y":30,"w":16,"h":9}}}
```

`output/recipe.json`

```json
{"format":1,"stage":"white","width":16,"depth":9,"rotation":0,"land":[{"outer":[[0,0],[16,0],[16,9],[0,9]],"holes":[]}],"water":[]}
```

运行 `node work-order.mjs --inspect`，把结果的整个 `binding` 对象替换到下方空对象处，保存为 `design.json`。可选的 `use` 记录设计用途。设计高度会与后续实测证据分别保存。

```json
{
  "binding": {},
  "entrance": "south",
  "use": "展览",
  "members": [
    {"id":"hall","name":"展厅","group":"a","rect":[4,1,7,7],"height":5,"base":0,"primitive":"cylinder","basis":"展亭试排，圆形与高度为设计假设"}
  ]
}
```

```sh
node work-order.mjs --design design.json --out source.json
node work-order-model.mjs --input source.json --check
node work-order-model.mjs --input source.json
```

此时得到两份宿主文件，尚未导出 GLB 或入库。若要另存独立分析结果，在装有两个完整包的环境中运行下列命令。独立分析以地块为对象，保留分体、标高和设计依据，平面范围采用地块矩形。地形孔洞和水域以原配方和宿主检查为准。

```sh
map-data-import intake --input source.json --out intake.json
map-white-model --input source.json --intake intake.json --out analysis
```

打开 `analysis/preview.html` 和 `analysis/production-review.html`。没有道路或用途依据时保留缺项。独立分析的 `analysis/manifest.json` 是文件校验表，不能代替宿主的入口清单。完整包另支持 OSM、规划图和按需联网取证，详见各仓 README。此单地块入口不写整图、不嵌入外部面板，也不接管宿主的 Gemini 凭据或自动入库。
