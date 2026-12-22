/** A text being edited in the editor, with the steps Undo and Redo walk; setting a textarea's value from code drops the browser's own. */
export interface Draft {
  text: string;
  /** The text as it was opened, which Reset returns to. */
  base: string;
  past: string[];
  future: string[];
  /** When the last typed step began, so a run of typing is one step. */
  typed: number;
}

export const newDraft = (base = ''): Draft => ({ text: base, base, past: [], future: [], typed: 0 });

/** The draft with a new text. Typing within a second of the last typed step joins it; a button's change is always its own step. */
export function setText(draft: Draft, text: string, now = 0, typing = false): Draft {
  if (text === draft.text) return draft;
  const joins = typing && draft.typed > 0 && now - draft.typed < 1000 && draft.past.length > 0;
  return { ...draft, text, past: joins ? draft.past : [...draft.past, draft.text], future: [], typed: typing ? now : 0 };
}

export function undo(draft: Draft): Draft {
  if (!draft.past.length) return draft;
  return { ...draft, text: draft.past.at(-1) as string, past: draft.past.slice(0, -1), future: [draft.text, ...draft.future], typed: 0 };
}

export function redo(draft: Draft): Draft {
  if (!draft.future.length) return draft;
  return { ...draft, text: draft.future[0], past: [...draft.past, draft.text], future: draft.future.slice(1), typed: 0 };
}
