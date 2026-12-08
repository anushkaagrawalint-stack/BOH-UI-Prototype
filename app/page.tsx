"use client";

import { useEffect, useRef, useState } from "react";

type Role = "owner" | "operator" | "manager";
type View = "desktop" | "phone";
type Kind = "new" | "regular";
type ScreenK = "login" | "app";
type NavK = "home" | "assistant" | "locations" | "alerts" | "settings";
type Range = "yesterday" | "7d" | "4w" | "month" | "custom";
type DateRange = { from: string; to: string };
const RANGE_LABEL: Record<Range, string> = { yesterday: "Yesterday", "7d": "Last 7 days", "4w": "Last 4 weeks", month: "This month", custom: "Custom range" };
const PRESET_RANGES: Range[] = ["yesterday", "7d", "4w", "month"];
const fmtD = (iso: string) => { if (!iso) return ""; const d = new Date(iso + "T00:00:00"); return isNaN(+d) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
const labelFor = (range: Range, custom?: DateRange | null) => (range === "custom" ? (custom && custom.from && custom.to ? `${fmtD(custom.from)} – ${fmtD(custom.to)}` : "Custom range") : RANGE_LABEL[range]);
const sameCustom = (a?: DateRange | null, b?: DateRange | null) => (a?.from ?? "") === (b?.from ?? "") && (a?.to ?? "") === (b?.to ?? "");
function defaultCustom(): DateRange { const iso = (d: Date) => d.toISOString().slice(0, 10); const end = new Date(); end.setDate(end.getDate() - 1); const start = new Date(end); start.setDate(start.getDate() - 6); return { from: iso(start), to: iso(end) }; }

// ---- the fixed component library the agent composes from ----
type Tone = "ok" | "warn" | "bad";
type Kpi = { label: string; value: string; delta?: string; dir?: "up" | "down" | "flat"; sub?: string; spark?: number[] };
type BarRow = { name: string; value: string; pct: number; tone?: Tone };
type TableRow = { name: string; net?: string; prime: string; status: Tone };
type DonutPart = { name: string; value: number };
type Block =
  | { t: "kpis"; items: Kpi[] }
  | { t: "prime"; food: number; labor: number; target: number }
  | { t: "bars"; title?: string; rows: BarRow[] }
  | { t: "trend"; title: string; points: number[]; unit?: string; delta?: string; dir?: "up" | "down" | "flat"; labels?: string[] }
  | { t: "donut"; title: string; parts: DonutPart[]; center?: string; centerSub?: string }
  | { t: "table"; rows: TableRow[] }
  | { t: "callout"; tone: Tone; text: string }
  | { t: "rec"; title: string; why: string; action?: string; follow?: string }
  | { t: "note"; text: string };

// filters that ride along with every view — a sticky date range plus optional
// comparison / breakdown lenses the chatbot offers as a multi-select follow-up
type ViewOpts = { compare: boolean; breakdown: boolean };
const NO_OPTS: ViewOpts = { compare: false, breakdown: false };
const sameOpts = (a: ViewOpts, b: ViewOpts) => a.compare === b.compare && a.breakdown === b.breakdown;
type BuiltView = { id: string; name: string; query: string; range: Range; custom?: DateRange; opts: ViewOpts; summary: string; blocks: Block[]; suggestions: string[]; builtAt: string; pinned?: boolean; rating?: Rating };

type Profile = { id: string; name: string; first: string; role: Role; tag: string; color: string; scope: string; kind: Kind; pref?: string };
type Acct = { profile: Profile; onSettings: () => void; onLogout: () => void };

const PROFILES: Profile[] = [
  { id: "maya",  name: "Maya Chen",   first: "Maya",   role: "owner",    tag: "Owner",    color: "#9169E6", scope: "Rasa Group · 4 locations",   kind: "new" },
  { id: "devin", name: "Devin Rowe",  first: "Devin",  role: "operator", tag: "Operator", color: "#C08422", scope: "Your district · 2 locations", kind: "new" },
  { id: "sam",   name: "Sam Ortiz",   first: "Sam",    role: "manager",  tag: "Manager",  color: "#1E9E63", scope: "Mt Vernon Triangle",         kind: "new" },
  { id: "priya",  name: "Priya Nair",   first: "Priya",  role: "owner",    tag: "Owner",    color: "#5B8DEF", scope: "Rasa Group · 4 locations",     kind: "regular", pref: "Opens to prime cost & cash flow" },
  { id: "marcus", name: "Marcus Hale",  first: "Marcus", role: "operator", tag: "Operator", color: "#E07A5F", scope: "North district · 3 locations",  kind: "regular", pref: "Opens to a locations leaderboard" },
  { id: "lena",   name: "Lena Park",    first: "Lena",   role: "manager",  tag: "Manager",  color: "#2FA37C", scope: "Navy Yard",                    kind: "regular", pref: "Opens to tonight's labor & prep" },
];
const byId = (id: string | null) => PROFILES.find((p) => p.id === id) || null;
const NAV: { k: NavK; label: string }[] = [
  { k: "home", label: "Home" }, { k: "assistant", label: "Assistant" }, { k: "locations", label: "Locations" }, { k: "alerts", label: "Alerts" }, { k: "settings", label: "Settings" },
];

type Ask = { q: string; r: string; ic: IconName };
const ASKS: Record<Role, Ask[]> = {
  owner: [
    { q: "How are same-store sales trending?", r: "same-store sales & AUV", ic: "money" },
    { q: "Which store is most profitable?", r: "store P&L ranking", ic: "compare" },
    { q: "Where are we losing money?", r: "channel profit & loss prevention", ic: "leak" },
    { q: "Are we pacing to target this month?", r: "pacing vs budget", ic: "target" },
  ],
  operator: [
    { q: "Which of my stores are off plan?", r: "and why: food or labor", ic: "leak" },
    { q: "How's labor across my district?", r: "labor % & overtime", ic: "labor" },
    { q: "What's my food cost by store?", r: "COGS & waste", ic: "box" },
    { q: "What should each store prep tomorrow?", r: "forecast & prep", ic: "menu" },
  ],
  manager: [
    { q: "How did my store do yesterday?", r: "covers, labor, voids", ic: "clock" },
    { q: "What do I fix this shift?", r: "the one change to make", ic: "labor" },
    { q: "How's my labor trending?", r: "labor % by shift", ic: "labor" },
    { q: "When's my rush today?", r: "peak hours", ic: "clock" },
  ],
};

// Kutlerri's curated starter dashboards, from the real dashboard sections — role-specific
type Rec = { title: string; q: string; ic: IconName; blurb: string; src: string };
const RECOMMENDED: Record<Role, Rec[]> = {
  owner: [
    { title: "Sales summary", q: "Did we make money yesterday?", ic: "money", blurb: "Gross-to-net, covers and prime across all four.", src: "Sales" },
    { title: "Store P&L ranking", q: "Which store is most profitable?", ic: "compare", blurb: "Every location ranked by margin.", src: "Executive" },
    { title: "Target pacing", q: "Are we pacing to target this month?", ic: "target", blurb: "Where each store sits vs this month's goal.", src: "Targets" },
    { title: "Same-store sales & AUV", q: "How are same-store sales trending?", ic: "channel", blurb: "AUV and same-store growth by location.", src: "Executive" },
  ],
  operator: [
    { title: "Stores off plan", q: "Which of my stores are off plan?", ic: "leak", blurb: "Which locations are off, and why.", src: "Executive" },
    { title: "Labor across my district", q: "How's labor across my district?", ic: "labor", blurb: "Labor %, overtime and sales per labor hour.", src: "Labor" },
    { title: "Food cost by store", q: "What's my food cost by store?", ic: "box", blurb: "COGS and waste, store by store.", src: "Food Cost" },
    { title: "Tomorrow's forecast", q: "What should each store prep tomorrow?", ic: "menu", blurb: "Forecast covers and what to prep.", src: "Forecasting" },
  ],
  manager: [
    { title: "Yesterday at my store", q: "How did my store do yesterday?", ic: "clock", blurb: "Covers, labor and voids from last night.", src: "Daily Ops" },
    { title: "Today's rush", q: "When's my rush today?", ic: "clock", blurb: "Peak hours and covers by hour.", src: "Traffic" },
    { title: "Fix this shift", q: "What do I fix this shift?", ic: "labor", blurb: "The one staffing change to make tonight.", src: "Labor" },
    { title: "Labor trend", q: "How's my labor trending?", ic: "labor", blurb: "Labor % by shift, with the dinner outlier.", src: "Labor" },
  ],
};
// The full capability catalog — what Kutlerri can show you, so users can discover it.
// `q` set = buildable in this prototype now; no `q` = part of the full dashboard ("soon").
type Cap = { label: string; ex: string; ic: IconName; q?: string };
type CapGroup = { title: string; ic: IconName; items: Cap[] };
const CAP_GROUPS: CapGroup[] = [
  { title: "Sales & revenue", ic: "money", items: [
    { label: "Daily sales summary", ex: "Gross-to-net, covers, prime", ic: "money", q: "Did we make money yesterday?" },
    { label: "Same-store sales & AUV", ex: "Growth by location", ic: "channel", q: "How are same-store sales trending?" },
    { label: "Detailed sales, any cut", ex: "By day, channel, daypart, YoY", ic: "compare" },
  ] },
  { title: "Menu & food cost", ic: "menu", items: [
    { label: "Food cost & waste", ex: "COGS, theoretical vs actual", ic: "box", q: "What's my food cost by store?" },
    { label: "Inventory & reorder", ex: "On hand, par levels, reorder", ic: "box" },
    { label: "Menu performance", ex: "Stars, Plow Horses, Dogs", ic: "compare" },
  ] },
  { title: "Labor & operations", ic: "labor", items: [
    { label: "Labor & staffing", ex: "Labor %, overtime, per hour", ic: "labor", q: "How's labor across my district?" },
    { label: "Demand forecasting", ex: "Forecast covers, items to prep", ic: "target", q: "What should each store prep tomorrow?" },
    { label: "Traffic & peak hours", ex: "Hour-by-hour heatmap", ic: "clock", q: "When's my rush today?" },
  ] },
  { title: "Money & targets", ic: "target", items: [
    { label: "Budget vs actual & pacing", ex: "Pacing to goal, by store", ic: "target", q: "Are we pacing to target this month?" },
    { label: "Store P&L & profitability", ex: "Margin ranking", ic: "compare", q: "Which store is most profitable?" },
    { label: "Where we're losing money", ex: "Channel economics, leaks", ic: "leak", q: "Where are we losing money?" },
  ] },
  { title: "Growth & guests", ic: "channel", items: [
    { label: "Payments & tips", ex: "Tender mix, tips, refunds", ic: "money" },
    { label: "Promo & campaign ROI", ex: "Spend vs incremental sales", ic: "channel" },
    { label: "Customer retention", ex: "New vs returning, cohorts, LTV", ic: "labor" },
  ] },
];
const GTREND = [16.9, 15.2, 17.4, 18.0, 16.1, 19.8, 18.42];
const STORES2: { name: string; net: number; prime: number; status: Tone }[] = [
  { name: "Mt Vernon Triangle", net: 5980, prime: 64.1, status: "bad" },
  { name: "National Landing", net: 4210, prime: 59.8, status: "ok" },
  { name: "Mosaic District", net: 4560, prime: 60.5, status: "ok" },
  { name: "Navy Yard", net: 3670, prime: 62.9, status: "warn" },
];
const money = (n: number) => "$" + n.toLocaleString("en-US");
const DELIVERY_BARS: BarRow[] = [
  { name: "Mt Vernon Triangle", value: "−$70", pct: 12, tone: "bad" },
  { name: "Mosaic District", value: "+$120", pct: 55, tone: "ok" },
  { name: "National Landing", value: "+$110", pct: 52, tone: "ok" },
  { name: "Navy Yard", value: "+$90", pct: 42, tone: "ok" },
];
const LOC_TABLE: Block = { t: "table", rows: STORES2.map((s) => ({ name: s.name, net: money(s.net), prime: s.prime.toFixed(1) + "%", status: s.status })) };
const WEEK_LABELS = ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"];
const WEEKLY_NET = [112, 118, 109, 121, 126, 120, 124, 129];
const COVERS_TREND = [1180, 1240, 1150, 1290, 1320, 1270, 1305, 1340];
const CHANNEL_MIX: DonutPart[] = [{ name: "In-house", value: 58 }, { name: "Delivery", value: 27 }, { name: "Pickup", value: 15 }];

type Answer = { say: string; blocks?: Block[]; src?: string; chips?: string[] };
// Prime-cost ranking reused across views
const PRIME_BARS: BarRow[] = [
  { name: "Mt Vernon Triangle", value: "64.1%", pct: 92, tone: "bad" },
  { name: "Navy Yard", value: "62.9%", pct: 80, tone: "warn" },
  { name: "Mosaic District", value: "60.5%", pct: 58, tone: "ok" },
  { name: "National Landing", value: "59.8%", pct: 50, tone: "ok" },
];
function respond(text: string, role: Role): Answer {
  const t = text.toLowerCase();
  const gated = role === "manager";
  const has = (...k: string[]) => k.some((x) => t.includes(x));

  // ── OWNER: same-store sales & AUV (Executive) ──
  if (has("same-store", "same store", "auv", "trending", "trend", "growing", "grow"))
    return { say: "Same-store sales are up 3.2% over the prior period. AUV is climbing, led by National Landing:", blocks: [
      { t: "kpis", items: [{ label: "Same-store sales", value: "+3.2%", delta: "vs prior period", dir: "up", spark: GTREND }, { label: "AUV, annualized", value: "$1.46M", delta: "+4.1%", dir: "up", sub: "per store" }, { label: "Avg check", value: "$24.80", delta: "+1.9%", dir: "up" }, { label: "Transactions", value: "24.6K", delta: "+2.4%", dir: "up", sub: "this period" }] },
      { t: "trend", title: "Net sales, last 8 weeks", points: WEEKLY_NET, unit: "$", delta: "+3.2%", dir: "up", labels: WEEK_LABELS },
      { t: "bars", title: "Same-store growth, by store", rows: [{ name: "National Landing", value: "+6.4%", pct: 82, tone: "ok" }, { name: "Mosaic District", value: "+3.8%", pct: 55, tone: "ok" }, { name: "Navy Yard", value: "+1.1%", pct: 30, tone: "warn" }, { name: "Mt Vernon Triangle", value: "−0.6%", pct: 16, tone: "bad" }] },
      { t: "donut", title: "Sales by channel", parts: CHANNEL_MIX, center: "58%", centerSub: "In-house" },
      LOC_TABLE,
      { t: "rec", title: "Protect National Landing's momentum", why: "It's carrying group growth at +6.4%. Mt Vernon is the only store shrinking, and a delivery promo is the cause, not demand.", action: "See Mt Vernon detail" },
    ], src: "Executive · same-store sales", chips: ["Which store is most profitable?", "Where are we losing money?"] };

  // ── OWNER: store P&L ranking (Executive) ──
  if (has("most profitable", "profitab", "p&l", "p and l", "ranking", "best store", "margin by"))
    return { say: "Ranked by store P&L margin: National Landing leads, Mt Vernon trails the group by 6 points:", blocks: [
      { t: "kpis", items: [{ label: "Top store", value: "National Landing", dir: "up", sub: "12.4% margin" }, { label: "Group margin", value: "10.0%", delta: "0.4 pts under", dir: "down", sub: "target 11%" }, { label: "Bottom store", value: "Mt Vernon", dir: "down", sub: "6.1% margin" }, { label: "Spread", value: "6.3 pts", delta: "top → bottom", dir: "down" }] },
      { t: "trend", title: "Group P&L margin, last 8 weeks", points: [9.2, 9.6, 9.0, 9.9, 10.2, 9.8, 10.0, 10.4], unit: "", delta: "0.4 pts under target", dir: "down", labels: WEEK_LABELS },
      { t: "bars", title: "P&L margin by store", rows: [{ name: "National Landing", value: "12.4%", pct: 90, tone: "ok" }, { name: "Mosaic District", value: "10.8%", pct: 70, tone: "ok" }, { name: "Navy Yard", value: "8.9%", pct: 48, tone: "warn" }, { name: "Mt Vernon Triangle", value: "6.1%", pct: 26, tone: "bad" }] },
      { t: "donut", title: "Share of group profit", parts: [{ name: "National Landing", value: 38 }, { name: "Mosaic District", value: 28 }, { name: "Navy Yard", value: 22 }, { name: "Mt Vernon", value: 12 }], center: "38%", centerSub: "Nat'l Landing" },
      LOC_TABLE,
      { t: "rec", title: "Fix Mt Vernon before opening #5", why: "One store sits 6 points below the group on margin. Closing half that gap adds more profit than a new location's first quarter.", action: "Open Mt Vernon P&L" },
    ], src: "Executive · store P&L", chips: ["Where are we losing money?", "Are we pacing to target this month?"] };

  // ── OWNER: pacing to target (Targets & Budget) ──
  if (has("pacing", "pace", "to target", "on target", "on track", "budget"))
    return { say: "You're at 61% of the monthly sales target with 67% of the month gone, pacing about 4 points behind:", blocks: [
      { t: "kpis", items: [{ label: "MTD sales", value: "$312K", delta: "61% of target", dir: "flat", sub: "month 67% elapsed" }, { label: "Pace", value: "−4 pts", delta: "behind", dir: "down" }, { label: "Projected", value: "$461K", delta: "−$14K vs goal", dir: "down", sub: "target $475K" }, { label: "Days left", value: "10", dir: "flat", sub: "to recover" }] },
      { t: "trend", title: "MTD sales vs pace, this month", points: [45, 92, 138, 180, 225, 260, 290, 312], unit: "$", delta: "61% of $475K", dir: "down", labels: ["D4", "D8", "D12", "D16", "D20", "D24", "D28", "D30"] },
      { t: "bars", title: "Pacing to target, by store", rows: [{ name: "National Landing", value: "ahead", pct: 74, tone: "ok" }, { name: "Mosaic District", value: "on pace", pct: 62, tone: "ok" }, { name: "Navy Yard", value: "behind", pct: 48, tone: "warn" }, { name: "Mt Vernon Triangle", value: "behind", pct: 40, tone: "bad" }] },
      { t: "donut", title: "Target met so far", parts: [{ name: "Achieved", value: 61 }, { name: "Remaining", value: 39 }], center: "61%", centerSub: "of target" },
      { t: "rec", title: "Push the two stores dragging the group", why: "Navy Yard and Mt Vernon are the whole $14K gap. A dinner-daypart promo at both recovers most of it before month-end.", action: "Update budget" },
    ], src: "Targets · pacing", chips: ["Which store is most profitable?", "How are same-store sales trending?"] };

  // ── OWNER: losing money / leak (channel profit & loss prevention) ──
  if (has("losing money", "lose money", "leak", "leaking", "bleed", "drain", "loss"))
    return { say: "Your biggest loss is delivery at Mt Vernon, a 20%-off promo running below breakeven:", blocks: [
      { t: "kpis", items: [{ label: "Biggest leak", value: "Mt Vernon", delta: "delivery promo", dir: "down" }, { label: "Promo loss, wk", value: "−$70", dir: "down", sub: "on $1,340 of orders" }, { label: "Other 3 stores", value: "+$320", dir: "up", sub: "delivery net" }, { label: "Delivery margin", value: "8¢", delta: "on the $", dir: "flat", sub: "ex. Mt Vernon" }] },
      { t: "bars", title: "Delivery net contribution, by store", rows: DELIVERY_BARS },
      { t: "donut", title: "Where every sales dollar goes", parts: [{ name: "Food", value: 32 }, { name: "Labor", value: 30 }, { name: "Occupancy", value: 16 }, { name: "Profit", value: 10 }], center: "10%", centerSub: "Profit" },
      { t: "trend", title: "Mt Vernon delivery contribution, 8 weeks", points: [40, 30, 18, 5, -12, -34, -55, -70], unit: "$", delta: "−$70/wk", dir: "down", labels: WEEK_LABELS },
      LOC_TABLE,
      { t: "rec", title: "Pause the Mt Vernon 20%-off delivery promo", why: "It's the only below-breakeven channel in the group, about −$70 a week for no measurable new demand. Pausing it is the single highest-value move.", action: "Pause promo" },
    ], src: "Executive · loss prevention", chips: ["Which store is most profitable?", "Are we pacing to target this month?"] };

  // ── OPERATOR: food cost by store (Food Cost & Inventory) ──
  if (has("food cost", "cogs", "waste", "inventory"))
    return { say: "Food cost is 31.8% group-wide, in band, but waste is creeping at two stores:", blocks: [
      { t: "kpis", items: [{ label: "Food cost %", value: "31.8%", delta: "in band", dir: "flat", sub: "target 32%" }, { label: "Theoretical gap", value: "+1.4 pts", dir: "down", sub: "actual vs ideal" }, { label: "Waste, wk", value: "$1,210", delta: "+18%", dir: "down" }, { label: "Worst category", value: "Proteins", dir: "down", sub: "+2.1 pts" }] },
      { t: "trend", title: "Food cost %, last 8 weeks", points: [31.1, 31.4, 31.2, 31.6, 31.5, 31.9, 31.7, 31.8], unit: "", delta: "creeping up", dir: "down", labels: WEEK_LABELS },
      { t: "bars", title: "Food cost vs 32% target, by store", rows: [{ name: "Navy Yard", value: "33.9%", pct: 86, tone: "bad" }, { name: "Mt Vernon Triangle", value: "32.6%", pct: 66, tone: "warn" }, { name: "Mosaic District", value: "31.2%", pct: 44, tone: "ok" }, { name: "National Landing", value: "30.1%", pct: 30, tone: "ok" }] },
      { t: "donut", title: "COGS by category", parts: [{ name: "Proteins", value: 44 }, { name: "Produce", value: 26 }, { name: "Dairy", value: 18 }, { name: "Dry goods", value: 12 }], center: "44%", centerSub: "Proteins" },
      { t: "rec", title: "Audit Navy Yard portioning this week", why: "Its 1.4-point theoretical gap is almost all proteins, a portioning or waste issue, not price. A line check is the fix.", action: "Open waste log" },
    ], src: "Food Cost · COGS & waste", chips: ["Which of my stores are off plan?", "How's labor across my district?"] };

  // ── OPERATOR: prep / forecast (Forecasting) ──
  if (has("prep", "forecast", "tomorrow", "how much"))
    return { say: "Tomorrow is forecast 8% above a normal Thursday, driven by National Landing:", blocks: [
      { t: "kpis", items: [{ label: "Forecast covers", value: "1,340", delta: "+8%", dir: "up", sub: "vs avg Thu" }, { label: "Peak daypart", value: "Dinner", dir: "flat", sub: "6–8pm" }, { label: "Confidence", value: "High", dir: "up", sub: "92% accuracy" }, { label: "Prep lift", value: "+12%", dir: "up", sub: "proteins" }] },
      { t: "trend", title: "Covers, last 8 days + tomorrow", points: COVERS_TREND, unit: "", delta: "+8% tomorrow", dir: "up", labels: ["Th", "F", "Sa", "Su", "M", "Tu", "W", "Th+"] },
      { t: "bars", title: "Forecast covers by store, tomorrow", rows: [{ name: "National Landing", value: "420", pct: 90, tone: "ok" }, { name: "Mosaic District", value: "360", pct: 74, tone: "ok" }, { name: "Mt Vernon Triangle", value: "300", pct: 60, tone: "ok" }, { name: "Navy Yard", value: "260", pct: 50, tone: "ok" }] },
      { t: "donut", title: "Forecast covers by daypart", parts: [{ name: "Dinner", value: 48 }, { name: "Lunch", value: 34 }, { name: "Late", value: 18 }], center: "48%", centerSub: "Dinner" },
      { t: "rec", title: "Prep heavy at National Landing", why: "It's forecast 8% over normal in the dinner daypart. Bump protein prep and add one closing server to keep ticket times down.", action: "See prep list" },
    ], src: "Forecast · items to prep", chips: ["What's my food cost by store?", "How's labor across my district?"] };

  // ── MANAGER: fix this shift (Labor by shift) ──
  if (has("fix", "this shift", "next shift", "one change"))
    return { say: "One change tonight: dinner is overstaffed against forecast covers.", blocks: [
      { t: "kpis", items: [{ label: "Forecast covers", value: "210", dir: "flat", sub: "tonight" }, { label: "Scheduled for", value: "235", delta: "+25 over", dir: "down" }, { label: "Labor impact", value: "2 server-hrs", delta: "over", dir: "down", sub: "if unchanged" }, { label: "Labor %", value: "30.3%", delta: "2.3 pts over", dir: "down", sub: "target 28%" }] },
      { t: "trend", title: "Covers by hour, tonight", points: [14, 22, 30, 38, 52, 46, 28, 16], unit: "", delta: "peak 6–7pm", dir: "flat", labels: ["3p", "4p", "5p", "6p", "7p", "8p", "9p", "10p"] },
      { t: "bars", title: "Scheduled vs needed, by hour", rows: [{ name: "5–6pm", value: "on", pct: 60, tone: "ok" }, { name: "6–7pm", value: "on", pct: 92, tone: "ok" }, { name: "7–8pm", value: "1 over", pct: 80, tone: "warn" }, { name: "8–9pm", value: "1 over", pct: 55, tone: "warn" }] },
      { t: "rec", title: "Release one server after the 7pm rush", why: "You're staffed for 235 covers but forecast is 210. Cutting one server once the dinner push clears brings labor to target with no service risk.", action: "Adjust schedule" },
    ], src: "Labor · by shift", chips: ["When's my rush today?", "How's my labor trending?"] };

  // ── MANAGER / OWNER: labor (Labor & Staffing) ──
  if (has("labor", "labour", "overtime", "staff"))
    return { say: gated ? "Dinner is the outlier, 1.5–2.5 points over target since Monday:" : "Labor's up 1.9 points since Monday, all in dinner shifts. Covers were flat, so it's staffing, not volume:", blocks: [
      { t: "kpis", items: [{ label: "Labor %", value: "29.4%", delta: "1.4 pts over", dir: "down", sub: "target 28%" }, { label: "Sales / labor hr", value: "$46", delta: "−$3", dir: "down" }, { label: "Overtime", value: "18 hrs", delta: "+6", dir: "down", sub: "this week" }, { label: "Worst daypart", value: "Dinner", dir: "down", sub: "+2.1 pts" }] },
      { t: "trend", title: "Labor %, last 8 weeks", points: [27.9, 28.2, 28.0, 28.6, 29.0, 28.8, 29.2, 29.4], unit: "", delta: "drifting over", dir: "down", labels: WEEK_LABELS },
      { t: "bars", title: "Labor vs 28% target, by store", rows: [{ name: "Mt Vernon Triangle", value: "30.3%", pct: 88, tone: "bad" }, { name: "Navy Yard", value: "30.3%", pct: 88, tone: "bad" }, { name: "National Landing", value: "28.6%", pct: 60, tone: "warn" }, { name: "Mosaic District", value: "28.6%", pct: 60, tone: "warn" }] },
      { t: "donut", title: "Labor hours by role", parts: [{ name: "Servers", value: 42 }, { name: "Kitchen", value: 38 }, { name: "Host / bus", value: 12 }, { name: "Mgmt", value: 8 }], center: "42%", centerSub: "Servers" },
      { t: "rec", title: "Match dinner staffing to covers", why: "Both high-labor stores are scheduling for ~235 covers and doing ~210. Trimming one dinner server at each closes the overage.", action: "Adjust schedule" },
    ], src: "Labor · labor %", chips: ["What should each store prep tomorrow?", "What's my food cost by store?"] };

  // ── OPERATOR: off plan / compare locations (Executive ranking) ──
  if (has("off plan", "off-plan", "compare", "rank", "which store", "which location", "side by side", "locations", "leaderboard"))
    return { say: "All four, ranked by prime cost against your 58% target:", blocks: [
      { t: "kpis", items: [{ label: "On plan", value: "2 of 4", dir: "flat", sub: "prime ≤ target" }, { label: "Best", value: "National Landing", dir: "up", sub: "59.8% prime" }, { label: "Needs attention", value: "Mt Vernon", dir: "down", sub: "64.1% prime" }, { label: "Group prime", value: "61.8%", delta: "3.8 pts over", dir: "down", sub: "target 58%" }] },
      { t: "bars", title: "Prime cost vs 58% target, by store", rows: PRIME_BARS },
      { t: "donut", title: "Stores by status", parts: [{ name: "On plan", value: 50 }, { name: "Watch", value: 25 }, { name: "Off plan", value: 25 }], center: "2 / 4", centerSub: "on plan" },
      LOC_TABLE,
      { t: "rec", title: "Start with Navy Yard: the fastest fix", why: "It's off plan on labor, not channel, a scheduling change you control this week. Mt Vernon needs the promo decision first.", action: "Adjust schedule" },
    ], src: "Executive · store ranking", chips: ["How's labor across my district?", "What's my food cost by store?"] };

  // ── MANAGER: rush / peak (Traffic Insights) ──
  if (has("rush", "peak", "traffic", "busy", "when"))
    return { say: "Your rush today is 6–8pm, and 42% of covers land in that window:", blocks: [
      { t: "kpis", items: [{ label: "Peak window", value: "6–8pm", dir: "flat", sub: "42% of covers" }, { label: "Forecast covers", value: "210", delta: "≈ avg", dir: "flat" }, { label: "Lunch wave", value: "12–1pm", dir: "flat", sub: "second peak" }, { label: "Slowest", value: "3–5pm", dir: "flat", sub: "9% of covers" }] },
      { t: "trend", title: "Covers by hour, today", points: [12, 24, 38, 30, 18, 14, 34, 52, 46, 28, 16], unit: "", delta: "peak 6–7pm", dir: "flat", labels: ["11a", "12p", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"] },
      { t: "bars", title: "Covers by hour, dinner", rows: [{ name: "6–7pm", value: "52", pct: 92, tone: "warn" }, { name: "7–8pm", value: "46", pct: 80, tone: "warn" }, { name: "8–9pm", value: "28", pct: 45, tone: "ok" }, { name: "12–1pm", value: "38", pct: 60, tone: "ok" }] },
      { t: "donut", title: "Covers by daypart", parts: [{ name: "Dinner", value: 48 }, { name: "Lunch", value: 34 }, { name: "Off-peak", value: 18 }], center: "48%", centerSub: "Dinner" },
      { t: "rec", title: "Full floor 5:45–8pm", why: "42% of the day's covers hit in two hours. Stagger breaks before 5:45 so the whole team is on for the dinner push.", action: "Adjust schedule" },
    ], src: "Traffic · peak hours", chips: ["What do I fix this shift?", "How did my store do yesterday?"] };

  // ── MANAGER: yesterday at my store / owner: did we make money (Daily Ops / Sales) ──
  if (has("make money", "profit", "bottom line", "did we do", "how did", "net sales", "did we make", "yesterday"))
    return gated
      ? { say: "Dollars are gated for your role, so here's the operational read on yesterday:", blocks: [
          { t: "kpis", items: [{ label: "Covers", value: "212", delta: "≈ flat", dir: "flat", sub: "vs midweek avg" }, { label: "Labor %", value: "30.3%", delta: "2.3 pts over", dir: "down", sub: "target 28%" }, { label: "Voids", value: "4", delta: "≈ normal", dir: "flat" }, { label: "Comped checks", value: "6", delta: "≈ normal", dir: "flat", sub: "of 212 covers" }] },
          { t: "trend", title: "Covers by hour, yesterday", points: [12, 26, 38, 28, 16, 14, 32, 50, 44, 26], unit: "", delta: "peak 6–7pm", dir: "flat", labels: ["11a", "12p", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p"] },
          { t: "bars", title: "Labor vs plan, by shift", rows: [{ name: "Lunch", value: "on plan", pct: 55, tone: "ok" }, { name: "Dinner", value: "2 hrs over", pct: 88, tone: "bad" }, { name: "Close", value: "on plan", pct: 40, tone: "ok" }] },
          { t: "rec", title: "The miss was dinner staffing", why: "Two extra server-hours against the covers you actually did, not a sales problem. Tonight's schedule is where to fix it.", action: "Adjust schedule" },
        ], src: "Daily Ops · yesterday", chips: ["What do I fix this shift?", "When's my rush today?"] }
      : { say: "Yes, but only just. $1,840 net across all four, about a 10% margin:", blocks: [
          { t: "kpis", items: [{ label: "Net profit, est.", value: "$1,840", delta: "10.0% margin", dir: "up", spark: GTREND }, { label: "Net sales", value: "$18,420", delta: "2.1%", dir: "down", sub: "vs avg" }, { label: "Prime cost", value: "62.0%", delta: "4.0 pts over", dir: "down", sub: "target 58%" }, { label: "Covers", value: "212", delta: "≈ flat", dir: "flat", sub: "all four" }] },
          { t: "trend", title: "Net sales, last 8 days", points: [17.2, 18.0, 16.1, 19.8, 18.4, 17.9, 18.6, 18.42], unit: "$", delta: "−2.1% vs avg", dir: "down", labels: ["Th", "F", "Sa", "Su", "M", "Tu", "W", "Th"] },
          { t: "prime", food: 32.5, labor: 29.5, target: 58 },
          { t: "bars", title: "Delivery net contribution, by store", rows: DELIVERY_BARS },
          { t: "donut", title: "Net sales by channel", parts: CHANNEL_MIX, center: "58%", centerSub: "In-house" },
          LOC_TABLE,
          { t: "rec", title: "Pause the Mt Vernon delivery promo", why: "One below-breakeven promo pulled the group average down. Pausing it lifts tomorrow's number with no other change.", action: "Pause promo" },
        ], src: "Sales · gross to net", chips: ["Where are we losing money?", "Which store is most profitable?"] };

  // ── secondary / legacy topics ──
  if (has("prime"))
    return { say: "Prime cost sat at 62.0%, 4 points over target. Food's in band; the drift is labor:", blocks: [
      { t: "prime", food: 32.5, labor: 29.5, target: 58 },
      { t: "bars", title: "Food vs labor gap to target", rows: [{ name: "Food cost", value: "in band", pct: 46, tone: "ok" }, { name: "Labor", value: "over target", pct: 84, tone: "bad" }] },
      { t: "rec", title: "The fix is labor, not food", why: "Food is in band everywhere. Labor is 1.6–2.3 points high, all on dinner shifts, a scheduling change, not a menu one.", action: "See labor by shift" },
    ], src: "POS + payroll", chips: ["How's labor across my district?", "Which of my stores are off plan?"] };
  if (has("deliver", "worth it", "third party", "doordash", "uber", "grubhub"))
    return { say: "Delivery keeps about 8¢ on the dollar after commissions, promos and food & labor, thin but positive, except Mt Vernon:", blocks: [
      { t: "bars", title: "Delivery net contribution, by store", rows: DELIVERY_BARS },
      { t: "rec", title: "Keep delivery, fix the one promo", why: "Three stores clear 8¢ on the dollar, worth keeping. Only Mt Vernon's 20%-off promo runs negative.", action: "Pause promo" },
    ], src: "channel economics", chips: ["Where are we losing money?", "Which store is most profitable?"] };
  if (has("mt vernon", "vernon"))
    return { say: "Mt Vernon is off plan on channel economics, not the kitchen:", blocks: [
      { t: "kpis", items: [{ label: "Net sales", value: "$5,980", delta: "off plan", dir: "down" }, { label: "Prime cost", value: "64.1%", delta: "6.1 pts over", dir: "down", sub: "target 58%" }, { label: "Delivery contribution", value: "−$70", dir: "down", sub: "below breakeven" }] },
      { t: "bars", title: "Prime cost vs 58% target, by store", rows: PRIME_BARS },
      { t: "rec", title: "Pause the 20%-off delivery promo", why: "The kitchen is fine. The whole gap is one below-breakeven promo. Pausing it is the single highest-value move.", action: "Pause promo" },
    ], src: "delivery + POS", chips: ["Where are we losing money?", "Which store is most profitable?"] };
  if (has("national landing", "navy yard", "mosaic")) {
    const store = STORES2.find((s) => t.includes(s.name.toLowerCase()) || t.includes(s.name.split(" ")[0].toLowerCase()));
    if (store) {
      const gap = store.prime - 58, over = gap > 0;
      return { say: `${store.name} is ${store.status === "bad" ? "off plan" : store.status === "warn" ? "worth watching" : "on plan"} against your targets:`, blocks: [
        { t: "kpis", items: [
          { label: "Net sales", value: money(store.net), dir: store.status === "ok" ? "up" : "down", sub: "yesterday" },
          { label: "Prime cost", value: store.prime.toFixed(1) + "%", delta: `${over ? "+" : ""}${gap.toFixed(1)} pts`, dir: over ? "down" : "up", sub: "target 58%" },
          { label: "Status", value: store.status === "ok" ? "On plan" : store.status === "warn" ? "Watch" : "Off plan", dir: store.status === "ok" ? "up" : "down" },
        ] },
        { t: "bars", title: "Prime cost vs 58% target, by store", rows: PRIME_BARS },
        { t: "rec", title: over ? `Bring ${store.name} back to plan` : `${store.name} is a model store`, why: over ? `It's ${gap.toFixed(1)} points over target, mostly dinner labor. A scheduling fix closes most of the gap this week.` : `On plan on prime and growing. Worth studying what's working to lift the others.`, action: over ? "Adjust schedule" : "See store P&L" },
      ], src: "per-location", chips: ["Compare all four locations", "How's labor across my district?"] };
    }
  }
  if (has("hello", "hey", "hi ", "thanks", "thank", "help"))
    return { say: "Anytime. Ask me for a view: same-store sales, store P&L, labor, food cost, pacing, or any single store.", chips: ["How are same-store sales trending?", "Where are we losing money?"] };
  return { say: "I build views from the metrics your dashboard already tracks: sales & AUV, store P&L, labor, food cost, traffic, forecast and pacing. Try one of these:", chips: ["How are same-store sales trending?", "Which store is most profitable?", "Where are we losing money?"] };
}

function nameFromQuery(q: string): string {
  let s = q.trim().replace(/[?.!]+$/, "");
  s = s.replace(/\b(yesterday|today|this week|last week|this month|this year)\b/gi, "").replace(/\s{2,}/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Custom view";
}
// Kutlerri can READ but never WRITE to the source systems, so a recommendation's button
// is always a read-only drill-down (open the detail / next view), never an execution.
const REC_FOLLOW: Record<string, { label: string; follow: string }> = {
  "Pause promo": { label: "See Mt Vernon's detail", follow: "Show me Mt Vernon's detail" },
  "Draft the promo": { label: "See Mt Vernon's detail", follow: "Show me Mt Vernon's detail" },
  "Update budget": { label: "See store P&L", follow: "Which store is most profitable?" },
  "Adjust schedule": { label: "See labor by shift", follow: "What do I fix this shift?" },
  "Open waste log": { label: "See stores off plan", follow: "Which of my stores are off plan?" },
  "See prep list": { label: "See labor across the district", follow: "How's labor across my district?" },
  "Open Mt Vernon P&L": { label: "See Mt Vernon's detail", follow: "Show me Mt Vernon's detail" },
  "See Mt Vernon detail": { label: "See Mt Vernon's detail", follow: "Show me Mt Vernon's detail" },
  "See labor by shift": { label: "See labor across the district", follow: "How's labor across my district?" },
  "See staffing": { label: "See what to fix this shift", follow: "What do I fix this shift?" },
  "See staffing plan": { label: "See what to prep tomorrow", follow: "What should each store prep tomorrow?" },
  "See store P&L": { label: "See store P&L", follow: "Which store is most profitable?" },
};
function readOnlyRec(b: Block): Block {
  if (b.t !== "rec" || !b.action) return b;
  const m = REC_FOLLOW[b.action];
  return m ? { ...b, action: m.label, follow: m.follow } : b;
}
// "Compare vs prior period" → a period-over-period strip at the top of the view,
// read off the KPI deltas the components already carry (read-only, on rails).
function compareCallout(blocks: Block[], label: string): Block {
  const kb = blocks.find((b) => b.t === "kpis") as Extract<Block, { t: "kpis" }> | undefined;
  if (kb && kb.items.length) {
    const parts = kb.items.slice(0, 3).map((i) => `${i.label.toLowerCase()} ${i.delta ?? "≈ flat"}`);
    const anyDown = kb.items.some((i) => i.dir === "down");
    return { t: "callout", tone: anyDown ? "warn" : "ok", text: `vs the prior period (${label}): ${parts.join(", ")}.` };
  }
  return { t: "callout", tone: "ok", text: `Compared against the prior period (${label}); change is shown on each metric.` };
}
// Keep a view's wording honest against its date range. The static library is authored for the
// daily case ("yesterday" / "tonight"); for any wider range we restate the period so the
// narration never contradicts the filter bar. Hour-grain charts become "a typical day".
function relabelPeriod(a: Answer, range: Range, label: string): Answer {
  if (range === "yesterday") return a;
  const period = label.toLowerCase();
  const say = a.say
    .replace(/\bon (yesterday|today)\b/gi, "over the " + period)
    .replace(/\btonight\b/gi, "over the " + period)
    .replace(/\b(yesterday|today)\b/gi, period);
  const blocks = a.blocks?.map((b): Block => {
    if ((b.t === "trend" || b.t === "bars" || b.t === "donut") && b.title) {
      if (/\bby hour\b/i.test(b.title)) return { ...b, title: b.title.replace(/,?\s*(yesterday|tonight|today)\b/i, ", a typical day") };
      if (/\b(yesterday|tonight|today)\b/i.test(b.title)) return { ...b, title: b.title.replace(/\b(yesterday|tonight|today)\b/gi, period) };
    }
    return b;
  });
  return { ...a, say, blocks };
}
// If the question itself names a timeframe, that wins over the sticky default for this view —
// so "how did we do yesterday" builds a daily view even when the last range was 7 days.
function queryRange(q: string): Range | null {
  const t = q.toLowerCase();
  if (/\bthis month\b|\bpacing\b|\bpace\b|\bmtd\b|\bmonth to date\b/.test(t)) return "month";
  if (/\byesterday\b|\btonight\b|\btoday\b|\bthis shift\b|\bnext shift\b|\bmy rush\b|\bthis rush\b/.test(t)) return "yesterday";
  if (/\blast 4 weeks\b|\b4 weeks\b|\b28 days\b/.test(t)) return "4w";
  if (/\bthis week\b|\blast week\b|\bpast week\b|\b7 days?\b|\bseven days?\b/.test(t)) return "7d";
  return null;
}
function composeView(q: string, role: Role, range: Range, opts: ViewOpts, builtAt: string, custom?: DateRange | null): BuiltView {
  const label = labelFor(range, custom);
  const a = relabelPeriod(respond(q, role), range, label);
  let blocks: Block[] = (a.blocks ?? [{ t: "note", text: a.say }]).map(readOnlyRec);
  // "Break down by store" → make sure the per-location table is in the view
  if (opts.breakdown && !blocks.some((b) => b.t === "table")) {
    const recAt = blocks.findIndex((b) => b.t === "rec");
    blocks = recAt >= 0 ? [...blocks.slice(0, recAt), LOC_TABLE, ...blocks.slice(recAt)] : [...blocks, LOC_TABLE];
  }
  // "Compare vs prior period" → prepend the comparison strip
  if (opts.compare) blocks = [compareCallout(blocks, label), ...blocks];
  return { id: Math.random().toString(36).slice(2, 9), name: nameFromQuery(q), query: q, range, custom: range === "custom" ? (custom ?? undefined) : undefined, opts, summary: a.blocks ? a.say : "", blocks, suggestions: a.chips ?? ["Which store is most profitable?", "Where are we losing money?"], builtAt };
}

// The USER rates how good a built view is (not the agent) — a quick feedback score the agent
// asks for after a build. Stored on the view; the agent uses it to learn what lands.
type Rating = "up" | "mid" | "down";
const RATINGS: { key: Rating; label: string; tone: Tone }[] = [
  { key: "up", label: "Spot on", tone: "ok" },
  { key: "mid", label: "Okay", tone: "warn" },
  { key: "down", label: "Off", tone: "bad" },
];
const RATING_LABEL: Record<Rating, string> = { up: "Spot on", mid: "Okay", down: "Off" };
const RATING_TONE: Record<Rating, Tone> = { up: "ok", mid: "warn", down: "bad" };

// what the agent points at when it narrates a built view
type NarrPoint = { text: string; idx: number; row?: string };
function deriveNarration(blocks: Block[]): NarrPoint[] {
  const pts: NarrPoint[] = [];
  const kpiIdx = blocks.findIndex((b) => b.t === "kpis");
  const kb = kpiIdx >= 0 ? blocks[kpiIdx] : null;
  if (kb && kb.t === "kpis" && kb.items[0]) pts.push({ text: `${kb.items[0].label} · ${kb.items[0].value}`, idx: kpiIdx });
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t === "bars") { const bad = b.rows.find((r) => r.tone === "bad") || b.rows.find((r) => r.tone === "warn"); if (bad) { pts.push({ text: `Weak spot · ${shortLbl(bad.name)}`, idx: i, row: bad.name }); break; } }
    if (b.t === "table") { const bad = b.rows.find((r) => r.status === "bad") || b.rows.find((r) => r.status === "warn"); if (bad) { pts.push({ text: `Weak spot · ${shortLbl(bad.name)}`, idx: i, row: bad.name }); break; } }
  }
  const recIdx = blocks.findIndex((b) => b.t === "rec");
  if (recIdx >= 0) pts.push({ text: "My recommendation", idx: recIdx });
  return pts;
}

// addable component library — what "Make it different" can insert
type AddKind = "kpis" | "trend" | "bars" | "donut" | "table";
const ADD_LABEL: Record<AddKind, string> = { kpis: "KPI row", trend: "Trend line", bars: "Comparison bars", donut: "Channel mix", table: "Locations table" };
function makeBlock(kind: AddKind): Block {
  switch (kind) {
    case "kpis": return { t: "kpis", items: [{ label: "Net sales", value: "$18,420", delta: "+2.1%", dir: "up" }, { label: "Prime cost", value: "61.8%", delta: "3.8 pts over", dir: "down", sub: "target 58%" }, { label: "Covers", value: "212", delta: "≈ flat", dir: "flat" }, { label: "Avg check", value: "$24.80", delta: "+1.9%", dir: "up" }] };
    case "trend": return { t: "trend", title: "Net sales, last 8 weeks", points: WEEKLY_NET, unit: "$", delta: "+3.2%", dir: "up", labels: WEEK_LABELS };
    case "bars": return { t: "bars", title: "Prime cost vs 58% target, by store", rows: PRIME_BARS };
    case "donut": return { t: "donut", title: "Sales by channel", parts: CHANNEL_MIX, center: "58%", centerSub: "In-house" };
    case "table": return LOC_TABLE;
  }
}

// ── chart-type switching (bar ↔ line ↔ donut) on the same data ──
type ChartKind = "bar" | "line" | "donut";
const isChart = (b: Block) => b.t === "bars" || b.t === "trend" || b.t === "donut";
const chartKindOf = (b: Block): ChartKind | null => (b.t === "bars" ? "bar" : b.t === "trend" ? "line" : b.t === "donut" ? "donut" : null);
const shortLbl = (s: string) => { const w = s.split(" "); return w.length > 2 ? w.slice(0, 2).join(" ") : s; };
function chartCats(b: Block): { name: string; num: number; label: string; tone?: Tone }[] {
  if (b.t === "bars") return b.rows.map((r) => ({ name: r.name, num: r.pct, label: r.value, tone: r.tone }));
  if (b.t === "donut") return b.parts.map((p) => ({ name: p.name, num: p.value, label: p.value + "%" }));
  if (b.t === "trend") return b.points.map((v, i) => ({ name: b.labels?.[i] ?? String(i + 1), num: v, label: (b.unit ?? "") + v }));
  return [];
}
const chartTitleOf = (b: Block): string => (b.t === "bars" ? b.title ?? "Comparison" : b.t === "donut" ? b.title : b.t === "trend" ? b.title : "Chart");
const blockTitleOf = (b: Block): string => (isChart(b) ? chartTitleOf(b) : b.t === "table" ? "Locations" : b.t === "kpis" ? "KPIs " + b.items.map((i) => i.label).join(" ") : b.t === "prime" ? "Prime cost vs target" : b.t === "rec" ? "recommendation" : "");
const STOP = new Set(["the", "and", "for", "vs", "per", "this", "last", "your", "with", "chart", "graph", "show", "make", "change", "turn", "into", "to", "as", "a", "an", "of", "by", "me", "it", "line", "bar", "bars", "donut", "pie", "add", "remove", "delete", "drop"]);
const titleTokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
// find the block whose title the user named (by words from its title appearing in the text)
function matchBlockByName(t: string, blocks: Block[], only?: (b: Block) => boolean): number {
  let best = -1, bestScore = 0;
  blocks.forEach((b, i) => {
    if (only && !only(b)) return;
    const toks = titleTokens(blockTitleOf(b)); if (!toks.length) return;
    const hit = toks.filter((w) => t.includes(w)).length;
    const score = hit / toks.length;
    if (hit >= 1 && score > bestScore) { bestScore = score; best = i; }
  });
  return bestScore >= 0.34 ? best : -1;
}
function toChart(b: Block, kind: ChartKind): Block {
  const cats = chartCats(b), title = chartTitleOf(b);
  if (cats.length === 0) return b;
  if (kind === "bar") {
    const max = Math.max(...cats.map((c) => Math.abs(c.num))) || 1;
    return { t: "bars", title, rows: cats.map((c) => ({ name: c.name, value: c.label, pct: Math.max(6, Math.round((Math.abs(c.num) / max) * 100)), tone: c.tone })) };
  }
  if (kind === "donut") {
    const parts = cats.map((c) => ({ name: c.name, value: Math.max(1, Math.round(Math.abs(c.num))) }));
    return { t: "donut", title, parts, center: String(parts[0].value), centerSub: shortLbl(parts[0].name) };
  }
  return { t: "trend", title, points: cats.map((c) => c.num), labels: cats.map((c) => shortLbl(c.name)) };
}

// ===== icons =====
type IconName = "money" | "leak" | "compare" | "channel" | "labor" | "menu" | "clock" | "target" | "box";
const PATHS: Record<IconName, JSX.Element> = {
  money: <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />,
  leak: <path d="M12 2l7 7a7 7 0 1 1-14 0l7-7z" />,
  compare: <path d="M3 6h7M3 12h7M3 18h7M17 4v16M14 7l3-3 3 3M14 17l3 3 3-3" />,
  channel: <><path d="M3 3v18h18" /><path d="M7 15l4-5 3 3 5-7" /></>,
  labor: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  menu: <><path d="M4 3v18M4 3h10a3 3 0 0 1 0 6H4" /><path d="M18 3v18" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  box: <><path d="M3 7l9-4 9 4v10l-9 4-9-4V7z" /><path d="M3 7l9 4 9-4M12 11v10" /></>,
};
function Ic({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{PATHS[name]}</svg>;
}
const NAV_PATHS: Record<NavK, JSX.Element> = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5 10v10h14V10" /></>,
  assistant: <><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="4" /></>,
  locations: <><path d="M3 21h18" /><path d="M5 21V7l7-4 7 4v14" /><path d="M9 9h1M14 9h1M9 13h1M14 13h1" /></>,
  alerts: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 0 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" /></>,
};
function NavIcon({ k, s = 18 }: { k: NavK; s?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{NAV_PATHS[k]}</svg>;
}
const Arrow = ({ s = 17 }: { s?: number }) => (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>);
const Back = ({ s = 16 }: { s?: number }) => (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>);
const Spark = ({ s = 18 }: { s?: number }) => (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="4" /></svg>);
const Lock = () => (<svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>);
const LogoutIcon = () => (<svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></svg>);
const Grid = () => (<svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></svg>);
const XIcon = () => (<svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>);
const Pin = ({ s = 15, filled = false }: { s?: number; filled?: boolean }) => (<svg width={s} height={s} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6Z" /><path d="M12 15v5" /></svg>);
const RateIcon = ({ k, s = 13 }: { k: Rating; s?: number }) => k === "up"
  ? (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm0 0 4-8a2 2 0 0 1 2 2v3h5a2 2 0 0 1 2 2.3l-1.3 6A2 2 0 0 1 16.7 20H7" /></svg>)
  : k === "down"
  ? (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 13V4H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h3Zm0 0 4 8a2 2 0 0 0 2-2v-3h5a2 2 0 0 0 2-2.3l-1.3-6A2 2 0 0 0 16.7 4H7" /></svg>)
  : (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round"><path d="M6 12h12" /></svg>);
function RateChips({ value, onPick, compact }: { value?: Rating; onPick: (r: Rating) => void; compact?: boolean }) {
  return (
    <div className={`ratechips ${compact ? "sm" : ""}`}>
      {RATINGS.map((r) => (
        <button key={r.key} className={`ratechip-b ${r.tone} ${value === r.key ? "on" : ""}`} onClick={() => onPick(r.key)} aria-pressed={value === r.key}>
          <RateIcon k={r.key} /> {r.label}
        </button>
      ))}
    </div>
  );
}
const GearSm = () => <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{NAV_PATHS.settings}</svg>;
const WhiteSpark = ({ s = 22 }: { s?: number }) => (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="4.2" /></svg>);
const AgentOrb = () => (<div className="agentorb"><span className="ring" /><span className="ring" /><span className="ring" /><span className="core2"><WhiteSpark /></span></div>);
function ChartTypeIcon({ k }: { k: ChartKind }) {
  if (k === "bar") return (<svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="11" width="4" height="10" rx="1" /><rect x="10" y="6" width="4" height="15" rx="1" /><rect x="17" y="14" width="4" height="7" rx="1" /></svg>);
  if (k === "line") return (<svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l5-6 4 3 8-9" /></svg>);
  return (<svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6}><circle cx="12" cy="12" r="7.5" /></svg>);
}

export default function Page() {
  const [view, setView] = useState<View>("desktop");
  const [navOpen, setNavOpen] = useState(false);
  const [screen, setScreen] = useState<ScreenK>("login");
  const [userId, setUserId] = useState<string | null>(null);
  const [clock, setClock] = useState("9:41");
  const [tod, setTod] = useState("Good morning");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prefs, setPrefs] = useState<Record<string, "ask" | "dash">>({});
  const [flash, setFlash] = useState("");
  const [builtViews, setBuiltViews] = useState<BuiltView[]>([]);
  const [current, setCurrent] = useState<BuiltView | null>(null);
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  // sticky session filters — the last range/lenses you chose carry into the next query
  const [defRange, setDefRange] = useState<Range>("7d");
  const [defOpts, setDefOpts] = useState<ViewOpts>(NO_OPTS);
  const [defCustom, setDefCustom] = useState<DateRange | null>(null);
  // the draft the follow-up panel edits before you hit Build
  const [pendRange, setPendRange] = useState<Range>("7d");
  const [pendOpts, setPendOpts] = useState<ViewOpts>(NO_OPTS);
  const [pendCustom, setPendCustom] = useState<DateRange | null>(null);
  const [building, setBuilding] = useState(false);
  const [cmd, setCmd] = useState("");
  const [editing, setEditing] = useState(false);
  const [nav, setNav] = useState<NavK>("home");
  // post-build agent follow-up: offer to pin + show a confidence score (skippable)
  const [freshId, setFreshId] = useState<string | null>(null);
  const [askAfterBuild, setAskAfterBuild] = useState(true);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buildTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const profile = byId(userId);

  useEffect(() => {
    const d = new Date();
    const h = d.getHours();
    setTod(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
    setClock(`${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, "0")}`);
  }, []);

  function showFlash(m: string) { setFlash(m); if (flashTimer.current) clearTimeout(flashTimer.current); flashTimer.current = setTimeout(() => setFlash(""), 2400); }
  function resetApp() { setBuiltViews([]); setCurrent(null); setPendingQuery(null); setBuilding(false); setCmd(""); setDefRange("7d"); setDefOpts(NO_OPTS); setDefCustom(null); setPendCustom(null); setFreshId(null); }
  function login(id: string) {
    setUserId(id); resetApp(); setSettingsOpen(false); setScreen("app");
    const p = byId(id); const pref = prefs[id] ?? (p?.kind === "new" ? "ask" : "dash");
    setNav(pref === "ask" ? "assistant" : "home");
  }
  function logout() { setUserId(null); resetApp(); setSettingsOpen(false); setScreen("login"); setNav("home"); }
  function setStart(pref: "ask" | "dash") { if (userId) setPrefs((x) => ({ ...x, [userId]: pref })); setSettingsOpen(false); setNav(pref === "ask" ? "assistant" : "home"); setCurrent(null); setPendingQuery(null); }

  const isEditIntent = (s: string) => /\b(add|remove|delete|drop|hide|simpler|fewer|less|swap|compare|comparison|breakdown|break down)\b/.test(s.toLowerCase()) || /line chart|bar chart|donut|pie chart|as a line|as bars|change the chart|make it a|vs prior|prior period|by store|by location|per store/.test(s.toLowerCase());
  function submitQuery(q: string) {
    const t = q.trim(); if (!t) return; setCmd("");
    if (current && !pendingQuery && isEditIntent(t)) { if (!editing) setEditing(true); editText(t); return; }
    // an explicit timeframe in the question wins; otherwise seed from the sticky range + lenses
    const qr = queryRange(t);
    setPendRange(qr ?? defRange); setPendCustom(qr ? null : defCustom); setPendOpts(defOpts); setPendingQuery(t);
  }
  function cancelPending() { setPendingQuery(null); }
  function togglePendOpt(k: keyof ViewOpts) { setPendOpts((o) => ({ ...o, [k]: !o[k] })); }
  function pickPendRange(r: Range) { setPendRange(r); if (r === "custom") setPendCustom((c) => c ?? defaultCustom()); }
  function setPendCustomRange(patch: Partial<DateRange>) { setPendRange("custom"); setPendCustom((c) => ({ ...(c ?? defaultCustom()), ...patch })); }
  function buildPending() { const q = pendingQuery; if (!q) return; setPendingQuery(null); doBuild(q, pendRange, pendOpts, pendCustom); }
  function doBuild(q: string, r: Range, opts: ViewOpts, custom?: DateRange | null) {
    const p = byId(userId); if (!p) return;
    setDefRange(r); setDefOpts(opts); if (r === "custom") setDefCustom(custom ?? null); // this choice becomes the default for the next query
    setFreshId(null);
    const existing = builtViews.find((v) => v.query.toLowerCase() === q.toLowerCase() && v.range === r && sameOpts(v.opts, opts) && (r !== "custom" || sameCustom(v.custom, custom)));
    if (existing) { setCurrent(existing); showFlash("Reopened your saved view, built " + existing.builtAt); return; }
    setBuilding(true); setCurrent(null);
    if (buildTimer.current) clearTimeout(buildTimer.current);
    buildTimer.current = setTimeout(() => {
      const v = composeView(q, p.role, r, opts, clock, custom);
      setBuiltViews((prev) => [v, ...prev]); setCurrent(v); setBuilding(false); setFreshId(v.id);
    }, 1700);
  }
  function openSaved(v: BuiltView) { setCurrent(v); setPendingQuery(null); setEditing(false); setFreshId(null); }
  function togglePin(id: string) {
    const wasPinned = !!builtViews.find((v) => v.id === id)?.pinned;
    setBuiltViews((prev) => prev.map((v) => (v.id === id ? { ...v, pinned: !v.pinned } : v)));
    setCurrent((c) => (c && c.id === id ? { ...c, pinned: !c.pinned } : c));
    showFlash(wasPinned ? "Unpinned." : "Pinned to Home.");
  }
  function rateView(id: string, r: Rating) {
    setBuiltViews((prev) => prev.map((v) => (v.id === id ? { ...v, rating: r } : v)));
    setCurrent((c) => (c && c.id === id ? { ...c, rating: r } : c));
    showFlash(r === "down" ? "Noted. I'll tune this. Tell me what was off?" : "Thanks, noted. I'll use it to tune your views.");
  }
  function dismissBuildPrompt() { setFreshId(null); }
  function stopAskingAfterBuild() { setAskAfterBuild(false); setFreshId(null); showFlash("I won't ask after builds. Turn it back on in Settings."); }
  function goHome() { setCurrent(null); setPendingQuery(null); setBuilding(false); setEditing(false); setFreshId(null); }
  function goAssistant() { setNav("assistant"); setCurrent(null); setPendingQuery(null); setBuilding(false); setEditing(false); setFreshId(null); }

  // ── "Make it different" editing loop (shared state) ──
  function persistView(v: BuiltView) { setBuiltViews((prev) => prev.map((x) => (x.id === v.id ? v : x))); setCurrent(v); }
  function toggleEdit() { if (current) setEditing((e) => !e); }
  function removeBlock(i: number) {
    if (!current) return;
    if (current.blocks.filter((b) => b.t !== "rec").length <= 1 && current.blocks[i].t !== "rec") { showFlash("A view needs at least one component."); return; }
    persistView({ ...current, blocks: current.blocks.filter((_, idx) => idx !== i) }); showFlash("Removed a component.");
  }
  function addBlock(kind: AddKind) {
    if (!current) return;
    if (kind !== "kpis" && current.blocks.some((b) => b.t === kind)) { showFlash(`${ADD_LABEL[kind]} is already in this view.`); return; }
    const recAt = current.blocks.findIndex((b) => b.t === "rec");
    const b = makeBlock(kind);
    const blocks = recAt >= 0 ? [...current.blocks.slice(0, recAt), b, ...current.blocks.slice(recAt)] : [...current.blocks, b];
    persistView({ ...current, blocks }); showFlash(`Added ${ADD_LABEL[kind]}.`);
  }
  function editRange(r: Range, custom?: DateRange | null) {
    const p = byId(userId); if (!current || !p) return;
    if (r === current.range && (r !== "custom" || sameCustom(custom, current.custom))) return;
    setDefRange(r); if (r === "custom") setDefCustom(custom ?? null); // keep the filter bar's choice sticky for later queries
    const v = composeView(current.query, p.role, r, current.opts, clock, custom);
    persistView({ ...v, id: current.id, name: current.name }); showFlash("Rebuilt for " + labelFor(r, custom));
  }
  function editOpts(patch: Partial<ViewOpts>) {
    const p = byId(userId); if (!current || !p) return;
    const opts = { ...current.opts, ...patch };
    if (sameOpts(opts, current.opts)) return;
    setDefOpts(opts);
    const v = composeView(current.query, p.role, current.range, opts, clock);
    persistView({ ...v, id: current.id, name: current.name });
    showFlash(patch.compare !== undefined ? (opts.compare ? "Comparing vs the prior period." : "Comparison off.")
      : (opts.breakdown ? "Broke it down by store." : "Store breakdown off."));
  }
  function switchType(i: number, kind: ChartKind) {
    if (!current) return;
    const b = current.blocks[i]; if (!b || !isChart(b)) return;
    persistView({ ...current, blocks: current.blocks.map((x, idx) => (idx === i ? toChart(x, kind) : x)) });
    showFlash("Changed to " + (kind === "bar" ? "a bar chart" : kind === "line" ? "a line chart" : "a donut") + ".");
  }
  function editText(txt: string) {
    const t = txt.trim().toLowerCase(); if (!t || !current) return; setCmd("");
    // chart-type change first — "make it a line chart", "show as bars", "pie"
    const ck: ChartKind | null = /line chart|as a line|line graph|to a line|make.*line/.test(t) ? "line" : /bar chart|as bars|to bars|bar graph/.test(t) ? "bar" : /donut|pie|doughnut/.test(t) ? "donut" : null;
    if (ck) {
      // 1) by chart TITLE ("change P&L margin by store to a line"); 2) by type word; 3) first chart not already this kind
      let i = matchBlockByName(t, current.blocks, isChart);
      if (i < 0) i = /\bbars?\b/.test(t) && ck !== "bar" ? current.blocks.findIndex((b) => b.t === "bars")
        : /\btrend\b|\bline\b/.test(t) && ck !== "line" ? current.blocks.findIndex((b) => b.t === "trend")
        : /\bdonut\b|\bpie\b|\bchannel\b|\bmix\b/.test(t) && ck !== "donut" ? current.blocks.findIndex((b) => b.t === "donut")
        : -1;
      if (i < 0) i = current.blocks.findIndex((b) => isChart(b) && chartKindOf(b) !== ck);
      if (i < 0) i = current.blocks.findIndex(isChart);
      if (i >= 0) switchType(i, ck); else showFlash("There's no chart in this view to change.");
      return;
    }
    const typeFrom = (): AddKind | null => (/table|location/.test(t) ? "table" : /trend|line|over time|history/.test(t) ? "trend" : /donut|mix|channel|share/.test(t) ? "donut" : /bar|compar|rank/.test(t) ? "bars" : /kpi|number|metric|stat|card/.test(t) ? "kpis" : null);
    // comparison / breakdown lenses by chat — matched before remove/add so "remove comparison" toggles the lens
    if (/compare|comparison|vs prior|prior period|versus|year over year|yoy/.test(t)) { editOpts({ compare: !/no longer|stop|turn off|without|^remove|drop|hide|off\b/.test(t) }); return; }
    if (/break ?down|by store|by location|per store|per location|each store|split by/.test(t)) { editOpts({ breakdown: !/no longer|stop|turn off|without|^remove|drop|hide|off\b/.test(t) }); return; }
    if (/remove|delete|drop|hide|fewer|less|simpler|shorter/.test(t)) {
      // 1) by component TITLE; 2) by type word; 3) the last non-rec component
      let idx = matchBlockByName(t, current.blocks);
      if (idx < 0) { const k = typeFrom(); idx = k ? current.blocks.findIndex((b) => b.t === k) : -1; }
      if (idx < 0) { const last = current.blocks.length - 1; idx = current.blocks[last]?.t === "rec" ? last - 1 : last; }
      if (idx >= 0) removeBlock(idx); else showFlash("Tell me which to remove: name the chart, or the table.");
      return;
    }
    if (/add|more|include|show|also|bring/.test(t)) {
      const k = typeFrom();
      if (k) addBlock(k); else showFlash("Tell me what to add: a trend, comparison bars, channel mix, or the locations table.");
      return;
    }
    // date range by chat
    const rr: Range | null = /yesterday/.test(t) ? "yesterday" : /7|seven|week|last week/.test(t) ? "7d" : /4 ?week|four week|28/.test(t) ? "4w" : /month/.test(t) ? "month" : null;
    if (rr) { editRange(rr); return; }
    if (/date|range|period|day/.test(t)) { showFlash("Pick a new date range from the filter bar above."); return; }
    showFlash("Try: “add a trend”, “remove the table”, or change the date range.");
  }
  function onNav(k: NavK) { if (k === "home") { setNav("home"); goHome(); } else if (k === "assistant") { goAssistant(); } else if (k === "settings") setSettingsOpen(true); else { setNav(k); setCurrent(null); setPendingQuery(null); setBuilding(false); setEditing(false); setFreshId(null); } }

  const activeNav: NavK | "" = settingsOpen ? "settings" : nav;
  const acct: Acct | null = profile ? { profile, onSettings: () => setSettingsOpen(true), onLogout: logout } : null;
  const title = screen === "login" ? "Sign in" : building ? "Composing…" : current ? current.name : "Home";
  const FLOW = [{ k: "login", t: "Login" }, { k: "app", t: "Workspace" }];
  const curi = screen === "login" ? 0 : 1;

  const inner = screen === "login"
    ? <Login onLogin={login} />
    : profile
      ? <Workspace profile={profile} tod={tod} nav={nav} builtViews={builtViews} current={current} building={building} pendingQuery={pendingQuery} pendRange={pendRange} pendOpts={pendOpts} pendCustom={pendCustom} onSetPendRange={pickPendRange} onSetPendCustom={setPendCustomRange} onTogglePendOpt={togglePendOpt} onBuild={buildPending} cmd={cmd} setCmd={setCmd} onSubmit={submitQuery} onCancel={cancelPending} onOpen={openSaved} onGoHome={goHome} onGoAssistant={goAssistant} editing={editing} onToggleEdit={toggleEdit} onRemoveBlock={removeBlock} onAddBlock={addBlock} onEditRange={editRange} onEditCustom={(c: DateRange) => editRange("custom", c)} onEditOpts={editOpts} onEditText={editText} onSwitchType={switchType} onTogglePin={togglePin} onRate={rateView} buildPrompt={!!current && current.id === freshId && askAfterBuild} onDismissBuildPrompt={dismissBuildPrompt} onStopAsking={stopAskingAfterBuild} />
      : null;

  const modals = (
    <>
      {settingsOpen && profile && <SettingsModal profile={profile} start={prefs[profile.id] ?? (profile.kind === "new" ? "ask" : "dash")} onPick={setStart} askAfterBuild={askAfterBuild} onToggleAsk={() => setAskAfterBuild((v) => !v)} onClose={() => setSettingsOpen(false)} onLogout={logout} />}
      {flash && <div className="flash">{flash}</div>}
    </>
  );

  return (
    <>
      <div className={`topdock${navOpen ? " open" : ""}`}>
        <div className="peek">
          <button className="handle" onClick={() => setNavOpen((o) => !o)} aria-expanded={navOpen} aria-label="Toggle prototype controls">
            <span className="kmini">kutlerri.ai</span>
            <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
          </button>
        </div>
        <div className="chrome">
          <div className="lead"><div className="mk"><img src="/logos/kmark-white.png" alt="" /></div><div className="ttl">kutlerri.ai<small>Flow prototype · agentic UI</small></div></div>
          <div className="grow" />
          <div className="ctl">
            <span className="lbl">View</span>
            <div className="switch">
              <button className={view === "desktop" ? "on" : ""} onClick={() => setView("desktop")}><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>Desktop</button>
              <button className={view === "phone" ? "on" : ""} onClick={() => setView("phone")}><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><rect x="7" y="2" width="10" height="20" rx="2.5" /><path d="M11 18h2" /></svg>Phone</button>
            </div>
          </div>
          {profile && (
            <div className="ctl">
              <span className="lbl">Signed in</span>
              <div className="userchip">
                <span className="av" style={{ background: profile.color }}>{profile.first[0]}</span>
                <span className="ui">{profile.name}<small>{profile.tag}</small><span className={`kind-tag ${profile.kind === "new" ? "new" : "reg"}`}>{profile.kind === "new" ? "new" : "regular"}</span></span>
              </div>
              <button className="restart" onClick={logout}>Switch user</button>
            </div>
          )}
          <div className="flowmap">
            {FLOW.map((f, i) => (
              <span key={f.k} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span className={`st ${i < curi ? "done" : i === curi ? "on" : ""}`}><span className="n">{i < curi ? "✓" : i + 1}</span>{f.t}</span>
                {i < FLOW.length - 1 && <span className="car">›</span>}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className={`stage ${view === "desktop" ? "deskmode" : "phonemode"}`}>
        {view === "desktop" ? (
          <div className="device desktop">
            <div className="winbar">
              <div className="lights"><span className="dot" style={{ background: "#F6655A" }} /><span className="dot" style={{ background: "#F7BE4F" }} /><span className="dot" style={{ background: "#5FC772" }} /></div>
              <div className="tabrow"><div className="wtab"><span className="fav"><img src="/logos/kmark-white.png" alt="" /></span>kutlerri.ai · {title}<span className="x">✕</span></div></div>
              <div className="toolrow">
                <div className="navbtns">
                  <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><path d="M15 6l-6 6 6 6" /></svg>
                  <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" opacity={0.4}><path d="M9 6l6 6-6 6" /></svg>
                  <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
                </div>
                <div className="addr"><Lock /> app.kutlerri.ai{screen === "login" ? "/sign-in" : "/home"}</div>
                <div className="wic"><svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg></div>
              </div>
            </div>
            <div className="screen">
              {screen !== "login" && <SideNav active={activeNav} onNav={onNav} views={builtViews} onOpenView={openSaved} currentId={current?.id ?? null} onTogglePin={togglePin} />}
              <div className="appmain">{inner}</div>
            </div>
            {modals}
          </div>
        ) : (
          <div className="device phone">
            <div className="island" />
            <span className="btn-s b-mute" /><span className="btn-s b-vup" /><span className="btn-s b-vdn" /><span className="btn-s b-pwr" />
            <div className="screen">
              <div className="statusbar"><span className="time">{clock}</span><span className="sys"><StatusIcons /></span></div>
              <div className="appscroll">{inner}</div>
              {screen !== "login" && <TabBar active={activeNav} onNav={onNav} />}
              <div className="homeind" />
            </div>
            {acct && screen !== "login" && <div className="phone-acct"><AccountBtn {...acct} /></div>}
            {modals}
          </div>
        )}
      </div>
    </>
  );
}

// ===== workspace =====
function Workspace({ profile, tod, nav, builtViews, current, building, pendingQuery, pendRange, pendOpts, pendCustom, onSetPendRange, onSetPendCustom, onTogglePendOpt, onBuild, cmd, setCmd, onSubmit, onCancel, onOpen, onGoHome, onGoAssistant, editing, onToggleEdit, onRemoveBlock, onAddBlock, onEditRange, onEditCustom, onEditOpts, onEditText, onSwitchType, onTogglePin, onRate, buildPrompt, onDismissBuildPrompt, onStopAsking }: {
  profile: Profile; tod: string; nav: NavK; builtViews: BuiltView[]; current: BuiltView | null; building: boolean; pendingQuery: string | null;
  pendRange: Range; pendOpts: ViewOpts; pendCustom: DateRange | null; onSetPendRange: (r: Range) => void; onSetPendCustom: (p: Partial<DateRange>) => void; onTogglePendOpt: (k: keyof ViewOpts) => void; onBuild: () => void;
  cmd: string; setCmd: (v: string) => void; onSubmit: (q: string) => void; onCancel: () => void; onOpen: (v: BuiltView) => void; onGoHome: () => void; onGoAssistant: () => void;
  editing: boolean; onToggleEdit: () => void; onRemoveBlock: (i: number) => void; onAddBlock: (k: AddKind) => void; onEditRange: (r: Range) => void; onEditCustom: (c: DateRange) => void; onEditOpts: (p: Partial<ViewOpts>) => void; onEditText: (t: string) => void; onSwitchType: (i: number, k: ChartKind) => void; onTogglePin: (id: string) => void; onRate: (id: string, r: Rating) => void;
  buildPrompt: boolean; onDismissBuildPrompt: () => void; onStopAsking: () => void;
}) {
  const editOn = editing && !!current;
  // Home landing page is browse-only — no chatbox. The Assistant tab, open views,
  // editing, and pending builds all keep the command bar.
  const onHome = nav === "home" && !current && !building && !pendingQuery;
  return (
    <div className="ws">
      <div className="wscanvas">
        {building ? <Building />
          : current ? <ViewCanvas view={current} onBack={onGoHome} onSuggest={onSubmit} editing={editOn} onToggleEdit={onToggleEdit} onRemoveBlock={onRemoveBlock} onSwitchType={onSwitchType} onEditRange={onEditRange} onEditCustom={onEditCustom} onEditOpts={onEditOpts} onTogglePin={onTogglePin} onRate={onRate} buildPrompt={buildPrompt} onDismissBuildPrompt={onDismissBuildPrompt} onStopAsking={onStopAsking} />
          : nav === "locations" ? <LocationsView profile={profile} onSuggest={onSubmit} />
          : nav === "alerts" ? <AlertsView profile={profile} onSuggest={onSubmit} />
          : <HomeView profile={profile} tod={tod} nav={nav} builtViews={builtViews} onOpen={onOpen} onSuggest={onSubmit} onGoAssistant={onGoAssistant} onTogglePin={onTogglePin} />}
      </div>
      {!onHome && (
        <CommandBar pendingQuery={pendingQuery} pendRange={pendRange} pendOpts={pendOpts} pendCustom={pendCustom} onSetPendRange={onSetPendRange} onSetPendCustom={onSetPendCustom} onTogglePendOpt={onTogglePendOpt} onBuild={onBuild}
          cmd={cmd} setCmd={setCmd} onSubmit={onSubmit} onCancel={onCancel}
          editing={editOn} current={current} onAddBlock={onAddBlock} onEditRange={onEditRange} onEditText={onEditText} onStopEdit={onToggleEdit} />
      )}
    </div>
  );
}

function HomeView({ profile, tod, nav, builtViews, onOpen, onSuggest, onGoAssistant, onTogglePin }: { profile: Profile; tod: string; nav: NavK; builtViews: BuiltView[]; onOpen: (v: BuiltView) => void; onSuggest: (q: string) => void; onGoAssistant: () => void; onTogglePin: (id: string) => void }) {
  // ── ASSISTANT: the fresh ask canvas + a catalog of everything I can show ──
  if (nav === "assistant") return (
    <div className="wsasst">
      <div className="asst-hero">
        <AgentOrb />
        <div className="greet">{tod}, {profile.first}.</div>
        <h1>What do you want to see?</h1>
        <div className="lede">Ask for anything below, or explore everything I can show you.</div>
        <div className="starter">
          {ASKS[profile.role].map((s) => (
            <button className="starterchip" key={s.q} onClick={() => onSuggest(s.q)}><span className="si"><Ic name={s.ic} size={16} /></span>{s.q}</button>
          ))}
        </div>
      </div>
      <div className="caps">
        <div className="caps-h"><span className="hsec-mk"><WhiteSpark s={13} /></span>Everything I can show you<span className="caps-note">live now · more in the full dashboard</span></div>
        {CAP_GROUPS.map((g) => (
          <div className="capgroup" key={g.title}>
            <div className="capgroup-h"><Ic name={g.ic} size={13} />{g.title}</div>
            <div className="capgrid">
              {g.items.map((c) => c.q ? (
                <button className="captile live" key={c.label} onClick={() => onSuggest(c.q!)}>
                  <span className="cap-ic"><Ic name={c.ic} size={16} /></span>
                  <span className="cap-body"><span className="cap-l">{c.label}</span><span className="cap-x">{c.ex}</span></span>
                  <span className="cap-go"><Arrow s={13} /></span>
                </button>
              ) : (
                <div className="captile soon" key={c.label}>
                  <span className="cap-ic"><Ic name={c.ic} size={16} /></span>
                  <span className="cap-body"><span className="cap-l">{c.label}</span><span className="cap-x">{c.ex}</span></span>
                  <span className="cap-soon">soon</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
  // ── HOME: recommended for you, then your saved views (pinned first) ──
  const sortedViews = [...builtViews].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const pinnedCount = builtViews.filter((v) => v.pinned).length;
  return (
    <div className="wshome">
      <div className="wshome-head">
        <div><div className="greet">{tod}, {profile.first}.</div><h1>Home</h1></div>
        <button className="vbtn agent" onClick={onGoAssistant}><span className="vbtn-orb"><WhiteSpark s={13} /></span> Ask Kutlerri</button>
      </div>

      <section className="hsec">
        <div className="hsec-h"><span className="hsec-mk"><WhiteSpark s={13} /></span>Kutlerri recommends for you<span className="hsec-tag">{profile.tag}</span></div>
        <div className="vgrid">
          {RECOMMENDED[profile.role].map((r) => (
            <button className="vcard reccard" key={r.title} onClick={() => onSuggest(r.q)}>
              <div className="vc-top"><span className="vc-ic"><Ic name={r.ic} size={15} /></span><span className="rec-pill">Recommended</span></div>
              <div className="vc-name">{r.title}</div>
              <div className="rec-blurb">{r.blurb}</div>
              <div className="rec-foot"><span className="rec-src">{r.src}</span><span className="rec-cta">Build this <Arrow s={13} /></span></div>
            </button>
          ))}
        </div>
      </section>

      <section className="hsec">
        <div className="hsec-h"><span className="hsec-mk plain"><Grid /></span>Your views<span className="hsec-sub">{builtViews.length} saved{pinnedCount > 0 ? ` · ${pinnedCount} pinned` : ""}</span></div>
        {builtViews.length > 0 ? (
          <div className="vgrid">
            {sortedViews.map((v) => (
              <button className={`vcard ${v.pinned ? "pinned" : ""}`} key={v.id} onClick={() => onOpen(v)}>
                <div className="vc-top">
                  <span className="vc-ic"><Spark s={15} /></span>
                  <span className="vc-rng">{labelFor(v.range, v.custom)}</span>
                  <span className={`vc-pin ${v.pinned ? "on" : ""}`} role="button" tabIndex={0} aria-label={v.pinned ? "Unpin" : "Pin to Home"} title={v.pinned ? "Unpin" : "Pin to Home"}
                    onClick={(e) => { e.stopPropagation(); onTogglePin(v.id); }}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onTogglePin(v.id); } }}>
                    <Pin s={14} filled={v.pinned} />
                  </span>
                </div>
                <div className="vc-name">{v.name}</div>
                <div className="vc-mini"><i /><i /><i /></div>
                <div className="vc-meta">Built {v.builtAt}{v.pinned ? " · pinned" : ""}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="hsec-empty">Nothing saved yet. Build a recommended view above, or <button className="linkbtn" onClick={onGoAssistant}>ask the assistant</button>.</div>
        )}
      </section>
    </div>
  );
}

// persistent filter bar that lives on the dashboard — date range (sticky across
// queries) plus the comparison / breakdown lenses, changeable in place
function DashFilters({ view, onEditRange, onEditCustom, onEditOpts }: { view: BuiltView; onEditRange: (r: Range) => void; onEditCustom: (c: DateRange) => void; onEditOpts: (p: Partial<ViewOpts>) => void }) {
  const cust = view.custom ?? defaultCustom();
  const applyCustom = (patch: Partial<DateRange>) => { const next = { ...cust, ...patch }; if (next.from && next.to) onEditCustom(next); };
  return (
    <div className="dashfilters">
      <div className="df-grp">
        <span className="df-lbl"><Ic name="clock" size={13} /> Date range</span>
        <div className="df-seg">
          {PRESET_RANGES.map((r) => (
            <button key={r} className={`df-seg-b ${view.range === r ? "on" : ""}`} onClick={() => onEditRange(r)}>{RANGE_LABEL[r]}</button>
          ))}
          <button className={`df-seg-b ${view.range === "custom" ? "on" : ""}`} onClick={() => onEditCustom(cust)}>{view.range === "custom" ? labelFor("custom", view.custom) : "Custom"}</button>
        </div>
        {view.range === "custom" && (
          <div className="df-custom">
            <label>From <input type="date" value={cust.from} max={cust.to || undefined} onChange={(e) => applyCustom({ from: e.target.value })} /></label>
            <label>To <input type="date" value={cust.to} min={cust.from || undefined} onChange={(e) => applyCustom({ to: e.target.value })} /></label>
          </div>
        )}
      </div>
      <div className="df-grp">
        <span className="df-lbl"><Ic name="compare" size={13} /> Compare</span>
        <button className={`df-toggle ${view.opts.compare ? "on" : ""}`} onClick={() => onEditOpts({ compare: !view.opts.compare })} aria-pressed={view.opts.compare}>
          <span className="df-dot" /> vs prior period
        </button>
        <button className={`df-toggle ${view.opts.breakdown ? "on" : ""}`} onClick={() => onEditOpts({ breakdown: !view.opts.breakdown })} aria-pressed={view.opts.breakdown}>
          <span className="df-dot" /> Break down by store
        </button>
      </div>
      <span className="df-sticky">Applies to the next view too</span>
    </div>
  );
}
function ViewCanvas({ view, onBack, onSuggest, editing, onToggleEdit, onRemoveBlock, onSwitchType, onEditRange, onEditCustom, onEditOpts, onTogglePin, onRate, buildPrompt, onDismissBuildPrompt, onStopAsking }: { view: BuiltView; onBack: () => void; onSuggest: (q: string) => void; editing: boolean; onToggleEdit: () => void; onRemoveBlock: (i: number) => void; onSwitchType: (i: number, k: ChartKind) => void; onEditRange: (r: Range) => void; onEditCustom: (c: DateRange) => void; onEditOpts: (p: Partial<ViewOpts>) => void; onTogglePin: (id: string) => void; onRate: (id: string, r: Rating) => void; buildPrompt: boolean; onDismissBuildPrompt: () => void; onStopAsking: () => void }) {
  const [focus, setFocus] = useState<NarrPoint | null>(null);
  const [rateOpen, setRateOpen] = useState(false);
  useEffect(() => { setFocus(null); setRateOpen(false); }, [view.id]);
  const points = deriveNarration(view.blocks);
  return (
    <div>
      <button className="vback" onClick={onBack}><Back /> Back</button>
      <div className="vhead">
        <div>
          <h1>{view.name}</h1>
          <div className="vmeta">
            <span>Built {view.builtAt}</span><span>· composed from trusted components</span>
            {view.rating ? (
              <button className={`ratechip ${RATING_TONE[view.rating]}`} onClick={() => setRateOpen((s) => !s)} title="Change your rating">
                <RateIcon k={view.rating} /> You rated · {RATING_LABEL[view.rating]}
              </button>
            ) : (
              <button className="ratebtn" onClick={() => setRateOpen((s) => !s)}><Spark s={12} /> Rate this view</button>
            )}
          </div>
          {rateOpen && <div className="ratepick"><span className="rp-l">How good is this view?</span><RateChips value={view.rating} onPick={(r) => { onRate(view.id, r); setRateOpen(false); }} compact /></div>}
        </div>
        <div className="vhead-acts">
          <button className={`vbtn pinbtn ${view.pinned ? "on" : ""}`} onClick={() => onTogglePin(view.id)} title={view.pinned ? "Unpin from Home" : "Pin to Home"}><Pin s={15} filled={view.pinned} /> {view.pinned ? "Pinned" : "Pin"}</button>
          <button className={`vbtn agent ${editing ? "on" : ""}`} onClick={onToggleEdit}>{editing ? <><XIcon /> Done</> : <><span className="vbtn-orb"><WhiteSpark s={13} /></span> Ask Kutlerri to change it</>}</button>
        </div>
      </div>
      <DashFilters view={view} onEditRange={onEditRange} onEditCustom={onEditCustom} onEditOpts={onEditOpts} />
      {buildPrompt && !editing && (
        <div className="buildprompt">
          <span className="bp-orb"><WhiteSpark s={15} /></span>
          <div className="bp-body">
            <div className="bp-say">{view.rating ? <>Thanks, noted. {view.pinned ? "Pinned to your Home." : "Want it on your Home for next time?"}</> : <>Your view&apos;s ready. <b>How good is it?</b> {view.pinned ? "" : "And want it on your Home?"}</>}</div>
            <div className="bp-rate"><span className="bp-rate-l">Rate it</span><RateChips value={view.rating} onPick={(r) => onRate(view.id, r)} /></div>
            <div className="bp-acts">
              {!view.pinned && <button className="bp-pin" onClick={() => { onTogglePin(view.id); onDismissBuildPrompt(); }}><Pin s={13} filled /> Pin to Home</button>}
              <button className="bp-skip" onClick={onDismissBuildPrompt}>{view.pinned ? "Got it" : "Not now"}</button>
              <button className="bp-never" onClick={onStopAsking}>Don&apos;t ask after builds</button>
            </div>
          </div>
          <button className="bp-x" onClick={onDismissBuildPrompt} aria-label="Skip"><XIcon /></button>
        </div>
      )}
      {editing && <div className="editbar"><Spark s={14} /> Editing. Remove any component with ✕, or tell me what to change below.</div>}
      {view.summary && !editing && (
        <div className="agentsay">
          <span className="as-orb"><WhiteSpark s={15} /></span>
          <div className="as-body">
            <div className="as-text">{view.summary}</div>
            {points.length > 0 && (
              <div className="as-points">
                <span className="as-lead">I&apos;m looking at:</span>
                {points.map((p, i) => (
                  <button key={i} className={`as-pt ${p.row ? "warn" : ""} ${focus === p ? "on" : ""}`}
                    onMouseEnter={() => setFocus(p)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(p)} onBlur={() => setFocus(null)} onClick={() => setFocus(p)}>
                    {p.text}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <div className={`built ${editing ? "editing" : ""}`}><Blocks blocks={view.blocks} editing={editing} onRemove={onRemoveBlock} onSwitchType={onSwitchType} onRecAction={onSuggest} focusIdx={focus?.idx ?? -1} focusRow={focus?.row} /></div>
      {!editing && view.suggestions.length > 0 && (
        <div className="vnext">
          <div className="vnl"><Ic name="compare" size={13} /> Next, you might want</div>
          <div className="chips">{view.suggestions.map((c) => <button className="chip" key={c} onClick={() => onSuggest(c)}><Spark s={13} />{c}</button>)}</div>
        </div>
      )}
    </div>
  );
}

function LocationsView({ profile, onSuggest }: { profile: Profile; onSuggest: (q: string) => void }) {
  const gated = profile.role === "manager";
  return (
    <div className="wshome">
      <div className="wshome-head">
        <div><div className="greet">{profile.scope}</div><h1>Locations</h1></div>
        <button className="vbtn agent" onClick={() => onSuggest("Compare all four locations")}><span className="vbtn-orb"><WhiteSpark s={13} /></span> Compare all</button>
      </div>
      <div className="locgrid">
        {STORES2.map((s) => {
          const gap = s.prime - 58;
          return (
            <button className="loccard" key={s.name} onClick={() => onSuggest(`Show me ${s.name}'s detail`)}>
              <div className="lc-top"><span className="lc-dot" style={{ background: STCOLOR[s.status] }} /><span className="lc-name">{s.name}</span><span className="stpill" style={{ color: STCOLOR[s.status], background: STBG[s.status] }}>{STLABEL[s.status]}</span></div>
              <div className="lc-metrics">
                {!gated && <div className="lc-m"><span className="lc-ml">Net sales</span><span className="lc-mv">{money(s.net)}</span></div>}
                <div className="lc-m"><span className="lc-ml">Prime cost</span><span className="lc-mv" style={{ color: s.prime > 58 ? "var(--bad)" : "var(--ok)" }}>{s.prime.toFixed(1)}%</span></div>
                <div className="lc-m"><span className="lc-ml">vs target</span><span className="lc-mv">{(gap > 0 ? "+" : "") + gap.toFixed(1)} pts</span></div>
              </div>
              <div className="lc-bar"><div className="lc-fill" style={{ width: Math.min((s.prime / 70) * 100, 100) + "%", background: STCOLOR[s.status] }} /></div>
              <div className="lc-cta">View detail <Arrow s={13} /></div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type AlertItem = { tone: Tone; title: string; detail: string; when: string; q: string; roles: Role[] };
const ALERTS: AlertItem[] = [
  { tone: "bad", title: "Mt Vernon delivery promo below breakeven", detail: "Lost about $70 last night on $1,340 of orders, the only negative channel in the group.", when: "2h ago", q: "Where are we losing money?", roles: ["owner", "operator"] },
  { tone: "warn", title: "Mt Vernon dinner overstaffed", detail: "Scheduled for 235 covers, served ~210, about 2 server-hours over on the dinner shift.", when: "today", q: "What do I fix this shift?", roles: ["owner", "operator", "manager"] },
  { tone: "warn", title: "Navy Yard labor over target", detail: "30.3% vs the 28% target, all on dinner shifts, a scheduling fix.", when: "yesterday", q: "How's labor across my district?", roles: ["owner", "operator", "manager"] },
  { tone: "warn", title: "Food cost creeping at Navy Yard", detail: "33.9% with a +1.4-pt theoretical gap, almost all proteins.", when: "2d ago", q: "What's my food cost by store?", roles: ["owner", "operator"] },
  { tone: "ok", title: "National Landing leading growth", detail: "+6.4% same-store, carrying group growth. Protect the momentum.", when: "this week", q: "How are same-store sales trending?", roles: ["owner", "operator"] },
];
function AlertsView({ profile, onSuggest }: { profile: Profile; onSuggest: (q: string) => void }) {
  const items = ALERTS.filter((a) => a.roles.includes(profile.role));
  const need = items.filter((a) => a.tone !== "ok").length;
  return (
    <div className="wshome">
      <div className="wshome-head">
        <div><div className="greet">{need} need{need === 1 ? "s" : ""} attention</div><h1>Alerts</h1></div>
      </div>
      <div className="alertlist">
        {items.map((a, i) => (
          <button className={`alertcard ${a.tone}`} key={i} onClick={() => onSuggest(a.q)}>
            <span className="al-ic">{a.tone === "ok" ? <Spark s={16} /> : <Alert />}</span>
            <div className="al-body"><div className="al-title">{a.title}</div><div className="al-detail">{a.detail}</div></div>
            <div className="al-right"><span className="al-when">{a.when}</span><span className="al-go">View <Arrow s={12} /></span></div>
          </button>
        ))}
      </div>
    </div>
  );
}

function Building() {
  return (
    <div className="building">
      <AgentOrb />
      <div><div className="bstat">Composing your view…</div><div className="bsub">Pulling the metrics and assembling components</div></div>
      <div className="buildskel">
        <div className="skel"><div className="sl" /><div className="sb" /></div>
        <div className="skel"><div className="sl" /><div className="sb" /></div>
      </div>
    </div>
  );
}

function CommandBar({ pendingQuery, pendRange, pendOpts, pendCustom, onSetPendRange, onSetPendCustom, onTogglePendOpt, onBuild, cmd, setCmd, onSubmit, onCancel, editing, current, onAddBlock, onEditRange, onEditText, onStopEdit }: { pendingQuery: string | null; pendRange: Range; pendOpts: ViewOpts; pendCustom: DateRange | null; onSetPendRange: (r: Range) => void; onSetPendCustom: (p: Partial<DateRange>) => void; onTogglePendOpt: (k: keyof ViewOpts) => void; onBuild: () => void; cmd: string; setCmd: (v: string) => void; onSubmit: (q: string) => void; onCancel: () => void; editing?: boolean; current?: BuiltView | null; onAddBlock?: (k: AddKind) => void; onEditRange?: (r: Range) => void; onEditText?: (t: string) => void; onStopEdit?: () => void }) {
  const shorten = (q: string) => (q.length > 42 ? q.slice(0, 42) + "…" : q);
  const present = new Set((current?.blocks ?? []).map((b) => b.t));
  const addable: AddKind[] = (["kpis", "trend", "bars", "donut", "table"] as AddKind[]).filter((k) => k === "kpis" || !present.has(k));
  const [thinking, setThinking] = useState(false);
  useEffect(() => { if (editing) { setThinking(true); const t = setTimeout(() => setThinking(false), 620); return () => clearTimeout(t); } setThinking(false); }, [editing]);
  if (editing && current) {
    return (
      <div className="cmdbar-wrap">
        <div className="cmdbar edit agentpop">
          <div className="agentmsg">
            <span className="am-orb"><WhiteSpark s={16} /></span>
            <div className="am-body">
              {thinking ? (
                <div className="am-typing"><span /><span /><span /></div>
              ) : (
                <div className="am-reveal">
                  <div className="am-line">On it. What should I change about <b>&ldquo;{shorten(current.name)}&rdquo;</b>? Add or drop a component, switch a chart&rsquo;s type, or just tell me.</div>
                  <div className="cmd-ranges">
                    {addable.map((k) => <button className="rangechip add" key={k} onClick={() => onAddBlock?.(k)}><span className="pl">+</span>{ADD_LABEL[k]}</button>)}
                  </div>
                  <div className="cmd-ranges sub">
                    <span className="rl">Rebuild for</span>
                    {(["yesterday", "7d", "4w", "month"] as Range[]).map((r) => <button className={`rangechip ${current.range === r ? "cur" : ""}`} key={r} onClick={() => onEditRange?.(r)}>{RANGE_LABEL[r]}</button>)}
                    <button className="cmd-cancel" onClick={onStopEdit}>Done</button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="cmd-input">
            <span className="amk"><Spark s={14} /></span>
            <input value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEditText?.(cmd); } }} placeholder="…or describe the change, e.g. “make sales by channel a bar chart”" />
            <button className="go" onClick={() => onEditText?.(cmd)} aria-label="Apply change"><Arrow s={16} /></button>
          </div>
        </div>
        <div className="cmd-note">Editing in place. Same trusted components, rearranged how you want them.</div>
      </div>
    );
  }
  return (
    <div className="cmdbar-wrap">
      <div className="cmdbar">
        {pendingQuery && (
          <>
            <div className="cmd-agentline"><span className="amk"><Spark s={13} /></span>Building <b>&ldquo;{shorten(pendingQuery)}&rdquo;</b> for <b>{labelFor(pendRange, pendCustom)}</b>. Want a different range, or a comparison?</div>
            <div className="cmd-ranges">
              <span className="rl">Date range</span>
              {PRESET_RANGES.map((r) => <button className={`rangechip ${pendRange === r ? "cur" : ""}`} key={r} onClick={() => onSetPendRange(r)}>{RANGE_LABEL[r]}</button>)}
              <button className={`rangechip ${pendRange === "custom" ? "cur" : ""}`} onClick={() => onSetPendRange("custom")}>Custom…</button>
            </div>
            {pendRange === "custom" && (
              <div className="cmd-custom">
                <label>From <input type="date" value={pendCustom?.from ?? ""} max={pendCustom?.to || undefined} onChange={(e) => onSetPendCustom({ from: e.target.value })} /></label>
                <label>To <input type="date" value={pendCustom?.to ?? ""} min={pendCustom?.from || undefined} onChange={(e) => onSetPendCustom({ to: e.target.value })} /></label>
              </div>
            )}
            <div className="cmd-ranges sub">
              <span className="rl">Also show</span>
              <button className={`rangechip opt ${pendOpts.compare ? "on" : ""}`} onClick={() => onTogglePendOpt("compare")}><span className="ck" />vs prior period</button>
              <button className={`rangechip opt ${pendOpts.breakdown ? "on" : ""}`} onClick={() => onTogglePendOpt("breakdown")}><span className="ck" />Break down by store</button>
              <span className="df-multi">choose any</span>
              <button className="build-go" onClick={onBuild}>Build view <Arrow s={14} /></button>
              <button className="cmd-cancel" onClick={onCancel}>Cancel</button>
            </div>
          </>
        )}
        <div className="cmd-input">
          <span className="amk"><Spark s={14} /></span>
          <input value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (pendingQuery && !cmd.trim()) onBuild(); else onSubmit(cmd); } }} placeholder={pendingQuery ? "…or type a different question" : "Ask for a view, e.g. “which store is most profitable?”"} />
          <button className="go" onClick={() => (pendingQuery && !cmd.trim() ? onBuild() : onSubmit(cmd))} aria-label={pendingQuery ? "Build" : "Ask"}><Arrow s={16} /></button>
        </div>
      </div>
      <div className="cmd-note">On rails. The assistant builds from trusted components and pre-defined metrics.</div>
    </div>
  );
}

// ===== shells =====
function SideNav({ active, onNav, views, onOpenView, currentId, onTogglePin }: { active: string; onNav: (k: NavK, label: string) => void; views: BuiltView[]; onOpenView: (v: BuiltView) => void; currentId: string | null; onTogglePin: (id: string) => void }) {
  const [open, setOpen] = useState(true);
  const sorted = [...views].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  return (
    <nav className="sidenav">
      <div className="sn-brand"><img className="sn-word" src="/logos/wordmark-dark.png" alt="kutlerri.ai" /><img className="sn-mark" src="/logos/kmark-dark.png" alt="kutlerri.ai" /></div>
      {NAV.map((n) => (
        <div key={n.k} className="sn-group">
          <button className={`sn-item ${active === n.k ? "on" : ""}`} onClick={() => onNav(n.k, n.label)}>
            <span className="si"><NavIcon k={n.k} s={18} /></span><span>{n.label}</span>
            {n.k === "assistant" && views.length > 0 && (
              <span className={`sn-caret ${open ? "open" : ""}`} role="button" aria-label="Toggle built views" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
                <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
              </span>
            )}
          </button>
          {n.k === "assistant" && open && views.length > 0 && (
            <div className="sn-subs">
              <div className="sn-subl">Built by you</div>
              {sorted.map((v) => (
                <button key={v.id} className={`sn-sub ${currentId === v.id ? "on" : ""} ${v.pinned ? "pinned" : ""}`} onClick={() => onOpenView(v)} title={v.name}>
                  <span className="sd" /><span className="nm">{v.name}</span>
                  <span className={`sn-pin ${v.pinned ? "on" : ""}`} role="button" tabIndex={0} aria-label={v.pinned ? "Unpin" : "Pin to Home"} title={v.pinned ? "Unpin" : "Pin to Home"}
                    onClick={(e) => { e.stopPropagation(); onTogglePin(v.id); }}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onTogglePin(v.id); } }}>
                    <Pin s={12} filled={v.pinned} />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="sn-spacer" />
      <div className="sn-foot">Flow prototype · sample data</div>
    </nav>
  );
}
function TabBar({ active, onNav }: { active: string; onNav: (k: NavK, label: string) => void }) {
  return (
    <nav className="tabbar">
      {NAV.map((n) => (<button key={n.k} className={active === n.k ? "on" : ""} onClick={() => onNav(n.k, n.label)}><span className="ti"><NavIcon k={n.k} s={21} /></span>{n.label}</button>))}
    </nav>
  );
}
function StatusIcons() {
  return (
    <>
      <svg width={18} height={12} viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0.5" width="3" height="11.5" rx="1" /></svg>
      <svg width={17} height={12} viewBox="0 0 17 12" fill="currentColor"><path d="M8.5 2C5.6 2 3 3.1 1 4.9l1.4 1.5C4 4.9 6.1 4 8.5 4s4.5.9 6.1 2.4L16 4.9C14 3.1 11.4 2 8.5 2z" opacity={0.9} /><path d="M8.5 6.2c-1.6 0-3 .6-4.1 1.6l1.5 1.5c.7-.6 1.6-1 2.6-1s1.9.4 2.6 1l1.5-1.5c-1.1-1-2.5-1.6-4.1-1.6z" /><circle cx="8.5" cy="10.6" r="1.4" /></svg>
      <svg width={26} height={13} viewBox="0 0 26 13" fill="none"><rect x="1" y="1" width="21" height="11" rx="3" stroke="currentColor" strokeWidth={1} opacity={0.4} /><rect x="2.5" y="2.5" width="14" height="8" rx="1.5" fill="currentColor" /><rect x="23.5" y="4.5" width="1.6" height="4" rx="0.8" fill="currentColor" opacity={0.5} /></svg>
    </>
  );
}

function Login({ onLogin }: { onLogin: (id: string) => void }) {
  const roleBtn = (p: Profile) => (
    <button className={`rolebtn ${p.kind === "regular" ? "reg" : ""}`} key={p.id} onClick={() => onLogin(p.id)}>
      <span className="av">{p.first[0]}</span>
      <span className="meta">
        <span className="nm">{p.name}<span className="ro-tag">{p.tag}</span></span>
        {p.kind === "regular" ? <span className="pref"><Spark s={13} /> {p.pref}</span> : <span className="ro">{p.scope}</span>}
      </span>
      <span className="go"><Arrow s={18} /></span>
    </button>
  );
  const news = PROFILES.filter((p) => p.kind === "new");
  const regs = PROFILES.filter((p) => p.kind === "regular");
  return (
    <div className="view">
      <div className="login">
        <div className="brandside">
          <div className="orb" /><div className="orb b" />
          <div className="bmk"><img src="/logos/wordmark-white.png" alt="kutlerri.ai" /></div>
          <div className="pitch">
            <h2>Which store is most profitable? Where are we losing money?</h2>
            <p>One place for every location. Your assistant reconciles yesterday overnight and builds the views you ask for, in plain language.</p>
            <div className="fresh"><span className="d" />Last night&apos;s numbers are in, reconciled &amp; ready</div>
          </div>
        </div>
        <div className="formside">
          <div className="formbox">
            <div className="phlogo"><img src="/logos/wordmark-dark.png" alt="kutlerri.ai" /></div>
            <h1>Welcome back</h1>
            <div className="sub">Sign in to your restaurant group.</div>
            <form onSubmit={(e) => { e.preventDefault(); onLogin("maya"); }}>
              <div className="field"><label>Email</label><input type="email" placeholder="you@restaurant.com" autoComplete="username" /></div>
              <div className="field"><label>Password</label><input type="password" placeholder="••••••••" autoComplete="current-password" /></div>
              <button className="btn-primary" type="submit">Sign in <Arrow s={16} /></button>
            </form>
            <div className="divider">Prototype · sign in as</div>
            <div className="grouplbl"><span className="gi"><Spark s={11} /></span>New users · chat-first<span className="gh" /></div>
            <div className="roles">{news.map(roleBtn)}</div>
            <div className="grouplbl"><span className="gi"><Grid /></span>Regular users · personalized dashboard<span className="gh" /></div>
            <div className="roles">{regs.map(roleBtn)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== composed component library renderers =====
const Alert = () => (<svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17.5v.5" /></svg>);
const STLABEL: Record<Tone, string> = { ok: "On plan", warn: "Watch", bad: "Off plan" };
const STCOLOR: Record<Tone, string> = { ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)" };
const STBG: Record<Tone, string> = { ok: "var(--okl)", warn: "var(--warnl)", bad: "var(--badl)" };
function sparkSvg(arr: number[], w = 72, h = 28) {
  const mn = Math.min(...arr), mx = Math.max(...arr), rng = (mx - mn) || 1, pad = 3;
  const pts = arr.map((v, i) => [pad + i * ((w - 2 * pad) / (arr.length - 1)), h - pad - ((v - mn) / rng) * (h - 2 * pad)] as [number, number]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  const area = "M" + pts[0][0].toFixed(1) + " " + (h - pad) + " " + pts.map((p) => "L" + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ") + " L" + pts[pts.length - 1][0].toFixed(1) + " " + (h - pad) + " Z";
  const last = pts[pts.length - 1];
  return (<svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none"><defs><linearGradient id="kspk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9169E6" stopOpacity="0.22" /><stop offset="1" stopColor="#9169E6" stopOpacity="0" /></linearGradient></defs><path d={area} fill="url(#kspk)" /><path d={d} stroke="#9169E6" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /><circle cx={last[0].toFixed(1)} cy={last[1].toFixed(1)} r="2.4" fill="#9169E6" /></svg>);
}
function KCard({ k }: { k: Kpi }) {
  return (
    <div className="kcard">
      <div className="kl">{k.label}</div>
      {k.spark && <div className="kspark">{sparkSvg(k.spark)}</div>}
      <div className="kv">{k.value}</div>
      <div className="km">
        {k.delta && <span className={`kdelta ${k.dir ?? "flat"}`}>{k.dir === "up" ? "▲" : k.dir === "down" ? "▼" : ""} {k.delta}</span>}
        {k.sub && <span>{k.sub}</span>}
      </div>
    </div>
  );
}
function PrimeBar({ food, labor, target }: { food: number; labor: number; target: number }) {
  const total = food + labor, fw = (food / total) * 100, lw = (labor / total) * 100, tp = Math.min((target / total) * 100, 100), over = total > target;
  return (
    <div className="kblock">
      <div className="bt"><Ic name="compare" size={13} /> Prime cost vs target</div>
      <div className="pcbar">
        <div className="pcseg food" style={{ width: fw + "%" }}>{Math.round(food)}%</div>
        <div className="pcseg labor" style={{ width: lw + "%" }}>{Math.round(labor)}%</div>
        <div className="pcmark" data-l={`target ${target}%`} style={{ left: tp + "%" }} />
      </div>
      <div className="pcsum">Prime cost <b style={{ color: over ? "var(--bad)" : "var(--ok)" }}>{total.toFixed(1)}%</b>, {over ? `${(total - target).toFixed(1)} points over target` : "inside target"}.</div>
      <div className="pclegend">
        <span><span className="sw" style={{ background: "linear-gradient(var(--p),var(--pd))" }} />Food {food}%</span>
        <span><span className="sw" style={{ background: "linear-gradient(#8E79C8,#6E5AAE)" }} />Labor {labor}%</span>
        <span><span className="sw" style={{ background: "var(--ink)" }} />Target {target}%</span>
      </div>
    </div>
  );
}
function BarsBlock({ title, rows, focusRow }: { title?: string; rows: BarRow[]; focusRow?: string }) {
  return (
    <div className="kblock">
      {title && <div className="bt"><Ic name="channel" size={13} /> {title}</div>}
      {rows.map((r, i) => (<div className={`barrow ${r.name === focusRow ? "rowfocus" : ""}`} key={i}><div className="bh"><span className="bn">{r.tone === "bad" && <span className="flagdot" />}{r.name}</span><span className="bv">{r.value}</span></div><div className="bartrack"><div className={`barfill ${r.tone === "bad" ? "bad" : r.tone === "warn" ? "warn" : ""}`} style={{ width: r.pct + "%" }} /></div></div>))}
    </div>
  );
}
function TableBlock({ rows, focusRow }: { rows: TableRow[]; focusRow?: string }) {
  const hasNet = rows.some((r) => r.net);
  return (
    <div className="kblock">
      <div className="bt"><Ic name="compare" size={13} /> Locations</div>
      <table className="ktable">
        <thead><tr><th>Store</th>{hasNet && <th>Net sales</th>}<th>Prime</th><th>Status</th></tr></thead>
        <tbody>{rows.map((r, i) => (<tr key={i} className={r.name === focusRow ? "rowfocus" : ""}><td><span className="nm"><span className="dot" style={{ background: STCOLOR[r.status] }} />{r.name}{r.status === "bad" && <span className="flagdot" />}</span></td>{hasNet && <td className="mono">{r.net}</td>}<td className="mono">{r.prime}</td><td><span className="stpill" style={{ color: STCOLOR[r.status], background: STBG[r.status] }}>{STLABEL[r.status]}</span></td></tr>))}</tbody>
      </table>
    </div>
  );
}
function TrendBlock({ title, points, unit, delta, dir, labels }: { title: string; points: number[]; unit?: string; delta?: string; dir?: "up" | "down" | "flat"; labels?: string[] }) {
  const w = 560, h = 150, padX = 10, padT = 14, padB = 22;
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1;
  const x = (i: number) => padX + (i / (points.length - 1)) * (w - padX * 2);
  const y = (v: number) => padT + (1 - (v - min) / span) * (h - padT - padB);
  const pts = points.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  const area = "M" + pts[0][0].toFixed(1) + " " + (h - padB) + " " + pts.map((p) => "L" + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ") + " L" + pts[pts.length - 1][0].toFixed(1) + " " + (h - padB) + " Z";
  const last = pts[pts.length - 1];
  return (
    <div className="kblock">
      <div className="bt-row"><div className="bt"><Ic name="channel" size={13} /> {title}</div>{delta && <span className={`kdelta ${dir ?? "flat"}`}>{dir === "up" ? "▲" : dir === "down" ? "▼" : ""} {delta}</span>}</div>
      <svg className="ktrend" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" fill="none">
        {[0.25, 0.5, 0.75].map((g) => (<line key={g} x1={padX} x2={w - padX} y1={padT + g * (h - padT - padB)} y2={padT + g * (h - padT - padB)} stroke="#ECE7F2" strokeWidth="1" vectorEffect="non-scaling-stroke" />))}
        <path d={area} fill="#9169E6" fillOpacity="0.1" stroke="none" />
        <path d={line} fill="none" stroke="#9169E6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {pts.map((p, i) => (<circle key={i} cx={p[0].toFixed(1)} cy={p[1].toFixed(1)} r={i === pts.length - 1 ? 4 : 2.6} fill={i === pts.length - 1 ? "#6B45C9" : "#9169E6"} />))}
        <text x={last[0]} y={last[1] - 10} textAnchor="end" className="ktr-lbl">{unit ?? ""}{points[points.length - 1]}</text>
      </svg>
      {labels && <div className="ktr-x">{labels.map((l, i) => <span key={i}>{l}</span>)}</div>}
    </div>
  );
}
function DonutBlock({ title, parts, center, centerSub }: { title: string; parts: DonutPart[]; center?: string; centerSub?: string }) {
  const COLORS = ["var(--p)", "#8E79C8", "#C7B4EC", "#E3D7F6"];
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="kblock">
      <div className="bt"><Ic name="channel" size={13} /> {title}</div>
      <div className="kdonut">
        <svg viewBox="0 0 140 140" className="kdonut-svg">
          <circle cx="70" cy="70" r={R} fill="none" stroke="var(--bg2)" strokeWidth="16" />
          {parts.map((p, i) => {
            const frac = p.value / total, dash = frac * C, off = -acc * C; acc += frac;
            return <circle key={i} cx="70" cy="70" r={R} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="16" strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={off} transform="rotate(-90 70 70)" strokeLinecap="butt" />;
          })}
          <text x="70" y="66" textAnchor="middle" className="kdonut-c">{center ?? parts[0].value + "%"}</text>
          <text x="70" y="84" textAnchor="middle" className="kdonut-cs">{centerSub ?? parts[0].name}</text>
        </svg>
        <div className="kdonut-leg">
          {parts.map((p, i) => (<div key={i} className="kdl-row"><span className="kdl-sw" style={{ background: COLORS[i % COLORS.length] }} /><span className="kdl-n">{p.name}</span><span className="kdl-v">{p.value}%</span></div>))}
        </div>
      </div>
    </div>
  );
}
function BlockView({ b, onRecAction, focusRow }: { b: Block; onRecAction?: (q: string) => void; focusRow?: string }) {
  if (b.t === "kpis") return <div className="kpis-row">{b.items.map((k, i) => <KCard key={i} k={k} />)}</div>;
  if (b.t === "prime") return <PrimeBar food={b.food} labor={b.labor} target={b.target} />;
  if (b.t === "bars") return <BarsBlock title={b.title} rows={b.rows} focusRow={focusRow} />;
  if (b.t === "trend") return <TrendBlock title={b.title} points={b.points} unit={b.unit} delta={b.delta} dir={b.dir} labels={b.labels} />;
  if (b.t === "donut") return <DonutBlock title={b.title} parts={b.parts} center={b.center} centerSub={b.centerSub} />;
  if (b.t === "table") return <TableBlock rows={b.rows} focusRow={focusRow} />;
  if (b.t === "note") return <div className="knote">{b.text}</div>;
  if (b.t === "rec") return (
    <div className="krec">
      <div className="krec-head"><span className="krec-mk"><WhiteSpark /></span><span className="krec-lbl">Kutlerri recommends</span><span className="krec-sub">· you apply it in your tools</span></div>
      <div className="krec-title">{b.title}</div>
      <div className="krec-why">{b.why}</div>
      {b.action && <button className="krec-act" onClick={() => b.follow && onRecAction?.(b.follow)}>{b.action}<Arrow s={15} /></button>}
    </div>
  );
  return <div className={`kcallout ${b.tone}`}><span className="ci">{b.tone === "ok" ? <Spark s={16} /> : <Alert />}</span><span className="ct">{b.text}</span></div>;
}
function Blocks({ blocks, editing, onRemove, onSwitchType, onRecAction, focusIdx = -1, focusRow }: { blocks: Block[]; editing?: boolean; onRemove?: (i: number) => void; onSwitchType?: (i: number, k: ChartKind) => void; onRecAction?: (q: string) => void; focusIdx?: number; focusRow?: string }) {
  // Lay components out as a dashboard: KPI rows / tables / callouts span full width,
  // charts (prime, bars) take half a row so two sit side by side; a lone chart goes full.
  const span = blocks.map((b) => (b.t === "prime" || b.t === "bars" || b.t === "donut" ? 1 : 2));
  let open = -1;
  blocks.forEach((_, i) => {
    if (span[i] === 1) { if (open === -1) open = i; else open = -1; }
    else if (open !== -1) { span[open] = 2; open = -1; }
  });
  if (open !== -1) span[open] = 2;
  return (
    <div className="dashgrid">
      {blocks.map((b, i) => (
        <div className={`gi gi-${span[i]} ${editing ? "editable" : ""} ${focusIdx === i ? "focus" : ""}`} key={i}>
          {editing && onRemove && <button className="gi-x" onClick={() => onRemove(i)} aria-label="Remove component"><XIcon /></button>}
          {editing && onSwitchType && isChart(b) && (
            <div className="gi-types" role="group" aria-label="Chart type">
              {(["bar", "line", "donut"] as ChartKind[]).map((k) => (
                <button key={k} className={`gtb ${chartKindOf(b) === k ? "on" : ""}`} onClick={() => onSwitchType(i, k)} aria-label={k} title={k === "bar" ? "Bar chart" : k === "line" ? "Line chart" : "Donut"}><ChartTypeIcon k={k} /></button>
              ))}
            </div>
          )}
          <BlockView b={b} onRecAction={onRecAction} focusRow={focusIdx === i ? focusRow : undefined} />
        </div>
      ))}
    </div>
  );
}

// ===== account + settings =====
function AccountBtn({ profile, onSettings, onLogout }: Acct) {
  const [open, setOpen] = useState(false);
  return (
    <div className="acctwrap">
      <button className="acct" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <span className="av" style={{ background: profile.color }}>{profile.first[0]}</span>
        <span className="nm">{profile.first}</span>
        <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="var(--t3)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 49 }} onClick={() => setOpen(false)} />
          <div className="acct-menu" role="menu">
            <div className="acct-head">Signed in as<b>{profile.name}</b></div>
            <div className="acct-sep" />
            <button className="acct-mi" onClick={() => { setOpen(false); onSettings(); }}><GearSm /> Settings</button>
            <button className="acct-mi danger" onClick={() => { setOpen(false); onLogout(); }}><LogoutIcon /> Log out</button>
          </div>
        </>
      )}
    </div>
  );
}
function SettingsModal({ profile, start, onPick, askAfterBuild, onToggleAsk, onClose, onLogout }: { profile: Profile; start: "ask" | "dash"; onPick: (p: "ask" | "dash") => void; askAfterBuild: boolean; onToggleAsk: () => void; onClose: () => void; onLogout: () => void }) {
  return (
    <div className="set-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="settings" role="dialog" aria-modal="true">
        <div className="set-head"><h2>Settings</h2><button className="cx" onClick={onClose} aria-label="Close settings"><XIcon /></button></div>
        <div className="set-body">
          <div className="set-prof"><span className="av" style={{ background: profile.color }}>{profile.first[0]}</span><div className="pm"><div className="n">{profile.name}</div><div className="r">{profile.role === "manager" ? "Store manager" : profile.tag} · {profile.scope}</div></div></div>
          <div className="set-sec-l">When you open Kutlerri</div>
          <div className="set-sec-d">Choose what you see first. Saved to you. Another person can choose differently.</div>
          <div className="set-opts">
            <button className={`optcard ${start === "ask" ? "sel" : ""}`} onClick={() => onPick("ask")}><span className="oic"><Spark s={18} /></span><span className="ot"><span className="t">Start with the AI assistant</span><span className="d">Open to a blank canvas and ask for a view.</span></span><span className="radio" /></button>
            <button className={`optcard ${start === "dash" ? "sel" : ""}`} onClick={() => onPick("dash")}><span className="oic"><Grid /></span><span className="ot"><span className="t">Start with my home</span><span className="d">Open to your saved views; the assistant stays one click away.</span></span><span className="radio" /></button>
          </div>
          <div className="set-note"><Spark s={13} /> Applies now and next time you sign in.</div>
          <div className="set-sec-l">After the agent builds a view</div>
          <div className="set-sec-d">Kutlerri can offer to pin it and ask how good it was. Turn the prompt off if you&apos;d rather skip it.</div>
          <button className={`set-toggle ${askAfterBuild ? "on" : ""}`} onClick={onToggleAsk} role="switch" aria-checked={askAfterBuild}>
            <span className="st-txt"><span className="t">Ask to pin &amp; rate after each build</span><span className="d">You can still rate any view from its header.</span></span>
            <span className="st-sw"><span className="st-knob" /></span>
          </button>
        </div>
        <div className="set-foot"><button className="logout-btn" onClick={onLogout}><LogoutIcon /> Log out</button></div>
      </div>
    </div>
  );
}
