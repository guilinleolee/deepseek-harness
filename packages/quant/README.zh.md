---
description: "量化研究包组：内核支撑的行情研究——双均线回测器及其风险、压力、因子、PET 与横截面套件，位于仅限研究的合规门禁之后。"
kind: "package-group"
---
# quant/ — 量化研究

[English](README.md) | 中文

## 概述

quant 组拥有行情研究：内核支撑的数据、确定性指标、含风险、压力、因子、PET 与横截面套件的日线双均线回测，以及跑在 jobs 运行时上的参数寻优。每个模型可见工具都位于"仅限研究"的合规门禁之后，拒绝实盘交易；Python 计算内核按请求以短生命周期受管子进程运行。当前由一个包承载该家族。

## 目录

- [包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包

| 包 | 职责 | ctx key |
|---|---|---|
| [`quant-research/`](quant-research/README.zh.md) | 二十个模型可见研究工具、`quant_research` 存储域，以及按请求启动的 Python 内核 | `quantResearch` |

<a id="related-documentation"></a>
## 相关文档

- [平台服务](../../docs/subsystems/platform-services.zh.md) — 与获客、dragon-assets 服务并列的量化服务，含生成的 Cordis 参考。
- [量化研究面板](../client/ui-quant-research/README.zh.md) — 该服务 Remote 所服务的浏览器面板。

<a id="dev-note"></a>
## 开发备注

<details>
<summary>维护者工作上下文 —— 点击展开</summary>

无。

</details>
