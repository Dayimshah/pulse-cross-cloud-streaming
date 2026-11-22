import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

// This route runs on the SERVER (never in the browser), so AWS credentials
// are safe here. The browser calls /api/metrics and gets back only the Gold data.
// Gold is precomputed from AWS data by pulse/gold_on_demand.py and stored in S3.
export const dynamic = "force-dynamic"; // always read fresh

export async function GET() {
  const bucket = process.env.S3_BRONZE_BUCKET;
  const key = process.env.GOLD_S3_KEY || "gold/gold-latest.json";
  const region = process.env.AWS_REGION || "ap-south-1";

  if (!bucket) {
    return Response.json(
      { error: "S3 bucket not configured on the server." },
      { status: 500 }
    );
  }

  try {
    // The SDK reads AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY from the environment.
    const s3 = new S3Client({ region });
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const text = await res.Body.transformToString();
    return Response.json(JSON.parse(text));
  } catch (err) {
    return Response.json({ error: String(err?.message || err) }, { status: 500 });
  }
}
