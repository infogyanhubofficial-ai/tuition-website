export default function LoadingCourses() {
  return (
    <section
      aria-label="Loading live online courses"
      aria-busy="true"
      className="min-h-screen bg-[#F7F9FC]"
    >
      <div className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-8">
          <div className="mb-3 h-4 w-36 animate-pulse rounded bg-[#E6ECF5]" />
          <div className="h-9 w-72 animate-pulse rounded bg-[#DCE3ED]" />
          <div className="mt-6 h-20 w-full animate-pulse rounded-xl bg-[#F7F9FC]" />
        </div>
      </div>
      <div className="gh-container-public py-10">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white"
            >
              <div className="aspect-[16/9] w-full animate-pulse bg-[#E6ECF5]" />
              <div className="space-y-3 p-5">
                <div className="h-5 w-24 animate-pulse rounded bg-[#E6ECF5]" />
                <div className="h-6 w-4/5 animate-pulse rounded bg-[#DCE3ED]" />
                <div className="h-14 w-full animate-pulse rounded-lg bg-[#F7F9FC]" />
                <div className="h-11 w-full animate-pulse rounded-lg bg-[#E6ECF5]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
