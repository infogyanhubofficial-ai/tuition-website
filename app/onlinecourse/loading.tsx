export default function LoadingCourses() {
  return <section aria-label="Loading courses" aria-busy="true" className="mx-auto max-w-6xl p-6"><div className="mb-6 h-10 w-60 rounded bg-slate-100" /><div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{[0,1,2].map(i => <div key={i} className="h-56 rounded-2xl border border-slate-200 bg-slate-50" />)}</div></section>;
}
