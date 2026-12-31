# 技术说明

> 本文描述当前代码结构、公共 API 与工具链，更新于 2026-11-16。

## 项目定位

`@imanity/tabi-gallery` 是可复用的 React 照片图库包。它负责照片展示、筛选和本地图片处理工具；照片文件及业务元数据由消费方保存和传入。

## 技术栈

- React 18.2–19（peer dependency）
- TypeScript 6
- Vite 8 library mode
- `vite-plugin-dts` 生成类型声明
- Leaflet 1.9 按需加载交互地图，默认使用 OpenStreetMap 栅格底图
- Supercluster 9 按坐标构建多层级地点聚类
- Sharp 负责图片转换与尺寸读取
- Node.js 原生 HTTP、文件系统和进程 API 构建本地管理器

## 代码结构

```text
src/
├─ components/       图库、瀑布流和地图组件
├─ hooks/            搜索状态 Hook
├─ utils/            纯筛选与分面计算逻辑
├─ styles/           组件样式
├─ types.ts          公共数据类型
└─ index.ts          包入口与公共导出
tools/
├─ convert-images.mjs        图片处理 CLI
├─ image-tool-core.mjs       CLI 与管理器共用的核心逻辑
└─ galleryManager/           本地可视化管理器
scripts/
└─ build-assets.mjs          未来资产流水线的占位脚本
```

## 公共 API

包入口导出：

- `PhotoExplorer`：组合瀑布流与侧栏筛选的开箱即用浏览器。
- `PhotoMasonry`：由 ResizeObserver 测量行跨度的响应式网格瀑布流，数组前部照片出现在首行。
- `PhotoTagFilter`：受控的标签筛选组件，默认折叠时显示前 5 个标签，可通过 `collapsedTagLimit` 调整数量；标题按钮展开全部标签，并显示已选数量。
- `PhotoMapFilter`：基于 Leaflet 的受控侧栏地图与地点筛选组件。
- `PhotoFootprint`：按时间范围显示拍摄地点热力图的足迹地图，见下文“足迹热力图”。
- `PhotoLocationPicker`：复用展示画布的坐标选择组件，通过 `value` / `onChange` 双向同步位置，支持地图点击、标记拖动及 `mapOptions`。
- `PhotoSearchInput`：可按需组装的文本搜索框。
- `PhotoDetail`：单张照片的全屏预览、可跳转标签、格式化拍摄时间及单点地图；可选的 `aiReview` 在默认折叠的评价区展示。评价支持 `zh-CN` / `en` / `ja`，按 `locale` 或页面语言切换，三语共用同一分数。
- `PhotoMap`：按经纬度放置标记的独立地点视图。
- `usePhotoSearch`：可单独复用的搜索状态与结果 Hook。
- `useTabiLocale`、`getTabiMessages`、`resolveTabiLocale`：组件共用的语言解析与内置文案，见下文“界面语言”。
- `Photo`、`PhotoImage`、`PhotoLocation`、`PhotoMapOptions`、`PhotoSearchState`、`GalleryViewMode` 类型。

### 足迹热力图

`PhotoFootprint` 把一段时间内的拍摄地点画成连续的密度热力，地图上不出现数字或散点。

- `utils/photoHeat.ts`：纯计算。每个地点叠加两层高斯核，窄核表示拍摄密度，宽核是淡光晕；不透明度表示“去过”并很快饱和，颜色按对数表示照片多少，因此单张照片也清晰可见。核半径随缩放级别变化，截断距离随峰值增大，避免密集处出现硬边。
- `utils/createPhotoHeatLayer.ts`：独立 Leaflet pane 中的 Canvas 图层，以三分之一分辨率绘制再由浏览器平滑放大；平移和缩放动画期间只变换画布，`moveend` 后重绘。切换时间范围时权重平滑过渡，系统设置减少动态效果时直接更新。
- `utils/footprintRange.ts`：时间范围的解析、URL 文本和本地时区窗口。预设按日历月回推，自定义日期含首尾两天；没有拍摄时间的照片只在“全部”中出现。
- 悬浮命中以热力而非标记为准：取光标附近最近的地点，再归入 `createPhotoMapIndex` 的聚类。卡片按评分排列缩略图，超过 6 张时可展开；单击单张照片的热区进入详情，多张则放大。视野内的地点另有仅聚焦时可见的按钮供键盘使用。
- 色阶取自 `--tg-heat-1` 至 `--tg-heat-4`，监听 `<html>` 的主题属性与系统配色变化后重新读取。

