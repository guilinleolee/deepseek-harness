/**
 * Durable storage-domain declaration for the customer-acquisition domain
 * (data contract v1, §3). One spec object is the single source of the
 * domain's identity and record schemas; the frozen contract may only change
 * through a domain version bump confirmed by the owner.
 * @module @deepseek-ai/dsh-customer-acquisition/domain/spec
 */

import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import {
  AuditLogId, ContentTemplateId, DocumentId, FollowupId, GeneratedContentId,
  GeoReportId, GeoScanId, IcpProfileId, LeadId, ScoreRunId, ScoreRunItemId,
  ScoreTemplateId, SopTaskId, SopTemplateId, UserId,
} from './ids.ts'

/** Epoch-millisecond timestamp bounded to the safe-integer range. */
const epochMs = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** Validate one non-empty string and brand it via the id's constructor. */
function brandedId<B>(brand: (value: string) => B) {
  return z.string().min(1).transform(brand)
}

/** Lead qualification tag written back by the scoring flow. */
export const intentLevelSchema = z.enum(['high', 'mid', 'low', 'invalid'])
/** Lead lifecycle status; `recycled` is the recycle bin. */
export const leadStatusSchema = z.enum(['active', 'archived', 'recycled'])
/** Opportunity progress; `won`/`lost` feed the dashboard conversion rates. */
export const opportunityStageSchema = z.enum(['new', 'contacted', 'nurturing', 'qualified', 'won', 'lost'])
/** Contact's decision role in the buying process. */
export const decisionRoleSchema = z.enum(['decision_maker', 'influencer', 'end_user', 'gatekeeper', 'unknown'])
/**
 * How the lead actually trades. `industry` says which service we sell them
 * (e.g. 实体门店); this field separates stores with walk-in customers from the
 * ones that only trade online, because the follow-up plan differs (到店 vs
 * 线上私聊). Optional so leads created before this field keep working.
 */
export const businessFormSchema = z.enum(['online', 'offline', 'hybrid'])
/** A/B variant marker on generated copy. */
export const contentVariantSchema = z.enum(['A', 'B'])
/** GEO scan lifecycle. */
export const geoScanStatusSchema = z.enum(['running', 'done', 'failed'])
/** Finding severity. */
export const geoSeveritySchema = z.enum(['high', 'mid', 'low'])
/** Operator channel of one audited action. */
export const auditSourceSchema = z.enum(['web', 'agent', 'acp'])
/** The audit source union, reused by the wire projections. */
export type AuditSource = z.infer<typeof auditSourceSchema>
/** Follow-up task state machine. */
export const sopTaskStatusSchema = z.enum(['pending', 'done', 'deferred', 'dropped'])

const auditTrail = { created_at: epochMs, updated_at: epochMs } as const

/** Refine helper: `updated_at` must not precede `created_at`. */
function updatedAtNotBeforeCreated<S extends z.ZodType<{ created_at: number; updated_at: number }>>(schema: S) {
  return schema.refine(
    record => record.updated_at >= record.created_at,
    { path: ['updated_at'], message: 'updated_at must not precede created_at' },
  )
}

// ---------------------------------------------------------------- leads ----

/** Zod schema validating the lead record. */
export const leadSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(LeadId),
  owner_id: brandedId(UserId).optional(),
  source: z.string().min(1),
  company_name: z.string().min(1),
  contact_name: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  industry: z.string().optional(),
  company_size: z.string().optional(),
  demand_desc: z.string().optional(),
  budget_range: z.string().optional(),
  decision_role: decisionRoleSchema.optional(),
  business_form: businessFormSchema.optional(),
  intent_level: intentLevelSchema.optional(),
  tags: z.array(z.string().min(1)).refine(
    tags => new Set(tags).size === tags.length,
    { message: 'duplicate lead tag' },
  ),
  opportunity_stage: opportunityStageSchema.default('new'),
  next_followup_at: epochMs.optional(),
  status: leadStatusSchema.default('active'),
  ...auditTrail,
}))

