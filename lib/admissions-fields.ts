export const deskFields = {
  online_courses_v2: "syllabus_id,name,fee,discount,active_batch_no,is_active,created_at",
  course_batches_v2: "id,syllabus_id,course_name,batch_no,start_datetime,is_active,created_at",
  enrollments_v2:
    "id,full_name,email,whatsapp_number,is_confirmed,created_at,remarks,course_batches_v2(syllabus_id,batch_no)",
  physicalcourses:
    "id,title,course_code,price,discount_price,batch_no,is_active,created_at,updated_at",
  physical_leads:
    "id,course_id,course_code,course_title,batch_no,full_name,phone,email,is_confirmed,status,created_at,updated_at,remarks",
  orders_v2:
    "id,enrollment_id,leads_id,locked_price,paid_amount,pending_amount,status,notes,created_at,updated_at",
  syllabi_v2: "id,name,description,online_tutors(name)",
  crm_leads:
    "id,name,phone_number,course_id,lead_status,payment_status,learning_mode,priority,call_notes,last_contacted_at,follow_up_date,updated_at,created_at,interested_course_ids,syllabi_v2(id,name,description,online_tutors(name))",
};
