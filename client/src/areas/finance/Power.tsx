import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/state";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/DataPage";
import { Panel, PanelHeader } from "@/components/Panel";
import { finance } from "@/lib/api/finance";
import { api } from "@/lib/api";
import { plain } from "@/lib/plain";
import { readable } from "@/lib/readable";
import { amount, monthName } from "./format";

/**
 * POWER PROFILES — what the machine under the desk draws, so local inference
 * can be priced beside the providers it is supposed to be cheaper than.
 *
 * THE FORM ASKS FOR TWO WATTAGES AND NOTHING ELSE CAN SUPPLY THEM. ssh can
 * read a GPU's own draw; it cannot read a wall socket, which is what the
 * electricity bill charges for. So this page asks, explains what to type, and
 * says on every line that the wattage is an estimate even when the hours are
 * measured.
 *
 * A MACHINE WITH NO SAMPLES GETS A DASH, NOT A ZERO. "We have not been
 * watching long enough to say" and "it cost nothing" are different answers and
 * only one of them is ever true on the first day.
 */
export function Power() {
  const doc = useApi(() => finance.power(), []);
  const [draft, setDraft] = useState<Record<string, { idle: string; busy: string; rate: string; currency: string; alwaysOn: boolean }>>({});
  const [error, setError] = useState<string | null>(null);
  const [rate, setRate] = useState<string | null>(null);
  const [rateCurrency, setRateCurrency] = useState<string | null>(null);
  const [home, setHome] = useState({ label: "", idle: "", busy: "" });

  if (doc.error) return <p className="type-body text-muted-foreground">The API is not answering: {doc.error}</p>;
  if (!doc.data) return <Loading what="the power profiles" />;
  const d = doc.data;
  const typed = d.tariff.source === "typed" && d.tariff.perKwh !== null;
  const rateText = rate ?? (typed ? String(d.tariff.perKwh) : "");

  const attempt = async (work: () => Promise<unknown>) => {
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      {error && <p role="alert" className="type-body text-bad-ink">{error}</p>}

      {/* THE TARIFF, editable here: it is the one number every line is multiplied by. */}
      <Panel>
        <PanelHeader className="mb-3" title="Electricity price" info={<p>Each machine uses this price, unless it has a price of its own. Empty the field to stop pricing electricity.</p>} />
        <form className="flex flex-wrap items-end gap-3" onSubmit={(ev) => {
          ev.preventDefault();
          void attempt(async () => {
            await api.savePluginConfig("finance", {
              kwh_rate: rateText.trim(),
              kwh_currency: (rateCurrency ?? d.tariff.currency).trim().toUpperCase(),
            });
            setRate(null);
            setRateCurrency(null);
            await finance.refresh().catch(() => null);
            doc.reload();
          });
        }}>
          <Field label="Price per kWh" className="w-40">
            <Input inputMode="decimal" value={rateText} placeholder="e.g. 0.30" onChange={(e) => setRate(e.target.value)} />
          </Field>
          <Field label="Currency" className="w-20">
            <Input value={rateCurrency ?? d.tariff.currency} onChange={(e) => setRateCurrency(e.target.value)} />
          </Field>
          <Button type="submit">Save rate</Button>
        </form>
        <p className="type-small text-muted-foreground mt-2.5">
          {typed
            ? `Your rate is ${d.tariff.perKwh} ${d.tariff.currency} per kWh.`
            : "No price yet, so each line shows kWh and no money. Type the unit rate from your electricity bill."}
        </p>
      </Panel>

      <Panel>
        <PanelHeader
          className="mb-1"
          title="Machines"
          meta={monthName(d.month)}
          info={<>
            <p>Idle is what the machine draws at the wall when it does nothing. Busy is what it draws with the GPU working. Only a plug-in power meter can tell you either: the figure on a spec sheet is a maximum, not a measurement.</p>
            <p>You type the watts, so each amount is an estimate. “Metered hours” means only the hours were measured, by the workstation's own samples.</p>
            <p>A machine with a dash could not be priced. It is not free.</p>
          </>}
        />
        {d.machines.length === 0 && (
          <p className="type-body text-muted-foreground max-w-[68ch]">
            No machine yet. Add a home machine below, which is priced as always on. Or connect a workstation under Integrations, and its hours are measured.
          </p>
        )}
        <ul>
          {d.machines.map((m) => {
            const line = d.lines.find((l) => l.machineId === m.machineId);
            const p = d.profiles.find((x) => x.machineId === m.machineId);
            const key = m.machineId;
            const form = draft[key] ?? {
              idle: p ? String(p.idleWatts) : "",
              busy: p ? String(p.busyWatts) : "",
              rate: p?.ratePerKwh !== null && p?.ratePerKwh !== undefined ? String(p.ratePerKwh) : "",
              currency: p?.currency ?? d.tariff.currency,
              alwaysOn: p?.alwaysOn ?? false,
            };
            const change = (next: Partial<typeof form>) => setDraft({ ...draft, [key]: { ...form, ...next } });
            return (
              <li key={key} className="py-3">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="type-body font-medium">{m.label}</span>
                  {line && <span className="type-body tabular-nums">{amount(line.amount, line.currency)}</span>}
                  <span className="type-small text-muted-foreground">
                    {[
                      line && line.kwh !== null ? `${line.kwh} kWh` : null,
                      line ? (line.confidence ? `${line.confidence} hours` : "no hours observed") : null,
                      !p ? "no profile yet" : null,
                      m.home ? "home machine, always on" : null,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </div>
                {m.gone && <p className="type-small text-warn-ink">This workstation account no longer exists. The ledger still prices the profile until you remove it.</p>}
                {line && <p className="type-small text-muted-foreground max-w-[80ch]">{plain(readable(line.note))}</p>}

                <form className="mt-2.5 flex flex-wrap items-end gap-3" onSubmit={(ev) => {
                  ev.preventDefault();
                  void attempt(async () => {
                    await finance.savePower(key, {
                      label: m.label,
                      idleWatts: Number(form.idle),
                      busyWatts: Number(form.busy),
                      ratePerKwh: form.rate.trim() === "" ? null : Number(form.rate),
                      currency: form.currency,
                      alwaysOn: form.alwaysOn,
                    });
                    doc.reload();
                  });
                }}>
                  <Field label="Idle watts" className="w-24"><Input inputMode="decimal" value={form.idle} onChange={(e) => change({ idle: e.target.value })} /></Field>
                  <Field label="Busy watts" className="w-24"><Input inputMode="decimal" value={form.busy} onChange={(e) => change({ busy: e.target.value })} /></Field>
                  <Field label="Its own price per kWh" className="w-40"><Input inputMode="decimal" value={form.rate} placeholder="The price above" onChange={(e) => change({ rate: e.target.value })} /></Field>
                  <Field label="Currency" className="w-20"><Input value={form.currency} onChange={(e) => change({ currency: e.target.value })} /></Field>
                  <label className="type-body flex h-9 cursor-pointer items-center gap-2">
                    <Switch checked={form.alwaysOn} onCheckedChange={(alwaysOn) => change({ alwaysOn })} />
                    Never sleeps
                  </label>
                  <div className="flex gap-1.5">
                    <Button type="submit" variant="outline">Save</Button>
                    {p && <Button type="button" variant="ghost" onClick={() => void finance.removePower(key).then(() => doc.reload())}>Remove</Button>}
                  </div>
                </form>
              </li>
            );
          })}
        </ul>
      </Panel>

      {/* A HOME MACHINE: anything plugged in at home that nothing samples — the
          single-board computer, the inference box, a mini PC. Priced always-on at its idle watts. */}
      <Panel>
        <PanelHeader className="mb-3" title="Add a home machine" info={<p>Use this for a machine nothing measures, such as a small home server. It is priced as always on, at its idle watts.</p>} />
        <form className="flex flex-wrap items-end gap-3" onSubmit={(ev) => {
          ev.preventDefault();
          const slug = home.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "machine";
          void attempt(async () => {
            await finance.savePower(`home:${slug}`, {
              label: home.label.trim(),
              idleWatts: Number(home.idle),
              busyWatts: Number(home.busy.trim() || home.idle),
              ratePerKwh: null,
              currency: d.tariff.currency,
              alwaysOn: true,
            });
            setHome({ label: "", idle: "", busy: "" });
            doc.reload();
          });
        }}>
          <Field label="Name" className="w-48 max-sm:w-full"><Input value={home.label} placeholder="Home server" onChange={(e) => setHome({ ...home, label: e.target.value })} /></Field>
          <Field label="Idle watts" className="w-28"><Input inputMode="decimal" value={home.idle} onChange={(e) => setHome({ ...home, idle: e.target.value })} /></Field>
          <Field label="Busy watts" className="w-32"><Input inputMode="decimal" value={home.busy} placeholder="Same as idle" onChange={(e) => setHome({ ...home, busy: e.target.value })} /></Field>
          <Button type="submit" variant="outline" disabled={!home.label.trim() || !home.idle.trim()}>Add</Button>
        </form>
      </Panel>
    </>
  );
}
