import { createContext, type ReactNode } from "react";

/**
 * WHAT AN OUTPUT IS FILTERED BY, handed to the run page to place. The Outputs
 * page knows who can be picked (ventures, or people); the run page owns the
 * header and the columns. `rail` is the list beside the report on a wide
 * screen and `filter` is the same choice as one field, for a phone. `title` is
 * the name the sidebar gives the page, so the heading says the same word.
 */
export const RunRailContext = createContext<{ title: string; rail: ReactNode; filter: ReactNode } | null>(null);
