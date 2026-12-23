import { requireCommandPage } from '@/lib/command-page';
import EmailManagementClient from './EmailManagementClient';

export const dynamic = 'force-dynamic';

export default async function EmailManagementPage() {
  await requireCommandPage();
  return <EmailManagementClient />;
}
