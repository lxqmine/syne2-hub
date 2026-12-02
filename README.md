# syne2-hub

转接口 + 公文样式 + 每日追踪产物，一个仓。

## 目录

| 目录 | 放什么 |
|---|---|
| `src/interface/` | 社交平台只读接入（engine / loader / 11 家 clients / cover / probe / 金库） |
| `src/style/` | 公文与工作档样式（`report.css`）、Markdown 渲染（`md.mjs`）、构建（`build.mjs`） |
| `src/report/` | `sector.mjs`：每日板块与主线日报生成器 |
| `bin/` | `export-docs.mjs`（归档 → md+html）、`serve.mjs`（静态站） |
| `public/` | 产物：`docs/`（各博主归档 html）、`reports/`（日报 html/pdf） |

## 用法

```bash
node bin/export-docs.mjs          # 归档 md → md+html 到 public/docs
node src/report/sector.mjs        # 生成本地 reports/sector-YYYY-MM-DD.md
node bin/serve.mjs                # 起静态站（默认 8080）
```

## 约定

- 一份归档两个文件：`.原文.md`（只加元信息，正文不改）与 `.总结.md`（六节）。
- 命名：`daily-NNN-YYYY-MM-DD-<标题>`；视频转写另加前缀 `<platform>-<作者缩写>-YYYY-MM-DD-<vid>.txt`。
- 样式只有一份：`src/style/report.css`；改样式不要改产物。

生成时间：2026-12-02T15:15:27.713Z
