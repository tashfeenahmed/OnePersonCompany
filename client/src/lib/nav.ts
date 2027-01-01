import { createContext } from "react";

/** What the phone's menu button needs from the shell, and how a page tells
 *  the shell that it is drawing that button itself. */
export type Nav = {
  open: boolean;
  /** Hand the shell the button, so that closing returns the focus to it. */
  attach: (button: HTMLButtonElement | null) => () => void;
  show: () => void;
  claim: () => () => void;
};
export const NavContext = createContext<Nav | null>(null);
