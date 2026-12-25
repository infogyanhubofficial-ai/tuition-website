'use client';
import { PostgrestClient } from '@supabase/postgrest-js';
import { createClient as browserClient } from './supabase/client';
import { cachedCommandFetch } from './command-cache';

let cachedTables: PostgrestClient | null = null;
let cachedBrowser: ReturnType<typeof browserClient> | null = null;

function getTablesClient(): PostgrestClient {
  if (!cachedTables) {
    const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
    cachedTables = new PostgrestClient(origin + '/gh-command/data', {
      fetch: cachedCommandFetch,
    });
  }
  return cachedTables;
}

function getLazyBrowserClient() {
  if (!cachedBrowser) {
    cachedBrowser = browserClient();
  }
  return cachedBrowser;
}

/**
 * Command Center data client:
 * - Routes all table operations through `/gh-command/data` with centralized TTL caching,
 *   in-flight GET deduplication, and automatic cache invalidation on writes.
 * - Lazily instantiates the Supabase browser client ONLY if `.auth`, `.storage`, or
 *   `.channel` is explicitly accessed — eliminating unnecessary Supabase Auth token checks
 *   on `/gh-command` pages that authenticate via the server-verified `gh_cmd_session` cookie.
 */
export function createClient() {
  const tables = getTablesClient();
  return {
    from: tables.from.bind(tables),
    get auth() {
      return getLazyBrowserClient().auth;
    },
    get storage() {
      return getLazyBrowserClient().storage;
    },
    channel(...args: Parameters<ReturnType<typeof browserClient>['channel']>) {
      return getLazyBrowserClient().channel(...args);
    },
    removeChannel(...args: Parameters<ReturnType<typeof browserClient>['removeChannel']>) {
      return getLazyBrowserClient().removeChannel(...args);
    },
  };
}
