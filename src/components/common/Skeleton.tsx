export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-3 animate-pulse">
      <div className="h-4 w-36 bg-[#202B40] rounded" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-9 w-full bg-[#0D1220] rounded-lg" />
      ))}
    </div>
  );
}

export function KpiGridSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-3 animate-pulse">
          <div className="h-3.5 w-28 bg-[#202B40] rounded" />
          <div className="h-7 w-20 bg-[#202B40] rounded" />
        </div>
      ))}
    </div>
  );
}
