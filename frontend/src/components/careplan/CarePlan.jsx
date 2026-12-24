"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Check, Gauge, Power, RefreshCw, Router, Search, Settings, ShieldCheck, Wifi, WifiOff, X } from "lucide-react";
import { useDashData } from "@/components/dashboard/useDashData";
import { Card, Chip, Failed, More } from "@/components/portal/parts";
import { hrefOf } from "@/components/dashboard/nav";

/* Care plan (Genie) list + summary card. Data: API.carePlanDevices (rest.js) */
const ago = iso => { if (!iso) return "—"; const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 6e4)); return m < 1 ? "Just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const up = s => { if (!s) return "—"; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600); return d ? `${d}d ${h}h` : `${h}h`; };
const ph = m => String(m).replace(/^(\d{5})(\d{5})$/, "+91 $1 $2");
const readAt = iso => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const ZBX_COLS = ["OLT", "Zone", "Serial number", "ONT name", "Status", "Last read", "Customer", "Care plan", "Linked"];
const ROLE_OF = { my: "customer", dsa: "dsa", tip: "tip", admin: "admin" };
const StatusChip = ({ s }) => <Chip label={s === "online" ? "Online" : s === "unknown" ? "Not reported" : "Offline"} tone={s === "online" ? "green" : s === "unknown" ? "grey" : "red"} />;

/* Zabbix ONU: the one thing to do is read its status again, for that router only. GenieACS modems keep their own buttons (DeviceActs). */
export function ZbxRefresh({ id, onDone, small = false }) {   // small: the icon button of the Devices table, like a Genie row's
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const run = async () => {
    setBusy(true); setMsg("");
    try { const { API } = await import("@/lib/connectbhai/api"); await API.deviceRefresh(id); setMsg("Status refreshed."); onDone && onDone(); }
    catch (e) { setMsg("Could not refresh the status."); }
    setBusy(false);
  };
  return (
    <span className="cp-actbox">
      {small ? <span className="cp-btns"><ActBtn Icon={RefreshCw} label="Refresh" off={busy} onClick={run} /></span>
        : <button type="button" className="cu-btn cu-btn-soft" onClick={run} disabled={busy}><RefreshCw aria-hidden="true" />{busy ? "Refreshing…" : "Refresh"}</button>}
      {msg && <small className="cp-sn" role="status">{msg}</small>}
    </span>
  );
}

async function loadDevices(API) {
  const user = API.me();                                             // { id, role } of the signed-in account
  const devices = API.carePlanDevices ? await API.carePlanDevices() : [];   // real modems from the API only; there is no sample list
  const bookings = user.role === "customer" ? await API.myBookings() : [];
  return { devices, booking: bookings.find(b => b.status === "installed") || null };
}

export function CarePlanCard({ role }) {
  const { data, error, reload } = useDashData(role, loadDevices);
  const d = data ? data.devices : null, on = d ? d.filter(x => x.status === "online").length : 0;
  return (
    <Card title="Care plan" Icon={ShieldCheck} className="cp-card" action={<More href={hrefOf(role, "careplan")}>View all</More>}>
      {error && !d ? <p className="pt-muted">Could not load devices. <button type="button" className="pt-more" onClick={reload}>Retry</button></p> : (
        <div className="cp-sum" aria-busy={!d}>
          <div className="tone-blue"><span>Total</span><b>{d ? d.length : "…"}</b></div>
          <div className="tone-green"><span>Online</span><b>{d ? on : "…"}</b></div>
          <div className="tone-red"><span>Offline</span><b>{d ? d.length - on : "…"}</b></div>
        </div>
      )}
    </Card>
  );
}

