import { publicHome } from '@/lib/public-home';
import { certificateCount } from '@/lib/certificate-registry';
export const dynamic = 'force-dynamic';
import { publicPage } from '@/lib/page-metadata';
import HomeClient from "./HomeClient";

import { siteUrl } from '@/lib/site';
// Keep this for OpenGraph/Social Media previews
const logoUrl =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHub_logo_website-removebg-preview__1_-removebg-preview.webp";

export const metadata = publicPage('Engineering and technical training in Nepal', 'Explore live online courses, classroom training and recordings from GyanHub.', '/');

export default async function Page() {
  const [catalog,count] = await Promise.all([publicHome(),certificateCount().catch(() => null)]);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "EducationalOrganization",
        "@id": `${siteUrl}/#organization`,
        name: "GyanHub",
        url: siteUrl,
        // Using the local high-res icon for Google's Knowledge Graph
        logo: `${siteUrl}/images/icon.png`,
        slogan: "Learn Today | Lead Tomorrow",
        description:
          "GyanHub is a Nepal-based learning platform offering online courses, recorded courses, verified tutors, and professional skill training.",
        address: {
          "@type": "PostalAddress",
          addressCountry: "NP",
        },
        contactPoint: {
          "@type": "ContactPoint",
          telephone: "+977-9813111857",
          contactType: "customer support",
          availableLanguage: ["English", "Nepali"],
        },
        sameAs: [
          "https://www.facebook.com/dashboard.php?id=61569757534336",
          "https://www.youtube.com/@GyanHubOnline",
          "https://www.instagram.com/gyanhubonline/",
          "https://www.linkedin.com/company/gyanhub/",
          "https://www.tiktok.com/@gyanhubofficial",
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "GyanHub",
        publisher: {
          "@id": `${siteUrl}/#organization`,
        },
        potentialAction: {
          "@type": "SearchAction",
          target: `${siteUrl}/recording?search={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "ItemList",
        name: "GyanHub Services",
        itemListElement: [
          "Find Verified Tutors",
          "Post Tuition Requests",
          "Live Online Courses",
          "Recorded Courses",
          "Certificate Verification",
          "Become a Tutor",
          "Engineering Skill Training",
        ].map((name, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name,
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HomeClient catalog={catalog} certificateCount={count} />
    </>
  );
}