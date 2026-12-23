import 'server-only';
import type { User } from '@supabase/supabase-js';
import { registryDatabase } from './certificate-registry';
import { certificateEmail } from './certificate';

const columns = 'id,user_id,full_name,email,whatsapp_number,order_type,order_name,locked_price,paid_amount,pending_amount,remaining_amount,status,updated_at,payment_screenshots,created_at,enrollment_id,leads_id,bill_no';

export async function studentOrder(user: User, id: string, field: 'id' | 'enrollment_id' | 'leads_id' = 'id') {
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) return null;
  const { data, error } = await registryDatabase().from('orders_v2').select(columns)
    .eq(field, id).eq('deleted', false).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error('Order lookup failed');
  if (error) {
  throw new Error('Student order lookup failed');
}

if (!data) return null;
  if (data.user_id) return data.user_id === user.id ? data : null;
  const email = user.email_confirmed_at && certificateEmail(user.email)?.toLowerCase();
  return email && email === certificateEmail(data.email)?.toLowerCase() ? data : null;
}
