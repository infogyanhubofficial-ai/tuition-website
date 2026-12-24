import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { byCode } from '@/lib/certificate-registry';
import { decodeCertificateSegment } from '@/lib/certificate';

export const revalidate = 86400;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'GyanHub certificate record';

let cachedAssetsPromise: Promise<[Buffer, Buffer]> | null = null;
function loadOgAssets() {
  if (!cachedAssetsPromise) {
    cachedAssetsPromise = Promise.all([
      readFile(path.join(process.cwd(), 'public/logo.png')),
      readFile(path.join(process.cwd(), 'assets/fonts/NotoSansDevanagari-Regular.ttf')),
    ]);
  }
  return cachedAssetsPromise;
}

function fit(value: string, length: number) {
  const parts = Array.from(new Intl.Segmenter('ne', { granularity: 'grapheme' }).segment(value), item => item.segment);
  return parts.length > length ? parts.slice(0, length - 1).join('') + '…' : value;
}

export default async function Image({ params }: { params: Promise<{ certificate_code: string }> }) {
  const cert = await byCode(decodeCertificateSegment((await params).certificate_code));
  if (!cert) return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=300' } });
  const headers = { 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' };
  const [logo, font] = await loadOgAssets();
  const date = cert.issue_date ? new Date(cert.issue_date) : null;
  const issued = date && Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' }) : 'Date not available';
  const status = cert.status?.trim() || 'Status unspecified';
  return new ImageResponse(
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', background: '#f7f9fc', borderTop: '12px solid #f26b1d', padding: '36px 54px', color: '#12326b', fontFamily: 'Noto, sans-serif' }}>
      <div style={{display:'flex', alignItems:'center', gap:24}}><img src={'data:image/png;base64,' + logo.toString('base64')} height={66} width={66} style={{objectFit:'contain'}}/><span style={{fontSize:32}}>GyanHub certificate record</span></div>
      <div style={{display:'flex',fontSize:43}}>{fit(cert.syllabus_name || 'Professional certification', 88)}</div>
      <div style={{display:'flex',fontSize:34}}>{fit(cert.name || 'Name unavailable', 72)}</div>
      <div style={{display:'flex',fontSize:28}}>{issued} · {fit(status.toLowerCase() === 'active' ? 'Verified in GyanHub records' : status, 45)}</div>
      <div style={{display:'flex',fontSize:25}}>{fit(cert.certificate_code, 70)}</div>
    </div>, { ...size, headers, fonts: [{ name: 'Noto', data: font, weight: 400 }] }
  );
}
