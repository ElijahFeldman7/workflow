import { useEffect, useRef, useState } from "react";
import { ref, onValue } from "firebase/database";
import { database } from "../firebase";
import { readCache, writeCache } from "./localCache";

/**
 * Live read of users/<uid>/<node> that starts from this browser's last copy.
 *
 * value  is undefined until there is something to show
 * synced is false while the value may be out of date; anything that writes on
 *        its own, based on what it read, has to wait for it
 */
export function useCachedValue(uid, node, onError) {
  const path = uid ? `users/${uid}/${node}` : "";
  const load = () => ({
    path,
    value: uid ? readCache(uid, node) : undefined,
    synced: false,
  });
  const [state, setState] = useState(load);
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    if (!uid) return undefined;
    return onValue(
      ref(database, path),
      (snapshot) => {
        const value = snapshot.val();
        writeCache(uid, node, value);
        setState({ path, value, synced: true });
      },
      (err) => errorRef.current?.(err)
    );
  }, [uid, node, path]);

  return state.path === path ? state : load();
}
