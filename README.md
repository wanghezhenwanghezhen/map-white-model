# 白模分析 · Map White Model

## Codex 工单接入

推荐使用 [地图白模工作流](https://github.com/wanghezhenwanghezhen/map-production-workflow/tree/v1.0.0)。将 [单链接说明](https://raw.githubusercontent.com/wanghezhenwanghezhen/map-production-workflow/v1.0.0/CODEX.md) 附在单次工单里即可查阅，无需全局安装。使用统一的 1.2.0 工具组合，先复核要求再设计。底模、地形和生产导出仍由宿主管理。

把工单快照交付为宿主可读取的建模模块和入口清单。已有 Node.js 22.13+ 时，工单入口可以单文件运行。打开 [Codex 使用说明](CODEX.md) 获取可复制的提示词、离线入口及验证方法。

读取带修订的地图清单，生成平面、可旋转白模 GLB、四类分析图和逐栋制作单。可单独使用随包快照，也可接收[地图数据导入](https://github.com/wanghezhenwanghezhen/map-data-import)提供的 OSM 或规划图识别结果。

### 从已有地图规划接单

在当前工单目录先执行 `node .map-tools/work-order.mjs --inspect --out review.json`。对照工单填写复核人、原因、原约束和人工项。按 [完整示例与命令](CODEX.md) 编写 `design.json`，为每栋指定稳定 ID，桥连接两栋楼的 ID。然后执行以下命令。

```sh
node .map-tools/work-order.mjs --strict --constraints review.json --design design.json --out source.json --sheets sheets.json
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json --check
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json
```

一个工单保留一份地块模型。`sheets.json` 为逐栋白模初单，完整包的 `intake` 与分析命令另出每栋四阶段制作单。平台使用 `output/model.mjs` 和仅含入口的 `output/manifest.json`。已有底模或返修时两次白模命令都加 `--out 新候选目录`，经复核后由宿主导出。数字识别覆盖部分明确表述，不能替代原文和设计检查。

## 安装与独立使用

需要 Node.js 22.13 或更高版本。PNG 渲染的原生依赖由 npm 随当前平台安装。白模生成和离线审核均可在本机完成。

```sh
npm install --global https://github.com/wanghezhenwanghezhen/map-white-model/releases/download/v1.2.0/map-white-model-1.2.0.tgz
map-white-model example --out sample
map-white-model --input sample/source.json --out result
```

打开 `result/preview.html` 查看可旋转白模及地图分析，打开 `result/production-review.html` 逐栋查看地块、白模、灰模细化和灰模风格化四阶段。示例快照来自原创两栋建筑与一条道路，可直接运行。从源码开发可克隆本仓库后执行 `npm ci`，用 `node bin/map-white-model.js` 替代已安装的命令。

## 和地图数据导入对接

| 交接文件 | 用途 |
|---|---|
| `source.json`（必需） | `map-edit-assist.source/1` 候选快照，含地图 ID、修订、轴向单位、地块和建筑 ID、来源与几何。 |
| `intake.json`（可选） | `map-edit-assist.intake/1`，含逐栋资料路由、已核字段、缺项及冲突。绑定原快照的修订和文件 SHA-256。 |
| `production.json` 与资源（按需） | 若导入时指定 `--production`，两端都传入相同的配置文件。将配置及其引用的模型、原型、图片和目录一并交接，保留相对路径。分析端按内容哈希再次核对。 |

文件名可以自定。跨机器传递时按原字节复制，保留编码和换行。修订或哈希不匹配会停止并提示重新导出。OSM 的水平和垂直单位是米，校准规划图保留游戏单位 `U`。

**导入端**执行下列命令，然后把 `source.json` 和 `intake.json` 交给分析端。也可将 `osm` 换成带校准文件的 `plan-image`。[导入端安装说明](https://github.com/wanghezhenwanghezhen/map-data-import#readme)

```sh
map-data-import example --out sample
map-data-import osm --input sample/block.osm --map-id demo --floor-height 3 --out source.json
map-data-import intake --input source.json --out intake.json
```

**分析端**在交接文件所在目录执行。每次使用新的输出目录：

```sh
map-white-model --input source.json --intake intake.json --out result
```

若两端使用自定义生产资料，可给两端命令加 `--production catalog/config.json`。只有快照时直接传 `--input`。已有独立审核字段时可用 `--claims` 代替 `--intake`。

## 输出、返修与 Agent

| 文件 | 可以查看的结果 |
|---|---|
| `scene.glb`、`plan.png`、`massing.png`、`preview.html` | 全图白模、平面、静态图及可旋转的离线预览。 |
| `roofElevation`、`streetConnectivity`、`functionalZones`、`occlusion` 的 PNG / JSON | 高程关系、沿街入口经路网的空间联通、功能分区和信息遮挡。JSON 同时保留数据缺项。 |
| `inventory.json`、`production.json`、`production-review.html` | 建筑共用事实、各阶段新增和继承的资料、权重、来源与审核意见。灰模细化和风格化在此交付制作单，文件状态标明哪些模型已实际生成。 |
| `manifest.json` | 输入快照哈希、地图修订、单位和各输出文件的校验值。 |

复算时可传 `--previous 上一版/production.json`，同时保留上一版输出目录内的模型文件。带上审核页导出的 `--decisions 意见.json` 后，可检查哪些意见仍对应当前内容。`--expected-revision` 支持指定预期快照修订。Agent 可启动 `map-white-model-mcp`，以 stdio 调用 `source_analysis`。

## 许可与来源

原创代码、文档和随包示例沿用 [Apache License 2.0](LICENSE)。本仓库的首个独立版本从 [map-edit-assist v1.8.0](https://github.com/wanghezhenwanghezhen/map-edit-assist/tree/d0da17db41d26de55eb5781e70e6128656283ffe) 拆出，保留原有数据格式，重新组织命令、依赖和安装包。外部组件与输入资料按各自许可使用。[第三方说明](THIRD-PARTY-NOTICES.md)
