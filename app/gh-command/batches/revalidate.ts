'use server';
import { updateTag, revalidatePath } from 'next/cache';
import { requireCommandPage } from '@/lib/command-page';

export async function refreshPublishedCourses() {
  await requireCommandPage();
  updateTag('published-online-courses');
  updateTag('published-home');
  revalidatePath('/');
  revalidatePath('/onlinecourse');
  revalidatePath('/onlinecourse/[courseCode]', 'page');
}
