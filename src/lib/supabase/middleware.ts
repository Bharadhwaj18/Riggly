import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database'
import { isGuest } from '@/lib/guest'
import { safeNextPath } from '@/lib/safe-redirect'
import { PENDING_INVITE_COOKIE } from '@/lib/workspace-shared'

export async function updateSession(request: NextRequest) {
  const passHeaders = new Headers(request.headers)
  passHeaders.set('x-pathname', request.nextUrl.pathname)
  let supabaseResponse = NextResponse.next({ request: { headers: passHeaders } })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request: { headers: passHeaders } })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // getUser() verifies the token with Supabase's servers.
  // When offline, it fails and returns null. In that case, fall back to
  // getSession() which reads the JWT from the cookie locally — no network needed.
  const { data: { user }, error: userError } = await supabase.auth.getUser()

  let effectiveUser = user
  if (!user && userError) {
    const { data: { session } } = await supabase.auth.getSession()
    effectiveUser = session?.user ?? null
  }

  const pathname = request.nextUrl.pathname
  const isAuthRoute = pathname.startsWith('/login') || pathname.startsWith('/auth')

  // Invite pages are reachable signed-out (they show the band and a sign-in prompt) and signed-in (accept).
  const isPublicRoute = isAuthRoute || pathname.startsWith('/invite/') || pathname.startsWith('/i/') || pathname === '/welcome' || pathname === '/pedalboard' || pathname === '/tutorials' || pathname === '/privacy' || pathname === '/delete-account'

  // Remember an opened invite, so whatever sign-up path someone takes they end up back at it.
  const inviteToken = pathname.match(/^\/invite\/([A-Za-z0-9_-]{6,})$/)?.[1]
  if (inviteToken) {
    supabaseResponse.cookies.set(PENDING_INVITE_COOKIE, inviteToken, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax', httpOnly: true })
  }

  if (!effectiveUser && !isPublicRoute) {
    const url = request.nextUrl.clone()
    // The bare address shows the front page; anything deeper goes straight to sign-in.
    url.pathname = pathname === '/' ? '/welcome' : '/login'
    return NextResponse.redirect(url)
  }

  // Someone trying the demo without an account can still open sign-in, to make one.
  if (effectiveUser && isAuthRoute && !isGuest(effectiveUser)) {
    return NextResponse.redirect(new URL(safeNextPath(request.nextUrl.searchParams.get('next')), request.url))
  }

  return supabaseResponse
}
