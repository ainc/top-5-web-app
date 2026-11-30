// Draft buffer for task and note inputs. Kept separate from the AG Grid cell
// renderers so My week does not pull AG Grid modules into its chunk.

import { useEffect, useRef, useState } from "react";

// The letters being typed stay here until blur. The week in React state is
// replaced when Supabase pushes a reload. If that reload is a snapshot from
// before the blur, copying it back into the box wipes the title, and blur
// then thinks nothing changed, so the title is never saved.
export function useDraftText(value: string): {
  draft: string;
  edit: (next: string) => void;
  commit: (onCommit: (next: string) => void) => void;
} {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const valueRef = useRef(value);
  const dirty = useRef(false);
  valueRef.current = value;

  useEffect(() => {
    if (dirty.current) return;
    draftRef.current = value;
    setDraft(value);
  }, [value]);

  return {
    draft,
    edit(next: string) {
      draftRef.current = next;
      dirty.current = next !== valueRef.current;
      setDraft(next);
    },
    commit(onCommit: (next: string) => void) {
      const next = draftRef.current;
      const changed = dirty.current && next !== valueRef.current;
      dirty.current = false;
      if (changed) onCommit(next);
    },
  };
}
