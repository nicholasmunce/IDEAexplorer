import type { ReactNode } from "react";

export function Card({
  title,
  caption,
  source,
  id,
  children,
}: {
  title: string;
  caption?: string;
  source?: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section className="card" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <h3 id={id ? `${id}-h` : undefined}>{title}</h3>
      {caption ? <p className="caption">{caption}</p> : null}
      {children}
      {source ? <p className="source-note">{source}</p> : null}
    </section>
  );
}
