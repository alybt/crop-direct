"use client";

import { useEffect, useState } from "react";

/** Today's YYYY-MM-DD, set after hydration so static prerendering stays stable. */
export function useToday(): string {
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  return today;
}