`hooks/useLeafletMap.ts` 负责地图创建、底图、尺寸监听和加载状态，由 `LeafletMapCanvas` 与 `PhotoFootprint` 共用。

### 界面语言

组件内置 `zh-CN` / `en` / `ja` 三套界面文案（`src/i18n.ts`），包括筛选标题、清除按钮、空结果、地图加载与失败提示、照片详情字段名和全屏按钮的无障碍名称，以及地图聚类标签的“附近地点”和地名分隔符。每个组件都接受可选的 `locale` 属性；不传时跟随 `<html lang>` 并响应其变化（MutationObserver）。`ja-JP`、`en-US` 等标签按语言部分匹配，其他语言回退到 `zh-CN`。瀑布流与详情中的拍摄日期按同一语言格式化。显式传入的 `title`、`emptyMessage`、`label`、`placeholder` 优先于内置文案。

照片放大层通过 React Portal 挂载到 `document.body`，避免详情页入场动画或祖先 `transform` 将固定定位限制在内容区。图片在视口内等比完整显示；打开时锁定页面滚动并暂时取消滚动条占位，关闭时恢复原样式和图片按钮焦点。支持关闭按钮、点击背景、Esc，以及弹层内的键盘焦点限制。

最小用法：

```tsx
import { PhotoExplorer, type Photo } from '@imanity/tabi-gallery'
import '@imanity/tabi-gallery/style.css'

const photos: Photo[] = []

export function Gallery() {
  return <PhotoExplorer photos={photos} />
}
```

`Photo` 的必要字段是 `id`、`title`、`tags` 和 `image`；地点、描述和拍摄时间可选。

`takenAt` 支持 ISO 8601、Unix 时间戳、点号/斜杠/横线日期、两位年份以及中文或日文年月日写法。可识别的值会按页面 locale 格式化；无法可靠识别时保留原值，避免误改内容。

各展示组件都支持 `className`，颜色等视觉变量可通过 `--tg-text`、`--tg-accent`、`--tg-highlight`、`--tg-line` 等 CSS 自定义属性覆盖。消费方可直接组合独立组件，也可使用带默认双栏布局的 `PhotoExplorer`。

四个带地图的组件统一通过可选的 `mapOptions: PhotoMapOptions` 接收 `tileUrl`、`attribution`（HTML）和 `maxZoom`。默认使用 `https://tile.openstreetmap.org/{z}/{x}/{y}.png`、OSM 署名和最大缩放 19，不需要 API key。更换瓦片源时应同时设置相应署名和缩放上限；OSM 公共服务须遵守[瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)。原有 `apiKey`、`mapApiKey` 和 `googleMapsApiKey` 属性已移除，消费方需删除这些传参。

内部 `LeafletMapCanvas` 在挂载后动态加载 Leaflet，卸载时销毁地图、图层、地图事件和尺寸监听；Leaflet 样式随图库 CSS 提供。所有标记统一采用固定 24px 的 `Marker` + `DivIcon`，使用相同描边，不随缩放、聚类层级或选中增大。包含多张照片时在圆点内部显示照片数；仅一张时显示相机图标，不显示数字。复用标记时会同步更新数量或单张图标，无需替换标记节点。悬浮显示国家或地点名称，使用横向排版、内容宽度和最大宽度约束，长名称自然换行；单张照片标记还会在名称下方显示保留完整画面的缩略图。图片在悬浮时创建，复用现有 `image.src` 和可选的 `srcSet`，宽度根据地图剩余空间调整，失败时只保留名称。点击或键盘操作标记会选择对应照片，选中状态更新不重建地图；窗口和容器尺寸变化会刷新地图尺寸。默认启用滚轮、按钮、双击、键盘和触摸缩放，以及鼠标拖动。瓦片加载失败时显示提示，并保留地图控件和可见署名。

`getPhotoMapPoints` 按经纬度精确值和国家生成地点，同名但不同坐标的地点保持独立，同坐标照片共享一个地点。Supercluster 为每个国家构建空间索引，中间级别按 50px 距离聚类；0–3 级每个已知国家显示一个点，国家点位置取该国地点坐标的球面中心；达到 `mapOptions.maxZoom` 时不做空间聚类，显示精确坐标。缺少 `country` 的地点继续按距离聚类，不推断或合并为虚构国家。聚合点悬浮显示最多三个地点名称的预览，国家点显示国家名，不显示照片数或地点数。缩放和平移结束后更新可见标记，详情页始终显示单个精确地点。

