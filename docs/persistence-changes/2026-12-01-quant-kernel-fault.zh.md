---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-01-quant-kernel-fault

[English](2026-12-01-quant-kernel-fault.md) | 中文

## 概述

新增仅写入日志的 `quant/kernel-fault` Session 事件，记录一次 Python 内核面故障：请求 id、操作、错误层级，以及工具层最终呈现的消息。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-01-quant-kernel-fault
baseline: false
changes:
  - root: "event:quant/kernel-fault"
    previous: null
    after: "9d8a7876fec07273a173065ada5383be5309b01af432a87631b0122fd03ac5c0"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

不改变任何既有 root：该事件是新增的 SessionEventMap 成员，不涉及头部版本迁移，Session 格式版本保持 4。早于它的读取器遇到未知事件类型，由既有解码器记为可忽略记录，不会呈现给模型；该事件只写日志，因此回放缺失它只失去诊断关联，不影响任何工具结果。写入方仅为 quant-research 的内核客户端，友好失败仍由工具结果承载。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/quant/quant-research/tests/tools.spec.ts packages/quant/quant-research/tests/kernel-client.spec.ts：2 个文件、63 个测试通过。

<a id="dev-note"></a>
## 开发备注

无。
