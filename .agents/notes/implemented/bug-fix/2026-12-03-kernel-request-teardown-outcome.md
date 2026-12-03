# Agent Note: Kernel request results survive teardown

Status: implemented

English | [中文](2026-12-03-kernel-request-teardown-outcome.zh.md)

## Problem

The `examples/quant-research` golden e2e failed about one run in eight. One of its three background jobs — `quant_optimize_params`, `quant_walk_forward`, or `quant_factor_cross_ic`, in no fixed order — reported `status: failed` with `(no new output)`, while every foreground round and the other two jobs passed. The same composition driven directly without the test harness failed at the same rate, so the defect was in the plugin, not the runner.

The kernel client spawns one Python process per request and, in a `finally` block, terminates it and awaits the exit. On Windows, termination travels over the subprocess runner's IPC; when the runner's channel has already closed, that send reports `write EPIPE`, and the seam classifies the failed delivery as an infrastructure fault that rejects the exit wait. The read loop had already produced the answer by then, and the rejection inside `finally` replaced it, so a completed call surfaced as a failure with no diagnosis.

## Decision

`QuantKernelClient.request` contains the teardown rejection: `finally` awaits `waitForExit()` and swallows whatever it rejects with.

The request's own outcome is decided before `finally` runs — either a returned value or a typed `QuantError` from the read loop. A reap that cannot prove the exit has no result to contribute, so it must not overwrite one. The rejection still reaches nothing: the subprocess seam already reported the infrastructure fault through its own rejections, and the client's caller only needs to know whether its kernel request answered.

The regression case `keeps the read answer when teardown fails to prove the exit` in `packages/quant/quant-research/tests/kernel-client.spec.ts` pins the behavior; it fails on the previous code. The fake process in that spec gained an opt-in `reapRejectsWith` so every other case keeps its existing path.

## Alternatives considered

**Tolerating the stdin write failure instead.** The first attempt caught the `EPIPE` raised by `stdin.write` and let the read loop classify. It measured no better — 2 failures in 16 runs before, 3 in 14 after — because the pipe that matters is the runner's IPC, not the child's stdin: the write that fails happens inside `WindowsJobOwner.signal` during teardown, after the answer was read.

**Making the subprocess seam's exit wait resolve instead of reject on a failed terminate delivery.** That would change what every consumer of `waitForExit` sees, including callers that need to know the tree was not reaped. The fault is real; only its propagation into a completed request was wrong.

**Retrying the request when teardown reports a failure.** The request already succeeded, so a retry would run the kernel twice for one answer and could turn an idempotent read into a duplicated side effect for the jobs that write snapshots.

## Consequences

The three background tools now complete reliably: 40 consecutive driver runs and nine consecutive golden e2e runs passed, against roughly one failure per eight before. A request that genuinely crashes or misses its deadline still raises its typed error, because those paths decide the outcome in the read loop before `finally` runs.

The cost is that a teardown which cannot prove the process tree exited is now silent at this layer. The subprocess seam still reports it on the paths it owns, and the next request spawns a fresh process regardless, so the leak it could have signalled is a runner-level concern rather than one this client can act on.
