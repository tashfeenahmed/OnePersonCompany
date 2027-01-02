/**
 * THE PICTURES OF THE GROWTH BOARDS, as data. components/pictures draws them.
 *
 * Every figure arrives formatted, for the reason `RankedRow.text` does: the
 * builder knows the currency and the digits, and a picture must not decide
 * what a euro looks like.
 */

/** What a colour says. Never said by colour alone: good and bad carry an
 *  arrow, and the others a word. */
export type PictureTone = "good" | "bad" | "flat" | "wait" | "sale";

/** A flat line over some days: the average there, and how it is written. */
export type StoryLevel = { from: string; to: string; value: number; text: string; tone?: PictureTone };
/** One bar of the row under the graph: what was live, and for how long. */
export type StoryBar = {
  from: string; to: string; label: string; tone: PictureTone;
  /** The label matters less than the move, when only one of them fits. */
  minor?: true;
  /** "+23%", when the change at its start could be compared. */
  move?: string;
  /** Read out above the graph when the bar is picked. */
  title: string; note: string; verdict: string;
  before?: StoryLevel; after?: StoryLevel;
};
/** One business: a graph of its days, and what changed under it, on one scale
 *  of dates. */
export type StoryRow = {
  name: string; host?: string | null; measure: string;
  /** `text` is the value, `more` what the hover adds: the counts behind it. */
  days: { day: string; value: number | null; text: string; more?: string; tone?: PictureTone }[];
  lanes: { label: string; bars: StoryBar[] }[];
  /** Averages always drawn, for a graph with nothing to pick. */
  levels?: StoryLevel[]; note?: string;
};

/** One change, drawn left or right of "no change". `times` is after over
 *  before: 2 is double, 0.5 is half. */
export type SwingRow = { name: string; host?: string | null; label: string; times: number; text: string; note: string };

/** Some of a thousand people, and how many they really were. */
export type CrowdGroup = { label: string; n: number; text: string; tone: "grey" | "dark" | "lost" | "won"; note?: string };
/** One square of a hundred dots. */
export type WaffleItem = { label: string; icon?: "phone" | "tablet" | "laptop" | "desktop"; hit: number; value: string; note: string };

/** Two shares of one name, back to back. */
export type VersusRow = { label: string; icon?: string | null; flag?: string; a: number; b: number; aText: string; bText: string };

/** One small graph: the window before in grey, this one in colour. */
export type TrendTile = { name: string; host?: string | null; before: number[]; now: number[]; value: string; note: string; move: string; tone: PictureTone };

export type Grade = "strong" | "usual" | "weak";
/** One business against the others, step by step. */
export type GradeRow = { name: string; host?: string | null; lead: string; cells: { text: string; grade: Grade | null }[]; end: string; worst: number | null };
