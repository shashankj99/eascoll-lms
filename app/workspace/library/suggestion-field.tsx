"use client";

import { useEffect, useId, useState, type KeyboardEvent, type Ref } from "react";
import type { LookupKind, LookupOption, Mode } from "@/lib/circulation/types";

type Props = {
  name: string;
  label: string;
  value: string;
  mode: Mode;
  kind: LookupKind;
  memberNumber?: string;
  maxLength: number;
  required?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
  onSelect: (value: string) => void;
};

export function SuggestionField({
  name, label, value, mode, kind, memberNumber = "", maxLength, required, inputRef, onChange, onSelect,
}: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<{ key: string; options: LookupOption[]; failed: boolean }>();
  const query = value.trim();
  const show = open && Boolean(query || (kind === "accession" && memberNumber));
  const key = JSON.stringify([query, memberNumber, kind, mode]);
  const current = result?.key === key ? result : undefined;
  const options = show ? current?.options ?? [] : [];
  const activeOption = options[active];
  const listId = id + "-options";

  useEffect(() => {
    if (!show) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/circulation/suggestions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, memberNumber, kind, mode }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Suggestion lookup failed.");
        const matches = await response.json() as LookupOption[];
        if (!controller.signal.aborted) {
          setActive(-1);
          setResult({ key, options: matches, failed: false });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ key, options: [], failed: true });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [show, query, memberNumber, kind, mode, key]);

  function choose(option: LookupOption) {
    setOpen(false);
    setActive(-1);
    onSelect(option.value);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length) {
        const step = event.key === "ArrowDown" ? 1 : -1;
        const start = active < 0 && step < 0 ? 0 : active;
        const next = (start + step + options.length) % options.length;
        setActive(next);
        document.getElementById(listId + "-" + next)?.scrollIntoView({ block: "nearest" });
      }
    } else if (event.key === "Enter" && activeOption) {
      event.preventDefault();
      choose(activeOption);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="field suggestion-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={inputRef} name={name} value={value} maxLength={maxLength} required={required}
        role="combobox" aria-autocomplete="list" aria-expanded={options.length > 0}
        aria-controls={options.length ? listId : undefined}
        aria-activedescendant={activeOption ? listId + "-" + active : undefined}
        autoComplete="off" autoCapitalize="off" spellCheck={false}
        onChange={(event) => { setOpen(true); setActive(-1); onChange(event.target.value); }}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); setActive(-1); }}
        onKeyDown={handleKey} />
      {show && (
        <div className="suggestion-popup">
          {options.length ? (
            <ul id={listId} role="listbox" aria-label={label + " matches"}>
              {options.map((option, index) => (
                <li id={listId + "-" + index} key={option.value} role="option" aria-selected={index === active}
                  onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
                  <strong>{option.value}</strong>
                  <span>{option.label}{option.detail ? " · " + option.detail : ""}</span>
                </li>
              ))}
            </ul>
          ) : <p role="status">{current?.failed ? "Search unavailable. You can enter the full number." : current ? "No matching records." : "Searching…"}</p>}
        </div>
      )}
    </div>
  );
}
