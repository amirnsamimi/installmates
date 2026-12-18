import {
  today,
  months,
  fa,
  digits,
  due,
  length,
  key,
  greg,
} from "./calendar.js";
const $ = (s) => document.querySelector(s),
  root = $("#app");
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const initial = today();
$("#date").textContent =
  fa(initial[2]) +
  " " +
  months[initial[1] - 1] +
  " " +
  fa(initial[0]).replace(/٬/g, "");
let user = JSON.parse(localStorage.getItem("gh-user")),
  register = false,
  screen = "dashboard",
  selectedPlan = "",
  tab = "month",
  year = initial[0],
  month = initial[1],
  status = "",
  timer,
  offset = 0;
const empty = () => ({ plans: [], paid: [], queue: [] }),
  cache = (id) => "gh-data-" + id;
const load = (id) => JSON.parse(localStorage.getItem(cache(id))) || empty();
const save = (id, data) =>
  localStorage.setItem(cache(id), JSON.stringify(data));
const locked = (id, fn) => navigator.locks.request("gh-write-" + id, fn);
function msg(s) {
  $("#message").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#message").textContent = ""), 7000);
}
async function api(body) {
  const r = await fetch("/api/ledger", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json();
  if (!r.ok) throw Object.assign(Error(data.error), { status: r.status });
  return data;
}
function apply(state, op) {
  if (op.action === "create" && !state.plans.some((p) => p.id === op.plan.id))
    state.plans.push(op.plan);
  if (["pay","undo","settle"].includes(op.action)) {
    const plan = state.plans.find(p => p.id === op.planId);
    if (plan) plan.hasActivity = true;
  }
  if (op.action === "deletePlan") {
    state.plans = state.plans.filter(p => p.id !== op.planId);
    state.paid = state.paid.filter(k => !k.startsWith(op.planId + ":"));
  }
  if (op.action === "settle") {
    const plan = state.plans.find(p => p.id === op.planId);
    const paid = new Set(state.paid);
    for (let i=0; plan && i<plan.count; i++) paid.add(plan.id + ":" + i);
    state.paid = [...paid];
  }
  if (op.action === "undo") state.paid = state.paid.filter(k => k !== op.planId + ":" + op.index);
  if (op.action === "pay") {
    const k = op.planId + ":" + op.index;
    if (!state.paid.includes(k)) state.paid.push(k);
  }
}
async function enqueue(op) {
  const id = user.id;
  await locked(id, () => {
    const s = load(id);
    apply(s, op);
    s.queue.push({ ...op, opId: crypto.randomUUID() });
    save(id, s);
  });
  draw();
  sync();
}
async function sync() {
  if (!user || !navigator.onLine) {
    indicate();
    return;
  }
  const id = user.id;
  await navigator.locks.request(
    "gh-sync-" + id,
    { ifAvailable: true },
    async (lock) => {
      if (!lock) return;
      try {
        for (const op of load(id).queue) {
          await api({ ...op, owner: id });
          await locked(id, () => {
            const s = load(id);
            s.queue = s.queue.filter((x) => x.opId !== op.opId);
            save(id, s);
          });
        }
        const fresh = await api({ action: "read", owner: id });
        await locked(id, () => {
          if (user?.id !== id) return;
          const queue = load(id).queue;
          queue.forEach((op) => apply(fresh, op));
          save(id, { ...fresh, queue });
        });
        status = "";
      } catch (e) {
        status =
          e.status === 401
            ? "ورود دوباره لازم است"
            : "ارتباط با سرور برقرار نشد";
      }
      if (user?.id === id && !$("dialog[open]")) draw();
    },
  );
}
function indicate() {
  if ($("#sync") && user) {
    const n = load(user.id).queue.length;
    $("#sync").textContent = [
      !navigator.onLine ? "آفلاین" : status || "آنلاین",
      n ? fa(n) + " تغییر در انتظار ارسال" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
}
function auth() {
  screen = "dashboard";
  selectedPlan = "";
  root.innerHTML =
    '<div class="auth"><div class="form"><h1>' +
    (register ? "ساخت حساب" : "ورود به دفتر قسط") +
    '</h1><form id="auth"><label for="email">ایمیل</label><input id="email" type="email" dir="ltr" autocomplete="username" required><label for="pw">گذرواژه</label><input id="pw" type="password" dir="ltr" minlength="10" maxlength="128" autocomplete="' +
    (register ? "new-password" : "current-password") +
    '" required><small>حداقل ۱۰ نویسه</small><button class="primary">' +
    (register ? "ساخت حساب" : "ورود") +
    '</button></form><button class="link" id="switch">' +
    (register ? "حساب دارید؟ وارد شوید" : "حساب ندارید؟ ثبت‌نام کنید") +
    '</button></div><aside class="cover"><div class="sheet" aria-hidden="true"><small>روز سررسید</small><b>۲۵</b></div><h2>دفتر شخصی اقساط شما</h2><p>سررسیدها، پرداخت‌ها و ماندهٔ اقساط را یک‌جا ببینید.</p></aside></div>';
  $("#switch").onclick = () => {
    register = !register;
    auth();
  };
  $("#auth").onsubmit = async (e) => {
    e.preventDefault();
    const button = e.submitter;
    button.disabled = true;
    try {
      const u = await api({
        action: register ? "register" : "login",
        email: $("#email").value,
        password: $("#pw").value,
      });
      user = u;
      localStorage.setItem("gh-user", JSON.stringify(u));
      status = "";
      draw();
      sync();
    } catch (e) {
      msg(
        e.message && e.status
          ? e.message
          : "ورود به حساب به اینترنت نیاز دارد.",
      );
    } finally {
      button.disabled = false;
    }
  };
}
const options = (a, v) =>
  a
    .map(
      ([id, n]) =>
        '<option value="' +
        id +
        '" ' +
        (id === v ? "selected" : "") +
        ">" +
        n +
        "</option>",
    )
    .join("");
function configureReminderButton(button, owner) {
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return;
  const setting = "gh-reminders-" + owner;
  const active = localStorage.getItem(setting) === "on" && Notification.permission === "granted";
  button.hidden = false;
  button.textContent = active ? "خاموش کردن یادآور" : "یادآور سررسید";
  button.title = "یادآوری اقساط پرداخت‌نشده در روز سررسید";
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (!active && await Notification.requestPermission() !== "granted") {
        msg("برای یادآوری، مجوز اعلان را در تنظیمات مرورگر فعال کنید.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (active) {
        if (sub) {
          await api({action:"disablePush", owner, endpoint:sub.endpoint});
          await sub.unsubscribe();
        }
        localStorage.removeItem(setting);
      } else {
        const {key} = await api({action:"pushKey", owner});
        const bytes = Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
        sub ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        await api({action:"enablePush", owner, endpoint:sub.endpoint});
        localStorage.setItem(setting,"on");
      }
      msg(active ? "یادآور خاموش شد." : "یادآور سررسید برای این دستگاه فعال شد.");
      draw();
    } catch { msg("تنظیم یادآور انجام نشد. اتصال و مجوز اعلان را بررسی کنید."); }
    finally { button.disabled = false; }
  };
}

const sections = { dashboard: "داشبورد", list: "فهرست اقساط", reports: "گزارش‌ها" };
function openMenu() {
  const d = $("dialog");
  d.className = "drawer";
  d.setAttribute("aria-label","منوی اصلی");
  d.innerHTML = '<button id="closeMenu">بستن منو ×</button>' +
    Object.entries(sections).map(([v,n])=>'<button data-section="'+v+'">'+n+'</button>').join("");
  d.onclose = () => { d.className=""; d.removeAttribute("aria-label"); };
  $("#closeMenu").onclick = () => d.close();
  d.querySelectorAll("[data-section]").forEach(b=>b.onclick=()=>{
    screen=b.dataset.section; offset=0; draw(); $("#menu").focus();
  });
  d.showModal();
}
function dashboard(state, paid) {
  if (!state.plans.length) return '<section class="panel"><h2>هنوز وامی ثبت نشده است</h2><p>برای شروع، ثبت اقساط را انتخاب کنید.</p></section>';
  return '<section class="loans">' + state.plans.map(p=>{
    const total = BigInt(p.amount) * BigInt(p.count);
    let remaining = total;
    for(let i=0;i<p.count;i++) if(paid.has(p.id+":"+i)) remaining -= BigInt(p.amount);
    return '<button class="loan" data-plan="'+esc(p.id)+'"><strong>'+esc(p.title)+'</strong><span>ماندهٔ پرداخت</span><b>'+fa(remaining)+' ریال</b><small>کل وام: '+fa(total)+' ریال</small></button>';
  }).join("") + '</section>';
}
function draw() {
  if (!user) {
    auth();
    return;
  }
  const s = load(user.id),
    paid = new Set(s.paid),
    rows = [],
    now = key(today());
  const plan = s.plans.find(p => p.id === selectedPlan);
  if (screen === "details" && !plan) { screen = "dashboard"; selectedPlan = ""; }
  let total = 0n,
    settled = 0n;
  for (const p of s.plans)
    for (let i = 0; i < p.count; i++) {
      const date = due(p, i),
        done = paid.has(p.id + ":" + i);
      if (
        screen === "details" ? p.id !== selectedPlan : screen === "list" ? false : tab === "pending"
          ? done
          : date[0] !== year || (tab === "month" && date[1] !== month)
      )
        continue;
      total += BigInt(p.amount);
      if (done) settled += BigInt(p.amount);
      rows.push({ p, i, date, done, sort: key(date) });
    }
  rows.sort(
    (a, b) =>
      a.sort.localeCompare(b.sort) || a.p.title.localeCompare(b.p.title, "fa"),
  );
  offset = Math.min(
    offset,
    Math.max(0, Math.floor((rows.length - 1) / 30) * 30),
  );
  const cards = [
    ["ماندهٔ پرداخت", total - settled],
    ["پرداخت‌شده", settled],
    ["مجموع اقساط", total],
  ];
  const labels = {
    month: "ماهانه",
    year: "سالانه",
    pending: "در انتظار پرداخت",
  };
  root.innerHTML =
    '<div class="top"><div><button id="menu" aria-haspopup="dialog" aria-label="باز کردن منو">☰ منو</button><h1>' + esc(screen === "details" ? s.plans.find(p=>p.id===selectedPlan)?.title || "جزئیات" : sections[screen]) + '</h1><span id="sync"></span></div><div class="actions"><button id="new" class="primary">＋ ثبت اقساط</button><button id="push" hidden></button><button id="exit">' +
    (status.includes("ورود") ? "ورود دوباره" : "خروج") +
    ('</button></div></div>') + (screen === 'dashboard' ? dashboard(s,paid) : (screen === 'reports' ? '<nav aria-label="گزارش‌ها">' +
    Object.entries(labels)
      .map(
        ([v, n]) =>
          '<button data-tab="' +
          v +
          '" aria-pressed="' +
          (v === tab) +
          '">' +
          n +
          "</button>",
      )
      .join("") +
    '</nav><div class="period">' +
    (tab === "pending"
      ? "همهٔ سررسیدهای پرداخت‌نشده"
      : (tab === "month"
          ? '<select id="month" aria-label="ماه">' +
            options(
              months.map((n, i) => [i + 1, n]),
              month,
            ) +
            "</select>"
          : "") +
        '<input id="year" type="text" inputmode="numeric" aria-label="سال شمسی" value="' +
        fa(year).replace(/٬/g, "") +
        '">') +
    '</div>' : '') + '<div class="stats">' +
    cards
      .map(
        ([n, v]) =>
          '<div class="card"><small>' +
          n +
          "</small><b>" +
          fa(v) +
          "</b><small>ریال</small></div>",
      )
      .join("") +
    '</div><section class="panel"><h2>ریز اقساط · ' +
    fa(rows.length) +
    "</h2>" +
    rows
      .slice(offset, offset + 30)
      .map(
        ({ p, i, date, done, sort }) =>
          '<div class="row"><div><strong>' +
          esc(p.title) +
          "</strong><small>قسط " +
          fa(i + 1) +
          " از " +
          fa(p.count) +
          " · " +
          fa(date[2]) +
          " " +
          months[date[1] - 1] +
          " " +
          fa(date[0]).replace(/٬/g, "") +
          '</small><small dir="ltr">' +
          greg(date) +
          '</small></div><div class="amt"><b>' +
          fa(p.amount) +
          ' ریال</b><small class="' +
          (done ? "paid" : "tag") +
          '">' +
          (done
            ? "پرداخت‌شده"
            : sort < now
              ? "عقب‌افتاده"
              : sort === now
                ? "سررسید امروز"
                : "در انتظار پرداخت") +
          "</small></div>" +
          (done
            ? '<button data-undo="true" data-pay="' + p.id + ":" + i + '">لغو پرداخت</button>'
            : '<button data-pay="' + p.id + ":" + i + '">ثبت پرداخت</button>') +
          "</div>",
      )
      .join("") +
    (rows.length
      ? ""
      : '<p class="muted">قسطی برای این گزارش ثبت نشده است.</p>') +
    (rows.length > 30
      ? '<div class="actions"><button id="prev" ' +
        (!offset ? "disabled" : "") +
        '>قبلی</button><button id="next" ' +
        (offset + 30 >= rows.length ? "disabled" : "") +
        ">بعدی</button></div>"
      : "") +
    "</section>") + "<dialog></dialog>";
  if (screen === "details") {
    const balance = total - settled;
    $(".stats").insertAdjacentHTML("afterend",
      '<div class="actions loan-actions"><button id="settle" ' + (balance === 0n ? "disabled" : "") +
      '>تسویه حساب</button><button id="deletePlan">حذف وام</button></div>');
    if (!plan.hasActivity && settled === 0n) {
      const edit = document.createElement("button");
      edit.id = "editPlan";
      edit.textContent = "ویرایش وام";
      $(".loan-actions").prepend(edit);
      edit.onclick = () => form(plan);
    }
    $("#settle").onclick = () => confirmLoanAction(plan, balance, "settle");
    $("#deletePlan").onclick = () => confirmLoanAction(plan, balance, "deletePlan");
  }
  $("#menu").onclick = () => openMenu();
  root.querySelectorAll("[data-plan]").forEach(b=>b.onclick=()=>{selectedPlan=b.dataset.plan; screen="details"; offset=0; draw();});
  indicate();
  root.querySelectorAll("[data-tab]").forEach(
    (b) =>
      (b.onclick = () => {
        tab = b.dataset.tab;
        offset = 0;
        draw();
      }),
  );
  if ($("#year"))
    $("#year").onchange = (e) => {
      const y = Number(digits(e.target.value));
      if (Number.isInteger(y) && y >= 1300 && y < 2000) year = y;
      offset = 0;
      draw();
    };
  if ($("#month"))
    $("#month").onchange = (e) => {
      month = +e.target.value;
      offset = 0;
      draw();
    };
  if ($("#next")) {
    $("#next").onclick = () => {
      offset += 30;
      draw();
    };
    $("#prev").onclick = () => {
      offset -= 30;
      draw();
    };
  }
  configureReminderButton($("#push"), user.id);
  $("#new").onclick = () => form();
  $("#exit").onclick = async () => {
    if (status.includes("ورود")) {
      localStorage.removeItem("gh-reminders-" + user.id);
      user = null;
      localStorage.removeItem("gh-user");
      auth();
      return;
    }
    if (load(user.id).queue.length) {
      msg("پیش از خروج باید تغییرات همگام شوند.");
      sync();
      return;
    }
    try {
      await api({ action: "logout" });
      localStorage.removeItem("gh-reminders-" + user.id);
      localStorage.removeItem(cache(user.id));
      localStorage.removeItem("gh-user");
      user = null;
      register = false;
      auth();
    } catch {
      msg("برای خروج امن دوباره به اینترنت وصل شوید.");
    }
  };
  root.querySelectorAll("[data-pay]").forEach(
    (b) =>
      (b.onclick = () => {
        const [planId, i] = b.dataset.pay.split(":");
        const p = s.plans.find((x) => x.id === planId);
        const d = $("dialog");
        d.innerHTML =
          "<h2>" + (b.dataset.undo ? "لغو پرداخت" : "ثبت پرداخت") + "</h2><p>" +
          esc(p.title) +
          " · قسط " +
          fa(+i + 1) +
          " · " +
          fa(p.amount) +
          ' ریال</p><div class="actions"><button id="ok" class="primary">تأیید</button><button id="cancel">انصراف</button></div>';
        d.showModal();
        $("#cancel").onclick = () => d.close();
        $("#ok").onclick = () =>
          enqueue({ action: b.dataset.undo ? "undo" : "pay", planId, index: +i }).catch(() =>
            msg("ذخیرهٔ پرداخت ممکن نشد."),
          );
      }),
  );
}
function confirmLoanAction(plan, balance, action) {
  const deleting = action === "deletePlan";
  const label = deleting ? "حذف وام" : "تسویه حساب";
  const d = $("dialog");
  d.innerHTML = '<h2 id="loanActionTitle"></h2><p id="loanWarning"></p><div class="actions"><button id="cancel" autofocus>انصراف</button><button id="approve"></button></div>';
  d.setAttribute("aria-labelledby","loanActionTitle");
  $("#loanActionTitle").textContent = label + " · " + plan.title;
  $("#loanWarning").textContent = deleting
    ? "تمام اقساط و سوابق پرداخت این وام حذف می‌شوند. این کار قابل بازگشت نیست."
    : "ماندهٔ وام " + fa(balance) + " ریال است. همهٔ اقساط باقی‌مانده به‌عنوان پرداخت‌شده ثبت شوند؟";
  $("#cancel").onclick = () => d.close();
  const approve = $("#approve");
  approve.textContent = deleting ? "بله، حذف وام" : "بله، ثبت تسویه";
  approve.onclick = async () => {
    approve.disabled = true;
    try { await enqueue({action, planId:plan.id}); }
    catch { approve.disabled = false; msg("ذخیرهٔ تغییرات ممکن نشد."); }
  };
  d.showModal();
}
function form(existing) {
  const [y, m, day] = existing ? existing.first.split("/").map(Number) : today(),
    d = $("dialog");
  d.innerHTML =
    '<form id="plan"><h2>ثبت برنامهٔ اقساط</h2><label for="title">عنوان</label><input id="title" maxlength="100" required placeholder="مثلاً وام مسکن"><label for="amount">مبلغ هر قسط (ریال)</label><input id="amount" inputmode="numeric" required><label for="yy">اولین سررسید شمسی</label><div class="trio"><input id="yy" aria-label="سال" inputmode="numeric" value="' +
    y +
    '"><select id="mm" aria-label="ماه">' +
    options(
      months.map((n, i) => [i + 1, n]),
      m,
    ) +
    '</select><input id="dd" aria-label="روز" inputmode="numeric" value="' +
    day +
    '"></div><div class="grid"><div><label for="interval">فاصله (ماه)</label><input id="interval" inputmode="numeric" value="۱"></div><div><label for="count">تعداد اقساط</label><input id="count" inputmode="numeric" value="۱۲"></div></div><small>در ماه‌های کوتاه‌تر، سررسید به آخرین روز ماه منتقل می‌شود.</small><p id="err" role="alert"></p><div class="actions"><button class="primary">ذخیرهٔ برنامه</button><button type="button" id="cancel">انصراف</button></div></form>';
  if (existing) {
    $("#plan h2").textContent = "ویرایش وام";
    for (const field of ["title","amount","interval","count"]) $("#"+field).value = existing[field];
  }
  d.showModal();
  $("#cancel").onclick = () => d.close();
  $("#plan").onsubmit = async (e) => {
    e.preventDefault();
    const num = (id) => Number(digits($(id).value)),
      a = num("#yy"),
      b = num("#mm"),
      c = num("#dd"),
      count = num("#count"),
      interval = num("#interval"),
      amount = digits($("#amount").value).replace(/[٬,\s]/g, ""),
      title = $("#title").value.trim();
    if (
      !title ||
      ![a, c, count, interval].every(Number.isInteger) ||
      a < 1300 ||
      a > 1600 ||
      c < 1 ||
      c > length(a, b) ||
      count < 1 ||
      count > 360 ||
      interval < 1 ||
      interval > 12 ||
      !/^\d{1,15}$/.test(amount) ||
      +amount <= 0
    ) {
      $("#err").textContent =
        "عنوان، تاریخ و مبلغ را بررسی کنید. تعداد باید بین ۱ تا ۳۶۰ و فاصله بین ۱ تا ۱۲ ماه باشد.";
      return;
    }
    try {
      const plan = {id:existing?.id || crypto.randomUUID(), title, amount,
        first:key([a,b,c]), count, interval};
      if (existing) {
        if (!navigator.onLine || load(user.id).queue.length) {
          $("#err").textContent = "برای ویرایش، ابتدا به اینترنت وصل شوید و منتظر همگام‌سازی بمانید.";
          return;
        }
        const owner = user.id;
        await api({action:"edit", owner, plan});
        await locked(owner, () => {
          const state = load(owner);
          const index = state.plans.findIndex(p => p.id === plan.id);
          if (index >= 0) state.plans[index] = plan;
          save(owner,state);
        });
        draw();
        sync();
      } else await enqueue({action:"create", plan});
      msg("برنامهٔ اقساط ذخیره شد.");
    } catch (e) {
      $("#err").textContent = e.status ? e.message : "فضای ذخیره‌سازی دستگاه را بررسی کنید.";
    }
  };
}
window.addEventListener("online", sync);
window.addEventListener("offline", indicate);
window.addEventListener("storage", (e) => {
  if (e.key === "gh-user") location.reload();
  else if (user && e.key === cache(user.id) && !$("dialog[open]")) draw();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) sync();
});
setInterval(sync, 60000);
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => msg("نصب حالت آفلاین ممکن نشد."));
draw();
sync();
