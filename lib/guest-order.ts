
import 'server-only';
import { registryDatabase } from './certificate-registry';

const columns =
  'id,full_name,email,whatsapp_number,order_type,order_name,locked_price,paid_amount,pending_amount,remaining_amount,status,updated_at,created_at,bill_no,enrollment_id,leads_id' as const;

export async function guestOrder(
  id: string,
  guestHash: string
) {
  if (
    !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)
  ) {
    return null;
  }

  if (!/^[a-f0-9]{64}$/.test(guestHash)) {
    return null;
  }

  const db = registryDatabase();

  const {
    data: allowed,
    error: accessError
  } = await db.rpc(
    'verify_guest_order_access',
    {
      target_order: id,
      checkout_hash: guestHash,
    }
  );

  if (accessError) {
    throw new Error('Guest order verification failed');
  }

  if (allowed !== true) {
    return null;
  }

  const { data, error } = await db
    .from('orders_v2')
    .select(columns)
    .eq('id', id)
    .eq('deleted', false)
    .is('user_id', null)
    .maybeSingle();

  if (error) {
    throw new Error('Guest order lookup failed');
  }

  if (!data) {
    return null;
  }

  const {
    data: stillAllowed,
    error: recheckError
  } = await db.rpc(
    'verify_guest_order_access',
    {
      target_order: id,
      checkout_hash: guestHash,
    }
  );

  if (recheckError) {
    throw new Error('Guest order verification failed');
  }

  return stillAllowed === true ? data : null;
}
