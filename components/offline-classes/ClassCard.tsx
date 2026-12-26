import Image from "next/image";
import { MapPin, Calendar, Clock, Hourglass } from "lucide-react";
import type { PhysicalClass } from "@/types/physical-class";
import { CourseIllustration } from "@/components/ui/CourseIllustration";
import { shouldBypassVercelOptimizer } from "@/lib/image-delivery";

function formatStartDate(iso: string | undefined) {
  if (!iso) return "Schedule TBA";
  try {
    return new Intl.DateTimeFormat("en-NP", {
      timeZone: "Asia/Kathmandu",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function ClassCard({ cls }: { cls: PhysicalClass }) {
  // Only show seat capacity when max_seats is explicitly recorded in backend data.
  const hasSeatLimit = typeof cls.max_seats === "number" && cls.max_seats > 0;
  const maxSeats = hasSeatLimit ? cls.max_seats! : 0;
  const enrolled = cls.enrolled_count ?? 0;
  const seatsLeft = hasSeatLimit ? Math.max(0, maxSeats - enrolled) : null;
  const progressPercent = hasSeatLimit ? Math.min(100, (enrolled / maxSeats) * 100) : 0;

  const hasDiscount =
    typeof cls.discount_price === "number" &&
    cls.discount_price > 0 &&
    cls.discount_price < cls.price;
  const discountPercent = hasDiscount
    ? Math.round(((cls.price - cls.discount_price!) / cls.price) * 100)
    : 0;
  const displayPrice = hasDiscount ? cls.discount_price! : cls.price;

  return (
    <article className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/50">
      {/* 16:9 Media Cover */}
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#F7F9FC]">
        {cls.course_image_url ? (
          <Image
            src={cls.course_image_url}
            alt={cls.title}
            fill
            quality={75}
            unoptimized={shouldBypassVercelOptimizer(cls.course_image_url)}
            sizes="(max-width: 639px) 384px, 320px"
            className="object-cover"
          />
        ) : (
          <CourseIllustration title={cls.title} courseCode={cls.course_code} />
        )}

        <span className="absolute left-3 top-3 z-10 rounded-md border border-[#DCE3ED] bg-white/95 px-2.5 py-1 text-xs font-semibold text-[#12326B]">
          Physical · {cls.category}
        </span>
      </div>

      {/* Content Body */}
      <div className="flex flex-1 flex-col p-5">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#B44209]">
            {cls.course_code}
          </p>
          <h3 className="mt-1 line-clamp-3 text-lg font-bold leading-snug text-[#111827]">
            {cls.title}
          </h3>

          {cls.instructor_name && (
            <div className="mt-4 flex items-center gap-3">
              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[#DCE3ED] bg-[#EEF4FD]">
                {cls.instructor_image_url ? (
                  <Image
                    src={cls.instructor_image_url}
                    alt={cls.instructor_name}
                    fill
                    quality={75}
                    unoptimized={shouldBypassVercelOptimizer(cls.instructor_image_url)}
                    sizes="96px"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#12326B] text-xs font-bold text-white">
                    {cls.instructor_name.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 text-sm">
                <p className="text-xs text-[#5B6472]">Instructor</p>
                <p className="truncate font-semibold text-[#111827]">{cls.instructor_name}</p>
              </div>
            </div>
          )}
        </div>

        {/* Schedule Grid */}
        <dl className="mt-5 grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm text-[#5B6472]">
          <div className="flex items-start gap-2">
            <dt className="sr-only">Start date</dt>
            <Calendar size={14} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <dd className="line-clamp-2 leading-snug text-[#111827]">
              {formatStartDate(cls.start_date)}
            </dd>
          </div>
          <div className="flex items-start gap-2">
            <dt className="sr-only">Timing</dt>
            <Clock size={14} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <dd className="line-clamp-2 leading-snug">{cls.timing || "Schedule TBA"}</dd>
          </div>
          <div className="flex items-start gap-2">
            <dt className="sr-only">Location</dt>
            <MapPin size={14} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <dd className="line-clamp-2 leading-snug">{cls.location || "Kathmandu"}</dd>
          </div>
          {cls.duration_weeks ? (
            <div className="flex items-start gap-2">
              <dt className="sr-only">Duration</dt>
              <Hourglass size={14} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <dd className="line-clamp-2 leading-snug">{cls.duration_weeks} weeks</dd>
            </div>
          ) : null}
        </dl>

        {/* Footer Area */}
        <div className="mt-auto pt-5">
          {hasSeatLimit && seatsLeft !== null && (
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                <span className="text-[#5B6472] tabular-nums">
                  {enrolled}/{maxSeats} enrolled
                </span>
                <span className="text-[#166534] tabular-nums">
                  {seatsLeft} seat{seatsLeft === 1 ? "" : "s"} left
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF4FD]">
                <div
                  className="h-full rounded-full bg-[#12326B] transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          <div className="border-t border-[#DCE3ED] pt-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#5B6472]">Course fee</p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                  <span className="gh-num text-xl font-bold text-[#111827]">
                    NPR {displayPrice.toLocaleString("en-NP")}
                  </span>
                  {hasDiscount && (
                    <span className="gh-num text-xs text-[#5B6472] line-through">
                      NPR {cls.price.toLocaleString("en-NP")}
                    </span>
                  )}
                </div>
                {hasDiscount && (
                  <p className="mt-0.5 text-xs font-semibold text-[#166534]">
                    Save {discountPercent}%
                  </p>
                )}
              </div>

              <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[#12326B] px-4 py-2 text-sm font-semibold text-white">
                View batch
              </span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
