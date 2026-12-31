import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import BottomSheet from "../BottomSheet";
import { imageUrl, loadExercises } from "../../lib/exerciseDb";

export const Steps = ({ item }) => (
  <div className="space-y-2">
    {item.images?.length > 0 && (
      <div className="grid grid-cols-2 gap-2">
        {item.images.slice(0, 2).map((path) => (
          <img key={path} src={imageUrl(path)} alt="" loading="lazy" className="w-full rounded-lg bg-muted" />
        ))}
      </div>
    )}
    <ol className="list-decimal pl-4 space-y-1 text-xs text-muted-foreground">
      {item.instructions.map((step, i) => (
        <li key={i}>{step}</li>
      ))}
    </ol>
  </div>
);

// The instructions, over whatever you were doing. Close with ×, a tap outside,
// a swipe down or Escape; only this popup closes.
const HowToSheet = ({ item, failed, onClose }) => {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation(); // Leave the sheet underneath open.
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const title = item?.name || "How to";
  // In the body, so the pinned card or another sheet can't cover or clip it.
  return createPortal(
    <BottomSheet onClose={onClose} label={title} zIndex="z-[80]">
      <div className="px-5 sm:pt-4">
        <div className="mb-3 flex items-center gap-2">
          <h3 className="min-w-0 flex-1 text-base font-semibold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close how to" className="-mr-3 h-11 w-11 flex-shrink-0 rounded-lg text-2xl leading-none text-muted-foreground hover:bg-muted">
            ×
          </button>
        </div>
        {item && <Steps item={item} />}
        {!item && <p className="py-6 text-center text-sm text-muted-foreground">{failed ? "Couldn\u2019t load it. Are you offline?" : "loading\u2026"}</p>}
      </div>
    </BottomSheet>,
    document.body
  );
};

// "how to" under a log that came from the library.
const HowTo = ({ id, className = "w-full" }) => {
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState(null);
  const [failed, setFailed] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const show = () => {
    setOpen(true);
    if (item) return;
    setFailed(false);
    loadExercises().then(
      (list) => {
        const found = list.find((entry) => entry.id === id);
        if (found) setItem(found);
        else setFailed(true);
      },
      () => setFailed(true)
    );
  };

  return (
    <div className={className}>
      <button type="button" onClick={show} aria-haspopup="dialog" className="mx-auto block px-3 py-2 text-xs text-muted-foreground hover:text-foreground">
        how to
      </button>
      {open && <HowToSheet item={item} failed={failed} onClose={close} />}
    </div>
  );
};

export default HowTo;
