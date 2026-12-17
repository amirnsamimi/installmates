import { generateKeyPairSync, createPrivateKey, sign } from "node:crypto";
import { due, key, today } from "../public/calendar.js";

export function validEndpoint(value) {
  try {
    const u = new URL(value);
    return value.length <= 2048 && u.protocol === "https:" && !u.port &&
      !u.username && !u.password && !u.hash &&
      (["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com"].includes(u.hostname)
        || u.hostname.endsWith(".push.apple.com") || u.hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}

export async function identity(q) {
  let [row] = await q("SELECT jwk FROM gh_push_identity WHERE id=1");
  if (!row) {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    [row] = await q("INSERT INTO gh_push_identity VALUES(1,?) ON CONFLICT(id) DO UPDATE SET id=1 RETURNING jwk",
      [JSON.stringify(privateKey.export({ format: "jwk" }))]);
  }
  const jwk = JSON.parse(row.jwk);
  const bytes = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x,"base64url"), Buffer.from(jwk.y,"base64url")]);
  return { jwk, publicKey: bytes.toString("base64url") };
}

export function hasDue(plans, paid, day) {
  const settled = new Set(paid.map(p => p.plan + ":" + p.idx));
  for (const { body } of plans) {
    const p = JSON.parse(body);
    for (let i=0; i<p.count; i++) {
      const date = key(due(p,i));
      if (date > day) break;
      if (date === day && !settled.has(p.id + ":" + i)) return true;
    }
  }
  return false;
}

async function notify(endpoint, identity, subject) {
  if (!validEndpoint(endpoint)) return 410;
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const token = encode({typ:"JWT",alg:"ES256"}) + "." + encode({
    aud:new URL(endpoint).origin, exp:Math.floor(Date.now()/1000)+3600, sub:subject
  });
  const signature = sign("sha256", Buffer.from(token), {
    key:createPrivateKey({key:identity.jwk,format:"jwk"}), dsaEncoding:"ieee-p1363"
  }).toString("base64url");
  const r = await fetch(endpoint, {method:"POST", redirect:"error", signal:AbortSignal.timeout(4500),
    headers:{TTL:"3600", Topic:"installmate-due", Authorization:"vapid t="+token+"."+signature+", k="+identity.publicKey}});
  return r.status;
}

export async function dispatch(q, subject) {
  const day = key(today()), now = Date.now(), lease = now + 300000;
  const devices = await q(`WITH candidates AS (
    SELECT d.endpoint FROM gh_push_devices d JOIN gh_sessions s ON s.token=d.session
    WHERE s.expires>? AND d.checked_day<>? AND d.retry_after<? ORDER BY d.retry_after,d.endpoint
    LIMIT 12 FOR UPDATE OF d SKIP LOCKED)
    UPDATE gh_push_devices d SET retry_after=? FROM candidates c WHERE d.endpoint=c.endpoint
    RETURNING d.endpoint,d.session`,[now,day,now,lease]);
  if (!devices.length) return {checked:0, sent:0};
  const credentials = await identity(q);
  let sent = 0, failed = 0;
  await Promise.all(devices.map(async d => {
    try {
      const [s] = await q("SELECT owner FROM gh_sessions WHERE token=? AND expires>?",[d.session,Date.now()]);
      if (!s) return;
      const plans = await q("SELECT body FROM gh_plans WHERE owner=?",[s.owner]);
      const paid = await q("SELECT plan,idx FROM gh_paid WHERE owner=?",[s.owner]);
      if (!hasDue(plans,paid,day)) {
        return; // The lease allows another check for payments scheduled later today.
      }
      const status = await notify(d.endpoint,credentials,subject);
      if (status===404 || status===410) {
        await q("DELETE FROM gh_push_devices WHERE endpoint=? AND session=?",[d.endpoint,d.session]);
        return;
      }
      if (status < 200 || status >= 300) throw Error("Push rejected");
      sent++;
      await q("UPDATE gh_push_devices SET checked_day=?,retry_after=0 WHERE endpoint=? AND session=? AND retry_after=?",
        [day,d.endpoint,d.session,lease]);
    } catch { failed++; }
  }));
  return {checked:devices.length,sent,failed};
}
