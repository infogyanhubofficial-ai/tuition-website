import NepaliDate from "nepali-date-converter";

const months = [
  "Baisakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashoj",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

export function nepalDay(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kathmandu",
  }).format(now);
}

export function bsDate(day: string) {
  // Node ESM wraps the converter's CommonJS default once more than Next.
  const Converter = (NepaliDate as unknown as { default?: typeof NepaliDate }).default ?? NepaliDate;
  const date = new Converter(new Date(day + "T12:00:00"));
  return {
    month: months[date.getMonth()],
    year: date.getYear(),
    day: date.getDate(),
  };
}

type ActiveCourse = {
  syllabus_id: number;
  is_active: boolean;
  active_batch_no?: number | null;
};
type Batch = {
  syllabus_id: number;
  is_active: boolean;
  batch_no: number;
  start_datetime: string | null;
};

export function classSchedules(courses: ActiveCourse[], batches: Batch[]) {
  const result = new Map<number, string>();
  for (const course of courses) {
    if (!course.is_active) continue;
    const batch = batches
      .filter(
        (b) =>
          b.is_active &&
          b.syllabus_id === course.syllabus_id &&
          (course.active_batch_no == null ||
            b.batch_no === course.active_batch_no),
      )
      .sort((a, b) => b.batch_no - a.batch_no)[0];
    if (!batch?.start_datetime) continue;
    try {
      const bs = bsDate(nepalDay(new Date(batch.start_datetime)));
      result.set(course.syllabus_id, bs.month + " " + bs.day);
    } catch {
      /* Invalid schedule stays unlisted. */
    }
  }
  return result;
}
