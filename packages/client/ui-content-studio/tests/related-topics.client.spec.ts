import { describe, expect, it } from 'vitest'
import type { TopicItem } from '@deepseek-ai/dsh-content-topics/types'
import {
  RELATED_TOPIC_LIMIT, relatedTerms, relatedTopics,
} from '../src/client/related-topics.ts'

/** One stored topic with every matchable field overridable. */
function topic(overrides: Partial<TopicItem> = {}): TopicItem {
  return {
    id: 't-1' as TopicItem['id'],
    title: '一篇选题',
    oneLiner: null,
    status: 'idea',
    source: { type: 'manual', refId: null, url: null, snapshot: null },
    tags: [],
    description: null,
    score: null,
    planDate: null,
    scheduleItemId: null,
    topicDir: null,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('relatedTerms', () => {
  it('takes latin runs as whole words and drops the stop words', () => {
    const terms = relatedTerms('How to write an AI agent')
    const found = terms.map(entry => entry.term)
    expect(found).toContain('write')
    expect(found).toContain('agent')
    expect(found).not.toContain('how')
    expect(found).not.toContain('an')
    expect(found).not.toContain('to')
  })

  it('drops a one-letter latin run, which carries no signal', () => {
    expect(relatedTerms('a b cd').map(entry => entry.term)).toEqual(['cd'])
  })

  it('strips a trailing dot or dash from a latin word', () => {
    expect(relatedTerms('node.js -').map(entry => entry.term)).toEqual(['node.js'])
  })

  it('weighs a short chinese run above its own pairs', () => {
    const terms = relatedTerms('选题')
    const byTerm = new Map(terms.map(entry => [entry.term, entry.weight]))
    expect(byTerm.get('选题')).toBe(1.5)
  })

  it('adds adjacent character pairs for a longer chinese run', () => {
    const found = relatedTerms('自媒体运营方法论').map(entry => entry.term)
    expect(found).toContain('自媒')
    expect(found).toContain('媒体')
    expect(found).toContain('体运')
    expect(found).toContain('运营')
    // The whole run is longer than the phrase cap, so only the pairs remain.
    expect(found).not.toContain('自媒体运营方法论')
  })

  it('keeps a run of up to six characters whole alongside its pairs', () => {
    expect(relatedTerms('自媒体运营').map(entry => entry.term)).toContain('自媒体运营')
  })

  it('drops the chinese pairs that match everything', () => {
    const found = relatedTerms('这个选题怎么').map(entry => entry.term)
    expect(found).not.toContain('这个')
    expect(found).not.toContain('怎么')
  })

  it('keeps the highest weight for a term reached twice', () => {
    const weights = relatedTerms('选题 选题').map(entry => entry.weight)
    expect(Math.max(...weights)).toBe(1.5)
  })

  it('returns nothing for text with no letters or digits', () => {
    expect(relatedTerms('，。！  ')).toEqual([])
  })
})

describe('relatedTopics', () => {
  it('ranks a title hit above a tag hit above a prose hit', () => {
    const bank = [
      topic({ id: 'body' as TopicItem['id'], title: '无关标题', description: '讲的是选题怎么写' }),
      topic({ id: 'tag' as TopicItem['id'], title: '无关标题', tags: ['选题'] }),
      topic({ id: 'title' as TopicItem['id'], title: '选题的十种写法' }),
    ]
    const ranked = relatedTopics(bank, '选题')
    expect(ranked.map(entry => entry.item.id)).toEqual(['title', 'tag', 'body'])
    expect(ranked[0]?.score).toBeGreaterThan(ranked[1]?.score ?? 0)
    expect(ranked[1]?.score).toBeGreaterThan(ranked[2]?.score ?? 0)
  })

  it('skips the topic being edited', () => {
    const bank = [
      topic({ id: 'self' as TopicItem['id'], title: '选题的十种写法' }),
      topic({ id: 'other' as TopicItem['id'], title: '另一个选题' }),
    ]
    const ranked = relatedTopics(bank, '选题', { excludeId: 'self' })
    expect(ranked.map(entry => entry.item.id)).toEqual(['other'])
  })

  it('matches a latin term only at a word boundary', () => {
    const bank = [topic({ id: 'again' as TopicItem['id'], title: 'try again later' })]
    expect(relatedTopics(bank, 'ai')).toEqual([])
  })

  it('matches a latin term that stands as its own word', () => {
    const bank = [topic({ id: 'ai' as TopicItem['id'], title: 'ai 工具的取舍' })]
    expect(relatedTopics(bank, 'ai 工具').map(entry => entry.item.id)).toEqual(['ai'])
  })

  it('drops a topic sharing only one character pair, which separates nothing', () => {
    // One pair hit in a title scores 3 × 0.5, under the pair-only threshold.
    const bank = [topic({ id: 'weak' as TopicItem['id'], title: '完全无关的标题' })]
    expect(relatedTopics(bank, '完全不同的东西')).toEqual([])
  })

  it('reads the source snapshot as prose', () => {
    const bank = [topic({
      id: 'snap' as TopicItem['id'],
      title: '抓来的稿子',
      source: {
        type: 'gather', refId: null, url: null,
        snapshot: { title: '选题', summary: '讲选题怎么做', capturedAt: '2026-03-01T00:00:00.000Z' },
      },
    })]
    expect(relatedTopics(bank, '选题').map(entry => entry.item.id)).toEqual(['snap'])
  })

  it('reads a snapshot with no summary as its title alone', () => {
    const bank = [topic({
      id: 'snap' as TopicItem['id'],
      title: '抓来的稿子',
      source: {
        type: 'gather', refId: null, url: null,
        snapshot: { title: '选题', summary: null, capturedAt: '2026-03-01T00:00:00.000Z' },
      },
    })]
    expect(relatedTopics(bank, '选题').map(entry => entry.item.id)).toEqual(['snap'])
  })

  it('caps the result at the requested limit', () => {
    const bank = Array.from({ length: 8 }, (_, index) => topic({
      id: `t${index}` as TopicItem['id'],
      title: '选题的十种写法',
    }))
    expect(relatedTopics(bank, '选题', { limit: 2 })).toHaveLength(2)
    expect(relatedTopics(bank, '选题')).toHaveLength(RELATED_TOPIC_LIMIT)
  })

  it('breaks a score tie by the most recently updated topic', () => {
    const bank = [
      topic({ id: 'old' as TopicItem['id'], title: '选题', updatedAt: '2026-01-01T00:00:00.000Z' }),
      topic({ id: 'new' as TopicItem['id'], title: '选题', updatedAt: '2026-05-01T00:00:00.000Z' }),
    ]
    expect(relatedTopics(bank, '选题').map(entry => entry.item.id)).toEqual(['new', 'old'])
  })

  it('treats an unparsable timestamp as the oldest', () => {
    const bank = [
      topic({ id: 'bad' as TopicItem['id'], title: '选题', updatedAt: 'not a date' }),
      topic({ id: 'good' as TopicItem['id'], title: '选题', updatedAt: '2020-01-01T00:00:00.000Z' }),
    ]
    expect(relatedTopics(bank, '选题').map(entry => entry.item.id)).toEqual(['good', 'bad'])
  })

  it('reports the hitting terms, strongest first', () => {
    const bank = [topic({ id: 'both' as TopicItem['id'], title: '选题的 agent 写法' })]
    const [first] = relatedTopics(bank, '选题 agent')
    expect(first?.terms[0]).toBe('选题')
    expect(first?.terms).toContain('agent')
  })

  it('returns nothing for a draft with no terms', () => {
    expect(relatedTopics([topic()], '，。')).toEqual([])
  })

  it('returns nothing for an empty bank', () => {
    expect(relatedTopics([], '选题')).toEqual([])
  })
})
