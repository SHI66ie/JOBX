import { createClient } from '@/utils/supabase/server'
import { NextResponse } from 'next/server'
import { getStoredRoles, getUserRoles, hasCompletedOnboarding, isGoogleUser, onboardingPath } from '@/utils/auth'
import { getSignupSetting } from '@/lib/app-settings'
import { createAdminClient } from '@/utils/supabase/admin'

function canTakeIntentRole(user: Parameters<typeof getStoredRoles>[0], role: string) {
  const stored = getStoredRoles(user)
  return stored.length === 0 || stored.includes(role)
}

/** Send failures to the login page with a readable reason instead of failing silently. */
function loginWithError(origin: string, message: string) {
  const url = new URL('/login', origin)
  url.searchParams.set('message', message)
  return NextResponse.redirect(url)
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const intent = requestUrl.searchParams.get('intent')

  // Supabase/Google report problems (denied consent, bad redirect, etc.) as query params.
  const providerError = requestUrl.searchParams.get('error_description') || requestUrl.searchParams.get('error')
  if (providerError) {
    console.error('OAuth callback error:', providerError)
    return loginWithError(requestUrl.origin, `Google sign-in failed: ${providerError}`)
  }

  if (!code) {
    return loginWithError(requestUrl.origin, 'Google sign-in did not complete. Please try again.')
  }

  {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      console.error('OAuth code exchange failed:', error.message)
      const hint = /code verifier|code_verifier|pkce/i.test(error.message)
        ? ' Start the sign-in from this same site and browser, then try again.'
        : ''
      return loginWithError(requestUrl.origin, `Couldn't finish Google sign-in: ${error.message}.${hint}`)
    }

    {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user && !(await getSignupSetting()).enabled) {
        const admin = await createAdminClient()
        const { data: profile, error: profileError } = await admin
          .from('users')
          .select('id')
          .eq('id', user.id)
          .maybeSingle()
        if (profileError) {
          console.warn('Could not check existing profile:', profileError.message)
        } else if (!profile) {
          const { error: deleteError } = await admin.auth.admin.deleteUser(user.id)
          if (deleteError) {
            console.warn('Could not remove blocked signup:', deleteError.message)
          }
          await supabase.auth.signOut()
          return loginWithError(
            requestUrl.origin,
            'New signups are paused. Existing users can still sign in.'
          )
        }
      }

      if (user && isGoogleUser(user) && intent === 'employer' && canTakeIntentRole(user, 'employer') && !hasCompletedOnboarding(user, 'employer')) {
        const fullName = String(user.user_metadata?.full_name || user.user_metadata?.name || '').trim()
        const [first_name, ...rest] = fullName.split(' ')
        await supabase.auth.updateUser({
          data: {
            first_name: user.user_metadata?.first_name || first_name || '',
            last_name: user.user_metadata?.last_name || rest.join(' '),
            role: 'employer',
            roles: Array.from(new Set(['employer', ...getUserRoles(user)])),
            onboarded: false,
            employer_onboarded: false,
          },
        })
        return NextResponse.redirect(new URL(onboardingPath('employer'), requestUrl.origin))
      }

      if (user && isGoogleUser(user) && intent === 'candidate' && canTakeIntentRole(user, 'candidate') && !hasCompletedOnboarding(user, 'candidate')) {
        const fullName = String(user.user_metadata?.full_name || user.user_metadata?.name || '').trim()
        const [first_name, ...rest] = fullName.split(' ')
        await supabase.auth.updateUser({
          data: {
            first_name: user.user_metadata?.first_name || first_name || '',
            last_name: user.user_metadata?.last_name || rest.join(' '),
            role: 'candidate',
            roles: Array.from(new Set(['candidate', ...getUserRoles(user)])),
            onboarded: false,
            candidate_onboarded: false,
          },
        })
        return NextResponse.redirect(new URL(onboardingPath('candidate'), requestUrl.origin))
      }

      if (user && !hasCompletedOnboarding(user, 'employer') && !hasCompletedOnboarding(user, 'candidate')) {
        return NextResponse.redirect(new URL('/?welcome=1', requestUrl.origin))
      }

      const roles = getUserRoles(user)
      const redirectUrl =
        roles.includes('employer') && hasCompletedOnboarding(user, 'employer')
          ? '/employer/dashboard'
          : hasCompletedOnboarding(user, 'candidate')
            ? '/dashboard'
            : onboardingPath(roles.includes('employer') ? 'employer' : 'candidate')

      return NextResponse.redirect(new URL(redirectUrl, requestUrl.origin))
    }
  }
}
