-- Migration 057: Server-side revocation store for /gh-command admin sessions (M-01)
-- Ensures logged-out gh_cmd_session cookies cannot be replayed before their 8-hour TTL expires.
-- RLS is enabled with no public policies (service_role access only).

CREATE TABLE IF NOT EXISTS public.command_revoked_sessions (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_command_revoked_sessions_expires_at
  ON public.command_revoked_sessions (expires_at);

ALTER TABLE public.command_revoked_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.command_revoked_sessions FROM anon, authenticated;
GRANT ALL ON TABLE public.command_revoked_sessions TO service_role;