export default function CarePlanPage({ base, tab }) {
  const role = ROLE_OF[base];
  const own = base === "my" ? tab === "devices" : tab === "careplan";
  const { active, pending, data, error, loading, reload } = useDashData(role, loadDevices, own);
  const [q, setQ] = useState(""), [f, setF] = useState("all");
  const [acs, setAcs] = useState(null), [acsBusy, setAcsBusy] = useState(false), [acsErr, setAcsErr] = useState("");
  const [linkFor, setLinkFor] = useState(null), [cands, setCands] = useState(null), [pick, setPick] = useState(""), [linkBusy, setLinkBusy] = useState(false), [linkErr, setLinkErr] = useState("");
  const [careBusy, setCareBusy] = useState("");
  const [source, setSource] = useState("genie");   // admin: which tab of the fetched routers
  const [olt, setOlt] = useState("");   // admin, Zabbix tab: one OLT, or "" for all
  const activateCare = async d => {   // admin: switch Care plan on for this modem's customer
    setCareBusy(d.id); setAcsErr("");
    try { const { API } = await import("@/lib/connectbhai/api"); await API.carePlanCharge(d.linked_to.id); await fetchAcs(); }
    catch (e) { setAcsErr((e && e.message) || "Could not add Care plan."); }
    setCareBusy("");
  };
  const startLink = async d => {   // admin: choose which customer this modem belongs to
    setLinkFor(d); setPick(""); setLinkErr(""); setCands(null);
    try { const { API } = await import("@/lib/connectbhai/api"); setCands(await API.carePlanLinkCandidates()); } catch (e) { setCands([]); setLinkErr((e && e.message) || "Could not load customers."); }
  };
  const doLink = async () => {
    if (!pick || !linkFor) return;
    setLinkBusy(true); setLinkErr("");
    try { const { API } = await import("@/lib/connectbhai/api"); await API.carePlanLink(pick, linkFor); setLinkFor(null); await fetchAcs(); }
    catch (e) { setLinkErr((e && e.message) || "Could not link this modem."); }
    setLinkBusy(false);
  };
  const fetchAcs = async () => {   // admin: refresh the linked modems, then list everything Genie knows
    setAcsBusy(true); setAcsErr("");
    try { const { API } = await import("@/lib/connectbhai/api"); setAcs(await API.carePlanFetchAcs()); reload(); }
    catch (e) { setAcsErr((e && e.message) || "Could not fetch routers."); }
    setAcsBusy(false);
  };
  const list = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    return data.devices.filter(d => (f === "all" || d.status === f) && (!t || [d.customer.name, d.customer.mobile, d.serialNumber].some(x => x.toLowerCase().includes(t))));
  }, [data, q, f]);
  if (!own || (!active && !pending)) return null;
  const sk = <div className="pt" aria-busy="true">{[34, 90, 300].map((h, i) => <span key={i} className="sk" style={{ display: "block", height: h, borderRadius: 12, marginBottom: 14 }} />)}</div>;
  if (pending || loading) return <div className="dsh-page">{sk}</div>;
  if (error && !data) return <div className="dsh-page"><Failed error={error} retry={reload} /></div>;
  const all = data.devices, on = all.filter(d => d.status === "online").length;

  if (role === "customer") {
    const d = all[0], b = data.booking, live = !!(b && b.device && b.device.acs && b.device.active !== false && b.device.state === "online");
    return (
      <div className="dsh-page"><div className="pt">
        <header className="pt-head"><div><h1>Care plan</h1><p>{d && d.statusOnly ? "Whether your router is online or offline." : "Your router, Wi-Fi and connection health, reported by Genie, your personal assistant."}</p></div></header>
        {d && d.statusOnly ? (   /* Zabbix ONU: Online / Offline only */
          <Card title="ONU" Icon={Router} action={<StatusChip s={d.status} />}>
            <dl className="cp-dl"><div><dt>Serial number</dt><dd>{d.serialNumber}</dd></div></dl>
            <div className="cp-acts"><ZbxRefresh id={d.id} onDone={reload} /></div>
          </Card>
        ) : d ? (
          <Card title={`${d.manufacturer} ${d.model}`} Icon={Router} action={<Chip label={d.status === "online" ? "Online" : "Offline"} tone={d.status === "online" ? "green" : "red"} />}>
            <dl className="cp-dl">{facts(d).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <div className="cp-acts">
              <button type="button" className="cu-btn cu-btn-soft" data-act="modem-reboot" data-id={b ? b.id : ""} disabled={!live}><RefreshCw aria-hidden="true" />Restart router</button>
              <button type="button" className="cu-btn cu-btn-primary" data-act="modem-wifi" data-id={b ? b.id : ""} data-ssid={(b && b.device && b.device.ssid) || ""} disabled={!live}><Settings aria-hidden="true" />Change Wi-Fi</button>
            </div>
            {!live && <p className="pt-muted">Restart and Wi-Fi change work once your installer links the modem and it is online.</p>}
          </Card>
        ) : <Card title="No device yet" Icon={Router}><p className="pt-muted">Your router shows here after installation.</p></Card>}
      </div></div>
    );
  }
  return (
    <div className="dsh-page"><div className="pt">
      <header className="pt-head"><div><h1>Care plan</h1><p>{role === "admin" ? "Every customer router / ONT reported by Genie, your personal assistant." : "Routers / ONTs of your customers, reported by Genie, your personal assistant."}</p></div>
        {role === "admin" && <button type="button" className="cu-btn cu-btn-primary" onClick={fetchAcs} disabled={acsBusy}><RefreshCw aria-hidden="true" />{acsBusy ? "Fetching…" : "Fetch routers"}</button>}
      </header>
      {role === "admin" && acsErr && <p className="pt-muted" role="alert">{acsErr}</p>}
      {role === "admin" && acs && (() => {
        const genie = acs.items.filter(d => d.source !== "zabbix"), zbx = acs.items.filter(d => d.source === "zabbix");
        const olts = acs.olts || [...new Set(zbx.map(d => d.olt).filter(Boolean))];
        const zbxRows = olt ? zbx.filter(d => d.olt === olt) : zbx;
        // customer, Care plan and linking work the same in both tabs
        const custCell = (d, label) => <span role="cell" className="pt-name" data-l={label}><span><b>{d.linked_to ? d.linked_to.customer_name : "Not linked yet"}</b><small>{d.linked_to ? d.linked_to.ref_code : "no customer"}</small></span></span>;
        const careCell = d => <span role="cell" data-l="Care plan">{!d.linked_to ? "—" : d.linked_to.care_plan_active ? <Chip label="Active" tone="green" /> : <><Chip label="Not active" tone="red" /> <button type="button" className="cu-btn cu-btn-soft" onClick={() => activateCare(d)} disabled={careBusy === d.id}>{careBusy === d.id ? "Adding…" : "Buy Care plan"}</button></>}</span>;
        const linkCell = d => <span role="cell" data-l="Linked">{d.linked_to ? <Chip label="Linked" tone="green" /> : d.source === "zabbix" && !d.serial ? <Chip label="No serial" tone="grey" /> : <button type="button" className="cu-btn cu-btn-soft" onClick={() => startLink(d)}>Link…</button>}</span>;
        return (
          <Card title={`Routers (${acs.total})`} Icon={Router}>
            {acs.mock ? <p className="pt-muted">Genie is not connected on this server (mock mode), so there is nothing to list.</p> : <>
              <div className="cp-srcbar">
                <div className="pt-filters" role="tablist" aria-label="Router source">
                  {[["genie", "Genie", genie.length], ["zabbix", "Zabbix", zbx.length]].map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={source === k} onClick={() => setSource(k)}>{`${l} (${n})`}</button>)}
                </div>
                {source === "zabbix" && olts.length > 0 && <label className="cp-olt"><span>OLT</span>
                  <select value={olt} onChange={e => setOlt(e.target.value)}>
                    <option value="">All OLTs</option>
                    {olts.map(n => <option key={n} value={n}>{`${n} (${zbx.filter(d => d.olt === n).length})`}</option>)}
                  </select>
                </label>}
              </div>
              {/* a new box per tab, and when its table appears or goes: the search bar and pager added around a table (tableTools.js) leave with it */}
              <div key={`${source}-${olt}-${(source === "zabbix" ? zbxRows : genie).length > 0}`}>{source === "zabbix" ? <>
                {acs.zabbix_error && <p className="pt-muted" role="alert">{acs.zabbix_error}</p>}
                {zbxRows.length ? (
                  <div className="pt-table cp-table cp-zbx" role="table" aria-label="ONUs in Zabbix">
                    <div className="pt-tr pt-th" role="row">{ZBX_COLS.map(h => <span key={h} role="columnheader">{h}</span>)}</div>
                    {zbxRows.map(d => (
                      <div className="pt-tr" role="row" key={d.id}>
                        <span role="cell" data-l="OLT" className="pt-ell">{d.olt || "—"}</span>
                        <span role="cell" data-l="Zone" className="pt-ell">{d.zone || "—"}</span>
                        <span role="cell" data-l="Serial number" className="pt-ell">{d.serial || "—"}</span>
                        <span role="cell" data-l="ONT name">{d.ont_name || "—"}</span>
                        <span role="cell" data-l="Status"><StatusChip s={d.online == null ? "unknown" : d.online ? "online" : "offline"} /></span>
                        <span role="cell" data-l="Last read">{readAt(d.read_at)}</span>
                        {custCell(d, "Customer")}{careCell(d)}{linkCell(d)}
                      </div>
                    ))}
                  </div>
                ) : !acs.zabbix_error && <p className="pt-muted">{olt ? "This OLT has no ONUs." : "Zabbix has no ONUs."}</p>}
              </> : genie.length ? (
                <div className="pt-table cp-table" role="table" aria-label="Modems in Genie">
                  <div className="pt-tr pt-th" role="row">{["Customer", "Status", "IP", "Last seen", "Model", "SSID", "Firmware", "Care plan", "Linked"].map(h => <span key={h} role="columnheader">{h}</span>)}</div>
                  {genie.map(d => (
                    <div className="pt-tr" role="row" key={d.id}>
                      {custCell(d)}
                      <span role="cell" data-l="Status"><StatusChip s={d.online ? "online" : "offline"} /></span>
                      <span role="cell" data-l="IP" className="pt-ell">{d.ip || "—"}</span>
                      <span role="cell" data-l="Last seen">{ago(d.last_inform)}</span>
                      <span role="cell" data-l="Model" className="pt-ell">{[d.manufacturer, d.model].filter(Boolean).join(" ") || "—"}<small className="cp-sn">{d.serial || d.id}</small></span>
                      <span role="cell" data-l="SSID" className="pt-ell">{d.wifi_ssid || "—"}</span>
                      <span role="cell" data-l="Firmware" className="pt-ell">{d.firmware || "—"}</span>
                      {careCell(d)}{linkCell(d)}
                    </div>
                  ))}
                </div>
              ) : <p className="pt-muted">Genie has no modems yet. A modem appears here after it checks in.</p>}</div>
            </>}
          </Card>
        );
      })()}
      {role === "admin" && linkFor && (
        <Card title={`Link ${[linkFor.manufacturer, linkFor.model].filter(Boolean).join(" ") || "modem"} · ${linkFor.serial || linkFor.id} to a customer`} Icon={Router}>
          {cands === null ? <p className="pt-muted">Loading customers…</p> : cands.length ? (
            <div className="cp-acts">
              <label className="cp-search"><span className="pt-sr">Customer</span>
                <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Customer to link this modem to">
                  <option value="">Choose a customer…</option>
                  {cands.map(x => <option key={x.id} value={x.id}>{x.lead.customer_name} · {x.lead.ref_code} · {x.lead.customer_phone}</option>)}
                </select>
              </label>
              <button type="button" className="cu-btn cu-btn-primary" onClick={doLink} disabled={!pick || linkBusy}>{linkBusy ? "Linking…" : "Link modem"}</button>
              <button type="button" className="cu-btn cu-btn-soft" onClick={() => setLinkFor(null)} disabled={linkBusy}>Cancel</button>
            </div>
          ) : (
            <>
              <p className="pt-muted">No customer is waiting for a modem. A customer appears here after a TIP completes their installation with Care Plan.</p>
              <div className="cp-acts"><button type="button" className="cu-btn cu-btn-soft" onClick={() => setLinkFor(null)}>Close</button></div>
            </>
          )}
          {linkErr && <p className="pt-muted" role="alert">{linkErr}</p>}
        </Card>
      )}
      <div className="cp-sum cp-sum-lg">
        <div className="tone-blue"><span><Router aria-hidden="true" />Total</span><b>{all.length}</b></div>
        <div className="tone-green"><span><Wifi aria-hidden="true" />Online</span><b>{on}</b></div>
        <div className="tone-red"><span><WifiOff aria-hidden="true" />Offline</span><b>{all.length - on}</b></div>
      </div>
      <Card title={`Devices (${list.length})`} Icon={Router} action={
        <div className="cp-tools">
          <label className="cp-search"><Search aria-hidden="true" /><span className="pt-sr">Search devices</span><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, mobile or serial" /></label>
          <div className="pt-filters cp-f" role="group" aria-label="Filter by status">{[["all", "All"], ["online", "Online"], ["offline", "Offline"]].map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
        </div>}>
        {list.length ? (
          <div className="pt-table cp-table" role="table" aria-label="Devices">
            <div className="pt-tr pt-th" role="row">{["Customer", "Status", "Wi-Fi speed", "Last seen", "Model", "SSID", "Devices", "Uptime", "Actions"].map(h => <span key={h} role="columnheader">{h}</span>)}</div>
            {list.map(d => d.statusOnly ? (   /* Zabbix ONU: customer, status, last seen (Zabbix reading time) and serial only */
              <div className="pt-tr" role="row" key={d.id}>
                <span role="cell" className="pt-name"><span><b>{d.customer.name}</b><small>{ph(d.customer.mobile)}</small></span></span>
                <span role="cell" data-l="Status"><StatusChip s={d.status} /></span>
                <span role="cell" data-l="Wi-Fi speed">—</span>
                <span role="cell" data-l="Last seen">{ago(d.lastInform)}{d.lastInform && <small className="cp-sn cp-when">{readAt(d.lastInform)}</small>}</span>
                <span role="cell" data-l="Model" className="pt-ell">ONU<small className="cp-sn">{d.serialNumber}</small></span>
                {["SSID", "Devices", "Uptime"].map(h => <span key={h} role="cell" data-l={h}>—</span>)}
                <span role="cell" data-l="Actions"><ZbxRefresh id={d.id} onDone={reload} small /></span>
              </div>
            ) : (
              <div className="pt-tr" role="row" key={d.id}>
                <span role="cell" className="pt-name"><span><b>{d.customer.name}</b><small>{ph(d.customer.mobile)}</small></span></span>
                <span role="cell" data-l="Status"><Chip label={d.status === "online" ? "Online" : d.status === "unknown" ? "Not reported" : "Offline"} tone={d.status === "online" ? "green" : d.status === "unknown" ? "grey" : "red"} />{d.live === false && <small className="cp-sn" title="Not a live reading yet: shows Live once the modem reports through Genie, your personal assistant">Simulated</small>}</span>
                <span role="cell" data-l="Wi-Fi speed">{d.wifi.speedMbps ? `${d.wifi.speedMbps} Mbps` : "—"}</span>
                <span role="cell" data-l="Last seen">{ago(d.lastInform)}</span>
                <span role="cell" data-l="Model" className="pt-ell">{d.manufacturer} {d.model}<small className="cp-sn">{d.serialNumber}</small></span>
                <span role="cell" data-l="SSID" className="pt-ell">{d.wifi.ssid}</span>
                <span role="cell" data-l="Devices">{d.wifi.connectedDevices}</span>
                <span role="cell" data-l="Uptime">{up(d.uptimeSeconds)}</span>
                <span role="cell" data-l="Actions"><DeviceActs d={d} onDone={reload} /></span>
              </div>
            ))}
          </div>
        ) : <p className="pt-muted">{all.length ? "No device matches this search." : "No devices yet. Routers appear after installation."}</p>}
      </Card>
      {role === "dsa" || role === "tip" ? <p className="pt-muted"><Link className="pt-more" href={hrefOf(role, "home")}>Back to Home</Link></p> : null}
    </div></div>
  );
}
/* Device actions in the Care plan list: Refresh, Router test, Restart and Wi-Fi change.
   Every action opens the same step-by-step progress box the customer sees (command sent, modem picks it up, applying,
   done) with a timer, and restart / Wi-Fi follow the saved command on the server until it is done or failed. */
