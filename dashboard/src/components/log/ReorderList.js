import React from "react";
import { useReorder } from "../../lib/useReorder";

// Rows with a grip to drag them into the order you'll do them.
const ReorderList = ({ items, sortable, onReorder, children }) => {
  const { ids, dragging, rowRef, handleProps } = useReorder(
    items.map((item) => item.id),
    onReorder
  );
  return ids.map((id) => {
    const item = items.find((entry) => entry.id === id);
    if (!item) return null;
    return (
      <div key={id} ref={rowRef(id)} className={`flex items-center rounded-xl ${dragging === id ? "bg-muted shadow" : ""}`}>
        {sortable && items.length > 1 && (
          <button
            type="button"
            {...handleProps(id)}
            aria-label={`Reorder ${item.name}`}
            className="h-11 w-8 flex-shrink-0 cursor-grab touch-none select-none text-muted-foreground/60 active:cursor-grabbing"
          >
            ≡
          </button>
        )}
        <div className="min-w-0 flex-1">{children(item)}</div>
      </div>
    );
  });
};

export default ReorderList;
