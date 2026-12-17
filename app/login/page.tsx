'use client';

import { useEffect, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Logo } from "@/components/ui/learning-ui";

function safeNext(value: string | null, origin: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\x00-\x20\x7f]/.test(value)) return '/dashboard';
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith('//') || target.pathname === '/login' || target.pathname.startsWith('/auth/')) return '/dashboard';
    return target.pathname + target.search + target.hash;
  } catch { return '/dashboard'; }
}

function SignInStatusCard({
  heading,
  description,
  isError = false,
}: {
  heading: string;
  description: string;
  isError?: boolean;
}) {
  return (
    <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-[#DCE3ED] rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2.5 pb-5 mb-5 border-b border-[#DCE3ED]">
          <Logo compact />
        </div>

        <div className="space-y-4">
          {isError ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign-in interrupted</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 text-[#12326B] text-xs font-semibold">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              <span>Checking your session</span>
            </div>
          )}

          <h1 className="text-2xl font-bold tracking-tight text-[#111827] leading-snug">
            {heading}
          </h1>

          {isError ? (
            <p role="alert" className="text-sm sm:text-base text-[#374151] leading-relaxed max-w-[48ch]">
              {description}
            </p>
          ) : (
            <p role="status" aria-live="polite" className="text-sm sm:text-base text-[#5B6472] leading-relaxed max-w-[48ch]">
              {description}
            </p>
          )}

          {isError ? (
            <div className="pt-2 flex flex-col gap-3">
              <a
                href="/login"
                className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-lg bg-[#12326B] hover:bg-[#0C2350] text-white text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
              >
                Try signing in again
              </a>
              <a
                href="/"
                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-medium text-[#12326B] underline underline-offset-4 hover:text-[#0C2350] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
              >
                Return to Home
              </a>
            </div>
          ) : (
            <p className="text-xs text-[#5B6472] pt-2 border-t border-[#EEF2F7] max-w-[48ch]">
              If your session is active, you will return to your page automatically. Otherwise, Google sign-in will open next.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function LoginRedirector() {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  useEffect(() => {
    let isMounted = true;

    const initiateAuth = async () => {
      if (searchParams.has('error')) {
        setErrorMsg('Sign-in was not completed. Please try again.');
        return;
      }
      const nextUrl = safeNext(searchParams.get('next') || searchParams.get('redirect'), window.location.origin);

      // 1. Check if the user is already logged in
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        // Link guest records since we know the user is authenticated
        const { error: rpcError } = await supabase.rpc('link_guest_bookings');
        if (rpcError) {
          console.error("Error linking guest records:", rpcError);
        }

        // Send them to the intended page
        router.push(nextUrl);
        return;
      }

      // 2. If not logged in, automatically trigger Google OAuth
      const redirectUrl = new URL("/auth/callback", window.location.origin);
      redirectUrl.searchParams.set("next", nextUrl);

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl.toString(),
        },
      });

      if (error && isMounted) {
        console.error("Login error:", error.message);
        setErrorMsg("Sign-in could not be started. Please try again.");
      }
    };

    initiateAuth().catch(() => {
      if (isMounted) setErrorMsg("Sign-in could not be completed. Please try again.");
    });

    return () => {
      isMounted = false;
    };
  }, [router, searchParams, supabase]);

  if (errorMsg) {
    return (
      <SignInStatusCard
        heading="Sign-in was not completed"
        description={errorMsg}
        isError
      />
    );
  }

  return (
    <SignInStatusCard
      heading="Signing in to GyanHub"
      description="Checking your current session and preparing Google sign-in if needed."
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <SignInStatusCard
          heading="Signing in to GyanHub"
          description="Checking your current session and preparing Google sign-in if needed."
        />
      }
    >
      <LoginRedirector />
    </Suspense>
  );
}
