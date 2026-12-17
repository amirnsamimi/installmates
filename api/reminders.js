import { createHash, timingSafeEqual } from "node:crypto";
import { database } from "../core/db.mjs";
import { dispatch } from "../core/push.mjs";
const expected = Buffer.from("6bf64a3e1ea9c6994f77b5644f49270e5869aaf4af017baf33e82ab3d7326b26","hex");
export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "POST") return res.status(405).end();
  const raw = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || "")?.[1];
  if (!raw || !timingSafeEqual(createHash("sha256").update(raw).digest(),expected))
    return res.status(401).end();
  try {
    const result = await dispatch(await database(),"https://" + req.headers.host);
    return res.status(result.failed ? 503 : 200).json(result);
  } catch { return res.status(503).end(); }
}
