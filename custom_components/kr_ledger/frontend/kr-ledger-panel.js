/* KR Ledger sidebar panel. Plain web component, no build step. */

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const KIND_LABEL = { expense: "지출", income: "수입", transfer: "이체", refund: "취소·환불" };
const SOURCE_LABEL = { card_sms: "카드 문자", card_app: "카드 앱", bank_app: "은행 앱", bank_sms: "은행 문자", pay_app: "페이 앱" };
const OWNER_LABEL = { all: "전체", personal: "개인", business: "사업" };
const fmt = new Intl.NumberFormat("ko-KR");

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const won = (n) => `${fmt.format(Math.round(Number(n) || 0))}원`;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function anonymizeText(s) {
  return String(s ?? "")
    .replace(/([가-힣])[*＊]([가-힣])(?=님| 회원님|\s|$)/g, "홍*동")
    .replace(/([가-힣]{2})[*＊](?=님| 회원님|\s|$)/g, "홍길*")
    .replace(/\((\d{3,4})\)/g, "(0000)")
    .replace(/\b\d\*+\d\*+\b/g, "0*0*")
    .replace(/\b\d{2,4}[-*]+\d{2,4}[-*]+\d{2,6}\b/g, "000-***-000000")
    .replace(/\b01[016789]-?\d{3,4}-?\d{4}\b/g, "010-0000-0000")
    .replace(/\b\d{8,16}\b/g, "000000000000");
}

function ddayLabel(dueStr, todayStr) {
  if (!dueStr) return "";
  const a = new Date(`${todayStr}T00:00:00`);
  const b = new Date(`${dueStr}T00:00:00`);
  const diff = Math.round((b - a) / 86400000);
  if (diff === 0) return "D-Day";
  return diff > 0 ? `D-${diff}` : `D+${Math.abs(diff)}`;
}