const STEPS = {
  refresh: ["Asking the modem for its status", "Modem answered", "Status updated"],
  test: ["Command sent to the server", "Modem is testing the line (up to 5 minutes)", "Result ready"],
  reboot: ["Command sent", "Waiting for the modem to pick it up (about a minute)", "Modem is restarting (about 2 minutes)", "Modem is back online"],
  wifi: ["Command sent", "Waiting for the modem to pick it up (about a minute)", "Applying the new Wi-Fi settings", "Wi-Fi is updated"],
};
const HEAD = { refresh: ["Refreshing status", "Status refreshed"], test: ["Testing the line speed", "Speed test finished"], reboot: ["Restarting the modem", "Restart finished"], wifi: ["Changing the Wi-Fi", "Wi-Fi changed"] };
const mmss = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

function Progress({ job }) {
  const [sec, setSec] = useState(0);
  const running = job.state === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSec(Math.round((Date.now() - job.t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running, job.t0]);
  const steps = STEPS[job.kind], done = job.state === "done", bad = job.state === "failed" || job.state === "timeout";
  const step = done ? steps.length : job.step;
  return (
    <div className={`cp-prog ${done ? "is-ok" : bad ? "is-bad" : ""}`} role="status" aria-live="polite">
      <div className="cp-prog-h"><b>{done ? HEAD[job.kind][1] : job.state === "failed" ? "Could not finish" : job.state === "timeout" ? "Still waiting for the modem" : HEAD[job.kind][0]}</b>
        {running ? <span className="cp-prog-t">{mmss(sec)}</span> : null}</div>
      <ul>{steps.map((t, i) => {
        const ok = i < step, cur = running && i === step, x = bad && i === step;
        return <li key={t} className={ok ? "ok" : cur ? "cur" : x ? "bad" : ""}><span className="cp-prog-d">{ok ? <Check aria-hidden="true" /> : x ? <X aria-hidden="true" /> : cur ? <i className="cp-prog-spin" /> : i + 1}</span><span>{t}</span></li>;
      })}</ul>
      {job.note ? <p className="cp-prog-n">{job.note}</p> : null}
    </div>
  );
}

function CpModal({ title, sub, onClose, children }) {
  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="cp-modal" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cp-dlg" role="dialog" aria-modal="true" aria-label={title}>
        <div className="cp-dlg-h"><div><h3>{title}</h3><small>{sub}</small></div><button type="button" className="cp-prog-x" onClick={onClose} aria-label="Close"><X aria-hidden="true" /></button></div>
        {children}
      </div>
    </div>, document.body);
}