`createPhotoMapLayer` 按稳定 key 复用标记，不再清空重建整层。聚类拆分时子点从原聚合点移动并淡入，合并时旧点向新聚合点收拢并淡出；标记跟随 Leaflet 的缩放位置动画且保持固定尺寸。快速连续缩放会取消过期帧并复用正在退出的标记；退出中的标记不可点击、聚焦或被辅助技术读出。卸载清理动画帧和退出计时器，系统偏好减少动态效果时立即更新。

默认侧栏以地图为首，桌面侧栏宽度为 300–360px，地图高度随视口在 300–400px 之间变化。地图下方不再渲染地点按钮列表，标签面板位于地图下方，折叠时仍展示照片数最多的前 5 个标签，展开后显示全部；小屏幕仍保持地图在上、标签在下。两块面板只保留 MAP / TAGS 标题，不显示说明副标题。地点悬浮提示的箭头与标记边缘保持约 6px 空隙。

## 搜索规则

- 文本查询会匹配标题、描述、拍摄时间、地点、国家/地区和标签，不区分大小写。
- 同一组内选择多个标签时，命中任一标签即可。
- 地图一次只选择一个标记，筛选该标记包含的照片；点击其他标记直接替换，再次点击当前已选标记或使用清除按钮取消地图筛选，其他筛选继续生效。比较标记所包含的照片 ID 集合，不依赖 ID 顺序。
- 地图筛选记录 `selectedPhotoIds`，不按地点文本扩展匹配；`PhotoMapFilter` 使用 `onSelectPhotos`，Hook 使用 `selectMapPhotos` 和 `clearMapSelection`。旧的 `selectedLocations`、`onToggleLocation`、`toggleLocation`、`clearLocations` 已移除。
- 文本、标签、地图三组条件之间是“同时满足”的关系。
- 标签和地点分面由完整照片集合生成。标签按包含该标签的照片数降序排列，同一张照片的重复标签只计一次，数量相同时按名称排序；地点分面仍按名称排序。`PhotoTagFilter` 按传入的 `tags` 顺序展示，配合 `facets.tags` 即得到热门标签预览。

## 图片处理工具

CLI 支持 AVIF、JPEG、PNG、TIFF 和 WebP 输入，处理流程为：

1. 按相对路径稳定排序并扫描图片；
2. 根据 EXIF 方向自动旋转；
3. 等比缩放，最长边默认不超过 1920px，且不放大小图；
4. 透明背景铺白并输出 JPEG，默认质量为 85；
5. 读取输出尺寸并写入独立图库 JSON，同时更新图库清单。

输出命名支持 `{index}`、`{name}` 和 `{dir}`。默认 `append` 模式先读取原配置，保留已有元数据，从现有编号之后继续导入；源文件 SHA-256 已存在时直接跳过。`--mode replace` 用于显式替换照片列表，`--overwrite` 只允许覆盖未被当前图库登记的输出文件。

每份图库配置为 `{ version, id, title, photos }`，建议保存到 `public/data/galleries/<id>.json`；同目录的 `index.json` 登记所有图库及 `taxonomy` 词表路径。配置通过 JSON 解析并以临时文件原子替换，不再执行配置代码。每个图库应使用独立的 `public/assets/photos/<id>/` 输出目录。

标签和国家在照片配置中保存稳定 ID，显示名称集中维护于 `public/data/gallery-taxonomy.json`。词表项包含 `id`、按 locale 区分的 `labels` 和用于兼容旧配置的 `aliases`。消费方按页面语言解析标签；管理器保存配置时会把可识别的旧标签转换为 ID，并拒绝删除仍被任意图库引用的词表项。照片的 `location.country` 会自动同步为第一个 tag；切换或清空国家时会替换或移除旧的国家 tag，因此国家也能直接参与标签筛选。

## 本地可视化管理器

管理器与 CLI 可在导入后通过已登录的 Codex CLI 自动评价照片，提供持久化任务队列、失败重试和 prompt 设置；共享文件锁防止后台结果与表单保存相互覆盖。`createPhotoRandomValues` / `rankPhotosByScore` 提供稳定的分数小幅扰动排序，`sortPhotosByScore` 提供严格的评分降序排序。详见 [AI 评价说明](ai-photo-reviews.md)。