/** One validated lead record. */
export type Lead = z.infer<typeof leadSchema>

/** Zod schema validating the follow-up note. */
export const leadFollowupSchema = z.object({
  id: brandedId(FollowupId),
  lead_id: brandedId(LeadId),
  content: z.string().min(1),
  created_at: epochMs,
})

/** One validated follow-up note. */
export type LeadFollowup = z.infer<typeof leadFollowupSchema>

/** Zod schema validating the lead document. */
export const leadDocumentSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(DocumentId),
  lead_id: brandedId(LeadId),
  title: z.string().min(1),
  content: z.string().min(1).max(20_000),
  ...auditTrail,
}))

/** One validated lead document. */
export type LeadDocument = z.infer<typeof leadDocumentSchema>

// ------------------------------------------------------------ scoring ----

/** Zod schema validating the scoring run. */
export const scoreRunSchema = z.object({
  id: brandedId(ScoreRunId),
  lead_id: brandedId(LeadId),
  icp_profile_id: brandedId(IcpProfileId),
  template_id: brandedId(ScoreTemplateId),
  total: z.number().min(0).max(100),
  reason: z.string().min(1),
  intent_tag: intentLevelSchema,
  created_at: epochMs,
})

/** One validated scoring run. */
export type ScoreRun = z.infer<typeof scoreRunSchema>

/** Zod schema validating the scoring-run item. */
export const scoreRunItemSchema = z.object({
  id: brandedId(ScoreRunItemId),
  run_id: brandedId(ScoreRunId),
  dimension_id: z.string().min(1),
  score: z.number().min(0).max(100),
  weight: z.number().min(0).max(100),
  reason: z.string().min(1),
  created_at: epochMs,
})

/** One validated scoring-run item. */
export type ScoreRunItem = z.infer<typeof scoreRunItemSchema>

/** Zod schema validating the ICP dimension. */
export const icpDimensionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  weight: z.number().min(0).max(100),
})

/** One validated ICP dimension. */
export type IcpDimension = z.infer<typeof icpDimensionSchema>

/** Floating-point tolerance for the weights-sum-to-100 invariant. */
export const ICP_WEIGHT_TOLERANCE = 0.01

/** Zod schema validating the ICP profile. */
export const icpProfileSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(IcpProfileId),
  name: z.string().min(1),
  industry: z.string().optional(),
  dimensions: z.array(icpDimensionSchema).min(1),
  enabled: z.boolean(),
  ...auditTrail,
})).superRefine((profile, ctx) => {
  const seen = new Set<string>()
  profile.dimensions.forEach((dimension, index) => {
    if (seen.has(dimension.id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['dimensions', index, 'id'],
        message: `duplicate icp dimension id '${dimension.id}'`,
      })
    }
    seen.add(dimension.id)
  })
  const total = profile.dimensions.reduce((sum, dimension) => sum + dimension.weight, 0)
  if (Math.abs(total - 100) > ICP_WEIGHT_TOLERANCE) {
    ctx.addIssue({
      code: 'custom',
      path: ['dimensions'],
      message: `icp dimension weights must sum to 100, got ${total}`,
    })
  }
})

/** One validated ICP profile. */
export type IcpProfile = z.infer<typeof icpProfileSchema>

/** Zod schema validating the scoring template. */
export const scoreTemplateSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(ScoreTemplateId),
  name: z.string().min(1),
  industry: z.string().optional(),
  prompt_text: z.string().min(1),
  enabled: z.boolean(),
  ...auditTrail,
}))

/** One validated scoring template. */
export type ScoreTemplate = z.infer<typeof scoreTemplateSchema>

// ------------------------------------------------------------- copy ----

/** Zod schema validating the template variable. */
export const contentTemplateVariableSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  example: z.string().optional(),
})

