"""
gold_on_demand.py - recompute the dashboard metrics from AWS only.

No Kafka and no Azure are involved. The script:
  1. reads the Bronze JSONL batches (from S3, or from a local copy),
  2. reconciles them against the DynamoDB ledger (batch set, event count, revenue),
  3. computes the Gold metrics with pulse/analytics.py (the same code the pipeline uses),
  4. uploads the result to S3 at gold/gold-latest.json, only if reconciliation passed.

The output JSON has the same shape the old Cosmos route returned, so the
dashboard only needs its data source changed.

Usage (run from the AWS+AZURE folder):
  python pulse/gold_on_demand.py                              # S3 -> S3
  python pulse/gold_on_demand.py --source local --dir "C:\\Users\\Lenovo\\Documents\\pulse-backup\\s3-bronze" --ledger-file "C:\\Users\\Lenovo\\Documents\\pulse-backup\\dynamodb-ledger.json" --no-upload

Environment (optional, defaults shown):
  S3_BRONZE_BUCKET=pulse-dayim-bronze-vu5m54
  DYNAMODB_LEDGER_TABLE=pulse-dayim-ledger
  AWS_REGION=ap-south-1
AWS credentials come from the standard AWS CLI/boto3 chain (the same ones `aws configure` sets up).
"""
import argparse
import importlib.util
import json
import os
import sys
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent

# Load analytics.py by path, so this script doesn't import the pulse package
# (whose __init__ may pull in Kafka and Azure dependencies).
_spec = importlib.util.spec_from_file_location("analytics", HERE / "analytics.py")
analytics = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(analytics)

BUCKET = os.getenv("S3_BRONZE_BUCKET", "pulse-dayim-bronze-vu5m54")
LEDGER_TABLE = os.getenv("DYNAMODB_LEDGER_TABLE", "pulse-dayim-ledger")
REGION = os.getenv("AWS_REGION", "ap-south-1")
BRONZE_PREFIX = "bronze/transactions/"
GOLD_KEY = "gold/gold-latest.json"
REVENUE_TOLERANCE = Decimal("1.00")  # same tolerance as pulse/reconcile.py


# ---------- reading Bronze ----------

def read_s3_batches(s3):
    """Yield (s3_key, text) for every Bronze JSONL object."""
    paginator = s3.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=BUCKET, Prefix=BRONZE_PREFIX):
        for obj in page.get("Contents", []):
            if obj["Key"].endswith(".jsonl"):
                body = s3.get_object(Bucket=BUCKET, Key=obj["Key"])["Body"].read()
                yield obj["Key"], body.decode("utf-8")


def read_local_batches(root: Path):
    """Yield (key, text) for a local copy of the bucket. The key is the path
    relative to the root, which matches the S3 key layout."""
    for path in sorted(root.rglob("*.jsonl")):
        key = path.relative_to(root).as_posix()
        yield key, path.read_text(encoding="utf-8")


# ---------- reading the ledger ----------

def read_s3_ledger(ddb):
    table = ddb.Table(LEDGER_TABLE)
    items, kwargs = [], {}
    while True:
        resp = table.scan(**kwargs)
        items.extend(resp.get("Items", []))
        if "LastEvaluatedKey" not in resp:
            break
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
    return [i for i in items if i.get("status") == "committed"]


def read_local_ledger(path: Path):
    """The backup is a DynamoDB scan export (typed JSON, e.g. {"N": "141"}).
    boto3's TypeDeserializer turns it into plain Python values."""
    from boto3.dynamodb.types import TypeDeserializer

    deser = TypeDeserializer()
    data = path.read_bytes()
    # PowerShell's redirect (>) writes UTF-16 with a BOM, so detect that encoding.
    text = data.decode("utf-16") if data[:2] in (b"\xff\xfe", b"\xfe\xff") else data.decode("utf-8-sig")
    raw = json.loads(text)
    items = [{k: deser.deserialize(v) for k, v in item.items()} for item in raw["Items"]]
    return [i for i in items if i.get("status") == "committed"]


# ---------- reconciliation ----------

