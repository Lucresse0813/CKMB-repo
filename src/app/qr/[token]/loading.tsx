export default function PublicQRLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#edf3ef] p-6">
      <div role="status" className="w-full max-w-md animate-pulse rounded-3xl bg-white p-8 text-center shadow-xl">
        <div className="mx-auto h-14 w-14 rounded-full bg-emerald-100" />
        <div className="mx-auto mt-5 h-6 w-48 rounded bg-slate-200" />
        <div className="mx-auto mt-3 h-4 w-64 max-w-full rounded bg-slate-100" />
        <span className="sr-only">Loading client record...</span>
      </div>
    </main>
  );
}
