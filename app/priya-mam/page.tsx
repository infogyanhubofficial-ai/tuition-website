import AdmissionsClient from "./AdmissionsClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admissions Desk",
  robots: {
    index: false,
    follow: false,
  },
};

export default function Page() {
  return <AdmissionsClient />;
}