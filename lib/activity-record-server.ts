import "server-only";
import { registryDatabase } from "./certificate-registry";

// Only called after owner, guest or desk authorization. Never trust a URL's
// booking reference until desk_invoice has checked the exact order pairing.
export async function activityRecord(
  order: {
    id: string;
    bill_no: number;
    order_name: string;
    order_type: string;
    full_name: string;
    whatsapp_number: string;
    email: string | null;
    created_at: string;
    paid_amount: number;
    pending_amount: number;
    locked_price: number;
    remaining_amount: number;
    enrollment_id?: string | null;
    leads_id?: string | null;
  },
  desk?: string | null,
  booking?: string | null,
) {
  const {
    id,
    order_name,
    order_type,
    full_name,
    whatsapp_number,
    email,
    created_at,
    paid_amount,
    pending_amount,
    locked_price,
    remaining_amount,
  } = order;
  const online = desk === "online" ? booking : order.enrollment_id;
  const physical = desk === "physical" ? booking : order.leads_id;
  const db = registryDatabase();
  let service = null;
  if (
    online &&
    !physical &&
    ["Online Course", "enrollment"].includes(order_type)
  ) {
    const { data } = await db
      .from("enrollments_v2")
      .select("created_at,is_confirmed,course_batches_v2(batch_no)")
      .eq("id", online)
      .eq("deleted", false)
      .maybeSingle();
    if (data) {
      const batch = Array.isArray(data.course_batches_v2)
        ? data.course_batches_v2[0]
        : data.course_batches_v2;
      service = {
        created: data.created_at,
        confirmed: data.is_confirmed,
        batch: batch?.batch_no,
      };
    }
  } else if (physical && !online && order_type === "Physical Class") {
    const { data } = await db
      .from("physical_leads")
      .select("created_at,is_confirmed,batch_no,status")
      .eq("id", physical)
      .eq("deleted", false)
      .maybeSingle();
    if (data)
      service = {
        created: data.created_at,
        confirmed: data.is_confirmed,
        batch: data.batch_no,
        cancelled: data.status === "cancelled",
      };
  }
  // Explicit projection excludes proof URLs, internal notes and account IDs.
  return {
    id,
    bill_no: order.bill_no,
    order_name,
    order_type,
    full_name,
    whatsapp_number,
    email,
    created_at,
    paid_amount,
    pending_amount,
    locked_price,
    remaining_amount,
    service,
  };
}
