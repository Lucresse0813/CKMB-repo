export function ConservationLoader({ message = "Preparing your workspace" }: { message?: string }) {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-[65vh] place-items-center overflow-hidden bg-[#f3f6f4] px-4 py-8">
      <div className="w-full max-w-sm rounded-3xl border border-emerald-100 bg-white px-6 py-7 text-center shadow-[0_18px_55px_rgba(27,79,57,.10)]">
        <div className="mx-auto w-full max-w-[250px]" aria-hidden="true">
          <svg viewBox="0 0 260 190" className="h-auto w-full">
            <circle cx="130" cy="94" r="77" fill="#eef7f0" />
            <path d="M37 151h186" stroke="#b8d7bd" strokeWidth="4" strokeLinecap="round" />
            <path d="M110 149c-2-10 3-17 10-23 5 8 6 15 3 23" fill="#8c633f" />
            <path className="loader-sprout" d="M122 126c0-15 2-23 7-32" fill="none" stroke="#438d5d" strokeWidth="4" strokeLinecap="round" />
            <path className="loader-leaf" d="M128 103c-14-2-17-12-17-17 12-1 20 4 20 15m-4-4c3-13 12-16 19-16 1 11-5 18-17 20" fill="#69ad69" />
            <path d="M94 145c2-13 8-20 19-24l8 9-5 18" fill="#2f7850" />
            <path d="M94 127c-6-4-10-10-10-16 0-5 4-8 9-8 7 0 12 6 13 13l-2 17" fill="#e9a978" />
            <circle cx="98" cy="92" r="14" fill="#d99163" />
            <path d="M84 91c0-11 6-18 16-18 9 0 15 7 15 17-5-3-10-7-13-12-4 6-10 10-18 13" fill="#493a32" />
            <path d="M103 145h20l-4 8H94z" fill="#d7a45e" />
            <path d="M122 153c1 3 5 4 10 4h13" fill="none" stroke="#234f38" strokeWidth="5" strokeLinecap="round" />
            <path d="M94 143c-6 2-10 6-11 12h17" fill="none" stroke="#234f38" strokeWidth="5" strokeLinecap="round" />
            <path d="M121 133c-10-5-17-4-23 2l9 8 15-1" fill="#e9a978" />
            <path d="M61 149c10-4 17-4 24 0m94 0c7-4 14-4 22 0" fill="none" stroke="#78ad72" strokeWidth="3" strokeLinecap="round" />
            <circle className="loader-seed" cx="123" cy="143" r="3" fill="#79563c" />
          </svg>
        </div>
        <p className="mt-3 font-semibold text-[#174d35]">{message}</p>
        <p className="mt-1 text-xs text-slate-500">Growing a greener future, one client at a time.</p>
      </div>
    </div>
  );
}
