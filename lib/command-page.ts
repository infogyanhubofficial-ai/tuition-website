import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { NextRequest } from 'next/server';
import { commandAccess } from './command-auth';

export async function requireCommandPage() {
  const request = new NextRequest('http://localhost/gh-command', { headers: await headers() });
  if (!(await commandAccess(request)).ok) notFound();
}
