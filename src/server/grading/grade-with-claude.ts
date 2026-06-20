/**
 * AI-powered grading via the claude CLI, replacing the old rule-based
 * evaluation.ts. Produces the same ScoringResult shape evaluation.ts did
 * ({score, rubric, feedback}), so evaluate-item.ts and
 * EvaluationFeedbackPanel.tsx need no changes beyond the call site.
 *
 * No rule-based fallback: if the claude CLI fails (timeout, non-zero exit,
 * bad JSON), gradeLesson throws GradingError and the caller surfaces a 502
 * — the learner resubmits, reusing the existing needs_retry UX. This is a
 * deliberate choice (not an oversight): the team decided per-submission
 * accuracy from a real grader outweighs always returning *some* score.
 */
import { runClaudeJson, ClaudeCliError, ClaudeJsonParseError } from '@/server/external/claude-cli'

export type LessonType =
  | 'listening'
  | 'vocab'
  | 'speaking'
  | 'writing'
  | 'dev_english'

export type QuizAnswer = {
  questionId: string
  answer: string
}

export type EvaluationInput = {
  text?: string
  transcript?: string
  selectedAnswers?: string[]
  quizAnswers?: QuizAnswer[]
  expectedAnswers?: Record<string, string>
  recordedSeconds?: number
  speechAttemptCount?: number
  practiceCount?: number
  [key: string]: unknown
}

export type Rubric = {
  completion?: number
  accuracy?: number
  vocabulary?: number
  structure?: number
  clarity?: number
  pronunciation?: number
}

export type Feedback = {
  summary: string
  strengths: string[]
  improvements: string[]
  correctedText?: string
}

export type ScoringResult = {
  score: number
  rubric: Rubric
  feedback: Feedback
}

export const PASSING_SCORE = 60

export class GradingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GradingError'
  }
}

function clampScore(value: unknown): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return Math.max(0, Math.min(100, Math.round(num)))
}

const RUBRIC_KEYS: (keyof Rubric)[] = [
  'completion',
  'accuracy',
  'vocabulary',
  'structure',
  'clarity',
  'pronunciation',
]

function sanitizeRubric(raw: unknown): Rubric {
  if (!raw || typeof raw !== 'object') return {}

  const rubric: Rubric = {}
  for (const key of RUBRIC_KEYS) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      rubric[key] = clampScore(value)
    }
  }
  return rubric
}

function sanitizeFeedback(raw: unknown): Feedback {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}

  const summary = typeof obj.summary === 'string' && obj.summary.trim()
    ? obj.summary
    : 'No summary was returned.'

  const strengths = Array.isArray(obj.strengths)
    ? obj.strengths.filter((s): s is string => typeof s === 'string')
    : []

  const improvements = Array.isArray(obj.improvements)
    ? obj.improvements.filter((s): s is string => typeof s === 'string')
    : []

  const feedback: Feedback = { summary, strengths, improvements }

  if (typeof obj.correctedText === 'string' && obj.correctedText.trim()) {
    feedback.correctedText = obj.correctedText
  }

  return feedback
}

const JSON_INSTRUCTIONS = `Reply with STRICTLY a single JSON object and nothing else — no markdown, no code fences, no commentary before or after it. The JSON must have this exact shape:
{"score": <number 0-100>, "rubric": {"completion"?: <0-100>, "accuracy"?: <0-100>, "vocabulary"?: <0-100>, "structure"?: <0-100>, "clarity"?: <0-100>, "pronunciation"?: <0-100>}, "feedback": {"summary": "<one or two sentences>", "strengths": ["<short point>", ...], "improvements": ["<short point>", ...], "correctedText"?: "<an improved version of the learner's text, only if there are clear errors worth fixing>"}}
Only include rubric keys that are relevant to this lesson type. Write feedback in plain, encouraging English.`

function buildPrompt(
  lessonType: LessonType,
  lessonContent: string,
  input: EvaluationInput
): string {
  const intro = `You are an English tutor grading a Vietnamese learner's submission for a "${lessonType}" lesson. The lesson prompt/content the learner was responding to:\n"""\n${lessonContent}\n"""\n`

  switch (lessonType) {
    case 'listening':
    case 'vocab': {
      const quizAnswers = input.quizAnswers ?? []
      const expectedAnswers = input.expectedAnswers ?? {}
      return `${intro}\nThe learner's quiz answers: ${JSON.stringify(quizAnswers)}\nKnown correct answers (if any — empty means none are known, judge completeness/relevance instead): ${JSON.stringify(expectedAnswers)}\nGrade accuracy if correct answers are known; otherwise grade based on whether the answers are relevant and complete.\n${JSON_INSTRUCTIONS}`
    }
    case 'speaking': {
      const transcript = input.transcript ?? ''
      const recordedSeconds = input.recordedSeconds ?? 0
      return `${intro}\nThe learner's spoken transcript: "${transcript}"\nRecorded duration: ${recordedSeconds} seconds.\nGrade fluency, relevance to the prompt, and clarity — not just length.\n${JSON_INSTRUCTIONS}`
    }
    case 'writing':
    case 'dev_english': {
      const text = input.text ?? ''
      return `${intro}\nThe learner's written submission: """${text}"""\nGrade grammar, vocabulary use, and relevance to the prompt. If there are clear grammar/vocabulary errors, include an improved version in "correctedText".\n${JSON_INSTRUCTIONS}`
    }
  }
}

type RawGradingResponse = {
  score?: unknown
  rubric?: unknown
  feedback?: unknown
}

export async function gradeLesson(
  lessonType: LessonType,
  lessonContent: string,
  input: EvaluationInput
): Promise<ScoringResult> {
  const prompt = buildPrompt(lessonType, lessonContent, input)

  let raw: RawGradingResponse

  try {
    raw = await runClaudeJson<RawGradingResponse>(prompt, {
      model: 'haiku',
      timeoutMs: 30000,
    })
  } catch (error) {
    if (error instanceof ClaudeCliError || error instanceof ClaudeJsonParseError) {
      throw new GradingError(`Grading failed: ${error.message}`)
    }
    throw error
  }

  return {
    score: clampScore(raw.score),
    rubric: sanitizeRubric(raw.rubric),
    feedback: sanitizeFeedback(raw.feedback),
  }
}
