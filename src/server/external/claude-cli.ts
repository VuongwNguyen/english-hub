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

export class ClaudeJsonParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ClaudeJsonParseError'
  }
}

/**
 * Strips a leading/trailing markdown code fence if present. Confirmed via
 * live testing that the claude CLI sometimes wraps JSON output in
 * ```json ... ``` even when explicitly told not to add any extra
 * formatting, so this is a required defensive step before JSON.parse, not
 * speculative hardening.
 */
function stripMarkdownFence(text: string): string {
  const match = text.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/)
  return (match ? match[1] : text).trim()
}

export async function runClaudeJson<T>(
  prompt: string,
  opts?: { model?: string; timeoutMs?: number }
): Promise<T> {
  const raw = await runClaude(prompt, opts)
  const stripped = stripMarkdownFence(raw)

  try {
    return JSON.parse(stripped) as T
  } catch {
    throw new ClaudeJsonParseError(
      `claude CLI returned invalid JSON: ${stripped.slice(0, 200)}`
    )
  }
}
