import React from 'react';
import { publicPage } from '@/lib/page-metadata';
import RecordingClient from './RecordingClient';

// --- SEO METADATA FOR THE MAIN LISTING PAGE ---
export const metadata = publicPage('Recorded courses', 'Browse self-paced technical courses and recording bundles.', '/recording');

export default function RecordingPage() {
  return (
    <main>
      {/* We import and render your client component here */}
      <RecordingClient />
    </main>
  );
}