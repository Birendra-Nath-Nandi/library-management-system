"use client";

import { useCallback, useEffect, useState } from "react";

const KEY = "lms-sidebar-collapsed";

/**
 * Remembers the desktop sidebar state. The layout reads it from a data attribute on <html> (set by an inline
 * script before first paint), so the width never jumps after load. Storage can be blocked, so access is guarded.
 */
export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(document.documentElement.dataset.sidebar === "collapsed");
  }, []);

  const toggle = useCallback(() => {
    const next = document.documentElement.dataset.sidebar !== "collapsed";
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    setCollapsed(next);
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);

  return [collapsed, toggle];
}
