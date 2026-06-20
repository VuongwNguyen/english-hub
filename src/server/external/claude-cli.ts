import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/**
 * Generic wrapper around the locally-installed `claude` CLI (Claude Code).
 * This app has exactly one user, on a machine already authenticated via
 * OAuth/subscription login — no API key is configured, so callers must
 * never pass `--bare` (it requires ANTHROPIC_API_KEY/apiKeyHelper and
 * ignores OAuth; confirmed it fails with "Not logged in" on this machine).
 *
 * Shared by both the translation feature (translate-item.ts) and the
 * AI-grading feature (grade-with-claude.ts) — this file knows nothing about
 * either domain, just how to invoke the binary and surface failures.
 */
export class ClaudeCliError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ClaudeCliError'
  }
}

export async function runClaude(
  prompt: string,
  opts: { model?: string; timeoutMs?: number } = {}
): Promise<string> {
  const { model = 'haiku', timeoutMs = 30000 } = opts

  let stdout: string

  try {
    const result = await execFileAsync(
      'claude',
      ['-p', '--model', model, prompt],
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }
    )
    stdout = result.stdout
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new ClaudeCliError(`claude CLI invocation failed: ${message}`)
  }

  const trimmed = stdout.trim()

  if (!trimmed) {
    throw new ClaudeCliError('claude CLI returned empty output')
  }

  return trimmed
}
