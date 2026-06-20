/**
 * Orchestration for POST /api/today/items/:itemId/translate.
 *
 * Looks up today's DailyPlan + item (same lookup pattern as
 * evaluate-item.ts / tracking.ts), then resolves a Vietnamese translation
 * of the item's content: reuse a cached Lesson.translatedContent if one
 * exists, otherwise translate via the claude CLI (claude-cli.ts) and cache
 * it.
 *
 * Virtual fallback lessons (see createVirtualFallbackLesson in
 * generate-lessons-from-cache.ts) are never persisted to MongoDB, so
 * item.lessonId for those points at an ObjectId with no matching Lesson
 * document. Lesson.findById returns null for them, which this module
 * treats as "translate but don't cache" rather than an error.
 */
import { connectMongo } from '@/lib/mongoose'
import { getVietnamTodayDate } from '@/lib/date'
import { DailyPlan } from '@/models/DailyPlan'
import { Lesson } from '@/models/Lesson'
import { runClaude, ClaudeCliError } from '@/server/external/claude-cli'

export class TranslateItemError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/**
 * Translates the whole `text` in a single claude call (not per-line — the
 * model can preserve structure on its own), instructing it to reply with
 * only the translation. Wraps ClaudeCliError as TranslateItemError(502) so
 * the route handler doesn't need to know about the CLI layer at all.
 */
async function translateToVietnamese(text: string): Promise<string> {
  const prompt = `Translate the following English text to Vietnamese. Preserve the original line breaks and structure exactly. Reply with ONLY the Vietnamese translation — no commentary, no markdown, no quotes around it.\n\n${text}`

  try {
    return await runClaude(prompt, { model: 'haiku', timeoutMs: 30000 })
  } catch (error) {
    if (error instanceof ClaudeCliError) {
      throw new TranslateItemError('Failed to translate content', 502)
    }
    throw error
  }
}

export async function translateItem({ itemId }: { itemId: string }) {
  await connectMongo()

  const today = getVietnamTodayDate()

  const plan = await DailyPlan.findOne({ date: today })

  if (!plan) {
    throw new TranslateItemError('Today plan not found', 404)
  }

  const item = plan.items.id(itemId)

  if (!item) {
    throw new TranslateItemError('Daily plan item not found', 404)
  }

  const lesson = item.lessonId ? await Lesson.findById(item.lessonId) : null

  if (lesson?.translatedContent) {
    return { translatedContent: lesson.translatedContent as string }
  }

  const translatedContent = await translateToVietnamese(item.content)

  if (lesson) {
    await Lesson.findOneAndUpdate(
      { _id: lesson._id },
      { $set: { translatedContent, translatedAt: new Date() } }
    )
  }

  return { translatedContent }
}
