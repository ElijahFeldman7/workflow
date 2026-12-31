import { useEffect, useState } from "react";
import { loadNeuralEncoder } from "./capture/embed";

// Embeddings by text, once the model is in. null until then (or offline).
export function useVectors(texts) {
  const [vectors, setVectors] = useState(null);
  const key = texts.join("\n");
  useEffect(() => {
    let alive = true;
    const list = key.split("\n").filter(Boolean);
    if (!list.length) return undefined;
    // Wait for a pause in typing before running the model.
    const timer = setTimeout(async () => {
      try {
        const encoder = await loadNeuralEncoder();
        const all = await encoder.encodeAll(list);
        if (alive) setVectors(Object.fromEntries(list.map((text, i) => [text, all[i]])));
      } catch {
        // Offline or unsupported: spelling still matches.
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key]);
  return vectors;
}