`npm run tools:gallery -- --open` 默认在 `127.0.0.1:4387` 启动本地服务。前端可加载清单、新建和切换图库、选择输入与输出路径、执行追加导入、预览图片并编辑照片字段；还可维护 locale、标签、国家及其翻译。字段修改会在 500ms 防抖后自动保存；词表自动保存不会重建正在输入的编辑器，较早的保存响应也不会覆盖较新的内容。

配置区先选择目录，再按列表呈现该目录中的图库 JSON，展示文件名、标题、照片数及当前选中状态。未登记到清单的图库也能直接打开，清单和词表文件不作为图库列出，格式损坏的 JSON 显示错误且不能选中。新建表单与当前图库元数据分开，创建 `<ID>.json` 并登记同目录的 `index.json`，拒绝覆盖文件或重复图库 ID。切换配置、切换目录、重新加载或导入前会等待当前自动保存完成；保存请求固定绑定原配置路径，过期响应不会覆盖后续编辑。

导入区可为本批新增照片设置默认位置，照片编辑区可为单张照片打开选点弹窗。弹窗挂载公共的 `PhotoLocationPicker`，与展示端共用 `LeafletMapCanvas`、底图、署名和标记；支持点击地图、拖动红点，以及手工输入经纬度和选择国家。坐标更新保留当前缩放层级，手工输入超出视野的位置时会平移过去。只有点击应用才提交位置，取消不会更改照片；国家继续同步为自动标签。后端校验经纬度范围，导入位置只写入本次新增照片，已有照片的元数据保持不变。

管理器前端通过独立 Vite 配置打包到 `dist/manager`，包括本地 React、Leaflet 和 CSS，不依赖远端脚本 CDN。`npm run build` 同时构建组件库和管理器，`npm run tools:gallery` 启动前会重建管理器；从消费者直接运行服务入口时，需要先在源码库执行一次 `npm run build:manager`。npm 包直接提供已构建的管理器。

后端 API 包括：

- `GET /api/manifest`：读取图库清单及其本地路径；
- `GET /api/configs?directory=...`：扫描所选目录的配置列表、照片数和错误信息；
- `POST /api/gallery`：在指定 `directory` 内创建图库配置并登记到清单；
- `GET/POST /api/taxonomy`：读取或保存标签/国家多语言词表；
- `GET/POST /api/config`：读取或写入照片配置；
- `POST /api/export`：执行图片转换，可通过 `location` 为本批新增照片设置位置；
- `POST /api/pick`：调用系统路径选择器；
- `GET /api/asset`：读取本地图片供预览。

路径选择支持 Windows 和 macOS；Linux 需要安装 `zenity` 或 `kdialog`。管理器优先使用当前目录中的图库清单；若当前目录没有清单且相邻目录只有一个消费者，则自动切换到该项目。也可用 `--project <dir>` 明确指定，避免把消费方数据写进组件库。管理器能读写用户选择的本地路径，应只监听回环地址并在可信环境中使用。

## 构建与发布

```powershell
npm run dev          # 启动组件 playground
npm test             # 验证分批追加、续号和内容去重
npm run typecheck    # TypeScript 检查
npm run build        # 生成 ESM、CommonJS、CSS 和类型声明
npm pack --dry-run   # 检查 npm 包内容
```

组件库产物将 React 及 React DOM 标记为外部依赖；管理器则单独打包自己的运行依赖。包提供：

- `dist/index.js`：ESM
- `dist/index.cjs`：CommonJS
- `dist/index.d.ts`：类型入口
- `dist/tabi-gallery.css`：样式
- `dist/manager/`：可由本地服务直接提供的管理器页面与资源
- 两个命令行入口：`tabi-gallery-images`、`tabi-gallery-manager`

GitHub Actions 在推送和拉取请求时执行构建和测试；发布 GitHub Release 或手动触发工作流时执行 npm 发布。正式发布前需要为 npm 配置 Trusted Publishing。

## 当前技术边界

- 地图组件已支持固定像素标记、国家级和坐标距离分级聚类、单点选择及悬停标签；单张照片标记的悬停框会在名称下方展示缩略图，聚合多张照片时仍只显示地点。
- 图片导入核心、地图聚类和照片 ID 筛选已有 Node 测试；测试通过 Node.js 24 直接加载纯 TypeScript 工具函数。持久化组件测试、端到端测试和 lint 命令仍未建立。
- 图片流水线不生成缩略图或响应式 `srcSet`，也没有显式的隐私 EXIF 清理步骤。
- `scripts/build-assets.mjs` 仍是占位脚本。
