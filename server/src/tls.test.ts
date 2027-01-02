import { test } from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { certificate, certificateNames, namesItsCurve } from "./tls.ts";
import { allowedBrowserOrigin } from "./config.ts";

test("the box makes itself a certificate for the addresses it answers on, and keeps it", { skip: process.platform === "win32" }, () => {
  const made = certificate();
  if (!made) return; /* no openssl on this machine: the plain door still opens */
  const cert = new X509Certificate(made.cert);
  assert.match(cert.subject, /One Person Company/);
  assert.ok(namesItsCurve(cert), "a browser refuses a certificate whose curve is not named");
  for (const name of certificateNames()) assert.ok((cert.subjectAltName ?? "").replaceAll("IP Address:", "IP:").includes(name), name);
  assert.ok(Date.parse(cert.validTo) - Date.now() > 300 * 86_400_000);
  assert.deepEqual(certificate()?.cert, made.cert, "a current certificate is reused, not remade on every start");
});

test("a certificate that spells its curve out as numbers is recognised", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "opc-tls-")), out = join(dir, "c.pem");
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-pkeyopt", "ec_param_enc:explicit",
      "-nodes", "-days", "2", "-keyout", join(dir, "k.pem"), "-out", out, "-subj", "/CN=test"], { stdio: "pipe" });
  } catch { return t.skip("this openssl cannot make one"); }
  assert.equal(namesItsCurve(new X509Certificate(readFileSync(out))), false);
});

test("with no HTTPS port asked for, an https origin is nobody's dashboard", () => {
  assert.equal(allowedBrowserOrigin("https://127.0.0.1:8788"), false);
  assert.equal(allowedBrowserOrigin("http://127.0.0.1:8787"), true);
});
