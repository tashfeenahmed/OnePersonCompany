import { useLayoutEffect, type RefObject } from "react";

/**
 * KEEPS THE OPEN TAB IN SIGHT. A long row of tabs scrolls sideways on a phone,
 * and a row that opens at its start can hide the one tab that says where you
 * are. Only the row itself moves, never the page under it.
 */
export function useActiveTabInView(strip: RefObject<HTMLElement | null>, activeKey: string | null) {
  useLayoutEffect(() => {
    const row = strip.current;
    if (!row) return;
    const align = () => {
      const tab = row.querySelector<HTMLElement>('[data-selected="true"]');
      if (!tab || row.scrollWidth <= row.clientWidth) return;
      const box = row.getBoundingClientRect(), at = tab.getBoundingClientRect();
      if (at.left >= box.left && at.right <= box.right) return;
      row.scrollLeft += at.left - box.left - (box.width - at.width) / 2;
    };
    align();
    /* The counts beside the names arrive later and push the tabs along. */
    const observer = new ResizeObserver(align);
    row.querySelectorAll("[data-selected]").forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [strip, activeKey]);
}
