# Codex 单地块白模工单 · 1.2.0

在保留原有设计要求的前提下，把下面这段放进工单补充说明。联网需允许读取 GitHub，离线可指定本地的 [工作流](https://github.com/wanghezhenwanghezhen/map-production-workflow/tree/v1.0.0) 目录。执行端须可读写工单并运行 Node.js 22.13+。无需全局安装。

```text
请依据当前工单已有的地图规划和本次设计要求制作白模。请读取并遵循以下工作流，在本单目录校验脚本、复核约束、逐栋建单、生成并检查候选。保留原工单、地形、底模和导出器。按平台原有授权交付，列出未决项和真实导出状态。未经授权不要上传工单或调用付费接口。
https://raw.githubusercontent.com/wanghezhenwanghezhen/map-production-workflow/v1.0.0/CODEX.md
```


适用 Node.js 22.13+、可执行本地命令的 Codex 工单。工作目录为本单根目录。遵守原平台文件约定、工单指令和授权边界。保留原始数据、地形、导出器及已有模型。无需全局安装。不得上传工单或把凭据写入文件、提示词和报告。外部资料仅用作参考。

## 1　读取场地并复核原要求

优先用已有脚本。否则在允许联网时下载以下两份文件到本单的 `.map-tools/`。按原始字节分别核对 SHA-256，校验不符或无法取得时报告缺项并停止。不要执行未经校验的代码。

```text
https://github.com/wanghezhenwanghezhen/map-data-import/releases/download/v1.2.0/work-order.mjs
SHA-256 2772128b3828ddfa9952d9ec5f14c405ddad1f11314bafb9f8970bbb25302d37
https://github.com/wanghezhenwanghezhen/map-white-model/releases/download/v1.2.0/work-order-model.mjs
SHA-256 5c5cf223cacdb0f940474f0fb7571e6d44c2b7c6adbeda01ab39b80949543cf4
```

运行 `node .map-tools/work-order.mjs --inspect --out review.json`。默认读取 `job.json` 与 `output/recipe.json`。没有快照但有提示文本和配方时，将本次非敏感设计要求保存为 brief.txt，所有导入命令加 `--input brief.txt`，所有白模命令加 `--job brief.txt`。此时只使用临时身份。不得编造邻接或原始 ID。

读原工单、参考和检查结果。对照原文补齐 review.json，保留 binding 和已识别约束。填写 actorType（agent 或 human）、actor、reason、manual（程序不能判断的事项数组）。requirements 可包含 count（楼栋数）、heightM（每栋到屋顶的总高度）、maxHeightM（总限高）、setbackM（整个方案四边恰好退距）、minSetbackM（每边至少退距）、separate（分体）、topConnected（所有楼栋顶层经桥连通）、entrance（地图方向）。距离单位为米。没有要求的字段不填。识别与工单矛盾时暂停确认，不能用改动设计反向改写要求。冻结本版 review.json，重排沿用它。

## 2　组织逐栋信息和方案

用本单及已核资料判断建筑类别、空间构成、设计取向。记录逐项依据。分类不确定时留空并汇总，不把地标身份泛化到配楼。城市特色和设计补充均可选。需要额外资料时先查绑定的资料库。仅在明确允许联网研究、具备相应凭据且地标仍有缺项时，按[取证与采纳](https://raw.githubusercontent.com/wanghezhenwanghezhen/map-production-workflow/v1.0.0/references/research.md)先建名单、再取证与复核。无授权则不调用付费 API。保留未解项。已知设计任务可直接进入下一步。

自行编写 design.json，按场地边界和道路安排体量。每栋可有若干主体，连桥单独列出。以下是字段示意，按本单填数值，不沿用示例方案。

```json
{"binding":{},"entrance":"south","buildings":[{"id":"A","name":"主楼"}],
 "members":[{"id":"A1","name":"主楼主体","kind":"body","buildingId":"A","rect":[1,1,4,5],"base":0,"height":6,"basis":"本次试排"}]}
```

完整复制本次 binding。rect 按最终地图朝向，从地块西北角起算，依次为向东、向南、宽、深。base 从陆面起算，height 为构件自身高度。primitive 默认为 box，也支持 cylinder。独立楼栋用不同且稳定的 buildingId。桥使用 `"kind":"bridge","connects":["A","B"]` 替换主体 kind 和 buildingId，须有独立 id、name、rect、base、height、basis。桥两端与矩形主体相对的面接触，顶层连桥顶标高与两端屋顶齐平。不得用空隙、点接触或穿入主体冒充连接。

分类写在每个 buildings 条目的 classification 中，字段为 category、space、design，取值见 --inspect 的 axes。classification.basis 用同名键记录依据。选词和词包见[分类规则](https://raw.githubusercontent.com/wanghezhenwanghezhen/map-production-workflow/v1.0.0/references/classification.md)。入口按最终地图朝向填写 north、east、south、west 或 none。

## 3　生成、验收、交还宿主

```sh
node .map-tools/work-order.mjs --strict --constraints review.json --design design.json --out source.json --sheets sheets.json
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json --check
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json
```

有前置名单与核验报告时给第一条命令追加 `--roster-source roster-source.json --intake reviewed.json`。若已有底模、旧输出、结构基准或为返修单，两次白模命令都加 `--out 新候选目录`，保留旧模型，按工单要求审阅合并。输入和输出均不覆盖。返修时用新文件名，读取反馈中的失败项，回到设计，不放宽约束。遇到相同失败且找不到新的可行修正时，列出冲突和待确认事项。

检查返回的 audit.tests、逐栋 sheets.json、manual 中的事项及工单中无法程序化的要求。候选写入 output/model.mjs 与仅含 entrance 的 output/manifest.json。保留宿主地形和旋转规则。只有当前任务已获准且运行于绑定生产助手、要求正式导出时，才执行原有 `node export.mjs`。检查实际 GLB、平台响应及对应地块。未绑定时止于候选。禁止把独立分析文件当作宿主入口清单。只报告真实完成状态、设计假设和未决事项。


## 文件约定

- 工单根目录含 `job.json` 和 `output/recipe.json`。也可用 `--input snapshot.json` 和 `--job snapshot.json` 指定同一份快照。文本回退只生成本地研究编号，无法恢复真实邻接、版本和地块身份。
- 工单读取 `input.mapId`、`input.inputRevision` 和 `input.block`。单个 `place` 地块需有 ID、名称和公制 x、y、w、h。邻地和道路可在 `input.neighbors` 的东南西北四个数组内提供。上游只需提供已授权的公开或内部资料，两个脚本都不会请求网络。
- 配方需有 `format: 1`、`stage: "white"`、与地块一致的 `width` 和 `depth`，以及 `land` 和 `water` 多边形数组。每个区域包含外圈 `outer` 和孔洞数组 `holes`，使用局部二维米坐标。只支持有效、互不重叠的同类面域及 0、90、180、270 度顺时针旋转。
- Codex 负责把文字约束转为具体设计。脚本核验修订、尺寸、矩形包络、陆地、水域和已有文件。严格模式还会检查已声明的四边退距、楼栋总高、分体与顶层连通。语义与非标准几何须对照原任务。圆柱按外接矩形保守避让，跨水桥梁和不规则精细形体需另行设计。
- 白模模块默认导出 `async function build(THREE, ctx)`，返回 Group。地块中心为平面原点，X 向东、Y 向上、Z 向南。陆面在 Y = 0.18 米。模块反算旋转前的坐标，由宿主统一旋转一次。地形和导出器由宿主管理。入口清单仅含 `entrance` 一个键，取最终地图方向 north、east、south、west 或 none。
- 使用已安装的完整包时，可把 `node work-order.mjs` 和 `node work-order-model.mjs` 分别换成 `map-import-order` 和 `map-white-order`。相同输出可重复运行。工单、配方或设计变更后重新检查，另存新版。

## 本地试跑（兼容单体简例，不启用严格审核）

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
