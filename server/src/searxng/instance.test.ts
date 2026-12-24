/**
 * What the supervisor says and does when the virtualenv is not usable. Nothing
 * here clones, downloads or searches: `uv` and Python are shell scripts, and
 * the checkout is an empty local repository.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as instance from "./instance.ts";

const PYTHON = join(instance.ROOT, ".venv", "bin", "python");
const SETTINGS = join(instance.ROOT, "etc", "settings.yml");
const MARKER = join(instance.ROOT, "installed.json");

const until = async (done: () => boolean) => {
  for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(done(), `timed out in state ${instance.report().state}`);
};

function python(mode: number) {
  mkdirSync(join(instance.ROOT, ".venv", "bin"), { recursive: true });
  writeFileSync(PYTHON, "#!/bin/sh\nexec sleep 30\n", { mode });
}

mkdirSync(instance.ROOT, { recursive: true });
writeFileSync(MARKER, JSON.stringify({ commit: "a".repeat(40), pythonVersion: "3.12.0" }));

test("a marker without its virtualenv is not an install", async () => {
  instance.boot();
  assert.equal(instance.report().state, "absent");
  assert.equal(instance.report().commit, null);
  assert.match(instance.report().log.join("\n"), /is missing\. Install it again/);
  assert.equal((await instance.start()).ok, false);
});

test("a spawn that fails does not block the next start", async () => {
  python(0o644);
  assert.equal((await instance.start()).ok, true);
  await until(() => instance.report().state === "failed");
  assert.equal(existsSync(join(instance.ROOT, "searxng.pid")), false);

  rmSync(PYTHON);
  python(0o755);
  assert.equal((await instance.start()).ok, true);
  assert.ok(instance.report().pid, "the second start must spawn a process");
  await instance.stop();
});

test("a rebuild is allowed when the virtualenv is gone, and keeps the owner's settings", async () => {
  rmSync(PYTHON);
  const src = join(instance.ROOT, "src");
  execFileSync("git", ["init", "-q", src]);
  execFileSync("git", [
    "-C", src, "-c", "user.name=t", "-c", "user.email=t@example.com",
    "commit", "-q", "--allow-empty", "-m", "x",
  ]);
  const settings = 'server:\n  secret_key: "abc"\noutgoing:\n  proxies:\n    all://: [http://127.0.0.1:9]\n';
  mkdirSync(join(instance.ROOT, "etc"), { recursive: true });
  writeFileSync(SETTINGS, settings);

  const uv = join(instance.ROOT, "uv");
  writeFileSync(
    uv,
    `#!/bin/sh\n[ "$1" = venv ] || exit 0\nmkdir -p "$4/bin"\nprintf '#!/bin/sh\\necho 3.12.1\\n' > "$4/bin/python"\nchmod 755 "$4/bin/python"\n`,
    { mode: 0o755 },
  );
  process.env.OPC_UV = uv;

  assert.deepEqual(instance.install(), { ok: true });
  await until(() => instance.report().state !== "installing");
  assert.equal(instance.report().state, "installed", instance.report().log.join("\n"));
  assert.equal(readFileSync(SETTINGS, "utf8"), settings);
  assert.equal(instance.install().ok, false, "a working install is still not replaced");
});
