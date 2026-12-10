import type { Metadata } from 'next';
import { siteUrl } from './site';

export function publicPage(title: string, description: string, path: string, image = '/logo.png'): Metadata {
  const url = new URL(path, siteUrl).href;
  const images = [new URL(image, siteUrl).href];
  return { title, description, alternates: { canonical: url }, openGraph: { siteName: 'GyanHub', title, description, url, images }, twitter: { card: 'summary_large_image', title, description, images } };
}

export function privatePage(title: string): Metadata {
  return { title, description: 'GyanHub account services.', robots: { index: false, follow: false }, alternates: null, openGraph: null, twitter: null };
}