/** One validated template variable. */
export type ContentTemplateVariable = z.infer<typeof contentTemplateVariableSchema>

/** Zod schema validating the nurture-copy template. */
export const contentTemplateSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(ContentTemplateId),
  name: z.string().min(1),
  industry: z.string().optional(),
  business_form: businessFormSchema.optional(),
  type: z.string().min(1),
  body: z.string().min(1),
  variables: z.array(contentTemplateVariableSchema),
  enabled: z.boolean(),
  ...auditTrail,
}))

/** One validated nurture-copy template. */
export type ContentTemplate = z.infer<typeof contentTemplateSchema>

/** Zod schema validating the generated-copy artifact. */
export const generatedContentSchema = z.object({
  id: brandedId(GeneratedContentId),
  lead_id: brandedId(LeadId),
  type: z.string().min(1),
  variant: contentVariantSchema,
  content: z.string().min(1),
  template_id: brandedId(ContentTemplateId).optional(),
  created_at: epochMs,
})

/** One validated generated-copy artifact. */
export type GeneratedContent = z.infer<typeof generatedContentSchema>

// --------------------------------------------------------------- sop ----

/** Zod schema validating the SOP rule. */
export const sopRuleSchema = z.object({
  intent_level: intentLevelSchema,
  cadence: z.string().min(1),
  points: z.array(z.string().min(1)).min(1),
  questions: z.array(z.string().min(1)),
  risks: z.array(z.string().min(1)),
})

/** One validated SOP rule. */
export type SopRule = z.infer<typeof sopRuleSchema>

/** Zod schema validating the SOP template. */
export const sopTemplateSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(SopTemplateId),
  name: z.string().min(1),
  industry: z.string().optional(),
  business_form: businessFormSchema.optional(),
  rules: z.array(sopRuleSchema).min(1),
  enabled: z.boolean(),
  ...auditTrail,
})).superRefine((template, ctx) => {
  const seen = new Set<string>()
  template.rules.forEach((rule, index) => {
    if (seen.has(rule.intent_level)) {
      ctx.addIssue({
        code: 'custom',
        path: ['rules', index, 'intent_level'],
        message: `duplicate sop rule for intent level '${rule.intent_level}'`,
      })
    }
    seen.add(rule.intent_level)
  })
})

/** One validated SOP template. */
export type SopTemplate = z.infer<typeof sopTemplateSchema>

/** Zod schema validating the SOP task. */
export const sopTaskSchema = updatedAtNotBeforeCreated(z.object({
  id: brandedId(SopTaskId),
  lead_id: brandedId(LeadId),
  title: z.string().min(1),
  status: sopTaskStatusSchema.default('pending'),
  planned_at: epochMs,
  note: z.string().optional(),
  ...auditTrail,
}))

/** One validated SOP task. */
export type SopTask = z.infer<typeof sopTaskSchema>

// --------------------------------------------------------------- geo ----

/** Zod schema validating the GEO scan. */
export const geoScanSchema = z.object({
  id: brandedId(GeoScanId),
  url: z.string().min(1),
  status: geoScanStatusSchema,
  started_at: epochMs,
  finished_at: epochMs.optional(),
  error: z.string().optional(),
})

/** One validated GEO scan. */
export type GeoScan = z.infer<typeof geoScanSchema>

/** Zod schema validating the GEO finding. */
export const geoFindingSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  severity: geoSeveritySchema,
  title: z.string().min(1),
  detail: z.string().min(1),
  evidence_page: z.string().optional(),
})

/** One validated GEO finding. */
export type GeoFinding = z.infer<typeof geoFindingSchema>

/** Zod schema validating the GEO artifacts. */
export const geoArtifactsSchema = z.object({
  faq_material: z.string().optional(),
  brand_kit: z.string().optional(),
  tasks: z.array(z.string().min(1)),
})

/** One validated set of GEO artifacts. */
export type GeoArtifacts = z.infer<typeof geoArtifactsSchema>

