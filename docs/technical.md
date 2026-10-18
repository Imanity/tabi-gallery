# 技术说明

> 本文描述当前代码结构、公共 API 与工具链，更新于 2026-10-19。

## 项目定位

`@imanity/tabi-gallery` 是可复用的 React 照片图库包。它负责照片展示、筛选和本地图片处理工具；照片文件及业务元数据由消费方保存和传入。

## 技术栈

- React 18.2–19（peer dependency）
- TypeScript 6
- Vite 8 library mode
- `vite-plugin-dts` 生成类型声明
- `@googlemaps/js-api-loader` 按需加载 Google Maps JavaScript API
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
- `PhotoMasonry`：响应式瀑布流照片卡片。
- `PhotoTagFilter`：受控的标签筛选组件。
- `PhotoMapFilter`：基于 Google Maps 的受控侧栏地图与地点筛选组件。
- `PhotoSearchInput`：可按需组装的文本搜索框。
- `PhotoDetail`：单张照片的全屏预览、可跳转标签、格式化拍摄时间及单点地图。
- `PhotoMap`：按经纬度放置标记的独立地点视图。
- `usePhotoSearch`：可单独复用的搜索状态与结果 Hook。
- `Photo`、`PhotoImage`、`PhotoLocation`、`PhotoSearchState`、`GalleryViewMode` 类型。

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

各展示组件都支持 `className`，颜色等视觉变量可通过 `--tg-text`、`--tg-accent`、`--tg-highlight`、`--tg-line` 等 CSS 自定义属性覆盖。消费方可直接组合独立组件，也可使用带默认双栏布局的 `PhotoExplorer`。地图组件通过 `apiKey` 接收受网站来源限制的浏览器端 key；组件库不读取或保存消费方的环境变量。

## 搜索规则

- 文本查询会匹配标题、描述、拍摄时间、地点、国家/地区和标签，不区分大小写。
- 同一组内选择多个标签时，命中任一标签即可。
- 同一组内选择多个地点时，命中任一地点即可。
- 文本、标签、地点三组条件之间是“同时满足”的关系。
- 标签和地点分面由完整照片集合生成，并按名称排序。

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

`npm run tools:gallery -- --open` 默认在 `127.0.0.1:4387` 启动本地服务。前端可加载清单、新建和切换图库、选择输入与输出路径、执行追加导入、预览图片并编辑照片字段；还可维护 locale、标签、国家及其翻译。字段修改会在 500ms 防抖后自动保存；词表自动保存不会重建正在输入的编辑器，较早的保存响应也不会覆盖较新的内容。

后端 API 包括：

- `GET /api/manifest`：读取图库清单及其本地路径；
- `POST /api/gallery`：创建图库配置并登记到清单；
- `GET/POST /api/taxonomy`：读取或保存标签/国家多语言词表；
- `GET/POST /api/config`：读取或写入照片配置；
- `POST /api/export`：执行图片转换；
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

React 及 React DOM 被标记为外部依赖，不会打入产物。包提供：

- `dist/index.js`：ESM
- `dist/index.cjs`：CommonJS
- `dist/index.d.ts`：类型入口
- `dist/tabi-gallery.css`：样式
- 两个命令行入口：`tabi-gallery-images`、`tabi-gallery-manager`

GitHub Actions 在推送和拉取请求时执行构建；发布 GitHub Release 或手动触发工作流时执行 npm 发布。正式发布前需要为 npm 配置 Trusted Publishing。

## 当前技术边界

- 地图组件使用 Google Maps 底图，按经纬度放置可点击圆点并支持缩放；当前没有标记聚合和信息气泡。
- 图片导入核心已有 Node 集成测试；组件、端到端测试和 lint 命令仍未建立。
- 图片流水线不生成缩略图或响应式 `srcSet`，也没有显式的隐私 EXIF 清理步骤。
- `scripts/build-assets.mjs` 仍是占位脚本。
