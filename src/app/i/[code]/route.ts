import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'

/** Short invite links: /i/<first 12 characters of the invite's token> opens the full /invite/<token> page. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const home = new URL('/welcome', request.url)
  if (!/^[0-9a-f]{12}$/.test(code)) return NextResponse.redirect(home)
  const { data } = await createServiceClient()
    .from('workspace_invites')
    .select('token')
    .like('token', `${code}%`)
    .limit(2)
  // Exactly one invite must match. The invite page itself explains an expired or cancelled one.
  if (!data || data.length !== 1) return NextResponse.redirect(home)
  return NextResponse.redirect(new URL(`/invite/${data[0].token}`, request.url))
}