/** Zod schema validating the GEO report. */
export const geoReportSchema = z.object({
  id: brandedId(GeoReportId),
  scan_id: brandedId(GeoScanId),
  score: z.number().min(0).max(100),
  findings: z.array(geoFindingSchema),
  llms_txt: z.string().optional(),
  artifacts: geoArtifactsSchema,
  report_md: z.string().min(1),
  pages_fetched: z.number().int().nonnegative(),
  robots_skipped_paths: z.array(z.string()),
  created_at: epochMs,
})

/** One validated GEO report. */
export type GeoReport = z.infer<typeof geoReportSchema>

// ------------------------------------------------------------- audit ----

/** Zod schema validating the audit-log entry. */
export const auditLogSchema = z.object({
  id: brandedId(AuditLogId),
  source: auditSourceSchema,
  operator_user_id: brandedId(UserId),
  action: z.string().min(1),
  object_type: z.string().min(1),
  object_id: z.string().optional(),
  summary: z.string().min(1),
  created_at: epochMs,
})

/** One validated audit-log entry. */
export type AuditLog = z.infer<typeof auditLogSchema>

// ----------------------------------------------------------- settings ----

/** Zod schema validating the settings block. */
export const customerAcquisitionSettingsSchema = z.object({
  default_icp_profile_id: z.string().min(1).optional(),
  default_score_template_id: z.string().min(1).optional(),
  /** The sender identity rendered into copy templates (`{{sender_name}}`). */
  sender_name: z.string().min(1).optional(),
  geo_max_pages: z.number().int().min(1).max(20).default(10),
  geo_page_timeout_ms: z.number().int().min(1_000).max(10_000).default(10_000),
  sop_todo_write_enabled: z.boolean().default(true),
})

/** One validated settings block. */
export type CustomerAcquisitionSettings = z.infer<typeof customerAcquisitionSettingsSchema>

/** Value served before the first settings write; the compliance caps are baked in. */
export const DEFAULT_SETTINGS: CustomerAcquisitionSettings = {
  geo_max_pages: 10,
  geo_page_timeout_ms: 10_000,
  sop_todo_write_enabled: true,
}

// -------------------------------------------------------------- domain ----

/** The frozen v1 domain declaration (data contract §1). */
export const customerAcquisitionDomainSpec = defineDomain({
  name: 'customer_acquisition',
  version: 1,
  global: {
    schema: customerAcquisitionSettingsSchema,
    initial: DEFAULT_SETTINGS,
  },
  tables: {
    leads: domainTable<LeadId, Lead>(leadSchema),
    lead_followups: domainTable<FollowupId, LeadFollowup>(leadFollowupSchema),
    lead_documents: domainTable<DocumentId, LeadDocument>(leadDocumentSchema),
    score_runs: domainTable<ScoreRunId, ScoreRun>(scoreRunSchema),
    score_run_items: domainTable<ScoreRunItemId, ScoreRunItem>(scoreRunItemSchema),
    icp_profiles: domainTable<IcpProfileId, IcpProfile>(icpProfileSchema),
    score_templates: domainTable<ScoreTemplateId, ScoreTemplate>(scoreTemplateSchema),
    content_templates: domainTable<ContentTemplateId, ContentTemplate>(contentTemplateSchema),
    generated_contents: domainTable<GeneratedContentId, GeneratedContent>(generatedContentSchema),
    sop_templates: domainTable<SopTemplateId, SopTemplate>(sopTemplateSchema),
    sop_tasks: domainTable<SopTaskId, SopTask>(sopTaskSchema),
    geo_scans: domainTable<GeoScanId, GeoScan>(geoScanSchema),
    geo_reports: domainTable<GeoReportId, GeoReport>(geoReportSchema),
    audit_logs: domainTable<AuditLogId, AuditLog>(auditLogSchema),
  },
})
