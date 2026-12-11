'use client';

import { useEffect, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function safeNext(value: string | null, origin: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\x00-\x20\x7f]/.test(value)) return '/dashboard';
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith('//') || target.pathname === '/login' || target.pathname.startsWith('/auth/')) return '/dashboard';
    return target.pathname + target.search + target.hash;
  } catch { return '/dashboard'; }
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
        // --- NEW CODE: Link guest records since we know the user is authenticated ---
        const { error: rpcError } = await supabase.rpc('link_guest_bookings');
        if (rpcError) {
          console.error("Error linking guest records:", rpcError);
        }
        // -------------------------------------------------------------------------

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
  }, [router, searchParams, supabase.auth]);

  // Display an error if the redirect fails for some reason
  if (errorMsg) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-slate-600">
        <div className="text-center space-y-4">
          <p>{errorMsg}</p>
          <a href="/login" className="block text-blue-600 font-semibold">Try again</a>
          <a href="/" className="block">Return to Home</a>
        </div>
      </div>
    );
  }

  // Display a blank background (or a loading spinner) while the redirect happens
  return <div className="min-h-screen bg-[#F8FAFC]" />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
      <LoginRedirector />
    </Suspense>
  );
}