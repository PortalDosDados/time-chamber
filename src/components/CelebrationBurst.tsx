const CONFETTI_PIECES = [
  { left: "6%", delay: "0ms", color: "bg-amber-400", rotate: "12deg" },
  { left: "13%", delay: "90ms", color: "bg-emerald-400", rotate: "-18deg" },
  { left: "20%", delay: "160ms", color: "bg-sky-400", rotate: "25deg" },
  { left: "28%", delay: "40ms", color: "bg-rose-400", rotate: "-10deg" },
  { left: "35%", delay: "120ms", color: "bg-amber-500", rotate: "18deg" },
  { left: "42%", delay: "200ms", color: "bg-emerald-500", rotate: "-22deg" },
  { left: "50%", delay: "30ms", color: "bg-sky-400", rotate: "8deg" },
  { left: "58%", delay: "140ms", color: "bg-amber-400", rotate: "-15deg" },
  { left: "65%", delay: "70ms", color: "bg-rose-400", rotate: "20deg" },
  { left: "72%", delay: "180ms", color: "bg-emerald-400", rotate: "-12deg" },
  { left: "79%", delay: "20ms", color: "bg-amber-500", rotate: "14deg" },
  { left: "86%", delay: "110ms", color: "bg-sky-400", rotate: "-20deg" },
  { left: "92%", delay: "150ms", color: "bg-emerald-500", rotate: "10deg" },
  { left: "96%", delay: "60ms", color: "bg-rose-400", rotate: "-14deg" },
] as const;

export function CelebrationBurst() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-40 overflow-hidden"
    >
      {CONFETTI_PIECES.map((piece, idx) => (
        <span
          key={idx}
          className={`animate-chamber-confetti absolute top-0 h-2.5 w-1.5 rounded-xs ${piece.color}`}
          style={{
            left: piece.left,
            animationDelay: piece.delay,
            transform: `rotate(${piece.rotate})`,
          }}
        />
      ))}
    </div>
  );
}
