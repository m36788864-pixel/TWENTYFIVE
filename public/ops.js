/* ============================================================
   TWENTYFIVE — OPS CENTER (CLIENT)
   ============================================================ */
(() => {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const state = {
    session: null,
    config: null,
    view: "home",
    att: null,
    act: null,
    del: null,
    fines: null,
    summary: null,
    plan: null,
    notify: null,
    attDraft: {},
    attNoteDraft: {},
    actDraft: {},
    delDraft: {},
    attSearch: "",
    actSearch: "",
    delSearch: "",
    countdownTimer: null,
    clearChannels: new Set(),
    planUi: { step: 0, arrowMode: false, arrowFrom: "", drag: null, playTimer: null },
    events: null
  };

  const CHANNEL_ICON = {
    attendance: "✅", activity: "🎯", delivery: "📦", fine: "💸",
    summary: "📊", plan: "🗺️", alert: "🔔"
  };

  /* ---------------- helpers ---------------- */
  const esc = (v) => String(v === undefined || v === null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => Number(v || 0).toLocaleString("th-TH");
  const fmtDate = (v) => {
    if (!v) return "-";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return d.toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric" });
  };
  const fmtDateTime = (v) => {
    if (!v) return "-";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return d.toLocaleString("th-TH", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  };
  const bkkDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const monthNow = () => bkkDate().slice(0, 7);
  const dateTimeLocal = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  async function api(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      showLogin(data.error || "กรุณาเข้าสู่ระบบก่อน");
      throw new Error(data.error || "กรุณาเข้าสู่ระบบก่อน");
    }
    if (!res.ok) throw new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
    return data;
  }

  function setMsg(el, text, ok) {
    if (!el) return;
    el.textContent = text || "";
    el.className = "message" + (text ? (ok ? " ok" : " bad") : "");
  }
  function toast(title, text, icon) {
    const wrap = $("#toasts");
    if (!wrap) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = `<span class="t-icon">${esc(icon || "🔔")}</span><div><b>${esc(title)}</b><span>${esc(text || "")}</span></div>`;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translateY(8px)"; setTimeout(() => el.remove(), 300); }, 4200);
  }
  async function copyText(text) {
    const value = String(text || "");
    if (!value.trim()) { toast("ไม่มีข้อความให้คัดลอก", "", "ℹ️"); return false; }
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
    }
    toast("คัดลอกแล้ว", "วางต่อใน Discord ได้เลย", "📋");
    return true;
  }
  const statusLabel = (list, value) => (list || []).find((x) => x.value === value)?.label || value || "";
  const memberAvatar = (member) => {
    const initial = esc(String(member && member.name || "25").trim().charAt(0).toUpperCase() || "2");
    return `<span class="mini-avatar">${member && member.image ? `<img src="${esc(member.image)}" alt="">` : initial}</span>`;
  };
  const debounce = (fn, ms) => {
    let timer = null;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
  };
  function noticeInfo(notice) {
    if (!notice) return { ok: false, title: "ยังไม่ได้ส่ง", text: "ไม่พบผลการส่ง" };
    if (notice.status === "skipped") return { ok: false, title: "ยังไม่ได้ส่ง", text: "ช่องนี้ยังไม่ได้ตั้ง Webhook — ใช้ปุ่มคัดลอกแทนได้" };
    if (notice.ok) return { ok: true, title: "ส่งเข้า Discord แล้ว", text: notice.channelLabel || "" };
    return { ok: false, title: "ส่งไม่สำเร็จ", text: notice.error || "ตรวจสอบการตั้งค่า Webhook" };
  }

  /* ---------------- auth / boot ---------------- */
  function showLogin(message) {
    $("#app-view").hidden = true;
    $("#login-view").hidden = false;
    if (message) setMsg($("#ops-login-msg"), message, false);
  }
  function showApp() {
    $("#login-view").hidden = true;
    $("#app-view").hidden = false;
  }

  $("#ops-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    setMsg($("#ops-login-msg"), "กำลังเข้าสู่ระบบ...", true);
    try {
      await api("/api/gang/login", {
        method: "POST",
        body: JSON.stringify({ name: form.elements.name.value, password: form.elements.password.value })
      });
      await boot();
    } catch (err) {
      setMsg($("#ops-login-msg"), err.message, false);
    } finally {
      button.disabled = false;
    }
  });
  $("#ops-logout").addEventListener("click", async () => {
    try { await api("/api/gang/logout", { method: "POST" }); } catch {}
    if (state.events) { try { state.events.close(); } catch {} state.events = null; }
    state.session = null;
    showLogin("ออกจากระบบแล้ว");
  });

  async function loadConfig() {
    state.config = await api("/api/ops/config");
    const actor = state.session && state.session.actor;
    if (actor) {
      $("#ops-head-name").textContent = actor.name || "MEMBER";
      $("#ops-user-name").textContent = actor.name || "MEMBER";
      $("#ops-user-role").textContent = actor.roleLabel || actor.role || "MEMBER";
      $("#ops-user-role").className = `role-badge ${actor.role || "member"}`;
      $("#ops-avatar").textContent = String(actor.name || "25").trim().charAt(0).toUpperCase() || "2";
    }
    return state.config;
  }

  async function boot() {
    try {
      const session = await api("/api/gang/session");
      if (!session.authenticated) { showLogin(); return; }
      state.session = session;
      await loadConfig();
      showApp();
      connectEvents();
      renderView();
    } catch (err) {
      showLogin(err.message);
    }
  }

  function connectEvents() {
    if (state.events || typeof EventSource === "undefined") return;
    try {
      const refresh = debounce(async (data) => {
        if (data.type === "ops:config") {
          try { await loadConfig(); } catch {}
        }
        if (state.view === "notify") renderNotify();
        else if (state.view === "home") renderHome();
      }, 500);
      state.events = new EventSource("/api/gang/events");
      state.events.onmessage = (event) => {
        let data = null;
        try { data = JSON.parse(event.data); } catch { return; }
        if (!data || !String(data.type || "").startsWith("ops:")) return;
        if (state.view === "notify" || state.view === "home") refresh(data);
      };
    } catch {}
  }

  /* ---------------- navigation ---------------- */
  const VIEW_LABEL = {
    home: "OVERVIEW", attendance: "ATTENDANCE", activity: "ACTIVITY",
    delivery: "DELIVERY", fine: "FINES", summary: "SUMMARY", plan: "PLAN", notify: "NOTIFY"
  };
  $$("#ops-nav button").forEach((button) => {
    button.addEventListener("click", () => go(button.dataset.view));
  });
  $$("[data-goto]").forEach((button) => {
    button.addEventListener("click", () => go(button.dataset.goto));
  });
  function go(view) {
    if (!VIEW_LABEL[view]) return;
    state.view = view;
    $$("#ops-nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    $$(".view").forEach((v) => { v.hidden = v.id !== `view-${view}`; });
    $("#ops-eyebrow").textContent = VIEW_LABEL[view];
    if (state.countdownTimer) { clearInterval(state.countdownTimer); state.countdownTimer = null; }
    renderView();
  }
  function renderView() {
    if (state.view === "home") return renderHome();
    if (state.view === "attendance") return renderAttendance();
    if (state.view === "activity") return renderActivity();
    if (state.view === "delivery") return renderDelivery();
    if (state.view === "fine") return renderFines();
    if (state.view === "summary") return renderSummary();
    if (state.view === "plan") return renderPlan();
    if (state.view === "notify") return renderNotify();
  }

  /* ---------------- home ---------------- */
  async function renderHome() {
    const el = $("#view-home");
    el.classList.add("loading");
    try {
      const data = await api(`/api/ops/overview?date=${encodeURIComponent(bkkDate())}`);
      $("#home-banner").innerHTML = `
        <div class="banner-main">
          <span class="banner-pill">📢 ประกาศ</span>
          <h2>${esc(data.announcement)}</h2>
        </div>
        <p class="banner-sub">วันที่ ${esc(fmtDate(data.date))} · ข้อมูลสดจากระบบ OPS</p>`;
      const t = data.totals || {};
      $("#home-stats").innerHTML = [
        statCard("เช็คชื่อวันนี้", `${num(t.attendance)}/${num(t.members)}`, "คนที่เช็คแล้ว"),
        statCard("กิจกรรมวันนี้", `${num(t.activityIn)} เข้า`, `ไม่เข้า ${num(t.activityOut)}`),
        statCard("ส่งของวันนี้", `${num(t.delivery)}/${num(t.members)}`, "คนที่ส่งแล้ว"),
        statCard("ค่าปรับค้างจ่าย", `฿${num(t.fineDue)}`, `คนค้าง ${num(t.fineCount)}`),
        statCard("คนโดนเตือน", num(t.warnings), "รายการล่าสุด")
      ].join("");
      $("#home-rounds").innerHTML = data.rounds.length
        ? data.rounds.map((r) => `<div class="plan-step-chip"><span>${esc(r.label)} · ${esc(r.time)}</span><span><span class="badge ok">เข้า ${num(r.in)}</span> <span class="badge bad">ไม่เข้า ${num(r.out)}</span> <span class="badge info">ลา ${num(r.leave)}</span></span></div>`).join("")
        : `<div class="empty">ยังไม่มีรอบกิจกรรม</div>`;
      $("#home-warnings").innerHTML = data.warnings.length
        ? data.warnings.map((w) => `<div class="plan-step-chip"><span><b>${esc(w.name)}</b><br><small class="muted">${esc(w.title)} · ${esc(w.detail)}</small></span><span class="badge bad">เตือน</span></div>`).join("")
        : `<div class="empty">ยังไม่มีรายการเตือน</div>`;
      startCountdown(data.nextMeetAt);
    } catch (err) {
      $("#home-banner").innerHTML = `<div class="empty">${esc(err.message)}</div>`;
    } finally {
      el.classList.remove("loading");
    }
  }
  function statCard(label, value, sub, cls) {
    return `<div class="stat ${cls || ""}"><small>${esc(label)}</small><b>${value}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</div>`;
  }
  function startCountdown(iso) {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    const target = new Date(iso).getTime();
    const render = () => {
      const box = $("#home-countdown");
      if (!box) return;
      const diff = Math.max(0, target - Date.now());
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      box.innerHTML = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}<small>${diff ? "ถึงเวลานัดถัดไป" : "ถึงเวลาแล้ว"}</small>`;
    };
    render();
    state.countdownTimer = setInterval(render, 1000);
  }

  /* ---------------- attendance ---------------- */
  async function renderAttendance() {
    if (!state.att) $("#att-date").value = bkkDate();
    const date = $("#att-date").value || bkkDate();
    try {
      const data = await api(`/api/ops/attendance?date=${encodeURIComponent(date)}`);
      state.att = data;
      state.attDraft = {};
      state.attNoteDraft = {};
      $("#att-search").value = state.attSearch;
      renderAttendanceTable();
    } catch (err) { toast("โหลดเช็คชื่อไม่ได้", err.message, "⚠️"); }
  }
  function renderAttendanceTable() {
    const data = state.att;
    if (!data) return;
    const keyword = state.attSearch.toLowerCase();
    const rows = (data.members || []).filter((m) => !keyword || m.name.toLowerCase().includes(keyword));
    if (!rows.length) { $("#att-table").innerHTML = `<div class="empty">ไม่พบสมาชิก</div>`; return; }
    $("#att-table").innerHTML = `<table class="data"><thead><tr><th>สมาชิก</th><th>สถานะ</th><th>หมายเหตุ</th></tr></thead><tbody>${rows.map((m) => {
      const record = (data.records || []).find((r) => String(r.memberId) === String(m.id));
      const value = state.attDraft[m.id] || (record && record.status) || "";
      const note = state.attNoteDraft[m.id] !== undefined ? state.attNoteDraft[m.id] : ((record && record.note) || "");
      return `<tr>
        <td><span class="name-cell">${memberAvatar(m)}<span>${esc(m.name)}<br><small class="muted">${esc(m.roleLabel)}</small></span></span></td>
        <td>${statusGroup("att", m.id, value, data.statuses, data.canEdit ? "" : "disabled")}</td>
        <td><input class="qty-input" style="width:180px" data-att-note="${esc(m.id)}" value="${esc(note)}" placeholder="หมายเหตุ" ${data.canEdit ? "" : "disabled"}></td>
      </tr>`;
    }).join("")}</tbody></table>`;
    const draftCount = Object.values(state.attDraft).filter(Boolean).length;
    $("#att-save-badge").innerHTML = `${draftCount ? `<span class="draft-dot"></span>` : ""} ${draftCount} DRAFT`;
    $$("#att-table [data-ops-status]").forEach((button) => button.addEventListener("click", () => {
      if (!data.canEdit) return;
      state.attDraft[button.dataset.key] = button.dataset.status;
      renderAttendanceTable();
    }));
    $$("#att-table [data-att-note]").forEach((input) => input.addEventListener("input", () => {
      state.attNoteDraft[input.dataset.attNote] = input.value;
    }));
  }
  function statusGroup(kind, key, value, statuses, extra) {
    return `<div class="status-group">${(statuses || []).map((s) =>
      `<button type="button" class="status-btn ${value === s.value ? "active" : ""}" data-ops-status data-kind="${kind}" data-key="${esc(key)}" data-status="${esc(s.value)}" ${extra || ""}>${esc(s.label)}</button>`
    ).join("")}</div>`;
  }
  $("#att-date").addEventListener("change", () => { state.att = null; state.attDraft = {}; renderAttendance(); });
  $("#att-search").addEventListener("input", debounce(() => {
    state.attSearch = $("#att-search").value.trim();
    renderAttendanceTable();
  }, 150));
  $("#att-save").addEventListener("click", async () => {
    const data = state.att;
    if (!data) return;
    const recordOf = (id) => (data.records || []).find((r) => String(r.memberId) === String(id)) || {};
    /* รวมคนที่แก้หมายเหตุด้วย — ไม่ต้องติ๊กสถานะใหม่ถ้ามีสถานะเดิมอยู่แล้ว */
    const ids = new Set([...Object.keys(state.attDraft), ...Object.keys(state.attNoteDraft || {})]);
    const updates = [...ids].map((memberId) => {
      const record = recordOf(memberId);
      return {
        memberId,
        status: state.attDraft[memberId] || record.status || "",
        note: state.attNoteDraft && state.attNoteDraft[memberId] !== undefined ? state.attNoteDraft[memberId] : (record.note || "")
      };
    }).filter((u) => u.status);
    if (!updates.length) { toast("ยังไม่ได้ติ๊กสถานะ", "เลือก มา/สาย/ลา/ขาด ก่อนบันทึก", "ℹ️"); return; }
    try {
      await api("/api/ops/attendance", { method: "PUT", body: JSON.stringify({ date: data.date, updates }) });
      toast("บันทึกเช็คชื่อแล้ว", `${updates.length} รายการ`, "✅");
      state.attNoteDraft = {};
      await renderAttendance();
    } catch (err) { toast("บันทึกไม่สำเร็จ", err.message, "⚠️"); }
  });
  async function attendanceRemind(send) {
    const data = state.att;
    if (!data) return;
    try {
      const result = await api("/api/ops/attendance/remind", { method: "POST", body: JSON.stringify({ date: data.date, send }) });
      if (send) {
        const info = noticeInfo(result.notice);
        toast(info.title, info.text, info.ok ? "📣" : "⚠️");
      } else await copyText(result.text);
    } catch (err) { toast("ดำเนินการไม่สำเร็จ", err.message, "⚠️"); }
  }
  $("#att-copy").addEventListener("click", () => attendanceRemind(false));
  $("#att-send").addEventListener("click", () => attendanceRemind(true));

  /* ---------------- activity ---------------- */
  async function renderActivity() {
    if (!state.act) $("#act-date").value = bkkDate();
    const date = $("#act-date").value || bkkDate();
    try {
      const data = await api(`/api/ops/activities?date=${encodeURIComponent(date)}`);
      state.act = data;
      const select = $("#act-round");
      const keep = select.value;
      select.innerHTML = (data.rounds || []).map((r) => `<option value="${esc(r.id)}">${esc(r.label)} ${esc(r.time)}</option>`).join("");
      if (keep && (data.rounds || []).some((r) => r.id === keep)) select.value = keep;
      state.actDraft = {};
      $("#act-search").value = state.actSearch;
      renderActivityTable();
    } catch (err) { toast("โหลดกิจกรรมไม่ได้", err.message, "⚠️"); }
  }
  function currentActivityStatus(memberId) {
    const data = state.act;
    if (!data) return "";
    const roundId = $("#act-round").value;
    const key = `${roundId}:${memberId}`;
    if (state.actDraft[key]) return state.actDraft[key];
    const record = (data.records || []).find((r) => String(r.memberId) === String(memberId) && String(r.roundId) === String(roundId));
    return record ? record.status : "";
  }
  function renderActivityTable() {
    const data = state.act;
    if (!data) return;
    const roundId = $("#act-round").value;
    const keyword = state.actSearch.toLowerCase();
    const rows = (data.members || []).filter((m) => !keyword || m.name.toLowerCase().includes(keyword));
    const outCount = rows.filter((m) => currentActivityStatus(m.id) === "out").length;
    $("#act-fine-badge").textContent = `ปรับ ${outCount}`;
    $("#act-fine-note").textContent = outCount ? `มี ${outCount} คนไม่เข้า — กด “ปรับคนไม่เข้า” เพื่อสร้างค่าปรับ ฿${num(data.fineAmount)}/คน` : "";
    if (!rows.length) { $("#act-table").innerHTML = `<div class="empty">ไม่พบสมาชิก</div>`; return; }
    $("#act-table").innerHTML = `<table class="data"><thead><tr><th>สมาชิก</th><th>สถานะรอบ ${esc((data.rounds || []).find((r) => r.id === roundId)?.time || "")}</th></tr></thead><tbody>${rows.map((m) => {
      const value = currentActivityStatus(m.id);
      return `<tr><td><span class="name-cell">${memberAvatar(m)}<span>${esc(m.name)}<br><small class="muted">${esc(m.roleLabel)}</small></span></span></td><td>${statusGroup("act", `${roundId}:${m.id}`, value, data.statuses, data.canEdit ? "" : "disabled")}</td></tr>`;
    }).join("")}</tbody></table>`;
    $$("#act-table [data-ops-status]").forEach((button) => button.addEventListener("click", () => {
      if (!data.canEdit) return;
      state.actDraft[button.dataset.key] = button.dataset.status;
      renderActivityTable();
    }));
  }
  $("#act-date").addEventListener("change", () => { state.act = null; state.actDraft = {}; renderActivity(); });
  $("#act-round").addEventListener("change", renderActivityTable);
  $("#act-search").addEventListener("input", debounce(() => { state.actSearch = $("#act-search").value.trim(); renderActivityTable(); }, 150));
  function activityUpdates() {
    const roundId = $("#act-round").value;
    return Object.entries(state.actDraft).filter(([key, status]) => key.startsWith(`${roundId}:`) && status).map(([key, status]) => ({
      roundId, memberId: key.slice(roundId.length + 1), status
    }));
  }
  $("#act-save").addEventListener("click", async () => {
    const data = state.act;
    if (!data) return;
    const updates = activityUpdates();
    if (!updates.length) { toast("ยังไม่ได้ติ๊กสถานะ", "เลือก เข้า/ไม่เข้า/ลา ก่อนบันทึก", "ℹ️"); return; }
    try {
      await api("/api/ops/activities", { method: "PUT", body: JSON.stringify({ date: data.date, updates }) });
      toast("บันทึกกิจกรรมแล้ว", `${updates.length} รายการ`, "🎯");
      state.actDraft = {};
      await renderActivity();
    } catch (err) { toast("บันทึกไม่สำเร็จ", err.message, "⚠️"); }
  });
  $("#act-fine").addEventListener("click", async () => {
    const data = state.act;
    if (!data) return;
    const roundId = $("#act-round").value;
    const memberIds = (data.members || []).filter((m) => currentActivityStatus(m.id) === "out").map((m) => m.id);
    if (!memberIds.length) { toast("ไม่มีคนไม่เข้า", "ติ๊กสถานะ “ไม่เข้า” ก่อน", "ℹ️"); return; }
    if (!confirm(`ปรับค่าปรับ ${memberIds.length} คน × ฿${num(data.fineAmount)} ใช่ไหม?`)) return;
    try {
      const result = await api("/api/ops/activities/fine", { method: "POST", body: JSON.stringify({ date: data.date, roundId, memberIds }) });
      toast("ปรับค่าปรับแล้ว", `สร้างใหม่ ${result.created} รายการ · รวม ฿${num(result.total)}`, "💸");
      state.actDraft = {};
      await renderActivity();
    } catch (err) { toast("ปรับไม่สำเร็จ", err.message, "⚠️"); }
  });
  async function activityRemind(send) {
    const data = state.act;
    if (!data) return;
    try {
      const result = await api("/api/ops/activities/remind", { method: "POST", body: JSON.stringify({ date: data.date, roundId: $("#act-round").value, send }) });
      if (send) {
        const info = noticeInfo(result.notice);
        toast(info.title, info.text, info.ok ? "📣" : "⚠️");
      } else await copyText(result.text);
    } catch (err) { toast("ดำเนินการไม่สำเร็จ", err.message, "⚠️"); }
  }
  $("#act-copy").addEventListener("click", () => activityRemind(false));
  $("#act-send").addEventListener("click", () => activityRemind(true));

  /* ---------------- delivery ---------------- */
  async function renderDelivery() {
    if (!state.del) $("#del-date").value = bkkDate();
    const date = $("#del-date").value || bkkDate();
    try {
      const data = await api(`/api/ops/deliveries?date=${encodeURIComponent(date)}`);
      state.del = data;
      state.delDraft = {};
      $("#del-search").value = state.delSearch;
      $("#del-quota-badge").textContent = `เหล็ก ${num(data.quotas.iron)} · ทองแดง ${num(data.quotas.copper)} · ยา ${num(data.quotas.medicine)}`;
      renderDeliveryTable();
    } catch (err) { toast("โหลดส่งของไม่ได้", err.message, "⚠️"); }
  }
  function deliveryRecord(memberId) {
    return ((state.del && state.del.records) || []).find((r) => String(r.memberId) === String(memberId));
  }
  function deliveryDraft(memberId) {
    if (!state.delDraft[memberId]) {
      const record = deliveryRecord(memberId);
      state.delDraft[memberId] = {
        status: record ? record.status : "",
        counts: record && record.counts ? { ...record.counts } : { ...(state.del.quotas || {}) }
      };
    }
    return state.delDraft[memberId];
  }
  function renderDeliveryTable() {
    const data = state.del;
    if (!data) return;
    const keyword = state.delSearch.toLowerCase();
    const rows = (data.members || []).filter((m) => !keyword || m.name.toLowerCase().includes(keyword));
    if (!rows.length) { $("#del-table").innerHTML = `<div class="empty">ไม่พบสมาชิก</div>`; return; }
    $("#del-table").innerHTML = `<table class="data"><thead><tr><th>สมาชิก</th><th>สถานะ</th><th>เหล็ก</th><th>ทองแดง</th><th>ยา</th></tr></thead><tbody>${rows.map((m) => {
      const rec = deliveryRecord(m.id);
      const draft = state.delDraft[m.id];
      const value = draft ? draft.status : (rec ? rec.status : "");
      const counts = draft ? draft.counts : (rec && rec.counts ? rec.counts : data.quotas);
      return `<tr>
        <td><span class="name-cell">${memberAvatar(m)}<span>${esc(m.name)}<br><small class="muted">${esc(m.roleLabel)}</small></span></span></td>
        <td>${statusGroup("del", m.id, value, data.statuses, data.canEdit ? "" : "disabled")}</td>
        <td><input class="qty-input" type="number" min="0" data-del-count="iron" data-del-member="${esc(m.id)}" value="${esc(counts.iron)}" ${data.canEdit ? "" : "disabled"}></td>
        <td><input class="qty-input" type="number" min="0" data-del-count="copper" data-del-member="${esc(m.id)}" value="${esc(counts.copper)}" ${data.canEdit ? "" : "disabled"}></td>
        <td><input class="qty-input" type="number" min="0" data-del-count="medicine" data-del-member="${esc(m.id)}" value="${esc(counts.medicine)}" ${data.canEdit ? "" : "disabled"}></td>
      </tr>`;
    }).join("")}</tbody></table>`;
    $$("#del-table [data-ops-status]").forEach((button) => button.addEventListener("click", () => {
      if (!data.canEdit) return;
      const draft = deliveryDraft(button.dataset.key);
      draft.status = button.dataset.status;
      renderDeliveryTable();
    }));
    $$("#del-table [data-del-count]").forEach((input) => input.addEventListener("input", () => {
      const draft = deliveryDraft(input.dataset.delMember);
      draft.counts[input.dataset.delCount] = Math.max(0, Number(input.value) || 0);
    }));
  }
  $("#del-date").addEventListener("change", () => { state.del = null; state.delDraft = {}; renderDelivery(); });
  $("#del-search").addEventListener("input", debounce(() => { state.delSearch = $("#del-search").value.trim(); renderDeliveryTable(); }, 150));
  $("#del-save").addEventListener("click", async () => {
    const data = state.del;
    if (!data) return;
    const updates = Object.entries(state.delDraft).filter(([, d]) => d.status).map(([memberId, d]) => ({
      memberId, status: d.status, counts: d.counts
    }));
    if (!updates.length) { toast("ยังไม่ได้ติ๊กสถานะ", "เลือก ส่ง/ไม่ส่ง/ลา ก่อนบันทึก", "ℹ️"); return; }
    try {
      await api("/api/ops/deliveries", { method: "PUT", body: JSON.stringify({ date: data.date, updates }) });
      toast("บันทึกส่งของแล้ว", `${updates.length} รายการ`, "📦");
      await renderDelivery();
    } catch (err) { toast("บันทึกไม่สำเร็จ", err.message, "⚠️"); }
  });
  async function deliveryRemind(send) {
    const data = state.del;
    if (!data) return;
    try {
      const result = await api("/api/ops/deliveries/remind", { method: "POST", body: JSON.stringify({ date: data.date, send }) });
      if (send) {
        const info = noticeInfo(result.notice);
        toast(info.title, info.text, info.ok ? "📣" : "⚠️");
      } else await copyText(result.text);
    } catch (err) { toast("ดำเนินการไม่สำเร็จ", err.message, "⚠️"); }
  }
  $("#del-copy").addEventListener("click", () => deliveryRemind(false));
  $("#del-send").addEventListener("click", () => deliveryRemind(true));

  /* ---------------- fines ---------------- */
  async function renderFines() {
    try {
      const data = await api("/api/ops/fines");
      state.fines = data;
      const t = data.totals || {};
      $("#fine-stats").innerHTML = [
        statCard("ยอดค้างรวม", `฿${num(t.due)}`, `${num(t.count)} รายการ`),
        statCard("จ่ายแล้ว", `฿${num(t.paid)}`, "ยอดรับชำระสะสม"),
        statCard("จำนวนคนค้าง", num(t.people), "คนที่ยังไม่จ่าย")
      ].join("");
      $("#fine-member").innerHTML = (data.members || []).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
      $("#fine-amount").value = state.config && state.config.config ? state.config.config.fineAmount : 20000;
      $("#fine-date").value = $("#fine-date").value || bkkDate();
      const items = data.items || [];
      $("#fine-table").innerHTML = items.length ? `<table class="data"><thead><tr><th>สมาชิก</th><th>สาเหตุ</th><th>จำนวน</th><th>วันที่</th><th>สถานะ</th><th></th></tr></thead><tbody>${items.map((f) => `
        <tr>
          <td><span class="name-cell">${esc(f.memberName)}<br><small class="muted">${esc(f.memberId)}</small></span></td>
          <td>${esc(f.reason)}</td>
          <td class="num">฿${num(f.amount)}</td>
          <td>${esc(f.date || "-")}</td>
          <td><span class="badge ${f.paid ? "ok" : "bad"}">${f.paid ? "จ่ายแล้ว" : "ค้างจ่าย"}</span></td>
          <td>${f.paid ? `<small class="muted">${esc(f.paidByName || "")}</small>` : `<button class="btn ok sm" type="button" data-pay-fine="${esc(f.id)}">จ่ายแล้ว</button>`}</td>
        </tr>`).join("")}</tbody></table>` : `<div class="empty">ยังไม่มีรายการค่าปรับ</div>`;
      $$("#fine-table [data-pay-fine]").forEach((button) => button.addEventListener("click", async () => {
        if (!confirm("ยืนยันว่าจ่ายค่าปรับรายการนี้แล้ว?")) return;
        try {
          await api(`/api/ops/fines/${encodeURIComponent(button.dataset.payFine)}/pay`, { method: "POST" });
          toast("บันทึกการจ่ายแล้ว", "", "💸");
          renderFines();
        } catch (err) { toast("บันทึกไม่สำเร็จ", err.message, "⚠️"); }
      }));
    } catch (err) { toast("โหลดค่าปรับไม่ได้", err.message, "⚠️"); }
  }
  $("#fine-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = {
      memberId: $("#fine-member").value,
      amount: Number($("#fine-amount").value),
      reason: $("#fine-reason").value.trim(),
      date: $("#fine-date").value
    };
    try {
      await api("/api/ops/fines", { method: "POST", body: JSON.stringify(body) });
      setMsg($("#fine-msg"), "เพิ่มรายการแล้ว", true);
      $("#fine-reason").value = "";
      toast("เพิ่มค่าปรับแล้ว", "", "💸");
      renderFines();
    } catch (err) { setMsg($("#fine-msg"), err.message, false); }
  });
  function unpaidText() {
    const items = (state.fines && state.fines.items || []).filter((f) => !f.paid);
    if (!items.length) return "ไม่มีคนค้างจ่าย ✅";
    const by = new Map();
    for (const f of items) {
      const key = String(f.memberId);
      const row = by.get(key) || { name: f.memberName, amount: 0, reasons: [] };
      row.amount += Number(f.amount || 0);
      row.reasons.push(f.reason);
      by.set(key, row);
    }
    return `💸 คนค้างจ่ายค่าปรับ (${by.size} คน)\n${[...by.values()].map((r) => `• ${r.name} — ฿${num(r.amount)} (${r.reasons.join(" · ")})`).join("\n")}`;
  }
  $("#fine-copy").addEventListener("click", () => copyText(unpaidText()));
  $("#fine-send").addEventListener("click", async () => {
    try {
      const result = await api("/api/ops/notify/send", { method: "POST", body: JSON.stringify({ channel: "fine", title: "ทวงค่าปรับค้างจ่าย", message: unpaidText() }) });
      const info = noticeInfo(result.notice);
      toast(info.title, info.text, info.ok ? "📣" : "⚠️");
    } catch (err) { toast("ส่งไม่สำเร็จ", err.message, "⚠️"); }
  });

  /* ---------------- summary ---------------- */
  async function renderSummary() {
    if (!state.summary) $("#sum-month").value = $("#sum-month").value || monthNow();
    const month = $("#sum-month").value || monthNow();
    try {
      const data = await api(`/api/ops/summary?month=${encodeURIComponent(month)}`);
      state.summary = data;
      const t = data.totals || {};
      $("#sum-stats").innerHTML = [
        statCard("% มาเฉลี่ย", `${num(data.avg)}%`, `${num(data.daysChecked)} วันเช็คชื่อ`),
        statCard("สาย", num(t.late), "ครั้ง"),
        statCard("ขาด", num(t.absent), "ครั้ง"),
        statCard("ลา", num(t.leave), "ครั้ง"),
        statCard("โดนเตือน", num(t.warnings), "ครั้ง"),
        statCard("ค่าปรับค้าง", `฿${num(t.fineDue)}`, "ในเดือนนี้")
      ].join("");
      const rows = data.members || [];
      $("#sum-chart").innerHTML = rows.length ? rows.map((r) => `
        <div class="chart-row ${r.low ? "low" : ""}">
          <span class="chart-name" title="${esc(r.name)}">${r.low ? "⚠️ " : ""}${esc(r.name)}</span>
          <span class="chart-bar"><i style="width:${Math.max(0, Math.min(100, Number(r.rate) || 0))}%"></i></span>
          <span class="chart-value">${num(r.rate)}%</span>
        </div>`).join("") : `<div class="empty">ยังไม่มีข้อมูลเดือนนี้</div>`;
      $("#sum-top").innerHTML = (data.top || []).length ? data.top.map((r, i) => `
        <div class="plan-step-chip"><span><b>#${i + 1}</b> ${esc(r.name)}</span><span class="badge gold">${num(r.rate)}%</span></div>`).join("") : `<div class="empty">ยังไม่มีอันดับ</div>`;
    } catch (err) { toast("โหลดสรุปไม่ได้", err.message, "⚠️"); }
  }
  $("#sum-month").addEventListener("change", () => { state.summary = null; renderSummary(); });
  $("#sum-copy").addEventListener("click", () => copyText(state.summary && state.summary.text || ""));
  $("#sum-send").addEventListener("click", async () => {
    try {
      const data = await api("/api/ops/summary/send", { method: "POST", body: JSON.stringify({ month: $("#sum-month").value || monthNow() }) });
      const info = noticeInfo(data.notice);
      toast(info.title, info.text, info.ok ? "📊" : "⚠️");
    } catch (err) { toast("ส่งไม่สำเร็จ", err.message, "⚠️"); }
  });

  /* ---------------- plan ---------------- */
  async function renderPlan() {
    try {
      const data = await api("/api/ops/plan");
      state.plan = data;
      state.planUi.step = Math.min(2, state.planUi.step || 0);
      $("#plan-member-select").innerHTML = (data.members || []).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
      renderPlanAll();
    } catch (err) { toast("โหลดแผนไม่ได้", err.message, "⚠️"); }
  }
  function planDoc() { return state.plan && state.plan.plan; }
  function renderPlanAll() {
    const plan = planDoc();
    if (!plan) return;
    renderPlanSteps();
    renderPlanPins();
    renderPlanArrows();
    renderPlanSide();
    $("#plan-arrow-mode").classList.toggle("primary", state.planUi.arrowMode);
    $("#plan-arrow-mode").textContent = state.planUi.arrowMode ? "➤ กำลังวาดลูกศร (คลิก 2 หมุด)" : "➤ วาดลูกศร";
  }
  function renderPlanSteps() {
    const labels = ["1 เริ่ม", "2 บุก", "3 ยึดจุด"];
    $("#plan-steps").innerHTML = labels.map((label, i) => `<button type="button" class="${state.planUi.step === i ? "active" : ""}" data-plan-step-tab="${i}">${label}</button>`).join("");
    $$("#plan-steps [data-plan-step-tab]").forEach((button) => button.addEventListener("click", () => {
      state.planUi.step = Number(button.dataset.planStepTab) || 0;
      state.planUi.arrowFrom = "";
      renderPlanAll();
    }));
    $("#plan-step-hint").textContent = `ขั้น ${state.planUi.step + 1} · ${labels[state.planUi.step]} — ติ๊ก “ขั้นนี้” บนหมุดที่เข้าร่วม`;
  }
  function renderPlanPins() {
    const plan = planDoc();
    const wrap = $("#plan-pins");
    wrap.innerHTML = (plan.pins || []).map((pin) => {
      const member = (state.plan.members || []).find((m) => String(m.id) === String(pin.memberId));
      const label = pin.type === "rally" ? "จุดรวมพล" : pin.type === "enemy" ? "โซนศัตรู" : (member && member.name) || pin.memberName || "ตัวละคร";
      const inStep = (plan.steps[state.planUi.step] || []).includes(pin.id);
      return `<div class="plan-pin ${esc(pin.type)} ${state.planUi.arrowFrom === pin.id ? "arrow-from" : ""}" data-plan-pin="${esc(pin.id)}" style="left:${pin.x}%;top:${pin.y}%">
        <div>${pin.type === "rally" ? "🏁" : pin.type === "enemy" ? "🎯" : "👤"} ${esc(label)}</div>
        <small>${Math.round(pin.x)}, ${Math.round(pin.y)}</small>
        <div class="pin-tools">
          <button type="button" data-plan-toggle-step="${esc(pin.id)}" class="${inStep ? "on" : ""}" title="เข้าร่วมขั้นนี้">ขั้นนี้</button>
          <button type="button" data-plan-del="${esc(pin.id)}" title="ลบหมุด">ลบ</button>
        </div>
      </div>`;
    }).join("");
    $$("#plan-pins [data-plan-pin]").forEach((el) => {
      el.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;
        if (state.planUi.arrowMode) {
          event.preventDefault();
          const id = el.dataset.planPin;
          if (!state.planUi.arrowFrom) state.planUi.arrowFrom = id;
          else if (state.planUi.arrowFrom === id) state.planUi.arrowFrom = "";
          else {
            const exists = (planDoc().arrows || []).some((a) => a.from === state.planUi.arrowFrom && a.to === id);
            if (!exists) planDoc().arrows.push({ from: state.planUi.arrowFrom, to: id });
            state.planUi.arrowFrom = "";
            renderPlanAll();
          }
          return;
        }
        startPinDrag(event, el, el.dataset.planPin);
      });
    });
    $$("#plan-pins [data-plan-toggle-step]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const id = button.dataset.planToggleStep;
      const steps = planDoc().steps || [[], [], []];
      const list = steps[state.planUi.step] || [];
      steps[state.planUi.step] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      planDoc().steps = steps;
      renderPlanAll();
    }));
    $$("#plan-pins [data-plan-del]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const id = button.dataset.planDel;
      const plan = planDoc();
      plan.pins = plan.pins.filter((p) => p.id !== id);
      plan.arrows = plan.arrows.filter((a) => a.from !== id && a.to !== id);
      plan.steps = plan.steps.map((step) => step.filter((x) => x !== id));
      if (state.planUi.arrowFrom === id) state.planUi.arrowFrom = "";
      renderPlanAll();
    }));
  }
  function startPinDrag(event, el, id) {
    event.preventDefault();
    const map = $("#plan-map");
    const rect = map.getBoundingClientRect();
    const pin = planDoc().pins.find((p) => p.id === id);
    if (!pin) return;
    state.planUi.drag = { id, rect, el };
    el.setPointerCapture && el.setPointerCapture(event.pointerId);
    const move = (e) => {
      if (!state.planUi.drag || state.planUi.drag.id !== id) return;
      pin.x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      pin.y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      el.style.left = `${pin.x}%`;
      el.style.top = `${pin.y}%`;
      const coords = el.querySelector("small");
      if (coords) coords.textContent = `${Math.round(pin.x)}, ${Math.round(pin.y)}`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      state.planUi.drag = null;
      renderPlanArrows();
      renderPlanSide();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  }
  function renderPlanArrows() {
    const plan = planDoc();
    if (!plan) return;
    const pins = new Map((plan.pins || []).map((p) => [p.id, p]));
    const lines = (plan.arrows || []).map((a) => {
      const from = pins.get(a.from);
      const to = pins.get(a.to);
      if (!from || !to) return "";
      return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="#e6c05a" stroke-width="0.55" marker-end="url(#opsArrow)" opacity="0.88"/>`;
    }).join("");
    $("#plan-arrows").innerHTML = `<defs><marker id="opsArrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 z" fill="#e6c05a"/></marker></defs>${lines}`;
  }
  function renderPlanSide() {
    const plan = planDoc();
    if (!plan) return;
    const list = plan.steps[state.planUi.step] || [];
    const pins = plan.pins || [];
    $("#plan-step-pins").innerHTML = pins.length ? pins.map((pin) => `<div class="plan-step-chip"><span>${pin.type === "rally" ? "🏁" : pin.type === "enemy" ? "🎯" : "👤"} ${esc(pin.memberName || pin.id)}</span><button class="btn ${list.includes(pin.id) ? "primary" : "ghost"} sm" type="button" data-side-step="${esc(pin.id)}">${list.includes(pin.id) ? "อยู่ในขั้น" : "เพิ่มเข้าขั้น"}</button></div>`).join("") : `<div class="empty">ยังไม่มีหมุด</div>`;
    $$("#plan-step-pins [data-side-step]").forEach((button) => button.addEventListener("click", () => {
      const id = button.dataset.sideStep;
      const steps = planDoc().steps || [[], [], []];
      const current = steps[state.planUi.step] || [];
      steps[state.planUi.step] = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      planDoc().steps = steps;
      renderPlanAll();
    }));
  }
  $("#plan-add-rally").addEventListener("click", () => {
    const plan = planDoc();
    plan.pins.push({ id: `rally-${Date.now()}`, type: "rally", x: 18 + Math.random() * 10, y: 70 + Math.random() * 10, memberId: "", memberName: "จุดรวมพล" });
    renderPlanAll();
  });
  $("#plan-add-enemy").addEventListener("click", () => {
    const plan = planDoc();
    plan.pins.push({ id: `enemy-${Date.now()}`, type: "enemy", x: 72 + Math.random() * 12, y: 18 + Math.random() * 10, memberId: "", memberName: "โซนศัตรู" });
    renderPlanAll();
  });
  $("#plan-add-member").addEventListener("click", () => {
    const select = $("#plan-member-select");
    const member = (state.plan.members || []).find((m) => String(m.id) === String(select.value));
    if (!member) return;
    const plan = planDoc();
    plan.pins.push({
      id: `member-${member.id}-${Date.now()}`, type: "member",
      x: 45 + Math.random() * 12, y: 45 + Math.random() * 12,
      memberId: member.id, memberName: member.name
    });
    renderPlanAll();
  });
  $("#plan-arrow-mode").addEventListener("click", () => {
    state.planUi.arrowMode = !state.planUi.arrowMode;
    state.planUi.arrowFrom = "";
    renderPlanAll();
  });
  $("#plan-save").addEventListener("click", async () => {
    const plan = planDoc();
    if (!plan) return;
    try {
      const result = await api("/api/ops/plan", { method: "PUT", body: JSON.stringify(plan) });
      state.plan.plan = result.plan;
      toast("บันทึกแผนแล้ว", `หมุด ${result.plan.pins.length} · ลูกศร ${result.plan.arrows.length}`, "🗺️");
      renderPlanAll();
    } catch (err) { toast("บันทึกไม่สำเร็จ", err.message, "⚠️"); }
  });
  async function playPlanStep(step) {
    try {
      const result = await api("/api/ops/plan/play", { method: "POST", body: JSON.stringify({ step }) });
      state.planUi.step = step - 1;
      renderPlanAll();
      const ids = planDoc().steps[step - 1] || [];
      $$("#plan-pins [data-plan-pin]").forEach((el) => {
        if (ids.includes(el.dataset.planPin)) {
          el.classList.remove("playing");
          void el.offsetWidth;
          el.classList.add("playing");
        }
      });
      toast(`เล่นขั้น ${step}`, result.text.split("\n")[0], "▶️");
    } catch (err) { toast("เล่นแผนไม่สำเร็จ", err.message, "⚠️"); }
  }
  $("#plan-play").addEventListener("click", () => playPlanStep(state.planUi.step + 1));
  $("#plan-play-all").addEventListener("click", async () => {
    if (state.planUi.playTimer) clearTimeout(state.planUi.playTimer);
    for (let step = 1; step <= 3; step += 1) {
      await playPlanStep(step);
      await new Promise((resolve) => { state.planUi.playTimer = setTimeout(resolve, 1100); });
    }
  });

  /* ---------------- notifications / settings ---------------- */
  async function renderNotify() {
    try {
      const data = await api("/api/ops/notifications");
      state.notify = data;
      $("#notify-main-badge").textContent = data.mainWebhook && data.mainWebhook.configured ? "MAIN พร้อม" : "MAIN ยังไม่ตั้ง";
      const channels = data.channels || {};
      $("#notify-channels").innerHTML = Object.values(channels).map((c) => `
        <div class="channel-card">
          <h3><span>${esc(CHANNEL_ICON[c.key] || "🔔")} ${esc(c.label)}</span><span class="badge ${c.configured ? "ok" : "bad"}">${c.configured ? (c.custom ? "แยกช่อง" : "ใช้ MAIN") : "ยังไม่ตั้ง"}</span></h3>
          <div class="sheet-name">ชีต: ${esc(c.sheet)}</div>
          <div class="preview">${esc(c.preview || "—")}</div>
          ${data.canConfigure ? `<div class="btn-row">
            <button class="btn sm" type="button" data-test-channel="${esc(c.key)}">ทดสอบส่ง</button>
          </div>` : ""}
        </div>`).join("");
      $$("#notify-channels [data-test-channel]").forEach((button) => button.addEventListener("click", async () => {
        try {
          const result = await api("/api/ops/notify/test", { method: "POST", body: JSON.stringify({ channel: button.dataset.testChannel }) });
          const info = noticeInfo(result.notice);
          toast(info.ok ? "ทดสอบส่งแล้ว" : info.title, info.text, info.ok ? "📣" : "⚠️");
          renderNotify();
        } catch (err) { toast("ทดสอบไม่สำเร็จ", err.message, "⚠️"); }
      }));
      const items = data.items || [];
      $("#notify-log").innerHTML = items.length ? `<table class="data"><thead><tr><th>เวลา</th><th>ช่อง</th><th>หัวข้อ</th><th>สถานะ</th><th>ผู้ส่ง</th></tr></thead><tbody>${items.map((n) => `
        <tr><td>${esc(fmtDateTime(n.at))}</td><td>${esc(n.channelLabel || n.channel)}</td><td>${esc(n.title)}<br><small class="muted">${esc(String(n.message || "").slice(0, 120))}</small></td><td><span class="badge ${n.status === "ok" ? "ok" : n.status === "failed" ? "bad" : "warn"}">${n.status === "ok" ? "สำเร็จ" : n.status === "failed" ? "ไม่สำเร็จ" : "ข้าม"}</span></td><td>${esc(n.actorName || "-")}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">ยังไม่มีประวัติการแจ้งเตือน</div>`;
      $("#notify-channel").innerHTML = Object.values(channels).map((c) => `<option value="${esc(c.key)}">${esc(CHANNEL_ICON[c.key] || "🔔")} ${esc(c.label)}</option>`).join("");
      $("#notify-sheets").innerHTML = Object.values(data.sheets || {}).map((s) => `
        <div class="sheet-card">
          <b>${esc(s.sheet)}</b>
          <p>${s.at ? `อัปเดต ${esc(fmtDateTime(s.at))} · ${num(s.rows)} แถว` : "ยังไม่เคยส่ง"}</p>
          ${s.error ? `<p style="color:var(--bad)">${esc(s.error)}</p>` : ""}
          <div class="btn-row"><button class="btn sm ${s.error ? "bad" : ""}" type="button" data-sync-sheet="${esc(s.sheet)}">ส่งชีตนี้เดี๋ยวนี้</button></div>
        </div>`).join("");
      $$("#notify-sheets [data-sync-sheet]").forEach((button) => button.addEventListener("click", async () => {
        try {
          await api("/api/ops/sheets/sync", { method: "POST", body: JSON.stringify({ sheet: button.dataset.syncSheet }) });
          toast("ส่งชีตแล้ว", button.dataset.syncSheet, "📊");
          renderNotify();
        } catch (err) { toast("ส่งชีตไม่สำเร็จ", err.message, "⚠️"); }
      }));
      renderOpsSettings();
    } catch (err) { toast("โหลดแจ้งเตือนไม่ได้", err.message, "⚠️"); }
  }
  function renderOpsSettings() {
    const data = state.config;
    if (!data) return;
    const canConfigure = !!data.canConfigure;
    $("#notify-settings-panel").hidden = !canConfigure;
    if (!canConfigure) return;
    const cfg = data.config || {};
    $("#cfg-announcement").value = cfg.announcement || "";
    $("#cfg-nextmeet").value = dateTimeLocal(cfg.nextMeetAt);
    $("#cfg-fine").value = cfg.fineAmount || 0;
    $("#cfg-iron").value = (cfg.quotas && cfg.quotas.iron) || 0;
    $("#cfg-copper").value = (cfg.quotas && cfg.quotas.copper) || 0;
    $("#cfg-medicine").value = (cfg.quotas && cfg.quotas.medicine) || 0;
    const rounds = (cfg.rounds || []).slice(0, 2);
    const fixedRounds = [
      { id: "a1", label: "Airdrop รอบที่ 1", time: "21:00" },
      { id: "a2", label: "Airdrop รอบที่ 2", time: "23:00" }
    ];
    const displayRounds = fixedRounds.map((fallback, i) => ({ ...fallback, ...(rounds[i] || {}) }));
    $("#cfg-rounds").innerHTML = displayRounds.map((r, i) => `<div class="round-row" data-round-row="${i}">
      <strong>${esc(r.label)}</strong>
      <input data-round-time type="time" value="${esc(r.time)}" aria-label="เวลาแอร์ดอปรอบที่ ${i + 1}">
      <input type="hidden" data-round-id value="${esc(r.id)}">
    </div>`).join("");
    const addRoundButton = $("#cfg-add-round");
    if (addRoundButton) addRoundButton.hidden = true;
    $("#cfg-webhooks").innerHTML = Object.values(data.channels || {}).map((c) => `
      <div class="webhook-row">
        <span>${esc(CHANNEL_ICON[c.key] || "🔔")} ${esc(c.label)}</span>
        <input data-cfg-webhook="${esc(c.key)}" type="password" autocomplete="off" placeholder="${esc(c.preview || "https://discord.com/api/webhooks/...")}">
        <button class="btn ghost sm" type="button" data-clear-webhook="${esc(c.key)}">ล้าง</button>
      </div>`).join("");
    $$("#cfg-webhooks [data-clear-webhook]").forEach((button) => button.addEventListener("click", () => {
      state.clearChannels.add(button.dataset.clearWebhook);
      const input = $(`#cfg-webhooks [data-cfg-webhook="${button.dataset.clearWebhook}"]`);
      if (input) input.value = "";
      toast("จะล้างช่องนี้เมื่อกดบันทึก", button.dataset.clearWebhook, "🧹");
    }));
  }
  $("#notify-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const result = await api("/api/ops/notify/send", {
        method: "POST",
        body: JSON.stringify({ channel: $("#notify-channel").value, title: $("#notify-title").value, message: $("#notify-message").value })
      });
      const info = noticeInfo(result.notice);
      setMsg($("#notify-msg"), info.ok ? "ส่งแล้ว" : info.text, info.ok);
      $("#notify-message").value = "";
      toast(info.title, info.text, info.ok ? "📣" : "⚠️");
      renderNotify();
    } catch (err) { setMsg($("#notify-msg"), err.message, false); }
  });
  $("#ops-settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rounds = $$("#cfg-rounds [data-round-row]").map((row, i) => ({
      id: i === 0 ? "a1" : "a2",
      label: i === 0 ? "Airdrop รอบที่ 1" : "Airdrop รอบที่ 2",
      time: row.querySelector("[data-round-time]").value || (i === 0 ? "21:00" : "23:00")
    })).slice(0, 2);
    const webhooks = {};
    $$("#cfg-webhooks [data-cfg-webhook]").forEach((input) => { webhooks[input.dataset.cfgWebhook] = input.value.trim(); });
    const body = {
      announcement: $("#cfg-announcement").value,
      nextMeetAt: $("#cfg-nextmeet").value ? new Date($("#cfg-nextmeet").value).toISOString() : undefined,
      fineAmount: Number($("#cfg-fine").value),
      quotas: { iron: Number($("#cfg-iron").value), copper: Number($("#cfg-copper").value), medicine: Number($("#cfg-medicine").value) },
      rounds,
      webhooks,
      clearChannels: [...state.clearChannels]
    };
    try {
      await api("/api/ops/config", { method: "PUT", body: JSON.stringify(body) });
      state.clearChannels.clear();
      await loadConfig();
      setMsg($("#cfg-msg"), "บันทึกการตั้งค่าแล้ว", true);
      toast("บันทึกตั้งค่า OPS แล้ว", "ช่องและชีตจะแยกตามหมวด", "⚙️");
      renderNotify();
    } catch (err) { setMsg($("#cfg-msg"), err.message, false); }
  });

  /* ---------------- start ---------------- */
  boot();
})();
