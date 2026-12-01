# 内容库

[English](content-library.md) | 中文

内容库是磁盘上的一棵目录树：agent 把成品写进去，Web 内容创作工作台读回来。三个仅暴露 Remote 的网关投影它；它们都不是 Cordis 服务，也都不写交付物。

Source: [`packages/creation/content-outputs/src/index.ts`](../../packages/creation/content-outputs/src/index.ts) · [`packages/creation/content-schedule/src/index.ts`](../../packages/creation/content-schedule/src/index.ts) · [`packages/creation/content-topics/src/index.ts`](../../packages/creation/content-topics/src/index.ts)

## 库目录

根目录默认是 `<dsh home>/outputs`，每个网关都有显式的 `root` 配置字段。根下一次创作一个目录：成品文件放项目根，中间素材放 `assets/`，`.dsh-output.json` 是唯一元数据文件。以 `.` 或 `_` 开头的名字属于系统条目，永远不是项目。

元数据格式为 `formatVersion 0`，不承诺兼容：当前后端同时拒绝更旧和更新的格式。损坏或未来格式的元数据文件不会隐藏其目录——项目带着兜底值投影且 `hasMetadata: false`，不可读的目录会记入 `problems`。

## 写入方与读取方

| Remote | 属主包 | 读 | 写 |
|---|---|---|---|
| `contentOutputs/*` | [`content-outputs`](../../packages/creation/content-outputs) | 项目列表、单个项目的文件，以及工作台每一列的清单 | 采集、创作、人设、发布、评审、模板、互动与舆情面，始终写在 `assets/` 下 |
| `contentSchedule/*` | [`content-schedule`](../../packages/creation/content-schedule) | 库根的 `_schedule.json` 发布日历 | 每条日历项一条日条目 |
| `contentTopics/*` | [`content-topics`](../../packages/creation/content-topics) | 库根的 `_topics.json` 选题库及其 `_topic-categories.json` 选题分类 | 每个题库项一条选题 |

投影保持只读：`contentOutputs/list` 每次调用都扫描根目录，从不写入。创建与更新产物项目仍是 agent 通过自身工具完成的职责。

## 写入纪律

每个系统文件的写入都遵循同样三条规则：

- **加锁且原子。** 文件在原子写入器的写锁下整体替换，因此读取无需加锁，并发写入自动串行。
- **不静默丢弃。** 一条损坏的存储记录会记入 `problems` 并被跳过；调用方不得覆盖带问题的清单。
- **配额裁剪。** 清单在替换时按配置上限裁剪，不会无限增长。

图像面是"写入只落在库内"的例外：`generateStoryboardImages`、`generateFigureImages` 与 `generateCoverImage` 调用共享的 `ctx.imageGeneration` 服务，该服务每次调用读取。组合可以省略它而不影响网关加载；此时调用失败并指出需要启用的插件，调用方保留纯文本路径。

## 没有 Cordis 服务

三个包都是 Typert Remote 网关，因此本子系统不声明任何 `ctx.<key>` 服务，也没有生成的 Cordis API 区域。各包 README 拥有自己的方法列表、配置与模型体验说明。
