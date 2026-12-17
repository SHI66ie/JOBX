import NextAuth from "next-auth"
import Google from "next-auth/providers/google"
import { createClient } from "@supabase/supabase-js"
import "next-auth/jwt"

declare module "next-auth" {
  interface User {
    supabaseAccessToken?: string
    supabaseRefreshToken?: string
  }

  interface Session {
    supabaseAccessToken?: string
    supabaseRefreshToken?: string
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    supabaseAccessToken?: string
    supabaseRefreshToken?: string
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
      authorization: {
        params: {
          prompt: "select_account",
          scope: "openid email profile",
        },
      },
    }),
  ],
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google" || !account.id_token) {
        return false
      }

      // Create a Supabase admin client to establish a real Supabase session
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!, // you need this key
        { auth: { autoRefreshToken: false, persistSession: false } }
      )

      // When new signups are paused, only existing accounts may use Google.
      const { data: signupSetting } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "signups_enabled")
        .maybeSingle()

      if (signupSetting?.value === false) {
        const email = user.email?.trim().toLowerCase()
        if (!email) return false

        const { data: existingProfile, error: profileError } = await supabase
          .from("users")
          .select("id")
          .eq("email", email)
          .maybeSingle()

        if (profileError || !existingProfile) {
          return false
        }
      }

      // Sign the user into Supabase using the Google ID token
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: account.id_token,
      })

      if (error || !data.session) {
        console.error("Supabase signInWithIdToken error:", error)
        return false
      }

      // Store the Supabase session tokens so we can set cookies later
      // We'll pass them via the JWT temporarily
      user.supabaseAccessToken = data.session.access_token
      user.supabaseRefreshToken = data.session.refresh_token

      return true
    },
    async jwt({ token, user }) {
      if (user) {
        token.supabaseAccessToken = user.supabaseAccessToken
        token.supabaseRefreshToken = user.supabaseRefreshToken
      }
      return token
    },
    async session({ session, token }) {
      session.supabaseAccessToken = token.supabaseAccessToken
      session.supabaseRefreshToken = token.supabaseRefreshToken
      return session
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
})

