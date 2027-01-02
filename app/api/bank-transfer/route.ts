import { NextResponse } from 'next/server'

// Retired: nothing in the app used it, and it worked without a login.
export async function GET() {
  return NextResponse.json({ success: false, error: 'This endpoint has been removed' }, { status: 410 })
}

export async function POST() {
  return NextResponse.json({ success: false, error: 'This endpoint has been removed' }, { status: 410 })
}
