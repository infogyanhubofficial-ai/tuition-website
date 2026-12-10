import { requireCommandPage } from '@/lib/command-page';
import CommandClient from './CommandClient';

export default async function Page() {
  await requireCommandPage();
  return <CommandClient />;
}
