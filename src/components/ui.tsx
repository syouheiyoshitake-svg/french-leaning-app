export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-card p-5 ${className}`}>{children}</section>;
}

export function Button({
  tone = "main",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "main" | "plain" | "good" }) {
  const tones = {
    main: "bg-enamel text-white hover:bg-enamel-deep",
    plain: "border border-line bg-card text-ink hover:border-enamel",
    good: "bg-good text-white",
  };
  return (
    <button {...props} className={`rounded-lg px-5 py-3 font-bold disabled:opacity-50 ${tones[tone]} ${className}`} />
  );
}

export function SpeakerIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}

export function Example({ text, target, className = "" }: { text: string; target: string; className?: string }) {
  const at = text.search(new RegExp(`(?<![\\p{L}])${target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u"));
  const start = at < 0 ? text.indexOf(target) : at;
  return (
    <span lang="fr" className={className}>
      {text.slice(0, start)}
      <mark className="rounded bg-tint px-1 text-enamel">{target}</mark>
      {text.slice(start + target.length)}
    </span>
  );
}

export function whenDue(due: Date, now: Date): string {
  const min = Math.round((due.getTime() - now.getTime()) / 60_000);
  if (min <= 0) return "now";
  if (min < 60) return `in ${min} min`;
  if (min < 60 * 24) return `in ${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return d === 1 ? "tomorrow" : d < 60 ? `in ${d} days` : `in ${Math.round(d / 30)} months`;
}
