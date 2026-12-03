"use client";
import { useEffect, useState } from "react";
import { intentUrl } from "@/lib/jumbotron";

/**
 * One click: copy the results post, open X's compose window with it filled in, and offer the PNG card.
 * Nothing is posted for you. You press Post on X, then pin it to the Space's Jumbotron.
 */
export function PostToJumbotron({ id, text, canCard }: { id: string; text: string; canCard: boolean }) {
  const [open, setOpen] = useState(false);
  // The post follows live numbers until you edit it; once you do, your edit stays.
  const [edit, setEdit] = useState<string | null>(null);
  const draft = edit ?? text;
  const [note, setNote] = useState("");
  const [tz, setTz] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || ""), []);
  const png = `/api/recap/${id}?card=share&size=landscape${tz ? `&tz=${encodeURIComponent(tz)}` : ""}`;

  async function copy(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      return true;
    } catch {
      return false;
    }
  }

  function post(t: string) {
    // open synchronously so the browser treats it as part of the click
    window.open(intentUrl(t), "_blank", "noopener,noreferrer");
    copy(t).then((ok) => setNote(ok ? "Copied the text and opened X." : "Opened X. Copy didn't work, so copy the text below."));
    setOpen(true);
  }

  async function copyImage() {
    try {
      const blob = await (await fetch(png)).blob();
      if (!blob.type.startsWith("image/")) throw new Error("not an image");
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      setNote("Card image copied. Paste it into the post.");
    } catch {
      setNote("Couldn't copy the image here. Use Download card instead.");
    }
  }

  return (
    <div className="relative">
      <button type="button" className="btn" onClick={() => post(draft)} aria-expanded={open} aria-haspopup="dialog">
        Post to Jumbotron
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Results post"
          className="absolute right-0 z-20 mt-1 w-[22rem] max-w-[90vw] space-y-2 rounded-lg border p-3 text-sm"
          style={{ background: "var(--panel)", borderColor: "var(--line)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold">Results post</div>
            <button type="button" className="text-xs muted hover:underline" onClick={() => setOpen(false)}>Close</button>
          </div>
          <textarea
            className="input w-full text-sm"
            rows={9}
            value={draft}
            onChange={(e) => setEdit(e.target.value)}
            aria-label="Post text"
          />
          <div className="text-xs muted">{draft.length} characters</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => post(draft)}>Open X again</button>
            <button type="button" className="btn" onClick={async () => setNote((await copy(draft)) ? "Copied the text." : "Copy didn't work here.")}>Copy text</button>
            {canCard ? (
              <>
                <a className="btn" href={`${png}&download=1`}>Download card</a>
                <button type="button" className="btn" onClick={copyImage}>Copy card</button>
              </>
            ) : (
              <a className="btn" href="/dashboard/billing" title="The PNG card is on the Host plan">Card 🔒</a>
            )}
          </div>
          <p className="text-xs muted">Post it, then pin it to the Space&apos;s Jumbotron.</p>
          {note && <p className="text-xs" role="status">{note}</p>}
        </div>
      )}
    </div>
  );
}
