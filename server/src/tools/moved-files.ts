/**
 * FILES THAT MOVED WITH THE DATA FOLDER.
 *
 * Pictures, papers and videos are files under DATA_DIR, and their rows hold the
 * FULL path. Restore the data folder on another machine, or under another
 * name, and every file is there while every row points at a folder that is not:
 * each preview, paper and video reads as "no longer on disk".
 *
 * So, once per start, a row whose file is missing is looked for at the same
 * place inside today's DATA_DIR, and its path is corrected when the file is
 * there. Nothing is guessed: a row is changed only when its old file is gone
 * AND the same folder and file name exist here. Files are never touched, and a
 * picture that was really deleted keeps its row as it was.
 */
import { existsSync } from "node:fs";
import { join, sep } from "node:path";
import type { DatabaseSync } from "node:sqlite";

/** Every column that holds the full path of a file under DATA_DIR. */
const FILE_COLUMNS: readonly (readonly [table: string, column: string])[] = [
  ["venture_shots", "path"],
  ["shot_vision", "shot_path"],
  ["security_shotsqa", "shot_path"],
  ["studio_posts", "image_path"],
  ["venture_assets", "path"],
  ["papers", "md_path"],
  ["papers", "pdf_path"],
  ["papers", "typ_path"],
  ["video_jobs", "path"],
  ["video_clips", "path"],
  ["ugc_jobs", "image_path"],
  ["ugc_jobs", "video_path"],
  ["publish_items", "media_path"],
  ["publish_item_media", "path"],
];

/**
 * Where a file from another data folder is in this one, or null.
 *
 * The old folder's name is not recorded anywhere, so the longest ending of the
 * path that exists here wins. It always keeps at least one folder
 * (`shots/a.png`, never `a.png` alone), and a path that climbs is refused.
 */
export function movedTo(path: string, dataDir: string): string | null {
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (parts.includes("..")) return null;
  for (let i = 1; i <= parts.length - 2; i++) {
    const here = join(dataDir, ...parts.slice(i));
    if (existsSync(here)) return here;
  }
  return null;
}

/** Point every row at its file again. Returns how many rows were corrected. */
export function repairMovedFiles(db: DatabaseSync, dataDir: string): number {
  const inside = dataDir.endsWith(sep) ? dataDir : dataDir + sep;
  let fixed = 0;
  for (const [table, column] of FILE_COLUMNS) {
    const known = db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name = ?").get(table, column);
    if (!known) continue;
    const rows = db
      .prepare(`SELECT DISTINCT "${column}" AS path FROM "${table}" WHERE "${column}" <> '' AND substr("${column}", 1, ?) <> ?`)
      .all(inside.length, inside) as { path: string }[];
    const update = db.prepare(`UPDATE "${table}" SET "${column}" = ? WHERE "${column}" = ?`);
    for (const { path } of rows) {
      if (existsSync(path)) continue;
      const here = movedTo(path, dataDir);
      if (here) fixed += Number(update.run(here, path).changes);
    }
  }
  return fixed;
}
