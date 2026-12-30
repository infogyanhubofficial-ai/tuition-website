import 'server-only';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { publicCourses } from './public-courses';

export const publicHome = unstable_cache(async () => {
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const [courses, recordings, physical, count] = await Promise.all([
    publicCourses(),
    db.from('recordings').select('id,course_name,category,difficulty_level,description,course_hours,standard_fee,discount,cover_pic_url,is_active,created_at,rating,enrolled_students,learning_outcomes').eq('is_active',true).order('created_at',{ascending:false}).limit(32),
    db.from('physicalcourses').select('id,title,course_code,course_image_url,instructor_image_url,category,learning_outcomes,instructor_name,location,start_date,timing,duration_weeks,price,discount_price,max_seats,enrolled_count,is_active').eq('category','Professional Training').eq('is_active',true).order('start_date').limit(24),
    db.from('syllabi_v2').select('id',{count:'exact',head:true}).eq('status','active'),
  ]);
  if(recordings.error || physical.error || count.error) throw new Error('Home catalog lookup failed');
  return {courses:courses.slice(0,4), recordings:recordings.data,physical:physical.data,activeCoursesCount:count.count};
},['published-home'],{revalidate:600,tags:['published-home','public-catalog']});
