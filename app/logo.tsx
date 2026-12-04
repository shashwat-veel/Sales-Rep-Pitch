/** Veel mark plus the "Ops" tag. */
export function Logo() {
  return (
    <span className="flex items-center gap-2 text-[22px] font-semibold tracking-tight">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="16" fill="#4119F4" />
        <path d="M9 16.5l4.5 5L23 10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      veel
      <span className="rounded-full bg-vt px-3 py-0.5 text-xs font-medium tracking-normal text-vtx">Ops</span>
    </span>
  );
}
