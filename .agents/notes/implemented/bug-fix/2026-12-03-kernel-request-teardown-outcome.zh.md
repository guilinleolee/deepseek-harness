# Agent Note: Kernel 请求结果不被清理覆盖

Status: implemented

[English](2026-12-03-kernel-request-teardown-outcome.md) | 中文

## Problem

`examples/quant-research` 的 golden e2e 大约每八次运行失败一次。三个后台任务之一——`quant_optimize_params`、`quant_walk_forward` 或 `quant_factor_cross_ic`，顺序不固定——报 `status: failed` 且输出为 `(no new output)`，而所有前台轮次和另外两个任务都通过。同一组合脱离测试脚手架直接驱动时失败率相同，所以缺陷在插件里，不在测试运行器里。

Kernel 客户端每个请求启动一个 Python 进程，并在 `finally` 中终止它、等待退出。Windows 上终止要通过 subprocess runner 的 IPC 传递；当 runner 的通道已经关闭时，这次发送报 `write EPIPE`，seam 把这个投递失败判为基础设施故障并 reject 退出等待。此时读取循环已经产出答案，`finally` 里的 reject 把它替换掉了，于是一次已完成的调用以失败且无诊断的形式暴露。

## Decision

`QuantKernelClient.request` 收容清理阶段的反回：`finally` 等待 `waitForExit()`，并吞掉它以任何理由 reject 的结果。

请求自身的结果在 `finally` 执行前就已确定——要么是读取循环返回的值，要么是它抛出的带类型 `QuantError`。一个证明不了退出的 reap 没有结果可贡献，因此不得覆盖已有结果。该 reject 也不会丢失：subprocess seam 已经通过自己的 reject 报告了基础设施故障，而客户端的调用方只需要知道它的 kernel 请求是否得到了答复。

回归用例 `keeps the read answer when teardown fails to prove the exit`（位于 `packages/quant/quant-research/tests/kernel-client.spec.ts`）钉住该行为，它在改动前的代码上失败。该 spec 中的假进程新增了可选的 `reapRejectsWith`，所以其余用例保持原有路径。

## Alternatives considered

**改为容忍 stdin 写失败。** 第一次尝试捕获 `stdin.write` 抛出的 `EPIPE`，交给读取循环分类。测量后没有改善——改动前 16 次运行 2 次失败，改动后 14 次 3 次——因为真正相关的是 runner 的 IPC，不是子进程的 stdin：失败的那次写发生在清理阶段 `WindowsJobOwner.signal` 内部，在答案读出之后。

**让 subprocess seam 的退出等待在终止投递失败时 resolve 而不是 reject。** 那会改变所有 `waitForExit` 消费者的所见，包括确实需要知道进程树未被回收的调用方。故障是真实的；错的只是它传播进了一次已完成的请求。

**在清理报告失败时重试请求。** 请求本身已经成功，重试会为一个答案跑两遍内核，并且对写快照的任务来说可能把幂等读取变成重复副作用。

## Consequences

三个后台工具现在能可靠完成：连续 40 次驱动运行和连续 9 次 golden e2e 通过，而此前大约是每八次一次失败。真正崩溃或错失截止时间的请求仍然抛出各自的类型化错误，因为这些路径在 `finally` 之前就于读取循环中定下了结果。

代价是：此刻无法证明进程树已退出的清理在本层不再发声。subprocess seam 仍在其自身负责的路径上报告它，且下一个请求无论如何都会启动新进程，所以它本可以提示的泄漏属于 runner 层面的关注，而非该客户端能处置的问题。
