"use client";
import { useEffect, useState } from "react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Cell,
} from "recharts";

const fmtUSD = (n) =>
  "$" + Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
const fmtNum = (n) => Number(n || 0).toLocaleString("en-US");
const pct = (n) => (Number(n || 0) * 100).toFixed(1) + "%";
const axisUSD = (v) => (v >= 1e6 ? "$" + v / 1e6 + "M" : "$" + v / 1000 + "k");

// One hue (Azure blue) for every chart; categories step lighter by rank.
const AZURE = "#3b9eff";
const CAT_COLORS = ["#3b9eff", "#5fb0ff", "#85c3ff", "#acd6ff"];
const GRID = "#1f3048";
const TICK = { fill: "#8393ab", fontSize: 11, fontFamily: "var(--mono)" };
const CAT_TICK = { fill: "#a9b7cc", fontSize: 12.5, fontFamily: "var(--sans)" };

function Tip({ active, payload, label, prefix }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <div className="chart-tip-label">{label}</div>
      <div className="chart-tip-value">
        {prefix || ""}{Number(payload[0].value).toLocaleString("en-US", { maximumFractionDigits: 2 })}
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export default function Overview() {
  const [m, setM] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/metrics")
        .then((r) => r.json())
        .then((d) => (d.error ? setErr(d.error) : (setM(d), setErr(null))))
        .catch((e) => setErr(String(e)));
    load();
    const t = setInterval(load, 15000); // refresh every 15s -> feels live
    return () => clearInterval(t);
  }, []);

  if (err && !m)
    return (
      <main className="wrap">
        <div className="state" role="alert">
          <h1>The serving layer didn't respond</h1>
          <p>The dashboard reads published Gold metrics from S3, and that request failed: {err}. It retries every 15 seconds.</p>
        </div>
      </main>
    );
  if (!m)
    return (
      <main className="wrap">
        <div className="state" aria-live="polite">
          <h1>Loading the latest published metrics</h1>
          <p>Reading Gold metrics from S3.</p>
        </div>
      </main>
    );

  const funnel = m.funnel || {};
  const totals = m.totals || {};
  const recon = m.reconciliation || {};
  const passed = recon.passed;
  const rev = m.revenue_over_time || [];
  const products = (m.top_products || []).slice(0, 6);
  const cats = m.categories || [];

  const funnelSteps = [
    { k: "Views", v: funnel.views, w: 100 },
    { k: "Add to cart", v: funnel.add_to_cart, w: funnel.views ? (funnel.add_to_cart / funnel.views) * 100 : 0 },
    { k: "Purchase", v: funnel.purchase, w: funnel.views ? (funnel.purchase / funnel.views) * 100 : 0 },
  ];

  return (
    <main className="wrap">
      <div className="page-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1>Stream overview</h1>
          <div className="sub">
            Analytics recomputed from the AWS data lake (S3 Bronze), published only after reconciliation against the DynamoDB ledger.
          </div>
        </div>
        <div className={`status-pill ${passed ? "" : "bad"}`}>
          <span className={`dot ${passed ? "" : "bad"}`} />
          {passed ? "Reconciled with AWS ledger" : "Reconciliation failed"}
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="panel stat">
          <div className="panel-title">Total revenue</div>
          <div className="val">{fmtUSD(totals.revenue_total)}</div>
          <div className="meta">Reconciled to the cent against the ledger</div>
        </div>
        <div className="panel stat">
          <div className="panel-title">Events processed</div>
          <div className="val">{fmtNum(totals.event_count)}</div>
          <div className="meta">{fmtNum(recon.batches?.ledger || 0)} committed batches</div>
        </div>
        <div className="panel stat">
          <div className="panel-title">Conversion</div>
          <div className="val">{pct(funnel.overall_conversion)}</div>
          <div className="meta">View to purchase</div>
        </div>
        <div className="panel stat">
          <div className="panel-title">Purchases</div>
          <div className="val">{fmtNum(funnel.purchase)}</div>
          <div className="meta">Of {fmtNum(funnel.views)} sessions</div>
        </div>
      </div>

      {/* revenue + funnel */}
      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <div className="panel">
          <div className="panel-title">
            Revenue over time <span className="mono">30d</span>
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <AreaChart data={rev} margin={{ top: 6, right: 18, left: -8, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="day" tick={TICK} tickLine={false} axisLine={{ stroke: GRID }}
                tickFormatter={(d) => d?.slice(5)} interval="preserveStartEnd" minTickGap={24} />
              <YAxis tick={TICK} tickLine={false} axisLine={false}
                tickFormatter={axisUSD} />
              <Tooltip content={<Tip prefix="$" />} cursor={{ stroke: "#2b405e" }} />
              <Area type="monotone" dataKey="revenue" stroke={AZURE} strokeWidth={2} fill={AZURE} fillOpacity={0.12} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="panel">
          <div className="panel-title">Conversion funnel</div>
          <div style={{ marginTop: 8 }}>
            {funnelSteps.map((s) => (
              <div className="funnel-row" key={s.k}>
                <div className="funnel-label">
                  <span className="k">{s.k}</span>
                  <span className="v">{fmtNum(s.v)}</span>
                </div>
                <div className="funnel-track">
                  <div className="funnel-fill" style={{ width: `${s.w}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="rates">
            <div>
              <div className="k">View to cart</div>
              <div className="v">{pct(funnel.view_to_cart_rate)}</div>
            </div>
            <div>
              <div className="k">Cart to purchase</div>
              <div className="v">{pct(funnel.cart_to_purchase_rate)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* products + categories */}
      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <div className="panel">
          <div className="panel-title">Top products by revenue</div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={products} layout="vertical" margin={{ top: 4, right: 28, left: 8, bottom: 0 }}>
              <CartesianGrid stroke={GRID} horizontal={false} />
              <XAxis type="number" tick={TICK} tickLine={false} axisLine={{ stroke: GRID }}
                tickFormatter={axisUSD} />
              <YAxis type="category" dataKey="product_id" width={104} tickLine={false} axisLine={false}
                tick={{ ...TICK, fill: "#a9b7cc" }} />
              <Tooltip content={<Tip prefix="$" />} cursor={{ fill: "rgba(59,158,255,0.06)" }} />
              <Bar dataKey="revenue" radius={[0, 4, 4, 0]} fill={AZURE} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="panel">
          <div className="panel-title">Revenue by category</div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={cats} margin={{ top: 4, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="category" tick={CAT_TICK} tickLine={false} axisLine={{ stroke: GRID }} />
              <YAxis tick={TICK} tickLine={false} axisLine={false}
                tickFormatter={axisUSD} />
              <Tooltip content={<Tip prefix="$" />} cursor={{ fill: "rgba(59,158,255,0.06)" }} />
              <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                {cats.map((_, i) => <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* reconciliation detail */}
      <div className={`recon ${passed ? "" : "bad"}`}>
        <div className="badge">{passed ? <CheckIcon /> : <CrossIcon />}</div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="recon-title">Reconciliation gate</div>
          <div className="cloud-eq">
            DynamoDB ledger <b>{fmtNum(recon.event_count?.aws_ledger)}</b> events, <b>{fmtUSD(recon.revenue_total?.aws_ledger)}</b>
            {passed ? " matches " : " does not match "}
            S3 Bronze <b>{fmtNum(recon.event_count?.bronze)}</b> events, <b>{fmtUSD(recon.revenue_total?.bronze)}</b>
          </div>
        </div>
        <div className={`status-pill ${passed ? "" : "bad"}`}>
          {passed ? "Verified" : "Blocked"}
        </div>
      </div>

      <p className="publish-note">
        Gold metrics are recomputed from S3 Bronze and published to S3 only after they reconcile against the DynamoDB
        ledger. Last publish:{" "}
        <span className="mono">{m._published_at ? new Date(m._published_at).toUTCString() : "—"}</span>
      </p>
    </main>
  );
}
