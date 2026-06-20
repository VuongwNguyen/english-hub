import { NextResponse } from 'next/server'
import {
  translateItem,
  TranslateItemError,
} from '@/server/learning/translate-item'

export async function POST(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  try {
    const { itemId } = await context.params

    const result = await translateItem({ itemId })

    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof TranslateItemError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }

    console.error(error)

    return NextResponse.json(
      { error: 'Failed to translate content' },
      { status: 502 }
    )
  }
}
