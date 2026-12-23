import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { emitAccountWelcomeEmail } from '@/lib/email/automations';

function safeNext(value: string | null, origin: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\x00-\x20\x7f]/.test(value)) return '/dashboard';
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith('//') || target.pathname === '/login' || target.pathname.startsWith('/auth/')) return '/dashboard';
    return target.pathname + target.search + target.hash;
  } catch { return '/dashboard'; }
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = safeNext(requestUrl.searchParams.get('next'), requestUrl.origin);

  // ✅ FIX: Always use actual request origin (localhost or production)
  const origin = requestUrl.origin;

  if (code) {
    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value;
          },
          set(name: string, value: string, options: any) {
            cookieStore.set({ name, value, ...options });
          },
          remove(name: string, options: any) {
            cookieStore.set({ name, value: '', ...options });
          },
        },
      }
    );

    const { error, data } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      // ✅ Optional: simplified profile upsert (no role from URL now)


      // --- NEW FIX: Link guest bookings to the newly authenticated user ---
      const { error: rpcError } = await supabase.rpc('link_guest_bookings');

      if (rpcError) {
        // We log the error but don't block the user from logging in
        console.error("Failed to link guest records during callback:", rpcError);
      }

      if (data.user.email) {
        await emitAccountWelcomeEmail({
          userId: data.user.id,
          email: data.user.email,
          name: (data.user.user_metadata?.full_name as string | undefined) || (data.user.user_metadata?.name as string | undefined) || null,
          createdAt: data.user.created_at || null,
          explicitMarketingOptIn: false,
        });
      }
      // ------------------------------------------------------------------

      const redirectUrl = new URL(next, origin);
      return NextResponse.redirect(redirectUrl.toString());
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth-failed`);
}