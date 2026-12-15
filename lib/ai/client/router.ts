'use client'

import { api } from '@/convex/_generated/api'
import { createAIHook } from './hook-factory'
import { decodeQuestionResponseMap } from '../core/question-key-codec'
export const useEnhanceSearchQuery = createAIHook(
  api.ai.actions.enhanceSearchQuery,
  client => client.enhanceSearchQuery,
  undefined,
  { task: (params) => params.task ?? 'questionToQuery' },
)

export const useGenerateScreeningQuestions = createAIHook(
  api.ai.actions.generateScreeningQuestions,
  client => client.generateScreeningQuestions,
  undefined,
  // Writing questions needs a text model; the Screening pick may be Jev, which only answers them.
  { task: 'extraction' },
)

export const useGenerateScreeningCriteria = createAIHook(
  api.ai.actions.generateScreeningCriteria,
  client => client.generateScreeningCriteria,
  undefined,
  { task: 'extraction' },
)

export const useGenerateExtractionQuestions = createAIHook(
  api.ai.actions.generateExtractionQuestions,
  client => client.generateExtractionQuestions,
  undefined,
  { task: 'extraction' },
)

export const useTranslateQuery = createAIHook(
  api.ai.actions.translateQuery,
  client => client.translateQuery,
  undefined,
  { task: 'translate' },
)

export const useBatchScreeningResponses = createAIHook(
  api.ai.actions.generateBatchScreeningResponses,
  client => client.generateBatchScreeningResponses,
  (result) => ({
    ...result,
    results: Object.fromEntries(
      Object.entries(result.results).map(([paperId, data]) => [
        paperId,
        {
          ...data,
          responses: decodeQuestionResponseMap(data.responses),
          confidences: decodeQuestionResponseMap(data.confidences),
        },
      ])
    ),
  }),
  {
    task: 'screening',
    allowSmartLocalFallback: false,
    estimate: (params) => ({ kind: 'paper', calls: params.papers.length }),
  },
)

// Translation keeps the smart-mode local fallback enabled — fanning N papers
// through the user's local key is acceptable here (same UX path the single-op
// translate hooks already use), unlike batch screening which we force to
// server-only to keep coordination centralized.
export const useBatchTranslations = createAIHook(
  api.ai.actions.generateBatchTranslations,
  client => client.generateBatchTranslations,
  undefined,
  {
    task: 'translate',
    // A paper's title and abstract translated is a helper call (convex/ai/actions.ts).
    estimate: (params) => ({ kind: 'helper', calls: params.papers.length }),
  },
)