const STYLE = `
:host {
  display: block; min-height: 100%;
  container: kl / inline-size;
  background: var(--primary-background-color); color: var(--primary-text-color);
  font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif);
  --kl-expense: var(--kr-ledger-expense-color, #e5484d);
  --kl-income: var(--kr-ledger-income-color, #3e7bfa);
  --kl-ok: #16a34a;
  --kl-warn: #d97706;
  --kl-transfer: var(--secondary-text-color);
  --kl-card: var(--card-background-color, #fff);
  --kl-line: var(--divider-color, rgba(127,127,127,.2));
  --kl-muted: var(--secondary-text-color);
  --kl-accent: var(--primary-color);
  --kl-radius: var(--ha-card-border-radius, 12px);
}
* { box-sizing: border-box; }
.toolbar { display: flex; align-items: center; gap: 4px; height: var(--header-height, 56px); padding: 0 12px;
  border-bottom: 1px solid var(--kl-line); background: var(--app-header-background-color, var(--kl-card));
  color: var(--app-header-text-color, var(--primary-text-color)); position: sticky; top: 0; z-index: 2; }
.toolbar h1 { font-size: 20px; font-weight: 500; margin: 0 0 0 4px; flex: 1; }
button { font: inherit; color: inherit; cursor: pointer; }
.icon-btn { background: none; border: 0; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; }
.icon-btn:hover { background: var(--kl-line); }
.icon-btn svg { width: 22px; height: 22px; fill: currentColor; }
.wrap { max-width: 1100px; margin: 0 auto; padding: 16px 16px 96px; display: grid; gap: 16px; }
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.month-nav { display: flex; align-items: center; gap: 8px; }
.month-nav .label { font-size: 22px; font-weight: 600; min-width: 140px; text-align: center; font-variant-numeric: tabular-nums; }
.seg { display: inline-flex; gap: 4px; }
.chip { border: 1px solid var(--kl-line); background: var(--kl-card); border-radius: 999px; padding: 6px 12px; font-size: 13px; }
.chip.active { background: var(--kl-accent); border-color: var(--kl-accent); color: var(--text-primary-color, #fff); }
.summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.card { background: var(--kl-card); border-radius: var(--kl-radius); border: 1px solid var(--kl-line); }
.stat { padding: 14px 16px; min-width: 0; }
.stat .k { font-size: 13px; color: var(--kl-muted); display: flex; justify-content: space-between; gap: 6px; }
.stat .v { font-size: 22px; font-weight: 650; margin-top: 4px; font-variant-numeric: tabular-nums; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; }
.stat .s { font-size: 12px; color: var(--kl-muted); margin-top: 3px; }
.expense { color: var(--kl-expense); } .income { color: var(--kl-income); } .ok { color: var(--kl-ok); } .warn { color: var(--kl-warn); } .transfer, .muted { color: var(--kl-muted); }
.tabs { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.tabs .chip { white-space: nowrap; }
.badge { display: inline-block; min-width: 18px; padding: 0 5px; margin-left: 4px; border-radius: 9px; font-size: 11px; line-height: 18px;
  background: var(--kl-expense); color: #fff; text-align: center; }
.grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.grid .wd { padding: 8px 0; text-align: center; font-size: 12px; color: var(--kl-muted); border-bottom: 1px solid var(--kl-line); }
.grid .wd:first-child, .day.sun .num { color: var(--kl-expense); }
.day.sat .num { color: var(--kl-income); }
.day { min-height: 84px; padding: 6px; border-right: 1px solid var(--kl-line); border-bottom: 1px solid var(--kl-line);
  display: flex; flex-direction: column; gap: 2px; background: none; border-top: 0; border-left: 0; text-align: left; }
.day:nth-child(7n+7) { border-right: 0; }
.day.out { opacity: .35; }
.day.sel { background: color-mix(in srgb, var(--kl-accent) 12%, transparent); }
.day .num { font-size: 13px; font-weight: 600; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; }
.day.today .num { background: var(--kl-accent); color: var(--text-primary-color, #fff); }
.day .amt { font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.day .dot { font-size: 10px; color: var(--kl-muted); }
.section-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 14px 16px 8px; flex-wrap: wrap; }
.section-h h2 { margin: 0; font-size: 16px; font-weight: 600; }
.section-h .t { font-size: 13px; color: var(--kl-muted); font-variant-numeric: tabular-nums; }
.row { display: grid; grid-template-columns: 52px 1fr auto; gap: 10px; align-items: center; padding: 10px 16px; border-top: 1px solid var(--kl-line);
  background: none; border-left: 0; border-right: 0; border-bottom: 0; width: 100%; text-align: left; }
.row:hover { background: color-mix(in srgb, var(--kl-line) 50%, transparent); }
.row .time { font-size: 12px; color: var(--kl-muted); font-variant-numeric: tabular-nums; }
.row .main { min-width: 0; }
.row .m { font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row .sub { font-size: 12px; color: var(--kl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row .a { font-weight: 650; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tag { display: inline-block; font-size: 11px; padding: 1px 6px; border-radius: 6px; border: 1px solid var(--kl-line); margin-right: 4px; }
.tag.paid { border-color: var(--kl-ok); color: var(--kl-ok); }
.tag.dday { border-color: var(--kl-warn); color: var(--kl-warn); }
.empty { padding: 28px 16px; text-align: center; color: var(--kl-muted); }
.bar { padding: 10px 16px; border-top: 1px solid var(--kl-line); display: grid; gap: 6px; }
.bar .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 14px; }
.bar .track, .mini-track { height: 8px; border-radius: 4px; background: var(--kl-line); overflow: hidden; }
.mini-track { height: 5px; margin-top: 6px; }
.bar .fill, .mini-track .fill { height: 100%; background: var(--kl-expense); border-radius: 4px; }
.fill.ok { background: var(--kl-ok); } .fill.warn { background: var(--kl-warn); } .fill.over { background: var(--kl-expense); }
.raw { padding: 12px 16px; border-top: 1px solid var(--kl-line); display: grid; gap: 6px; }
.raw pre { margin: 0; white-space: pre-wrap; word-break: break-all; font: 13px/1.45 inherit; font-family: inherit; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.btn { border: 1px solid var(--kl-line); background: var(--kl-card); border-radius: 8px; padding: 7px 14px; font-size: 14px; }
.btn.sm { padding: 4px 10px; font-size: 12px; }
.btn.primary { background: var(--kl-accent); border-color: var(--kl-accent); color: var(--text-primary-color, #fff); }
.btn.danger { color: var(--kl-expense); }
.acc { display: grid; grid-template-columns: 1fr auto; gap: 8px 12px; padding: 12px 16px; border-top: 1px solid var(--kl-line); align-items: center; }
.acc .lbl { font-size: 12px; color: var(--kl-muted); }
.acc .ctl { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
input, select, textarea { font: inherit; color: var(--primary-text-color); background: var(--kl-card); border: 1px solid var(--kl-line);
  border-radius: 8px; padding: 8px 10px; width: 100%; }
.acc input[type=text] { width: 170px; } .acc select { width: auto; }
label.sw { display: inline-flex; gap: 6px; align-items: center; font-size: 13px; white-space: nowrap; }
label.sw input { width: auto; }
.filters { display: grid; grid-template-columns: 1.5fr 1fr 1fr auto; gap: 8px; align-items: center; }
.notice { padding: 10px 14px; border-radius: var(--kl-radius); background: color-mix(in srgb, var(--kl-accent) 12%, transparent); font-size: 13px; }
.overlay { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: grid; place-items: center; z-index: 10; padding: 16px; }
.dialog { width: min(480px, 100%); max-height: 90vh; overflow: auto; padding: 20px; display: grid; gap: 12px; }
.dialog h3 { margin: 0; font-size: 18px; }
.dialog .f { display: grid; gap: 4px; } .dialog .f span { font-size: 12px; color: var(--kl-muted); }
.dialog .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.dialog .src { font-size: 12px; color: var(--kl-muted); background: color-mix(in srgb, var(--kl-line) 40%, transparent); padding: 8px 10px; border-radius: 8px; white-space: pre-wrap; }
.fab { position: fixed; right: 20px; bottom: 20px; width: 56px; height: 56px; border-radius: 50%; border: 0;
  background: var(--kl-accent); color: var(--text-primary-color, #fff); box-shadow: 0 4px 12px rgba(0,0,0,.25); display: grid; place-items: center; z-index: 3; }
.fab svg { width: 26px; height: 26px; fill: currentColor; }
.sched { padding: 9px 16px; border-top: 1px solid var(--kl-line); display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 14px; }
.sched.paid { opacity: .6; }
.sched.paid .stitle { text-decoration: line-through; }
.sched .sleft { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sched .stitle { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sched .chk { width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--kl-line); background: none; display: grid; place-items: center; flex-shrink: 0; font-size: 12px; }
.sched.paid .chk { background: var(--kl-ok); border-color: var(--kl-ok); color: #fff; }
.layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 16px; align-items: start; }
.confirm-del { display: flex; gap: 8px; align-items: center; font-size: 13px; color: var(--kl-expense); }
/* Size by the panel's own width (the HA sidebar may be open), not the window. */
@container kl (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
@container kl (max-width: 640px) {
  .wrap { padding: 12px 12px 88px; gap: 12px; }
  .day { min-height: 58px; padding: 4px 2px; } .day .amt { font-size: 10px; } .day .dot { display: none; }
  .stat { padding: 12px; } .stat .v { font-size: 17px; }
  .acc { grid-template-columns: 1fr; } .acc .ctl { justify-content: flex-start; }
  .acc input[type=text] { width: 100%; }
  .filters { grid-template-columns: 1fr 1fr; }
  .filters input { grid-column: 1 / -1; }
  .row { grid-template-columns: 40px minmax(0, 1fr) auto; padding: 10px 12px; }
}
`;

const ICON = {
  left: "M15.41 16.59 10.83 12l4.58-4.59L14 6l-6 6 6 6z",
  right: "M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z",
  refresh: "M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
  download: "M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z",
};
const svg = (name) => `<svg viewBox="0 0 24 24"><path d="${ICON[name]}"/></svg>`;

class KrLedgerPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    const now = new Date();
    this._year = now.getFullYear();
    this._month = now.getMonth() + 1;
    this._selected = ymd(now);
    this._tab = "calendar";
    this._owner = "all";
    this._kind = "all";
    this._search = "";
    this._catFilter = "";
    this._accFilter = "";
    this._data = null;
    this._meta = { categories: [], special: [] };
    this._accounts = [];
    this._unparsed = [];
    this._dialog = null;
    this._notice = null;
    this._error = null;
    this.shadowRoot.addEventListener("click", (e) => this._onClick(e));
    this.shadowRoot.addEventListener("change", (e) => this._onChange(e));
    this.shadowRoot.addEventListener("input", (e) => this._onInput(e));
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this._menu) { this._menu.hass = hass; }
    if (first) { this._init(); }
  }
  set narrow(v) { this._narrow = v; if (this._menu) this._menu.narrow = v; }
  set panel(p) { this._panel = p; }

  async _init() {
    this._render();
    try {
      this._meta = await this._ws({ type: "kr_ledger/meta" });
    } catch (e) { /* not fatal */ }
    await this._load();
    try {
      this._unsub = await this._hass.connection.subscribeEvents(() => this._load(), "kr_ledger_transaction");
    } catch (e) { /* non-admin users can't subscribe to custom events; refresh on focus instead */ }
    this._onVis = () => { if (document.visibilityState === "visible") this._load(); };
    document.addEventListener("visibilitychange", this._onVis);
  }

  disconnectedCallback() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._onVis) document.removeEventListener("visibilitychange", this._onVis);
  }

  connectedCallback() {
    if (this._hass && !this._unsub && this._data) this._load();
  }

  _ws(msg) { return this._hass.callWS(msg); }

  async _load() {
    try {
      this._error = null;
      this._data = await this._ws({
        type: "kr_ledger/month",
        year: this._year,
        month: this._month,
        owner_type: this._owner,
      });
      if (this._tab === "review") this._unparsed = await this._ws({ type: "kr_ledger/unparsed" });
      if (this._tab === "accounts") this._accounts = await this._ws({ type: "kr_ledger/accounts" });
    } catch (e) {
      this._error = e && e.message ? e.message : String(e);
    }
    this._render();
  }

  // ------------------------------------------------------------------ events
  _onInput(e) {
    const el = e.target;
    if (el.dataset.filter === "q") {
      this._search = el.value;
      const box = this.shadowRoot.getElementById("list-box");
      if (box) box.innerHTML = this._listRowsHtml(this._filteredList());
    }
  }

  async _onClick(e) {
    const el = e.target.closest("[data-a]");
    if (!el) return;
    const a = el.dataset.a;
    if (a === "prev" || a === "next") {
      const d = new Date(this._year, this._month - 1 + (a === "next" ? 1 : -1), 1);
      this._year = d.getFullYear(); this._month = d.getMonth() + 1; this._selected = null;
      return this._load();
    }
    if (a === "today") {
      const d = new Date(); this._year = d.getFullYear(); this._month = d.getMonth() + 1; this._selected = ymd(d);
      return this._load();
    }
    if (a === "owner") {
      this._owner = el.dataset.v;
      return this._load();
    }
    if (a === "refresh") { this._notice = null; return this._load(); }
    if (a === "tab") { this._tab = el.dataset.v; this._notice = null; this._render(); return this._load(); }
    if (a === "kind") { this._kind = el.dataset.v; return this._render(); }
    if (a === "day") { this._selected = this._selected === el.dataset.v ? null : el.dataset.v; return this._render(); }
    if (a === "csv") return this._exportCsv();
    if (a === "tx") {
      const tx = (this._data?.transactions || []).find((t) => String(t.id) === el.dataset.v);
      if (tx) { this._dialog = { mode: "edit", tx: { ...tx } }; this._render(); }
      return;
    }
    if (a === "add") {
      const base = this._selected || ymd(new Date());
      this._dialog = { mode: "add", tx: { kind: "expense", amount: "", occurred_at: `${base}T${pad(new Date().getHours())}:${pad(new Date().getMinutes())}` } };
      return this._render();
    }
    if (a === "sched-toggle") {
      const id = Number(el.dataset.v);
      const paid = el.dataset.paid !== "1";
      await this._ws({ type: "kr_ledger/schedule/toggle", schedule_id: id, paid });
      return this._load();
    }
    if (a === "budget-edit") {
      const cat = el.dataset.v;
      const cur = (this._data?.budgets || {})[cat] || "";
      this._dialog = { mode: "budget", category: cat, label: cat === "__total__" ? "월 전체 예산" : `${cat} 예산`, amount: cur };
      return this._render();
    }
    if (a === "budget-save") {
      const rawAmt = this.shadowRoot.querySelector('[name="b-amount"]')?.value ?? "";
      const amount = Number(String(rawAmt).replace(/[^\d]/g, "")) || null;
      await this._ws({ type: "kr_ledger/budget/set", category: this._dialog.category, amount });
      this._dialog = null;
      return this._load();
    }
    if (a === "budget-clear") {
      await this._ws({ type: "kr_ledger/budget/set", category: this._dialog.category, amount: null });
      this._dialog = null;
      return this._load();
    }
    if (a === "reprocess") {
      this._notice = "다시 분석하는 중…";
      this._render();
      const res = await this._ws({ type: "kr_ledger/reprocess" });
      this._notice = res.fixed ? `${res.fixed}건을 다시 분류했습니다.` : "새로 분류된 알림이 없습니다.";
      return this._load();
    }
    if (a === "raw-add") {
      const raw = this._unparsed.find((r) => String(r.id) === el.dataset.v);
      if (!raw) return;
      const m = `${raw.title || ""} ${raw.body || ""}`.match(/([\d,]+)\s*원/);
      this._dialog = { mode: "add", rawId: raw.id, source: `${raw.title || ""}\n${raw.body || ""}`,
        tx: { kind: "expense", amount: m ? m[1].replace(/,/g, "") : "", occurred_at: raw.post_time.slice(0, 16) } };
      return this._render();
    }
    if (a === "raw-dismiss") {
      await this._ws({ type: "kr_ledger/unparsed/dismiss", raw_id: Number(el.dataset.v) });
      return this._load();
    }
    if (a === "raw-report") {
      const raw = this._unparsed.find((r) => String(r.id) === el.dataset.v);
      if (!raw) return;
      const anonTitle = anonymizeText(raw.title || "");
      const anonBody = anonymizeText(raw.body || "");
      const sample = `[package] ${raw.package}\n[title] ${anonTitle}\n[body]\n${anonBody}`;
      this._dialog = { mode: "report", pkg: raw.package, sample };
      return this._render();
    }
    if (a === "report-open") {
      const sample = this.shadowRoot.querySelector('[name="r-sample"]')?.value || this._dialog.sample;
      const url = new URL("https://github.com/redchupa/kr_ledger_kit/issues/new");
      url.searchParams.set("template", "new_format.yml");
      url.searchParams.set("title", `[포맷 추가] ${this._dialog.pkg}`);
      url.searchParams.set("sample", sample);
      window.open(url.toString(), "_blank", "noopener");
      this._dialog = null;
      return this._render();
    }
    if (a === "acc-merge") {
      const src = this._accounts.find((x) => String(x.id) === el.dataset.v);
      if (!src) return;
      const targets = this._accounts.filter((x) => x.id !== src.id);
      if (!targets.length) return;
      this._dialog = { mode: "merge", source: src, targetId: targets[0].id };
      return this._render();
    }
    if (a === "merge-confirm") {
      const targetId = Number(this.shadowRoot.querySelector('[name="m-target"]')?.value);
      if (!targetId) return;
      await this._ws({ type: "kr_ledger/account/merge", source_id: this._dialog.source.id, target_id: targetId });
      this._dialog = null;
      this._notice = "계좌를 병합했습니다. 앞으로 같은 형식의 알림도 자동으로 합쳐집니다.";
      return this._load();
    }
    if (a === "close") { this._dialog = null; return this._render(); }
    if (a === "overlay" && e.target === el) { this._dialog = null; return this._render(); }
    if (a === "save") return this._save();
    if (a === "delete") {
      this._captureDialog();
      this._dialog.confirmDelete = true;
      return this._render();
    }
    if (a === "delete-no") {
      this._dialog.confirmDelete = false;
      return this._render();
    }
    if (a === "delete-yes") {
      await this._ws({ type: "kr_ledger/transaction/delete", tx_id: this._dialog.tx.id });
      this._dialog = null;
      return this._load();
    }
  }

  /** Copy the dialog's current input values into its state so a re-render keeps them. */
  _captureDialog() {
    const root = this.shadowRoot;
    const val = (n) => root.querySelector(`[name="d-${n}"]`)?.value;
    const tx = this._dialog.tx;
    for (const [field, name] of [["kind", "kind"], ["amount", "amount"], ["merchant", "merchant"], ["category", "category"],
      ["memo", "memo"], ["account_label", "account"], ["occurred_at", "when"]]) {
      const v = val(name);
      if (v !== undefined) tx[field] = v;
    }
  }

  async _onChange(e) {
    const el = e.target;
    if (el.dataset.filter === "cat") {
      this._catFilter = el.value;
      return this._render();
    }
    if (el.dataset.filter === "acc") {
      this._accFilter = el.value;
      return this._render();
    }
    if (el.dataset.acc) {
      const id = Number(el.dataset.acc);
      const msg = { type: "kr_ledger/account/update", account_id: id };
      if (el.name === "include") msg.include = el.checked;
      else msg[el.name] = el.value;
      await this._ws(msg);
      return this._load();
    }
  }

  async _save() {
    if (this._saving) return;
    this._captureDialog();
    const tx = this._dialog.tx;
    const amount = Number(String(tx.amount ?? "").replace(/[^\d.]/g, ""));
    if (!amount) {
      this._dialog.error = "금액을 입력하세요.";
      return this._render();
    }
    const msg = {
      kind: tx.kind,
      amount,
      merchant: tx.merchant || null,
      category: tx.category || null,
      memo: tx.memo || null,
      account_label: tx.account_label || null,
    };
    const when = String(tx.occurred_at || "").slice(0, 16);
    if (when) msg.occurred_at = `${when}:00`;
    this._saving = true;
    this._dialog.error = null;
    this._dialog.saving = true;
    this._render();
    try {
      if (this._dialog.mode === "edit") {
        await this._ws({ type: "kr_ledger/transaction/update", tx_id: this._dialog.tx.id, ...msg });
      } else {
        if (this._dialog.rawId) msg.raw_id = this._dialog.rawId;
        await this._ws({ type: "kr_ledger/transaction/add", ...msg });
      }
      this._dialog = null;
      await this._load();
    } catch (err) {
      if (this._dialog) {
        this._dialog.error = `저장하지 못했습니다: ${err.message || err}`;
        this._dialog.saving = false;
        this._render();
      }
    } finally {
      this._saving = false;
    }
  }

  _filteredList() {
    const all = this._data?.transactions || [];
    const q = this._search.trim().toLowerCase();
    return all.filter((t) => {
      if (this._kind !== "all" && t.kind !== this._kind) return false;
      if (this._catFilter && (t.category || "미분류") !== this._catFilter) return false;
      if (this._accFilter && (t.account_name || t.account_label || t.issuer || "") !== this._accFilter) return false;
      if (q) {
        const hay = [t.merchant, t.memo, t.category, t.account_name, t.account_label, t.issuer].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  _exportCsv() {
    const rows = this._tab === "list" ? this._filteredList() : (this._data?.transactions || []);
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["일시", "유형", "금액", "통화", "사용처", "분류", "계좌·카드", "구분", "메모"];
    const lines = [header.map(cell).join(",")];
    for (const t of rows) {
      lines.push([
        (t.occurred_at || "").slice(0, 16).replace("T", " "),
        KIND_LABEL[t.kind] || t.kind,
        t.amount,
        t.currency || "KRW",
        t.merchant || "",
        t.category || "",
        t.account_name || t.account_label || t.issuer || "",
        OWNER_LABEL[t.account_owner_type || "personal"] || "개인",
        t.memo || "",
      ].map(cell).join(","));
    }
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kr-ledger-${this._year}-${pad(this._month)}${this._owner === "all" ? "" : `-${this._owner}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ------------------------------------------------------------------ render
  _render() {
    const root = this.shadowRoot;
    root.innerHTML = `<style>${STYLE}</style>
      <div class="toolbar">
        <span id="menu"></span>
        <h1>가계부</h1>
        <button class="icon-btn" data-a="csv" title="CSV 다운로드" aria-label="CSV 다운로드">${svg("download")}</button>
        <button class="icon-btn" data-a="refresh" title="새로고침" aria-label="새로고침">${svg("refresh")}</button>
      </div>
      <div class="wrap">${this._error ? `<div class="card empty">불러오지 못했습니다: ${esc(this._error)}</div>` : this._body()}</div>
      <button class="fab" data-a="add" title="직접 추가" aria-label="직접 추가">${svg("plus")}</button>
      ${this._dialog ? this._dialogHtml() : ""}`;
    if (!this._menu) {
      this._menu = document.createElement("ha-menu-button");
    }
    this._menu.hass = this._hass;
    this._menu.narrow = this._narrow;
    root.getElementById("menu").appendChild(this._menu);
  }

  _budgetClass(pct) {
    return pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
  }

  _body() {
    const d = this._data;
    if (!d) return `<div class="card empty">불러오는 중…</div>`;
    const days = Object.values(d.days || {});
    const sum = (k) => days.reduce((s, x) => s + (Number(x[k]) || 0), 0);
    const expense = sum("net_expense"), income = sum("income"), refund = sum("refund"), transfer = sum("transfer");
    const foreign = (d.foreign || []).map((f) => `${esc(f.currency)} ${fmt.format(f.total)}`).join(" · ");
    const prev = Number(d.prev_expense || 0);
    let momHtml = "";
    if (prev > 0) {
      const diffPct = Math.round(((expense - prev) / prev) * 100);
      const sign = diffPct > 0 ? "+" : "";
      momHtml = `<span class="${diffPct > 0 ? "expense" : "ok"}">전월 대비 ${sign}${diffPct}%</span>`;
    }
    const totalBudget = (d.budgets || {}).__total__ || 0;
    const budgetPct = totalBudget ? Math.round((expense / totalBudget) * 100) : 0;
    const budgetBar = totalBudget
      ? `<div class="mini-track"><div class="fill ${this._budgetClass(budgetPct)}" style="width:${Math.min(100, budgetPct)}%"></div></div>
         <div class="s">예산 ${won(totalBudget)} 중 ${budgetPct}%</div>`
      : `<div class="s">${refund ? `취소·환불 ${won(refund)} 반영` : "&nbsp;"}</div>`;

    const tab = (v, label, badge) =>
      `<button class="chip ${this._tab === v ? "active" : ""}" data-a="tab" data-v="${v}">${label}${badge ? `<span class="badge">${badge}</span>` : ""}</button>`;
    let content = "";
    if (this._tab === "calendar") content = this._calendarTab();
    else if (this._tab === "list") content = this._listTab();
    else if (this._tab === "category") content = this._categoryTab(expense);
    else if (this._tab === "review") content = this._reviewTab();
    else if (this._tab === "accounts") content = this._accountsTab();
    return `
      <div class="topbar">
        <div class="month-nav">
          <button class="icon-btn" data-a="prev" aria-label="이전 달">${svg("left")}</button>
          <div class="label">${this._year}년 ${this._month}월</div>
          <button class="icon-btn" data-a="next" aria-label="다음 달">${svg("right")}</button>
          <button class="chip" data-a="today">오늘</button>
        </div>
        <div class="seg" role="group" aria-label="계정 구분">
          ${Object.entries(OWNER_LABEL).map(([v, l]) => `<button class="chip ${this._owner === v ? "active" : ""}" data-a="owner" data-v="${v}">${l}</button>`).join("")}
        </div>
      </div>
      ${this._notice ? `<div class="notice">${esc(this._notice)}</div>` : ""}
      <div class="summary">
        <div class="card stat"><div class="k"><span>지출</span>${momHtml}</div><div class="v expense">${won(expense)}</div>${budgetBar}</div>
        <div class="card stat"><div class="k">수입</div><div class="v income">${won(income)}</div><div class="s">&nbsp;</div></div>
        <div class="card stat"><div class="k">수입 − 지출</div><div class="v">${won(income - expense)}</div>
          <div class="s">이체 ${won(transfer)} 제외</div></div>
        ${foreign ? `<div class="card stat"><div class="k">해외 결제</div><div class="v" style="font-size:18px">${foreign}</div><div class="s">원화 확정 전</div></div>` : ""}
      </div>
      <div class="tabs">
        ${tab("calendar", "달력")}${tab("list", "내역")}${tab("category", "분류·예산")}
        ${tab("review", "확인 필요", d.unparsed || 0)}${tab("accounts", "계좌·카드")}
      </div>
      ${content}`;
  }

  _calendarTab() {
    const d = this._data;
    const first = new Date(this._year, this._month - 1, 1);
    const start = new Date(first); start.setDate(1 - first.getDay());
    const today = ymd(new Date());
    const sched = {};
    for (const s of d.schedules || []) if (s.due_date) (sched[s.due_date] ||= []).push(s);
    let cells = WEEKDAYS.map((w) => `<div class="wd">${w}</div>`).join("");
    for (let i = 0; i < 42; i++) {
      const day = new Date(start); day.setDate(start.getDate() + i);
      if (i >= 35 && day.getMonth() !== first.getMonth()) break;
      const key = ymd(day);
      const t = d.days[key];
      const dayScheds = sched[key] || [];
      const unpaidCnt = dayScheds.filter((s) => !s.paid_tx_id).length;
      const cls = ["day", day.getMonth() !== first.getMonth() ? "out" : "", key === today ? "today" : "",
        key === this._selected ? "sel" : "", day.getDay() === 0 ? "sun" : "", day.getDay() === 6 ? "sat" : ""].join(" ");
      cells += `<button class="${cls}" data-a="day" data-v="${key}">
        <span class="num">${day.getDate()}</span>
        ${t && t.net_expense ? `<span class="amt expense">-${fmt.format(Math.round(t.net_expense))}</span>` : ""}
        ${t && t.income ? `<span class="amt income">+${fmt.format(Math.round(t.income))}</span>` : ""}
        ${unpaidCnt ? `<span class="dot">● 예정 ${unpaidCnt}</span>` : dayScheds.length ? `<span class="dot ok">✓ 완료</span>` : ""}
      </button>`;
    }
    const list = this._selected
      ? (d.transactions || []).filter((t) => t.date === this._selected)
      : d.transactions || [];
    const title = this._selected ? `${Number(this._selected.slice(5, 7))}월 ${Number(this._selected.slice(8))}일` : "이번 달 전체";
    const dayExp = list.filter((t) => t.kind === "expense").reduce((s, t) => s + Number(t.amount || 0), 0)
      - list.filter((t) => t.kind === "refund").reduce((s, t) => s + Number(t.amount || 0), 0);
    const schedList = (d.schedules || []).filter((s) => s.due_date >= d.start);
    const unpaidSum = schedList.filter((s) => !s.paid_tx_id && s.due_date >= today).reduce((a, s) => a + Number(s.amount || 0), 0);
    return `<div class="layout">
      <div class="card"><div class="grid">${cells}</div></div>
      <div style="display:grid;gap:16px">
        <div class="card">
          <div class="section-h"><h2>${title}</h2><span class="t">지출 ${won(dayExp)}</span></div>
          ${this._rows(list)}
        </div>
        ${schedList.length ? `<div class="card"><div class="section-h"><h2>결제 예정</h2>
          <span class="t">${unpaidSum ? `남은 예정 ${won(unpaidSum)}` : "모두 납부완료"}</span></div>
          ${schedList.map((s) => {
            const paid = Boolean(s.paid_tx_id);
            const dd = paid ? `<span class="tag paid">납부완료</span>` : `<span class="tag dday">${ddayLabel(s.due_date, today)}</span>`;
            return `<div class="sched ${paid ? "paid" : ""}">
              <div class="sleft">
                <button class="chk" data-a="sched-toggle" data-v="${s.id}" data-paid="${paid ? "1" : "0"}" title="${paid ? "미납으로 변경" : "납부완료 표시"}">${paid ? "✓" : ""}</button>
                <span class="stitle">${dd}${esc(s.due_date.slice(5).replace("-", "/"))} · ${esc(s.issuer)} ${esc(s.title)}</span>
              </div>
              <span class="${paid ? "muted" : "expense"}" style="white-space:nowrap">${s.amount ? won(s.amount) : ""}</span>
            </div>`;
          }).join("")}</div>` : ""}
      </div>
    </div>`;
  }

  _listTab() {
    const all = this._data?.transactions || [];
    const kinds = [["all", "전체"], ["expense", "지출"], ["income", "수입"], ["transfer", "이체"], ["refund", "취소·환불"]];
    const cats = [...new Set(all.map((t) => t.category || "미분류"))].sort();
    const accs = [...new Set(all.map((t) => t.account_name || t.account_label || t.issuer || "").filter(Boolean))].sort();
    const filtered = this._filteredList();
    return `
      <div class="tabs">${kinds.map(([v, l]) => `<button class="chip ${this._kind === v ? "active" : ""}" data-a="kind" data-v="${v}">${l}</button>`).join("")}</div>
      <div class="filters">
        <input type="search" data-filter="q" value="${esc(this._search)}" placeholder="사용처·메모·계좌 검색…" aria-label="검색">
        <select data-filter="cat" aria-label="분류 필터">
          <option value="">전체 분류</option>
          ${cats.map((c) => `<option value="${esc(c)}" ${this._catFilter === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
        <select data-filter="acc" aria-label="계좌 필터">
          <option value="">전체 계좌·카드</option>
          ${accs.map((a) => `<option value="${esc(a)}" ${this._accFilter === a ? "selected" : ""}>${esc(a)}</option>`).join("")}
        </select>
        <button class="btn" data-a="csv">CSV</button>
      </div>
      <div class="card" id="list-box">${this._listRowsHtml(filtered)}</div>`;
  }

  _listRowsHtml(filtered) {
    const groups = {};
    for (const t of filtered) (groups[t.date] ||= []).push(t);
    return Object.keys(groups).sort().reverse().map((date) => {
      const rows = groups[date];
      const exp = rows.reduce((s, t) => s + (t.kind === "expense" ? Number(t.amount) : t.kind === "refund" ? -Number(t.amount) : 0), 0);
      const dt = new Date(`${date}T00:00:00`);
      return `<div class="section-h"><h2>${dt.getMonth() + 1}월 ${dt.getDate()}일 (${WEEKDAYS[dt.getDay()]})</h2>
        <span class="t">${exp ? `지출 ${won(exp)}` : ""}</span></div>${this._rows(rows)}`;
    }).join("") || `<div class="empty">조건에 맞는 내역이 없습니다</div>`;
  }

  _rows(list) {
    if (!list.length) return `<div class="empty">내역이 없습니다</div>`;
    return list.map((t) => {
      const sign = t.kind === "income" ? "+" : t.kind === "expense" ? "-" : t.kind === "refund" ? "+" : "";
      const cls = t.kind === "income" ? "income" : t.kind === "expense" ? "expense" : t.kind === "refund" ? "income" : "transfer";
      const amount = t.currency === "KRW" ? won(t.amount) : `${esc(t.currency)} ${fmt.format(t.amount)}`;
      const time = t.time_known ? t.occurred_at.slice(11, 16) : "—";
      const tags = [t.kind !== "expense" ? `<span class="tag">${KIND_LABEL[t.kind] || t.kind}</span>` : "",
        t.category && t.category !== KIND_LABEL[t.kind] ? `<span class="tag">${esc(t.category)}</span>` : "",
        t.account_owner_type === "business" ? `<span class="tag">사업</span>` : "",
        t.account_include === false ? `<span class="tag">제외</span>` : ""].join("");
      const acc = t.account_name || t.account_label || t.issuer || "";
      return `<button class="row" data-a="tx" data-v="${t.id}">
        <span class="time">${time}</span>
        <span class="main"><div class="m">${esc(t.merchant || KIND_LABEL[t.kind] || "")}</div>
          <div class="sub">${tags}${esc(acc)}${t.memo ? ` · ${esc(t.memo)}` : ""}</div></span>
        <span class="a ${cls}">${sign}${amount}</span>
      </button>`;
    }).join("");
  }

  _categoryTab(monthExpense) {
    const budgets = this._data.budgets || {};
    const totalBudget = budgets.__total__ || 0;
    const totalPct = totalBudget ? (monthExpense / totalBudget) * 100 : 0;
    const cats = (this._data.categories || []).filter((c) => c.total > 0);
    const total = cats.reduce((s, c) => s + c.total, 0);
    const catNames = new Set(cats.map((c) => c.category));
    const extraBudgetCats = Object.keys(budgets).filter((k) => k !== "__total__" && !catNames.has(k));
    const allCats = [...cats, ...extraBudgetCats.map((c) => ({ category: c, total: 0, n: 0 }))];
    return `
      <div class="card">
        <div class="section-h">
          <h2>월 전체 예산</h2>
          <button class="btn sm" data-a="budget-edit" data-v="__total__">${totalBudget ? "수정" : "예산 설정"}</button>
        </div>
        ${totalBudget
          ? `<div class="bar"><div class="top"><span>${won(monthExpense)} / ${won(totalBudget)}</span>
              <span class="${this._budgetClass(totalPct) === "over" ? "expense" : this._budgetClass(totalPct) === "warn" ? "warn" : "ok"}">${totalPct.toFixed(0)}%</span></div>
              <div class="track"><div class="fill ${this._budgetClass(totalPct)}" style="width:${Math.min(100, totalPct).toFixed(1)}%"></div></div></div>`
          : `<div class="empty" style="padding:12px 16px;text-align:left">예산을 설정하면 80%·100% 도달 시 <code>kr_ledger_budget_alert</code> 이벤트가 발생합니다.</div>`}
      </div>
      <div class="card">
        <div class="section-h"><h2>분류별 지출</h2><span class="t">${won(total)}</span></div>
        ${allCats.length ? allCats.map((c) => {
          const b = budgets[c.category] || 0;
          const pct = b ? (c.total / b) * 100 : (total ? (c.total / total) * 100 : 0);
          const fillCls = b ? this._budgetClass(pct) : "";
          return `<div class="bar"><div class="top">
            <span>${esc(c.category)} <span class="muted">${c.n}건</span></span>
            <span class="actions">
              <span>${won(c.total)}${b ? ` <span class="muted">/ ${won(b)} (${pct.toFixed(0)}%)</span>` : ` <span class="muted">${pct.toFixed(0)}%</span>`}</span>
              <button class="btn sm" data-a="budget-edit" data-v="${esc(c.category)}">${b ? "예산" : "+예산"}</button>
            </span></div>
            <div class="track"><div class="fill ${fillCls}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div></div>`;
        }).join("") : `<div class="empty">이번 달 지출이 없습니다</div>`}
        <div class="empty" style="padding:12px 16px;text-align:left">내역을 눌러 분류를 바꾸면 같은 사용처는 다음부터 자동으로 분류됩니다.</div>
      </div>`;
  }

  _reviewTab() {
    return `<div class="card"><div class="section-h">
      <h2>인식하지 못한 금융 알림 <span class="t">${this._unparsed.length}건</span></h2>
      <button class="btn sm" data-a="reprocess">다시 분석</button>
    </div>
    ${this._unparsed.length ? this._unparsed.map((r) => `<div class="raw">
      <div class="sub muted">${esc(r.post_time.slice(0, 16).replace("T", " "))} · ${esc(r.package)}</div>
      <pre>${esc(r.title || "")}\n${esc(r.body || "")}</pre>
      <div class="actions">
        <button class="btn primary" data-a="raw-add" data-v="${r.id}">가계부에 입력</button>
        <button class="btn" data-a="raw-report" data-v="${r.id}">포맷 제보</button>
        <button class="btn" data-a="raw-dismiss" data-v="${r.id}">무시</button>
      </div>
    </div>`).join("") : `<div class="empty">확인이 필요한 알림이 없습니다</div>`}
    <div class="empty" style="padding:12px 16px;text-align:left">포맷 제보를 누르면 이름·계좌번호를 자동으로 가린 미리보기를 먼저 확인한 뒤 GitHub 이슈를 열 수 있습니다.</div></div>`;
  }

  _accountsTab() {
    const list = this._accounts.filter((a) => a.tx_count > 0);
    if (!list.length) return `<div class="card empty">아직 계좌·카드가 없습니다</div>`;
    return `<div class="card"><div class="section-h"><h2>계좌·카드</h2><span class="t">제외하면 합계에서 빠집니다</span></div>
      ${list.map((a) => `<div class="acc">
        <div><div>${esc(a.name || a.label)}</div><div class="lbl">${a.name && a.name !== a.label ? `${esc(a.label)} · ` : ""}${a.tx_count}건</div></div>
        <div class="ctl">
          <input type="text" name="name" data-acc="${a.id}" value="${esc(a.name || "")}" placeholder="이름" aria-label="이름">
          <select name="owner_type" data-acc="${a.id}" aria-label="구분">
            <option value="personal" ${a.owner_type === "personal" ? "selected" : ""}>개인</option>
            <option value="business" ${a.owner_type === "business" ? "selected" : ""}>사업</option>
          </select>
          <label class="sw"><input type="checkbox" name="include" data-acc="${a.id}" ${a.include ? "checked" : ""}>가계부 포함</label>
          ${list.length > 1 ? `<button class="btn sm" data-a="acc-merge" data-v="${a.id}">병합</button>` : ""}
        </div></div>`).join("")}</div>`;
  }

  _dialogHtml() {
    const d = this._dialog;
    if (d.mode === "budget") {
      return `<div class="overlay" data-a="overlay"><div class="card dialog" role="dialog" aria-modal="true">
        <h3>${esc(d.label)}</h3>
        <label class="f"><span>월 예산 (원)</span><input name="b-amount" inputmode="numeric" value="${esc(d.amount)}" placeholder="예: 500000"></label>
        <div class="actions" style="justify-content:space-between">
          ${d.amount ? `<button class="btn danger" data-a="budget-clear">삭제</button>` : "<span></span>"}
          <span class="actions"><button class="btn" data-a="close">취소</button><button class="btn primary" data-a="budget-save">저장</button></span>
        </div>
      </div></div>`;
    }
    if (d.mode === "merge") {
      const targets = this._accounts.filter((x) => x.id !== d.source.id);
      return `<div class="overlay" data-a="overlay"><div class="card dialog" role="dialog" aria-modal="true">
        <h3>계좌·카드 병합</h3>
        <div class="src"><strong>${esc(d.source.name || d.source.label)}</strong> (${d.source.tx_count}건)을(를) 아래 계좌로 합칩니다. 기존 내역이 모두 이동하고 앞으로 같은 형식의 알림도 자동으로 합쳐집니다.</div>
        <label class="f"><span>합칠 대상 계좌·카드</span>
          <select name="m-target">${targets.map((t) => `<option value="${t.id}" ${t.id === d.targetId ? "selected" : ""}>${esc(t.name || t.label)} (${t.tx_count}건)</option>`).join("")}</select>
        </label>
        <div class="actions" style="justify-content:flex-end">
          <button class="btn" data-a="close">취소</button>
          <button class="btn primary" data-a="merge-confirm">병합</button>
        </div>
      </div></div>`;
    }
    if (d.mode === "report") {
      return `<div class="overlay" data-a="overlay"><div class="card dialog" role="dialog" aria-modal="true">
        <h3>익명화 포맷 제보</h3>
        <div class="src">이름·계좌번호·카드번호가 가려졌는지 확인한 뒤 GitHub 이슈를 열어 주세요. 직접 수정할 수 있습니다.</div>
        <label class="f"><span>제보 내용 (익명화 미리보기)</span>
          <textarea name="r-sample" rows="8">${esc(d.sample)}</textarea>
        </label>
        <div class="actions" style="justify-content:flex-end">
          <button class="btn" data-a="close">취소</button>
          <button class="btn primary" data-a="report-open">GitHub 이슈 열기</button>
        </div>
      </div></div>`;
    }
    const { mode, tx, source } = d;
    const cats = [...(this._meta.categories || []), ...(this._meta.special || [])];
    const when = (tx.occurred_at || "").slice(0, 16);
    const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
    const sourceText = source || (mode === "edit" && tx.raw_ids?.length ? `알림 ${tx.raw_ids.length}건에서 생성 · ${(tx.source_kinds || []).map((k) => SOURCE_LABEL[k] || k).join(", ")}` : "");
    return `<div class="overlay" data-a="overlay"><div class="card dialog" role="dialog" aria-modal="true">
      <h3>${mode === "edit" ? "내역 수정" : "직접 추가"}</h3>
      ${sourceText ? `<div class="src">${esc(sourceText)}</div>` : ""}
      <div class="two">
        <label class="f"><span>유형</span><select name="d-kind">${Object.entries(KIND_LABEL).map(([v, l]) => opt(v, l, tx.kind)).join("")}</select></label>
        <label class="f"><span>금액${tx.currency && tx.currency !== "KRW" ? ` (${esc(tx.currency)})` : ""}</span>
          <input name="d-amount" inputmode="decimal" value="${esc(tx.amount)}"></label>
      </div>
      <label class="f"><span>사용처 / 상대방</span><input name="d-merchant" value="${esc(tx.merchant || "")}"></label>
      <div class="two">
        <label class="f"><span>분류</span><input name="d-category" list="kl-cats" value="${esc(tx.category || "")}">
          <datalist id="kl-cats">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></label>
        <label class="f"><span>일시</span><input type="datetime-local" name="d-when" value="${esc(when)}"></label>
      </div>
      <label class="f"><span>계좌·카드</span><input name="d-account" value="${esc(tx.account_label || "")}"></label>
      <label class="f"><span>메모</span><input name="d-memo" value="${esc(tx.memo || "")}"></label>
      ${d.error ? `<div class="confirm-del" role="alert">${esc(d.error)}</div>` : ""}
      ${d.confirmDelete
        ? `<div class="actions" style="justify-content:space-between;align-items:center">
            <span class="confirm-del">이 내역을 삭제할까요?</span>
            <span class="actions"><button class="btn" data-a="delete-no">아니요</button>
              <button class="btn primary" style="background:var(--kl-expense);border-color:var(--kl-expense)" data-a="delete-yes">삭제</button></span>
          </div>`
        : `<div class="actions" style="justify-content:space-between">
            ${mode === "edit" ? `<button class="btn danger" data-a="delete">삭제</button>` : "<span></span>"}
            <span class="actions"><button class="btn" data-a="close">취소</button><button class="btn primary" data-a="save" ${d.saving ? "disabled" : ""}>${d.saving ? "저장 중…" : "저장"}</button></span>
          </div>`}
    </div></div>`;
  }
}

if (!customElements.get("kr-ledger-panel")) customElements.define("kr-ledger-panel", KrLedgerPanel);
