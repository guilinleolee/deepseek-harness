---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-01-quant-kernel-fault

English | [中文](2026-12-01-quant-kernel-fault.zh.md)

## Summary

Adds the log-only `quant/kernel-fault` Session event, which records one Python-kernel plane fault with its request id, operation, error tier, and the message the tool layer surfaces.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

No existing root changes: the event is a new SessionEventMap member with no header transition, and the Session format version stays 4. Readers that predate it meet an unknown event type, which the existing decoder records as ignorable and never surfaces; the event is log-only, so a replay without it loses only the diagnostic correlation, not any tool result. Producers emit it only from the quant-research kernel client, and the friendly failure still rides the tool result.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/quant/quant-research/tests/tools.spec.ts packages/quant/quant-research/tests/kernel-client.spec.ts: 2 files, 63 tests passed.

<a id="dev-note"></a>
## Dev Note

None.