def reconcile(batch_texts: dict, ledger_items: list) -> tuple[dict, list]:
    """Check the Bronze files against the ledger. Returns (verdict, events)."""
    ledger_keys = {i["s3_key"] for i in ledger_items}
    file_keys = set(batch_texts)
    missing = sorted(ledger_keys - file_keys)  # in the ledger, not on disk/S3
    extra = sorted(file_keys - ledger_keys)    # on disk/S3, not in the ledger

    events = []
    for text in batch_texts.values():
        for line in text.splitlines():
            if line.strip():
                events.append(json.loads(line))
    raw_count = len(events)
    raw_revenue = sum(
        (Decimal(str(e.get("amount", 0))) for e in events if e.get("event_type") == "purchase"),
        Decimal("0"),
    )

    ledger_count = sum(int(i["event_count"]) for i in ledger_items)
    ledger_revenue = sum((Decimal(str(i["revenue_total"])) for i in ledger_items), Decimal("0"))

    # Duplicate event_ids are removed before analytics, so report how many there were.
    unique_ids = {e["event_id"] for e in events}
    dedup_events, seen = [], set()
    for e in events:
        if e["event_id"] not in seen:
            seen.add(e["event_id"])
            dedup_events.append(e)

    count_match = raw_count == ledger_count
    revenue_match = abs(raw_revenue - ledger_revenue) <= REVENUE_TOLERANCE
    files_match = not missing and not extra
    verdict = {
        "passed": bool(count_match and revenue_match and files_match),
        "batches": {"ledger": len(ledger_keys), "files": len(file_keys),
                    "missing_from_files": missing, "not_in_ledger": extra,
                    "match": files_match},
        "event_count": {"bronze": raw_count, "aws_ledger": ledger_count, "match": count_match},
        "revenue_total": {"bronze": float(raw_revenue), "aws_ledger": float(ledger_revenue),
                          "delta": float(abs(raw_revenue - ledger_revenue)), "match": revenue_match},
        "duplicate_event_ids_removed": raw_count - len(unique_ids),
    }
    return verdict, dedup_events


# ---------- main ----------

def main():
    parser = argparse.ArgumentParser(description="Recompute Gold metrics from AWS data.")
    parser.add_argument("--source", choices=["s3", "local"], default="s3")
    parser.add_argument("--dir", help="local Bronze folder (for --source local)")
    parser.add_argument("--ledger-file", help="local DynamoDB scan export (for --source local)")
    parser.add_argument("--out", default="gold-latest.json", help="where to save a local copy")
    parser.add_argument("--no-upload", action="store_true", help="do not write to S3")
    parser.add_argument("--force", action="store_true", help="upload even if reconciliation fails")
    args = parser.parse_args()

    import boto3  # imported here so --help works without boto3 installed

    s3 = boto3.client("s3", region_name=REGION)
    if args.source == "s3":
        ddb = boto3.resource("dynamodb", region_name=REGION)
        batches = dict(read_s3_batches(s3))
        ledger = read_s3_ledger(ddb)
    else:
        if not args.dir or not args.ledger_file:
            sys.exit("--source local needs --dir and --ledger-file")
        batches = dict(read_local_batches(Path(args.dir)))
        ledger = read_local_ledger(Path(args.ledger_file))

    print(f"Bronze batches read: {len(batches)}. Ledger committed batches: {len(ledger)}.")
    verdict, events = reconcile(batches, ledger)
    print(f"Events:  bronze={verdict['event_count']['bronze']} "
          f"ledger={verdict['event_count']['aws_ledger']} match={verdict['event_count']['match']}")
    print(f"Revenue: bronze={verdict['revenue_total']['bronze']} "
          f"ledger={verdict['revenue_total']['aws_ledger']} match={verdict['revenue_total']['match']}")
    print(f"Batch set match: {verdict['batches']['match']}  "
          f"duplicates removed: {verdict['duplicate_event_ids_removed']}")
    print(f"RECONCILIATION: {'PASS' if verdict['passed'] else 'FAIL'}")

    gold = analytics.compute_gold(events)
    payload = {
        "revenue_over_time": gold["revenue_over_time"],
        "funnel": gold["funnel"],
        "top_products": gold["top_products"],
        "categories": gold["categories"],
        "retention": gold["retention"],
        "totals": gold["totals"],
        "reconciliation": verdict,
        "_published_at": datetime.now(timezone.utc).isoformat(),
        "_source": "aws-s3-on-demand",
    }

    out_path = Path(args.out)
    out_path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
    print(f"Saved local copy: {out_path.resolve()}")

    if args.no_upload:
        print("Skipped upload (--no-upload).")
        return
    if not verdict["passed"] and not args.force:
        print("Not uploaded: reconciliation failed. Use --force to upload anyway.")
        sys.exit(1)
    s3.put_object(Bucket=BUCKET, Key=GOLD_KEY,
                  Body=json.dumps(payload, default=str).encode("utf-8"),
                  ContentType="application/json")
    print(f"Uploaded s3://{BUCKET}/{GOLD_KEY}")


if __name__ == "__main__":
    main()
