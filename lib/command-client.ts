'use client';
import { PostgrestClient } from '@supabase/postgrest-js';
import { createClient as browserClient } from './supabase/client';

// Keep Auth and Realtime on the shared session. Command table requests go through
// the same-origin handler so HTTP command credentials never become a database role.
export function createClient() {
  const browser = browserClient();
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const tables = new PostgrestClient(origin + '/gh-command/data');
  return {
    from: tables.from.bind(tables),
    auth: browser.auth, storage: browser.storage,
    channel: browser.channel.bind(browser), removeChannel: browser.removeChannel.bind(browser),
  };
}
