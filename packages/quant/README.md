---
description: "The quant package group: kernel-backed market research — the SMA-cross backtester and its risk, stress, factor, PET, and cross-sectional suites behind a research-only compliance gate."
kind: "package-group"
---
# quant/ — quantitative research

English | [中文](README.zh.md)

## Summary

The quant group owns market research: kernel-backed data, deterministic indicators, the daily SMA-cross backtester with its risk, stress, factor, PET, and cross-sectional suites, and jobs-runtime parameter optimization. Every model-facing tool sits behind a research-only compliance gate that refuses live trading, and the Python compute kernel runs as one short-lived managed subprocess per request. One package currently carries the family.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role | ctx key |
|---|---|---|
| [`quant-research/`](quant-research/README.md) | Twenty model-facing research tools, the `quant_research` storage domain, and the per-request Python kernel | `quantResearch` |

<a id="related-documentation"></a>
## Related documentation

- [Platform services](../../docs/subsystems/platform-services.md) — the quant service beside the acquisition and dragon-assets services, with its generated Cordis reference.
- [Quant research panel](../client/ui-quant-research/README.md) — the browser panel the service's Remotes serve.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
