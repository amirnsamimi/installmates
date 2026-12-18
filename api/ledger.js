import {
  randomUUID,
  randomBytes,
  scrypt as hash,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { database } from "../core/db.mjs";
import { identity, validEndpoint } from "../core/push.mjs";
import { length } from "../public/calendar.js";
const scrypt = promisify(hash),
  digest = (s) => createHash("sha256").update(s).digest("hex");
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
const invalid = () => fail(400, "اطلاعات واردشده معتبر نیست.");
const uuid = (s) => typeof s === "string" && /^[a-f0-9-]{36}$/i.test(s);
function planData(p) {
  if (
    !p ||
    !uuid(p.id) ||
    typeof p.title !== "string" ||
    !p.title.trim() ||
    p.title.length > 100 ||
    !/^\d{1,15}$/.test(p.amount) ||
    Number(p.amount) < 1 ||
    !Number.isInteger(p.count) ||
    p.count < 1 ||
    p.count > 360 ||
    !Number.isInteger(p.interval) ||
    p.interval < 1 ||
    p.interval > 12 ||
    !/^\d{4}\/\d{2}\/\d{2}$/.test(p.first)
  )
    invalid();
  const [y, m, d] = p.first.split("/").map(Number);
  if (y < 1300 || y > 1600 || m < 1 || m > 12 || d < 1 || d > length(y, m))
    invalid();
  return {
    id: p.id,
    title: p.title.trim(),
    amount: String(p.amount),
    first: p.first,
    count: p.count,
    interval: p.interval,
  };
}
export default async function handler(req, res) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  };
  res.setHeader("Cache-Control", "no-store");
  try {
    if (
      req.method !== "POST" ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      invalid();
    if (
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    )
      fail(403, "درخواست مجاز نیست.");
    const b = req.body || {},
      q = await database(),
      token = digest(
        (req.headers.cookie || "").match(
          /(?:^|; )gh_session=([\da-f]{64})(?:;|$)/,
        )?.[1] || "",
      ),
      now = Date.now();
    const cookie = (v, age) =>
      res.setHeader(
        "Set-Cookie",
        "gh_session=" +
          v +
          "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
          age +
          (process.env.VERCEL || process.env.NODE_ENV === "production"
            ? "; Secure"
            : ""),
      );
    if (["login", "register"].includes(b.action)) {
      const email = String(b.email || "")
          .trim()
          .toLowerCase(),
        pass = b.password;
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        typeof pass !== "string" ||
        pass.length < 10 ||
        pass.length > 128
      )
        invalid();
      const ip = process.env.VERCEL
        ? req.headers["x-vercel-forwarded-for"] || "unknown"
        : req.socket.remoteAddress;
      const window = Math.floor(now / 900000);
      for (const [scope, max] of [
        [ip, 100],
        [email, 20],
      ]) {
        const rows = await q(
          "INSERT INTO gh_attempts(bucket,hits,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=gh_attempts.hits+1 RETURNING hits",
          [digest(scope + ":" + window), (window + 1) * 900000],
        );
        if (rows[0].hits > max)
          fail(429, "تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.");
      }
      await q("DELETE FROM gh_attempts WHERE expires<?", [now]);
      let [u] = await q("SELECT * FROM gh_users WHERE email=?", [email]);
      if (b.action === "register") {
        const salt = randomBytes(16).toString("hex"),
          h = (await scrypt(pass, salt, 64)).toString("hex");
        const rows = await q(
          "INSERT INTO gh_users(id,email,hash) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id",
          [randomUUID(), email, salt + ":" + h],
        );
        if (!rows.length) fail(409, "ساخت حساب با این ایمیل ممکن نیست.");
        u = rows[0];
      } else {
        const [salt, h] = (u?.hash || "0:" + "00".repeat(64)).split(":");
        if (
          !timingSafeEqual(
            await scrypt(pass, salt, 64),
            Buffer.from(h, "hex"),
          ) ||
          !u
        )
          fail(401, "ایمیل یا گذرواژه درست نیست.");
      }
      const raw = randomBytes(32).toString("hex");
      await q("DELETE FROM gh_sessions WHERE expires<?", [now]);
      await q("INSERT INTO gh_sessions VALUES(?,?,?)", [
        digest(raw),
        u.id,
        now + 2592000000,
      ]);
      cookie(raw, 2592000);
      return send(200, { id: u.id, email });
    }
    if (b.action === "logout") {
      await q("DELETE FROM gh_sessions WHERE token=?", [token]);
      cookie("", 0);
      return send(200, {});
    }
    const [user] = await q(
      "SELECT owner FROM gh_sessions WHERE token=? AND expires>?",
      [token, now],
    );
    if (!user || user.owner !== b.owner)
      fail(401, "برای همگام‌سازی دوباره وارد حساب شوید.");
    const owner = user.owner;
    if (b.action === "pushKey") return send(200, { key: (await identity(q)).publicKey });
    if (b.action === "enablePush" || b.action === "disablePush") {
      if (!validEndpoint(b.endpoint)) invalid();
      if (b.action === "enablePush") {
        await q("INSERT INTO gh_push_devices(endpoint,session) VALUES(?,?) ON CONFLICT(endpoint) DO UPDATE SET session=excluded.session", [b.endpoint,token]);
      } else {
        await q("DELETE FROM gh_push_devices WHERE endpoint=? AND session=?", [b.endpoint,token]);
      }
      return send(200, {});
    }
    if (b.action === "create") {
      const p = planData(b.plan);
      await q(
        "INSERT INTO gh_plans VALUES(?,?,?) ON CONFLICT(owner,id) DO NOTHING",
        [owner, p.id, JSON.stringify(p)],
      );
    } else if (b.action === "edit") {
      const p = planData(b.plan);
      const updated = await q(`UPDATE gh_plans SET body=?
        WHERE owner=? AND id=? AND NOT COALESCE((body::jsonb->>'hasActivity')::boolean,false)
        AND NOT EXISTS (SELECT 1 FROM gh_paid WHERE owner=? AND plan=?) RETURNING id`,
        [JSON.stringify(p), owner, p.id, owner, p.id]);
      if (!updated.length) fail(409, "این وام حذف شده یا دارای سابقهٔ پرداخت است.");
    } else if (b.action === "deletePlan") {
      if (!uuid(b.planId)) invalid();
      await q(`WITH removed AS (
        DELETE FROM gh_paid WHERE owner=? AND plan=?
      ) DELETE FROM gh_plans WHERE owner=? AND id=?`, [owner,b.planId,owner,b.planId]);
    } else if (b.action === "settle") {
      if (!uuid(b.planId)) invalid();
      await q(`WITH changed AS (UPDATE gh_plans SET body=(body::jsonb || '{"hasActivity":true}'::jsonb)::text WHERE owner=? AND id=? RETURNING *)
        INSERT INTO gh_paid(owner,plan,idx) SELECT owner,id,i FROM changed
        CROSS JOIN LATERAL generate_series(0,(body::jsonb->>'count')::int-1) AS i
        ON CONFLICT DO NOTHING`, [owner,b.planId]);
    } else if (b.action === "pay" || b.action === "undo") {
      if (!uuid(b.planId) || !Number.isInteger(b.index)) invalid();
      if (b.index < 0) invalid();
      const lockPlan = `WITH changed AS (
        UPDATE gh_plans SET body=(body::jsonb || '{"hasActivity":true}'::jsonb)::text
        WHERE owner=? AND id=? AND (body::jsonb->>'count')::int>? RETURNING owner,id
      ) `;
      await q(lockPlan + (b.action === "undo"
        ? "DELETE FROM gh_paid USING changed WHERE gh_paid.owner=changed.owner AND plan=changed.id AND idx=?"
        : "INSERT INTO gh_paid SELECT owner,id,? FROM changed ON CONFLICT DO NOTHING"),
        [owner,b.planId,b.index,b.index]);
    } else if (b.action === "read") {
      const plans = (
        await q("SELECT body FROM gh_plans WHERE owner=?", [owner])
      ).map((r) => JSON.parse(r.body));
      const paid = (
        await q("SELECT plan,idx FROM gh_paid WHERE owner=?", [owner])
      ).map((r) => r.plan + ":" + r.idx);
      return send(200, { plans, paid });
    } else invalid();
    send(200, {});
  } catch (e) {
    send(e.status || 503, {
      error: e.status
        ? e.message
        : "اتصال به پایگاه داده برقرار نشد. دوباره تلاش کنید.",
    });
  }
}
