import { determinationShort, determinationSlug } from "@/lib/spp-format";

/** OSEP's annual verdict, colour-coded from "Meets Requirements" down. */
export function DeterminationChip({ value, short = false }: { value: string | null; short?: boolean }) {
  const slug = determinationSlug(value);
  if (short) {
    return (
      <span className={`spp-det short ${slug}`} title={value ?? "No determination"} aria-label={value ?? "No determination"}>
        {determinationShort(value)}
      </span>
    );
  }
  return <span className={`spp-det ${slug}`}>{value ?? "Not issued"}</span>;
}
