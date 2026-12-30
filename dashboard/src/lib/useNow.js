import { useEffect, useState } from "react";

// Minutes since midnight, refreshed every minute so "now" lines keep moving.
export function useNowMinutes() {
  const read = () => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  };
  const [minutes, setMinutes] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(read()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  return minutes;
}
