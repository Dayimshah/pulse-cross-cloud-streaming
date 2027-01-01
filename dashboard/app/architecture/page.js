"use client";
import {
  KafkaIcon, S3Icon, DynamoIcon, CosmosIcon, LakeIcon, GearIcon, ScreenIcon,
} from "../components/icons";

/* A real, detailed architecture diagram built with SVG + positioned nodes.
   Layout: Producer → Kafka → [AWS source cloud] → [Azure analytics cloud] → Dashboard,
   with Bronze/Silver/Gold labeled and the reconciliation loop drawn as a feedback arrow. */

const CONNECTOR = "#2b405e";
const MATCH = "#39d98a";

function Node({ icon, tag, name, svc, sub }) {
  return (
    <div className="dnode">
      <div className="dnode-ico">{icon}</div>
      <div className="dnode-body">
        <div className="dnode-tag">{tag}</div>
        <div className="dnode-name">{name}</div>
        {svc && <div className="dnode-svc">{svc}</div>}
        {sub && <div className="dnode-sub">{sub}</div>}
      </div>
    </div>
  );
}

const HARD_PARTS = [
  ["Exactly-once ingestion", "AWS consumer",
    "Save first, commit last: raw events are written to S3 and recorded in the DynamoDB ledger before the Kafka offset is committed. A crash replays uncommitted offsets, and a deterministic batch id makes re-processing a no-op. No loss and no duplicates, verified by re-running the consumer and seeing zero duplicates."],
  ["Cross-cloud reconciliation gate", "Azure consumer",
    "Before publishing, Azure compares its independently computed event count and revenue total against the AWS ledger. If they disagree, even by one event or one cent, Gold is not published. The dashboard is never silently wrong."],
  ["Medallion layers", "Bronze, Silver and Gold",
    "Bronze is raw JSON in S3. Silver is cleaned, typed, columnar Parquet in ADLS Gen2. Gold is pre-aggregated JSON served from Cosmos. Each layer uses the right format for its consumer."],
  ["Infrastructure as code", "Terraform",
    "A single multi-cloud Terraform config provisions S3, DynamoDB, ADLS Gen2 and Cosmos across AWS and Azure. One apply stands up the entire stack, reproducibly."],
];

export default function Architecture() {
  return (
    <main className="wrap">
      <div className="page-head">
        <h1>Architecture</h1>
        <div className="sub">
          A live Kafka stream moves from AWS to Azure with an exactly-once, reconciled handoff.
          Follow the flow left to right; the dotted line is the cross-cloud reconciliation check.
        </div>
      </div>

      <div className="diagram">
        <div className="cloud-bands">
          <div className="band band-aws"><span>AWS: source cloud</span></div>
          <div className="band band-azure"><span>Azure: analytics cloud</span></div>
        </div>

        <div className="diagram-grid">
          <div className="dcol">
            <Node
              icon={<GearIcon size={24} />}
              tag="Producer" name="Event simulator" svc="GitHub Actions"
              sub="E-commerce events with 30-day seasonality"
            />
          </div>

          <Flow label="produce" />

          <div className="dcol">
            <Node
              icon={<KafkaIcon size={24} />}
              tag="Transport" name="Kafka" svc="Confluent Cloud"
              sub="Topic: transactions, 3 partitions, 24/7"
            />
          </div>

          <Flow label="consume" fork />

          <div className="dcol dcol-stack">
            <Node
              icon={<S3Icon size={24} />}
              tag="Bronze, raw" name="S3" svc="Object storage"
              sub="Raw events, as is"
            />
            <Node
              icon={<DynamoIcon size={24} />}
              tag="Ledger" name="DynamoDB" svc="Offsets and hashes"
              sub="The exactly-once brain"
            />
          </div>

          <Flow label="stream and reconcile" />

          <div className="dcol dcol-stack">
            <Node
              icon={<LakeIcon size={24} />}
              tag="Silver, Parquet" name="ADLS Gen2" svc="Cleaned, typed"
              sub="Columnar lake layer"
            />
            <Node
              icon={<CosmosIcon size={24} />}
              tag="Gold, served" name="Cosmos DB" svc="Pre-aggregated"
              sub="Funnel, revenue and cohorts"
            />
          </div>

          <Flow label="serve" />

          <div className="dcol">
            <Node
              icon={<ScreenIcon size={24} />}
              tag="Serving" name="Dashboard" svc="Next.js on Vercel"
              sub="Live public URL"
            />
          </div>
        </div>

        {/* reconciliation feedback loop: the one animated element on this page */}
        <div className="recon-loop">
          <svg viewBox="0 0 1000 60" preserveAspectRatio="none" width="100%" height="60" aria-hidden="true">
            <path d="M620 10 C 620 48, 430 48, 430 14" fill="none"
              stroke={MATCH} strokeWidth="1.6" strokeDasharray="5 4" />
            <polygon points="430,20 425,10 435,10" fill={MATCH} />
            <circle r="3" style={{ fill: MATCH }}>
              <animateMotion dur="3s" repeatCount="indefinite"
                path="M620 10 C 620 48, 430 48, 430 14" />
            </circle>
          </svg>
          <div className="recon-loop-label">
            Reconciliation gate: Azure verifies its totals against the AWS ledger before publishing
          </div>
        </div>

        <div className="legend">
          <span><i style={{ background: "#a9b7cc" }} /> Kafka transport</span>
          <span><i style={{ background: "var(--aws)" }} /> AWS, source</span>
          <span><i style={{ background: "var(--azure)" }} /> Azure, analytics</span>
          <span><i style={{ background: MATCH }} /> Reconciliation</span>
        </div>
      </div>

      <h2 className="section-title" style={{ marginTop: 48 }}>The hard parts</h2>
      <div className="hard-parts">
        {HARD_PARTS.map(([t, where, d]) => (
          <div className="hard-part" key={t}>
            <h3>{t}</h3>
            <div className="where">{where}</div>
            <p>{d}</p>
          </div>
        ))}
      </div>
    </main>
  );
}

function Flow({ label, fork }) {
  return (
    <div className="dflow">
      <svg viewBox="0 0 60 60" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
        {fork ? (
          <>
            <path d="M2 30 H30 M30 30 V14 H58 M30 30 V46 H58" fill="none" stroke={CONNECTOR} strokeWidth="1.6" />
            <polygon points="58,10 58,18 64,14" fill={CONNECTOR} />
            <polygon points="58,42 58,50 64,46" fill={CONNECTOR} />
          </>
        ) : (
          <>
            <line x1="2" y1="30" x2="54" y2="30" stroke={CONNECTOR} strokeWidth="1.6" />
            <polygon points="54,25 54,35 62,30" fill={CONNECTOR} />
          </>
        )}
      </svg>
      {label && <span className="dflow-label">{label}</span>}
    </div>
  );
}
