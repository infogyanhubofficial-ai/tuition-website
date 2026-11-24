
import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export function createClient() {
  return createBrowserClient(supabaseUrl, supabaseKey);
}

export type Course = {
  id: string;
  course_name: string;
  course_code: string;
  semester: string;
  credit_hours: number;
  regular_fee: number;
  is_active: boolean;
  demo_available: boolean;
  display_order: number;
};
