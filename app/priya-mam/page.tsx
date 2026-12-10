import { requireCommandPage } from '@/lib/command-page';
import AdmissionsClient from './AdmissionsClient';

export default async function Page() {
  await requireCommandPage();
  return <AdmissionsClient />;
}
