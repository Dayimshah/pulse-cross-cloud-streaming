"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { S3Icon, DynamoIcon, CosmosIcon, LakeIcon, KafkaIcon } from "./components/icons";

const fmtNum = (n) => Number(n || 0).toLocaleString("en-US");
const fmtCents = (n) =>
  "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Home() {
  const [m, setM] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/metrics")
      .then((r) => r.json())
      .then((d) => (d && !d.error ? setM(d) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  const recon = m?.reconciliation || {};
  const events = recon.event_count || {};
  const revenue = recon.revenue_total || {};
  const batches = recon.batches || {};
  const passed = Boolean(recon.passed);
  const eventDiff = Number(events.bronze || 0) - Number(events.aws_ledger || 0);
  const revDiff = Number(revenue.delta || 0);

  const state = m ? "ready" : failed ? "failed" : "loading";
  const status = m
    ? passed
      ? { cls: "", label: "Matches" }
      : { cls: "bad", label: "Blocked" }
    : failed
      ? { cls: "bad", label: "Unavailable" }
      : { cls: "wait", label: "Checking" };

  return (
    <main className="wrap">
      <section className="hero">
        <h1 className="hero-title">A live data stream that crosses two clouds and proves it lost nothing.</h1>

        <p className="hero-sub">
          Pulse moves a real-time stream of e-commerce events from <span className="aws">AWS</span> to{" "}
          <span className="azure">Azure</span> through managed Kafka. Every batch is reconciled across both clouds
          before any number is shown, so the analytics are provably exactly-once and never silently wrong.
        </p>

        <div className="hero-cta">
          <Link href="/dashboard" className="btn btn-primary">View live dashboard</Link>
          <Link href="/architecture" className="btn btn-ghost">See the architecture</Link>
        </div>
      </section>

      {/* live ledger readout: the two sides that must agree before anything is published */}
      <section
        className={`ledger ${state} ${m && passed ? "match" : ""}`}
        aria-labelledby="ledger-title"
        aria-live="polite"
      >
        <div className="ledger-head">
          <div>
            <h2 id="ledger-title">Reconciliation, live</h2>
            <p>Both records must agree to the cent before anything is published.</p>
          </div>
          <span className={`status-pill ${status.cls}`}>
            <span className={`dot ${status.cls}`} />
            {status.label}
          </span>
        </div>

        <div className="ledger-cols">
          <div className="ledger-col">
            <div className="src">DynamoDB ledger</div>
            <div className="where">AWS, offsets and batch hashes</div>
            <div className={`fig ${m ? "" : "pending"}`}>
              {m ? fmtNum(events.aws_ledger) : "—"}
              <span className="unit">events</span>
            </div>
            <div className={`fig rev ${m ? "" : "pending"}`}>{m ? fmtCents(revenue.aws_ledger) : "—"}</div>
          </div>

          <div className="ledger-link" aria-hidden="true">
            <span className="end" />
            <span className="line" />
            <span className="end" />
          </div>

          <div className="ledger-col right">
            <div className="src">S3 Bronze</div>
            <div className="where">AWS, raw events as stored</div>
            <div className={`fig ${m ? "" : "pending"}`}>
              {m ? fmtNum(events.bronze) : "—"}
              <span className="unit">events</span>
            </div>
            <div className={`fig rev ${m ? "" : "pending"}`}>{m ? fmtCents(revenue.bronze) : "—"}</div>
          </div>
        </div>

        <div className="ledger-foot">
          {failed && !m ? (
            <span className="ledger-error">Live totals are unavailable right now. Try again in a minute.</span>
          ) : (
            <>
              <span className="diff">
                Difference{" "}
                <span className="num">{m ? `${fmtNum(eventDiff)} events, ${fmtCents(revDiff)}` : "—"}</span>
              </span>
              <span>
                Batches accounted for{" "}
                <span className="num">{m ? `${fmtNum(batches.files)} of ${fmtNum(batches.ledger)}` : "—"}</span>
              </span>
              <span>
                Last publish{" "}
                <span className="num">{m?._published_at ? new Date(m._published_at).toUTCString() : "—"}</span>
              </span>
            </>
          )}
        </div>
      </section>

      <section className="why">
        <div>
          <h2>Multi-cloud data movement quietly breaks.</h2>
          <p>
            Real companies run across clouds: data is collected in one and analyzed in another. Moving it without
            losing records or double-counting is hard, and when it fails, dashboards show numbers that are wrong for
            weeks before anyone notices.
          </p>
        </div>
        <div>
          <h2>Make correctness a gate, not a hope.</h2>
          <p>
            The AWS side writes to storage and a ledger before committing Kafka offsets, so crashes replay safely.
            The Azure side reconciles its own totals against that ledger and refuses to publish if the two clouds
            disagree.
          </p>
        </div>
      </section>

      <section className="stack-strip" aria-labelledby="stack-title">
        <h2 id="stack-title">Built with</h2>
        <div className="chips">
          <span className="chip"><KafkaIcon size={18} /> Confluent Kafka</span>
          <span className="chip"><S3Icon size={18} /> AWS S3</span>
          <span className="chip"><DynamoIcon size={18} /> DynamoDB</span>
          <span className="chip"><LakeIcon size={18} /> ADLS Gen2</span>
          <span className="chip"><CosmosIcon size={18} /> Cosmos DB</span>
          <span className="chip">Terraform</span>
          <span className="chip">Next.js</span>
        </div>
      </section>
    </main>
  );
}