function ActBtn({ Icon, label, off, why, running, tone = "", onClick, on }) {
  const [tip, setTip] = useState(null);
  const show = e => { const r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.left + r.width / 2, y: r.top }); };
  const text = off && why ? `${label}: ${why}` : running ? `${label} in progress · click to view` : label;
  return (
    <>
      <button type="button" className={`cp-act ${tone} ${on ? "is-on" : ""}`} disabled={off} aria-label={label} onClick={onClick}
        onMouseEnter={show} onMouseLeave={() => setTip(null)} onFocus={show} onBlur={() => setTip(null)}><Icon aria-hidden="true" /><span>{label}</span></button>
      {tip && createPortal(<span className="cp-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{text}</span>, document.body)}
    </>
  );
}

const KIND_NAME = { refresh: "Refresh", test: "Router test", reboot: "Restart", wifi: "Wi-Fi change" };
const KIND_TITLE = { refresh: "Refreshing status", test: "Router speed test", reboot: "Restarting the modem", wifi: "Changing the Wi-Fi" };

/* One job per action (Refresh, Router test, Restart, Wi-Fi), so each button shows its own status. Clicking an action that is
   already running reopens its status; a different action can start while another is running; a finished or failed one starts fresh. */
function DeviceActs({ d, onDone }) {
  const [jobs, setJobs] = useState({}), [panel, setPanel] = useState(null), [ssid, setSsid] = useState(""), [pw, setPw] = useState(""), [formErr, setFormErr] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const isRun = k => !!jobs[k] && jobs[k].state === "running";
  const linked = d.linked !== false, online = d.status === "online", ready = linked && d.active !== false && online;
  const why = !linked ? "Not linked to Genie yet" : d.active === false ? "Care plan is not active" : !online ? "Modem must be online" : "";
  const patch = (k, p) => alive.current && setJobs(j => (j[k] ? { ...j, [k]: { ...j[k], ...p } } : j));
  const open = k => setPanel({ v: "progress", kind: k });
  const closeProgress = k => { setPanel(null); setJobs(j => { if (!j[k] || j[k].state === "running") return j; const n = { ...j }; delete n[k]; return n; }); };
  const click = k => { if (isRun(k)) return open(k); if (k === "reboot") return setPanel({ v: "confirm", kind: k }); if (k === "wifi") return setPanel({ v: "wifi", kind: k }); return run(k); };

  const run = async (kind, extra) => {
    const note = kind === "reboot" ? "Internet and Wi-Fi at the customer's home are off for about 2 minutes." : kind === "wifi" ? "Phones and laptops on this Wi-Fi will disconnect for about a minute." : "";
    setFormErr(""); setJobs(j => ({ ...j, [kind]: { kind, state: "running", step: 0, t0: Date.now(), note } })); open(kind);
    try {
      const { API } = await import("@/lib/connectbhai/api");
      if (kind === "refresh") {
        const r = await API.deviceRefresh(d.id);
        patch(kind, { state: "done", note: r.state === "online" ? "The modem is online." : r.state === "offline" ? "The modem is offline." : "The modem has not reported yet." }); onDone && onDone();
      } else if (kind === "test") {
        const t = await API.deviceRouterTest(d.id, () => patch(kind, { step: 1 }));
        patch(kind, { state: "done", note: `${Number(t.download_mbps).toFixed(1)} Mbps line speed${t.is_simulated ? " (simulated)" : ""}.` }); onDone && onDone();
      } else {
        if (typeof API.deviceActById !== "function") throw new Error("This action is not available in demo mode.");
        await API.deviceActById(d.id, kind === "reboot" ? "reboot" : "change_wifi", kind === "wifi" ? { ssid: extra.ssid || undefined, password: extra.password || undefined } : undefined);
        if (kind === "wifi") { setSsid(""); setPw(""); }
        patch(kind, { step: 1 });
        const t0 = Date.now(); let st = "queued";
        while (alive.current && st !== "done" && st !== "failed") {
          await new Promise(r => setTimeout(r, 4000));
          if (Date.now() - t0 > 25 * 60 * 1000) { patch(kind, { state: "timeout", note: "The modem has not checked in. It will apply this when it is back online." }); return; }
          try {
            const a = (await API.deviceActsById(d.id)).find(x => x.action === kind);
            if (a) { st = a.status === "done" ? "done" : a.status === "failed" ? "failed" : a.status === "sent" ? "sent" : "queued"; if (st === "failed") patch(kind, { state: "failed", note: a.error || "The modem did not accept it. Please try again." }); else patch(kind, { step: st === "sent" ? 2 : st === "done" ? 3 : 1 }); }
          } catch (e) { /* keep waiting; the next poll tries again */ }
        }
        if (st === "done") { patch(kind, { state: "done", note: kind === "wifi" ? `Customer can join ${extra.ssid ? extra.ssid : "the Wi-Fi"}${extra.password ? " with the new password" : ""}.` : "The internet is back." }); onDone && onDone(); }
      }
    } catch (e) { patch(kind, { state: "failed", note: (e && e.message) || "Could not reach the modem. Try again." }); }
  };

  const pj = panel && panel.kind ? jobs[panel.kind] : null;
  return (
    <span className="cp-actbox">
      <span className="cp-btns">
        <ActBtn Icon={RefreshCw} label="Refresh" off={!linked} why={why} running={isRun("refresh")} onClick={() => click("refresh")} />
        <ActBtn Icon={Gauge} label="Router test" off={!ready} why={why} running={isRun("test")} onClick={() => click("test")} />
        <ActBtn Icon={Power} label="Restart" off={!ready} why={why} running={isRun("reboot")} tone="cp-warn" onClick={() => click("reboot")} />
        <ActBtn Icon={Wifi} label="Wi-Fi" off={!ready} why={why} running={isRun("wifi")} onClick={() => click("wifi")} />
      </span>
      {panel && <CpModal title={panel.v === "confirm" ? "Restart modem?" : panel.v === "wifi" ? "Change Wi-Fi name / password" : KIND_TITLE[panel.kind]}
        sub={`${d.customer.name} · ${d.model || "Modem"} ${d.serialNumber || ""}`} onClose={() => (panel.v === "progress" ? closeProgress(panel.kind) : setPanel(null))}>
        {panel.v === "confirm" && (
          <>
            <p className="cp-mp">Internet and Wi-Fi at the customer&apos;s home will be off for about 2 minutes while the modem restarts. Phones and laptops reconnect by themselves.</p>
            <div className="cp-mrow"><button type="button" className="cp-act cp-danger cp-big" onClick={() => run("reboot")}><Power aria-hidden="true" />Restart now</button><button type="button" className="cp-act cp-big" onClick={() => setPanel(null)}>Cancel</button></div>
          </>
        )}
        {panel.v === "wifi" && (
          <form className="cp-wifi" onSubmit={e => { e.preventDefault(); if (!ssid && !pw) { setFormErr("Enter a new Wi-Fi name, a password, or both."); return; } if (pw && pw.length < 8) { setFormErr("The password needs at least 8 characters."); return; } run("wifi", { ssid, password: pw }); }}>
            <p className="cp-mp">Every phone and laptop on this Wi-Fi will disconnect. After about a minute they can join the new name with the new password.</p>
            <label><span>New Wi-Fi name</span><input value={ssid} onChange={e => setSsid(e.target.value)} placeholder={d.wifi && d.wifi.ssid ? d.wifi.ssid : "Wi-Fi name"} autoComplete="off" maxLength={32} /></label>
            <label><span>New password</span><input type="text" value={pw} onChange={e => setPw(e.target.value)} placeholder="At least 8 characters" autoComplete="off" maxLength={63} /></label>
            {formErr && <small className="cp-formerr" role="alert">{formErr}</small>}
            <div className="cp-mrow"><button type="submit" className="cp-act cp-go cp-big">Save Wi-Fi</button><button type="button" className="cp-act cp-big" onClick={() => setPanel(null)}>Cancel</button></div>
          </form>
        )}
        {panel.v === "progress" && pj && <Progress job={pj} />}
      </CpModal>}
      {!panel && Object.values(jobs).map(j => (
        <button key={j.kind} type="button" className={`cp-chip ${j.state === "done" ? "is-ok" : j.state === "failed" || j.state === "timeout" ? "is-bad" : "is-run"}`} onClick={() => open(j.kind)}>
          <i aria-hidden="true" />{KIND_NAME[j.kind]} · {j.state === "running" ? "in progress" : j.state === "done" ? "done" : "failed"}<b>View</b>
        </button>))}
      {!panel && !Object.keys(jobs).length && why ? <small className="cp-msg cp-sn">{why}</small> : null}
    </span>
  );
}

function facts(d) {
  return [["Status", d.status === "online" ? "Online" : "Offline"], ["Wi-Fi speed", d.wifi.speedMbps ? `${d.wifi.speedMbps} Mbps` : "—"],
    ["Last seen", ago(d.lastInform)], ["Model", `${d.manufacturer} ${d.model}`], ["Serial number", d.serialNumber], ["SSID", `${d.wifi.ssid} · ${d.wifi.band}, ch ${d.wifi.channel}`],
    ["Connected devices", d.wifi.connectedDevices], ["Uptime", up(d.uptimeSeconds)], ["IP address", d.ip || "—"], ["Firmware", d.firmwareVersion]];
}
