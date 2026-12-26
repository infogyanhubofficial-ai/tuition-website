import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("next.config.ts enforces 31-day TTL, single WebP format, tight width ladder, and Supabase-only remotePatterns", () => {
  const cfg = read("next.config.ts");
  assert.match(cfg, /minimumCacheTTL:\s*2678400/);
  assert.match(cfg, /formats:\s*\[\s*["']image\/webp["']\s*\]/);
  assert.doesNotMatch(cfg, /image\/avif/);
  assert.match(cfg, /deviceSizes:\s*\[\s*640\s*,\s*1080\s*\]/);
  assert.match(cfg, /imageSizes:\s*\[\s*128\s*,\s*384\s*\]/);
  assert.match(cfg, /qualities:\s*\[\s*75\s*\]/);
  assert.match(cfg, /zuktarghyexwodqnnxlu\.supabase\.co/);
  assert.match(cfg, /\/storage\/v1\/object\/public\/\*\*/);
  assert.doesNotMatch(cfg, /lh3\.googleusercontent\.com/);
  assert.doesNotMatch(cfg, /placehold\.co/);
  assert.doesNotMatch(cfg, /unoptimized:\s*true/);
});

test("Navbar serves pre-compressed /logo.webp and Google user avatars unoptimized with zero Vercel transformations", () => {
  const navbar = read("components/Navbar.tsx");
  assert.match(navbar, /const LOGO_URL = "\/logo\.webp";/);
  assert.ok(fs.existsSync(path.join(root, "public", "logo.webp")));
  assert.ok(fs.existsSync(path.join(root, "public", "logo.png")), "logo.png preserved for emails, OG & receipts");
  assert.match(navbar, /src=\{LOGO_URL\}[\s\S]*?unoptimized/);
  assert.match(navbar, /src=\{user\.user_metadata\.avatar_url\}[\s\S]*?unoptimized/);
});

test("Course cards and instructor avatars use unified capped sizes and quality=75 to share cached variants", () => {
  for (const rel of [
    "app/HomeClient.tsx",
    "app/onlinecourse/OnlineCourseClient.tsx",
    "app/recording/RecordingClient.tsx",
    "components/offline-classes/ClassCard.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /sizes="\(max-width: 639px\) 384px, 320px"/, `${rel} should use unified card sizes`);
    assert.match(src, /quality=\{75\}/, `${rel} should lock quality={75}`);
    assert.doesNotMatch(src, /sizes="[^"]*100vw/, `${rel} should not emit unbounded 100vw card sizes`);
  }

  const classCard = read("components/offline-classes/ClassCard.tsx");
  assert.match(classCard, /src=\{cls\.instructor_image_url\}[\s\S]*?sizes="96px"/);

  const detail = read("app/offline-class/[courseCode]/page.tsx");
  assert.match(detail, /src=\{heroImage\}[\s\S]*?sizes="\(max-width: 1024px\) 640px, 768px"/);
  assert.match(detail, /src=\{course\.instructor_image_url\}[\s\S]*?sizes="96px"/);
});

test("Certificate verification images remain unoptimized and private proxy paths are untouched", () => {
  const portal = read("app/certificate/SearchPortal.tsx");
  assert.match(portal, /<Image[\s\S]*?src=\{cert\.certificate_image!\}[\s\S]*?unoptimized/);
  assert.ok(fs.existsSync(path.join(root, "app", "certificate", "[certificate_code]", "image", "route.ts")));
  assert.ok(fs.existsSync(path.join(root, "app", "certificate", "[certificate_code]", "download", "route.ts")));
});
