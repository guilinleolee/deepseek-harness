# Content library

English | [中文](content-library.zh.md)

The content library is one directory tree on disk that the agent writes finished content into and the Web Content Studio reads back. Three Remote-only gateways project it; none of them is a Cordis service, and none of them writes deliverables.

Source: [`packages/creation/content-outputs/src/index.ts`](../../packages/creation/content-outputs/src/index.ts) · [`packages/creation/content-schedule/src/index.ts`](../../packages/creation/content-schedule/src/index.ts) · [`packages/creation/content-topics/src/index.ts`](../../packages/creation/content-topics/src/index.ts)

## The library directory

The root defaults to `<dsh home>/outputs`, and each gateway takes an explicit `root` config field. One directory per creation sits under it: finished files at the project root, intermediate material under `assets/`, and `.dsh-output.json` as the only metadata file. Names beginning with `.` or `_` are system entries and never projects.

The metadata format is `formatVersion 0` and carries no compatibility promise: a current backend rejects an older and a newer format alike. A malformed or future-format metadata file never hides its directory — the project projects with fallbacks and `hasMetadata: false`, and an unreadable directory is named in `problems`.

## Writers and readers

| Remote | Owner package | Reads | Writes |
|---|---|---|---|
| `contentOutputs/*` | [`content-outputs`](../../packages/creation/content-outputs) | the project list, one project's files, and every workbench column's manifest | the gather, create, persona, publish, review, template, interaction, and sentiment faces, always under `assets/` |
| `contentSchedule/*` | [`content-schedule`](../../packages/creation/content-schedule) | the library's `_schedule.json` publication calendar | one day-entry per calendar item |
| `contentTopics/*` | [`content-topics`](../../packages/creation/content-topics) | the library's `_topics.json` topic bank and its `_topic-categories.json` selection categories | one topic per bank item |

The projection stays read-only: `contentOutputs/list` scans the root on every call and never mutates. Creating and updating output projects remains the agent's job through its own tools.

## Write discipline

Every write to a system file follows the same three rules:

- **Locked and atomic.** The file is replaced under the atomic-write writer lock, so reads stay lock-free and concurrent writers serialize.
- **Nothing dropped silently.** One malformed stored record is named in `problems` and skipped, and a caller must not write back over a manifest that carries problems.
- **Quota-trimmed.** Manifests trim to their configured caps on replacement rather than growing without bound.

The image faces are the exception to "writes stay inside the library": `generateStoryboardImages`, `generateFigureImages`, and `generateCoverImage` call the shared `ctx.imageGeneration` service, which is read per call. A composition may omit it without breaking the gateway's load; the call then fails naming the plugin to enable, and the caller keeps the text-only path.

## No Cordis service

The three packages are Typert Remote gateways, so this subsystem declares no `ctx.<key>` service and has no generated Cordis API region. Each package README owns its own method list, configuration, and model-experience statement.
