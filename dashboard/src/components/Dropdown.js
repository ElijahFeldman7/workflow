import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP = 4;
const ROOM = 160; // least height worth opening into

/**
 * A select whose list always opens underneath it. The browser's own draws over
 * the control on some systems.
 *
 * options  [{ value, label }]
 */
const Dropdown = ({ label, value, options, onChange, disabled = false, className = "" }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState(null);
  const button = useRef(null);
  const list = useRef(null);
  const selected = options.findIndex((option) => option.value === value);

  const show = () => {
    const rect = button.current.getBoundingClientRect();
    // Near the bottom of the screen, move the page up rather than flip the list.
    if (window.innerHeight - rect.bottom < ROOM) button.current.scrollIntoView?.({ block: "center" });
    setActive(Math.max(0, selected));
    setOpen(true);
  };

  const choose = (option) => {
    setOpen(false);
    if (option.value !== value) onChange(option.value);
  };

  // Drawn on the page itself, so no card or table can clip it.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const rect = button.current.getBoundingClientRect();
      const width = Math.max(rect.width, 144);
      setPlace({
        top: rect.bottom + GAP,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        minWidth: width,
        maxHeight: Math.max(120, Math.min(280, window.innerHeight - rect.bottom - 80)),
      });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => {
      if (!button.current.contains(event.target) && !list.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      if (!open) show();
      else setActive((index) => (index + step + options.length) % options.length);
    } else if (open && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.stopPropagation();
      if (options[active]) choose(options[active]);
    } else if (open && event.key === "Escape") {
      // Closes the list only, not a sheet around it.
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        // Safari doesn't focus a clicked button; without this the field being
        // left would think you had gone somewhere else.
        onMouseDown={(event) => {
          event.preventDefault();
          button.current.focus();
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={`inline-flex min-w-0 items-center justify-between gap-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50 ${className}`}
      >
        <span className="truncate">{options[selected]?.label}</span>
        <svg className="h-3.5 w-3.5 flex-shrink-0 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            role="listbox"
            aria-label={label}
            style={place || undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => event.stopPropagation()}
            className="fixed z-[70] max-w-[18rem] overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover py-1 text-sm text-popover-foreground shadow-lg"
          >
            {options.map((option, index) => (
              <li
                key={option.value}
                role="option"
                aria-selected={index === selected}
                onClick={() => choose(option)}
                onMouseEnter={() => setActive(index)}
                className={`cursor-pointer truncate px-3 py-2 ${index === active ? "bg-muted" : ""} ${
                  index === selected ? "font-medium text-primary" : ""
                }`}
              >
                {option.label}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
};

export default Dropdown;
