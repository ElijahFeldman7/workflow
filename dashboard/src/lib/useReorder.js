import { useRef, useState } from "react";

const moved = (ids, id, to) => {
  const next = ids.filter((other) => other !== id);
  next.splice(to, 0, id);
  return next;
};

// Drag a row by its handle (or press the arrow keys on it) to reorder a list.
// `onReorder(ids)` is called once, when the drag ends somewhere new.
export function useReorder(ids, onReorder) {
  const [drag, setDrag] = useState(null); // { id, ids } while dragging
  const rows = useRef(new Map());
  const shown = drag ? drag.ids : ids;

  const finish = () => {
    if (drag && drag.ids.join() !== ids.join()) onReorder(drag.ids);
    setDrag(null);
  };

  return {
    ids: shown,
    dragging: drag?.id || null,
    rowRef: (id) => (node) => (node ? rows.current.set(id, node) : rows.current.delete(id)),
    handleProps: (id) => ({
      onPointerDown: (event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setDrag({ id, ids });
      },
      onPointerMove: (event) => {
        if (!drag) return;
        const to = drag.ids.findIndex((other) => {
          const box = rows.current.get(other)?.getBoundingClientRect();
          return box && event.clientY >= box.top && event.clientY < box.bottom;
        });
        if (to >= 0 && drag.ids[to] !== drag.id) setDrag({ ...drag, ids: moved(drag.ids, drag.id, to) });
      },
      onPointerUp: finish,
      onPointerCancel: () => setDrag(null),
      onKeyDown: (event) => {
        const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!step) return;
        event.preventDefault();
        const to = ids.indexOf(id) + step;
        if (to >= 0 && to < ids.length) onReorder(moved(ids, id, to));
      },
    }),
  };
}
