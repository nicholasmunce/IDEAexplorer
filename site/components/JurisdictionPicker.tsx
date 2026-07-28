"use client";

/**
 * The jurisdiction control.
 *
 * The thing it replaces was a native <select> in the site header — visually
 * indistinguishable from branding, yet it governed every number on the page. So
 * this is deliberately built to look like a control and to say what it is doing:
 * the current selection sits in the trigger as removable chips, and checking a
 * second jurisdiction is what turns the page into a comparison. That makes the
 * picker the entry point to comparison rather than a separate feature to find.
 *
 * Keyboard: type to filter (name or postal code), ↑/↓ to move, Home/End to jump,
 * Enter/Space to toggle, Escape to close and return focus to the trigger.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MAX_JURISDICTIONS, NATIONAL_FIPS } from "@/lib/scope";
import type { StateRef } from "@/lib/types";

export function JurisdictionPicker({
  states,
  selected,
  onChange,
}: {
  /** Every jurisdiction, national included. */
  states: StateRef[];
  /** Current selection, primary first. */
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const byFips = useMemo(() => new Map(states.map((s) => [s.fips, s])), [states]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return states;
    // Match the postal code too, so "CA" finds California as fast as "cali" does.
    return states.filter((s) => s.name.toLowerCase().includes(q) || s.usps.toLowerCase().startsWith(q));
  }, [states, query]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onDocPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocPointer);
    return () => document.removeEventListener("mousedown", onDocPointer);
  }, [open]);

  const atLimit = selected.length >= MAX_JURISDICTIONS;

  function toggle(fips: string) {
    if (selected.includes(fips)) {
      // Never leave nothing selected — the page has to be about somewhere.
      if (selected.length === 1) return;
      onChange(selected.filter((f) => f !== fips));
    } else {
      if (atLimit) return;
      onChange([...selected, fips]);
    }
  }

  function close() {
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  function onListKeyDown(e: React.KeyboardEvent) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((i) => Math.min(i + 1, matches.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(matches.length - 1);
        break;
      case "Enter":
        e.preventDefault();
        if (matches[active]) toggle(matches[active]!.fips);
        break;
      case "Escape":
        e.preventDefault();
        close();
        break;
    }
  }

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <div className="jp" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="jp-trigger"
        aria-expanded={open}
        aria-haspopup="listbox"
        // Without this the name is just the chip text — it says which places are
        // selected but not that this is the control that selects them.
        aria-label={`Jurisdictions: ${selected.map((f) => byFips.get(f)?.name ?? f).join(", ")}. Change selection`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="jp-chips">
          {selected.map((fips, i) => (
            <span key={fips} className={"jp-chip" + (i === 0 ? " primary" : "")}>
              {byFips.get(fips)?.name ?? fips}
            </span>
          ))}
        </span>
        <span className="jp-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open ? (
        <div className="jp-popover">
          <input
            ref={inputRef}
            type="text"
            className="jp-search"
            placeholder="Search states…"
            value={query}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={matches.length ? optionId(active) : undefined}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onListKeyDown}
          />
          <p className="jp-hint">
            {selected.length === 1
              ? "Select another to compare it with this one."
              : `Comparing ${selected.length}. The first is the profile you're reading.`}
            {atLimit ? ` Maximum ${MAX_JURISDICTIONS}.` : ""}
          </p>
          <ul className="jp-list" id={listId} role="listbox" aria-multiselectable="true" aria-label="Jurisdictions">
            {matches.map((s, i) => {
              const checked = selected.includes(s.fips);
              const disabled = (!checked && atLimit) || (checked && selected.length === 1);
              return (
                <li
                  key={s.fips}
                  id={optionId(i)}
                  role="option"
                  aria-selected={checked}
                  aria-disabled={disabled || undefined}
                  className={
                    "jp-option" +
                    (i === active ? " active" : "") +
                    (checked ? " checked" : "") +
                    (disabled ? " disabled" : "") +
                    (s.fips === NATIONAL_FIPS ? " national" : "")
                  }
                  onMouseEnter={() => setActive(i)}
                  onClick={() => !disabled && toggle(s.fips)}
                >
                  <span className="jp-box" aria-hidden="true">
                    {checked ? "✓" : ""}
                  </span>
                  <span className="jp-name">{s.name}</span>
                  <span className="jp-usps">{s.usps}</span>
                </li>
              );
            })}
            {matches.length === 0 ? <li className="jp-empty">No jurisdiction matches “{query}”.</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
