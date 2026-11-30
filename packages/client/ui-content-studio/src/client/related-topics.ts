/**
 * Related-topic recall over the topic bank: the pure scoring behind "while you
 * write this idea, here are the older ones it touches". Nothing here reads or
 * writes storage; the view passes the bank and the draft and renders the
 * ranking.
 *
 * The tokenizer splits Chinese by character pair rather than by word, because
 * the bank holds no tokenizer and an adjacent-pair index is what makes a
 * keyword like 选题 find 好选题 without a dictionary. Latin runs stay whole
 * words, matched at word boundaries so `ai` never hits `again`.
 */

import type { TopicItem } from '@deepseek-ai/dsh-content-topics/types'

/** Latin words that carry no recall signal. */
const STOP_EN: ReadonlySet<string> = new Set(
  'a an and are as at be but by can do for from how i if in into is it its me my of on or our so that the this to was we what when why with you your'.split(' '),
)

/** Chinese pairs too common to separate one topic from another. */
const STOP_ZH: ReadonlySet<string> = new Set([
  '怎么', '什么', '为什么', '一个', '我们', '你们', '他们', '这个', '那个', '如何',
  '可以', '就是', '不是', '没有', '自己', '还是', '因为', '所以', '但是', '已经',
  '现在', '真的', '一下', '一些', '的是', '了一', '的一', '了的',
])

/** One recall term and the weight its match earns. */
export interface RelatedTerm {
  /** The lowercased term as the scorer matches it. */
  readonly term: string
  /** Weight of one hit: a whole Chinese run beats a pair, a latin word sits between. */
  readonly weight: number
}

/** One ranked topic with the evidence that ranked it. */
export interface RelatedTopic {
  /** The matched topic. */
  readonly item: TopicItem
  /** Total score across the fields the terms hit. */
  readonly score: number
  /** The terms that hit, strongest first, for the view to show why. */
  readonly terms: readonly string[]
}

/** Default recall size when the caller names none. */
export const RELATED_TOPIC_LIMIT = 5

/** Score one field's hit: a title hit outweighs a tag, which outweighs prose. */
const FIELD_WEIGHT = { title: 3, tag: 2, body: 1 } as const

/**
 * Below this total, only scattered character-pair hits matched. A pair hit is
 * worth 0.5, so one stray pair stays under while two accumulate past it.
 */
const RELATED_MIN_SCORE = 3

/** Weight from which one term is a whole word or phrase rather than a character pair. */
const WHOLE_TERM_WEIGHT = 1

/**
 * Split one draft into recall terms. Latin runs become whole words; each
 * Chinese run contributes itself (when short enough to be a phrase) and every
 * adjacent character pair.
 * @param text - the draft text or title.
 * @returns the deduplicated terms, each keeping its highest weight.
 */
export function relatedTerms(text: string): RelatedTerm[] {
  const weights = new Map<string, number>()
  const add = (term: string, weight: number): void => {
    const seen = weights.get(term)
    if (seen === undefined || seen < weight) weights.set(term, weight)
  }
  for (const word of text.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*/gu) ?? []) {
    const clean = word.replace(/[.-]+$/u, '')
    if (clean.length >= 2 && !STOP_EN.has(clean)) add(clean, 1)
  }
  for (const run of text.match(/[\u4e00-\u9fff]+/gu) ?? []) {
    if (run.length >= 2 && run.length <= 6) add(run, 1.5)
    for (let index = 0; index + 2 <= run.length; index += 1) {
      const pair = run.slice(index, index + 2)
      if (!STOP_ZH.has(pair)) add(pair, 0.5)
    }
  }
  return [...weights].map(([term, weight]) => ({ term, weight }))
}

/**
 * Whether one field mentions a term. A latin term matches only at a word
 * boundary, so `ai` does not hit `again`; a CJK term matches anywhere.
 * @param field - the lowercased field text.
 * @param term - the term to look for.
 * @returns whether the field mentions it.
 */
function mentions(field: string, term: string): boolean {
  if (field.length === 0) return false
  if (/^[a-z0-9]/u.test(term)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    return new RegExp(`(^|[^a-z0-9])${escaped}`, 'iu').test(field)
  }
  return field.includes(term)
}

/** The three fields one topic offers for matching, lowercased. */
interface TopicFields {
  readonly title: string
  readonly tags: string
  readonly body: string
}

/**
 * Read one topic's matchable fields.
 * @param item - the stored topic.
 * @returns the title, tag, and prose fields, lowercased.
 */
function fieldsOf(item: TopicItem): TopicFields {
  const snapshot = item.source.snapshot
  return {
    title: item.title.toLowerCase(),
    tags: item.tags.join(' ').toLowerCase(),
    body: [
      item.oneLiner ?? '',
      item.description ?? '',
      snapshot === null ? '' : `${snapshot.title} ${snapshot.summary ?? ''}`,
    ].join(' ').toLowerCase(),
  }
}

/**
 * Score one topic against the terms. A term counts once, in the strongest
 * field it hits, so a title word does not also inflate through the prose.
 * @param fields - the topic's lowercased fields.
 * @param terms - the draft's recall terms.
 * @returns the total, whether any whole term hit, and the terms that hit.
 */
function scoreTopic(
  fields: TopicFields,
  terms: readonly RelatedTerm[],
): { score: number; whole: boolean; terms: string[] } {
  let score = 0
  let whole = false
  const hit: { term: string; weight: number }[] = []
  for (const { term, weight } of terms) {
    const field = mentions(fields.title, term) ? 'title'
      : mentions(fields.tags, term) ? 'tag'
        : mentions(fields.body, term) ? 'body'
          : null
    if (field === null) continue
    score += FIELD_WEIGHT[field] * weight
    if (weight >= WHOLE_TERM_WEIGHT) whole = true
    hit.push({ term, weight })
  }
  hit.sort((left, right) => right.weight - left.weight)
  return { score, whole, terms: hit.map(entry => entry.term) }
}

/**
 * Rank the bank against one draft. The candidate itself is skipped, and a
 * topic whose only matches are scattered character pairs is dropped: those
 * pairs hit almost everything, so they separate nothing.
 * @param items - the topic bank.
 * @param query - the draft title or text to recall against.
 * @param options - the result cap and the id to exclude (the topic being edited).
 * @returns the related topics, strongest first, ties broken by recency.
 */
export function relatedTopics(
  items: readonly TopicItem[],
  query: string,
  options: { readonly limit?: number; readonly excludeId?: string | undefined } = {},
): readonly RelatedTopic[] {
  const terms = relatedTerms(query)
  if (terms.length === 0) return []
  const limit = options.limit ?? RELATED_TOPIC_LIMIT
  const ranked: { item: TopicItem; score: number; terms: readonly string[]; at: number }[] = []
  for (const item of items) {
    if (item.id === options.excludeId) continue
    const scored = scoreTopic(fieldsOf(item), terms)
    // A pair-only match needs several pairs behind it; one stray pair matches
    // every topic that happens to share two characters.
    if (!scored.whole && scored.score < RELATED_MIN_SCORE) continue
    ranked.push({ ...scored, item, at: Date.parse(item.updatedAt) || 0 })
  }
  ranked.sort((left, right) => right.score - left.score || right.at - left.at)
  return ranked.slice(0, limit).map(({ item, score, terms: hits }) => ({ item, score, terms: hits }))
}
