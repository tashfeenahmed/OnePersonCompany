import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { movedTo, repairMovedFiles } from "./moved-files.ts";

function folder(...files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "opc-moved-"));
  for (const f of files) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), "x");
  }
  return dir;
}

test("rows from the old machine point at the same files in today's data folder", () => {
  const dir = folder("shots/a.png", "video/r-1/clips/1.mp4");
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE venture_shots (id INTEGER PRIMARY KEY, path TEXT); CREATE TABLE video_clips (path TEXT)");
  const add = db.prepare("INSERT INTO venture_shots (path) VALUES (?)");
  for (const p of ["/old/place/data/shots/a.png", "/old/place/data/shots/deleted.png", join(dir, "shots/gone.png"), null]) add.run(p);
  db.prepare("INSERT INTO video_clips VALUES (?)").run("/old/place/data/video/r-1/clips/1.mp4");

  assert.equal(repairMovedFiles(db, dir), 2);
  assert.deepEqual(
    db.prepare("SELECT path FROM venture_shots ORDER BY id").all().map((r) => r.path),
    [join(dir, "shots/a.png"), "/old/place/data/shots/deleted.png", join(dir, "shots/gone.png"), null],
  );
  assert.equal(db.prepare("SELECT path FROM video_clips").get()!.path, join(dir, "video/r-1/clips/1.mp4"));
  assert.equal(repairMovedFiles(db, dir), 0, "a second start has nothing to do");
});

test("a file that is still where its row says is left alone", () => {
  const dir = folder("shots/a.png"), elsewhere = folder("shots/a.png");
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE venture_shots (path TEXT)");
  db.prepare("INSERT INTO venture_shots VALUES (?)").run(join(elsewhere, "shots/a.png"));
  assert.equal(repairMovedFiles(db, dir), 0);
});

test("a bare file name or a climbing path is never matched", () => {
  const dir = folder("a.png", "shots/a.png");
  assert.equal(movedTo("/old/a.png", dir), null);
  assert.equal(movedTo("/old/data/../shots/a.png", dir), null);
});
