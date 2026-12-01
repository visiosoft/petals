/** Shimmer placeholders (static when the user prefers reduced motion — see styles.css). */
export function Skeleton({ w, h = 12, r, className }: { w?: number | string; h?: number; r?: number; className?: string }) {
  return <span className={`skeleton${className ? ` ${className}` : ""}`} style={{ width: w ?? "100%", height: h, borderRadius: r }} aria-hidden />;
}

/** Table-shaped placeholder rows. */
export function TableSkeleton({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="sk-row" aria-hidden>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c}>
              <Skeleton w={c === 0 ? "70%" : `${45 + ((r * 7 + c * 13) % 40)}%`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Card-grid placeholder. */
export function CardGridSkeleton({ n = 6 }: { n?: number }) {
  return (
    <div className="card-grid" role="status" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="ecard" aria-hidden>
          <div className="row gap12">
            <Skeleton w={40} h={40} r={20} />
            <div className="grow stack gap8">
              <Skeleton w="60%" />
              <Skeleton w="35%" h={10} />
            </div>
          </div>
          <Skeleton h={10} />
          <Skeleton w="80%" h={10} />
          <Skeleton w="40%" h={22} r={11} />
        </div>
      ))}
    </div>
  );
}
