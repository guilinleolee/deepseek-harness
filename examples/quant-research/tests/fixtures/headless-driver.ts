#!/usr/bin/env node
/** Snapshot-only Loader driver: stream one fixture turn as canonical JSONL. */

import type { Context } from '@deepseek-ai/cordis'
import { boot, installFailLoud, loadEnv, resolveConfigPath } from '@deepseek-ai/dsh-app-boot'
import { runFixtureTurn } from '@deepseek-ai/dsh-loader-smoke'
import { ToolCallId, type ContentBlock } from '@deepseek-ai/dsh-llm'
import type { SessionEvent } from '@deepseek-ai/dsh-session'

const NAME = 'quant-research-test-driver'
const [configPath, ...taskParts] = process.argv.slice(2)
if (configPath === undefined || taskParts.length === 0 || taskParts.every(part => part.trim() === '')) {
  throw new Error(`${NAME}: expected <config-path> <task...>`)
}

/** Concatenate one result's text blocks. */
function textOf(content: readonly ContentBlock[]): string {
  return content.filter(block => block.type === 'text').map(block => block.text).join('')
}

/** One tool call's model-facing text and its canonical value. */
interface ToolOutcome {
  readonly text: string
  readonly value: unknown
}

/**
 * Run one tool call through the composed executor. The service takes a batch,
 * so a single call rides a one-entry `calls` array and its outcome is the
 * batch's first result.
 * @param ctx - the booted context.
 * @param id - the call id this driver assigns.
 * @param name - the registered tool name.
 * @param args - the model-shaped arguments.
 * @returns the result's text blocks and canonical value.
 */
async function callTool(
  ctx: Context,
  id: string,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolOutcome> {
  const batch = await ctx.tools.execute({
    signal: new AbortController().signal,
    calls: [{ type: 'tool-call', id: ToolCallId(id), name, arguments: JSON.stringify(args) }],
  })
  const outcome = batch.results[0]
  if (outcome === undefined) throw new Error(`${NAME}: tool ${name} produced no result`)
  return { text: textOf(outcome.result.content), value: outcome.result.value }
}

/**
 * Poll one background job until its output reports completion.
 * @param ctx - the booted context.
 * @param id - the call id this driver assigns to every read.
 * @param jobId - the job to read.
 * @returns the last job output text.
 */
async function readJob(ctx: Context, id: string, jobId: string): Promise<string> {
  let text = ''
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    text = (await callTool(ctx, id, 'job_output', { job_id: jobId })).text
    if (text.includes('[status: completed')) break
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  return text
}

/**
 * Run one tool call the policy gate must deny.
 * @param ctx - the booted context.
 * @param id - the call id this driver assigns.
 * @param name - the registered tool name.
 * @param args - the model-shaped arguments.
 * @returns the denial text, taken from the result when the gate denies in-band
 * and from the thrown message when it rejects.
 */
async function callDenied(
  ctx: Context,
  id: string,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  try {
    return (await callTool(ctx, id, name, args)).text
  } catch (error: unknown) {
    return error instanceof Error ? error.message : String(error)
  }
}

const uninstallFailLoud = installFailLoud(NAME)
let ctx: Context | undefined
try {
  loadEnv(NAME)
  ctx = await boot(NAME, resolveConfigPath(configPath, undefined))
  const result = await runFixtureTurn(ctx, {
    task: taskParts.join(' '),
    onEvent: (sessionId: string, event: SessionEvent) => {
      process.stdout.write(`${JSON.stringify({ type: 'session_event', sessionId, event })}\n`)
    },
  })
  process.stdout.write(`${JSON.stringify(result)}\n`)

  // Phase-3 optimize round: one real background job through the composed
  // jobs registry and the same kernel path. The driver owns the pacing, so
  // no completion-notice lane is involved (the job has no owner agent).
  const optimize = await callTool(ctx, 'quant-optimize-start', 'quant_optimize_params', { symbol: '000001', bars: 80, top_n: 5 })
  const envelope = optimize.value as { code: number; data: { job_id: string; combos: number } }
  const jobText = await readJob(ctx, 'quant-optimize-read', envelope.data.job_id)

  // The grid-cap red line on the same tool, through the real gate.
  const deniedText = await callDenied(ctx, 'quant-optimize-deny', 'quant_optimize_params', { symbol: '000001', bars: 9999 })

  process.stdout.write(`${JSON.stringify({
    type: 'quant-optimize-check',
    code: envelope.code,
    jobId: envelope.data.job_id,
    combos: envelope.data.combos,
    startText: optimize.text,
    jobText,
    deniedText,
  })}\n`)

  // Phase-3 walk-forward round: one real background job that splits the
  // fetched bars, runs the grid on the train leg, picks the best, and runs
  // one backtest on the test leg — collected through job_output.
  const walkForward = await callTool(ctx, 'quant-walk-forward-start', 'quant_walk_forward', { symbol: '000001', bars: 250, top_n: 5 })
  const wfEnvelope = walkForward.value as {
    code: number
    data: { job_id: string; combos: number; train_ratio: number }
  }
  const wfJobText = await readJob(ctx, 'quant-walk-forward-read', wfEnvelope.data.job_id)

  // The train-ratio red line on the same tool, through the real gate.
  const wfDeniedText = await callDenied(ctx, 'quant-walk-forward-deny', 'quant_walk_forward', { symbol: '000001', train_ratio: 0.3 })

  process.stdout.write(`${JSON.stringify({
    type: 'quant-walk-forward-check',
    code: wfEnvelope.code,
    jobId: wfEnvelope.data.job_id,
    combos: wfEnvelope.data.combos,
    trainRatio: wfEnvelope.data.train_ratio,
    startText: walkForward.text,
    jobText: wfJobText,
    deniedText: wfDeniedText,
  })}\n`)

  // Phase-4/5 cross-sectional IC round: one real background job over a
  // synthetic two-symbol panel through the composed jobs registry and the
  // cross_section_ic kernel op, collected through job_output.
  const crossIC = await callTool(ctx, 'quant-cross-ic-start', 'quant_factor_cross_ic', {
    symbols: ['000001', '600519'], bars: 120, horizon: 5, ic_windows: 2,
  })
  const icEnvelope = crossIC.value as { code: number; data: { job_id: string; symbols: string[]; horizon: number } }
  const icJobText = await readJob(ctx, 'quant-cross-ic-read', icEnvelope.data.job_id)

  // The panel-cap red line on the same tool, through the real gate.
  const icDeniedText = await callDenied(ctx, 'quant-cross-ic-deny', 'quant_factor_cross_ic', { symbols: ['000001'], bars: 120 })

  // The snapshot lifecycle read: the persisted results of the rounds above.
  const snapshotListText = (await callTool(ctx, 'quant-snapshot-list', 'quant_list_snapshots', {})).text

  process.stdout.write(`${JSON.stringify({
    type: 'quant-cross-ic-check',
    code: icEnvelope.code,
    jobId: icEnvelope.data.job_id,
    symbols: icEnvelope.data.symbols,
    horizon: icEnvelope.data.horizon,
    startText: crossIC.text,
    jobText: icJobText,
    deniedText: icDeniedText,
    snapshotListText,
  })}\n`)
} catch (error: unknown) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await ctx?.fiber.dispose()
  uninstallFailLoud()
}
