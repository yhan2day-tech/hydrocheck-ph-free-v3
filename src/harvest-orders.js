// Harvest planning math and UI. No contact details, network calls or third-party storage.
const DAY = 86400000;
const LIMIT = 1000000;
function dateMs(raw) {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return NaN;
  const ms = Date.parse(raw + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === raw ? ms : NaN;
}
export function harvestWeek(date) {
  const ms = dateMs(date);
  if (!Number.isFinite(ms)) return "";
  const daysSinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
  return new Date(ms - daysSinceMonday * DAY).toISOString().slice(0, 10);
}
function plusDays(date, days) {
  return new Date(dateMs(date) + days * DAY).toISOString().slice(0, 10);
}
function integer(raw, min, label) {
  if ((typeof raw !== "number" && typeof raw !== "string") || (typeof raw === "string" && !/^\d+$/.test(raw.trim()))) {
    throw new Error(label + " must be a whole number.");
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > LIMIT) throw new Error(label + " is outside the allowed range.");
  return n;
}
const textRef = s => typeof s === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(s);
export function normalizeOrderPlan(raw) {
  const result = { headsPerPack: 3, weeks: {} };
  try { result.headsPerPack = integer(raw?.headsPerPack, 1, "Heads per pack"); } catch {}
  for (const [date, week] of Object.entries(raw?.weeks || {})) {
    if (harvestWeek(date) !== date || !date || !week || typeof week !== "object") continue;
    try {
      const expected = integer(week.expected, 0, "Expected heads");
      const actual = week.actual == null ? null : integer(week.actual, 0, "Actual heads");
      const orders = [];
      const seen = new Set();
      for (const order of Array.isArray(week.orders) ? week.orders : []) {
        try {
          if (!textRef(order?.ref) || seen.has(order.ref.toUpperCase()) || !["reserved","filled","cancelled"].includes(order.status)) continue;
          const heads = integer(order.heads, 1, "Order heads");
          seen.add(order.ref.toUpperCase()); orders.push({ ref: order.ref, heads, status: order.status });
        } catch {}
      }
      result.weeks[date] = { expected, actual, orders };
    } catch {}
  }
  return result;
}
export function orderSummary(week, headsPerPack) {
  const supply = week.actual ?? week.expected;
  const reserved = week.orders.filter(o => o.status === "reserved").reduce((sum, o) => sum + o.heads, 0);
  const filled = week.orders.filter(o => o.status === "filled").reduce((sum, o) => sum + o.heads, 0);
  const free = supply - reserved - filled;
  return { reserved, filled, available: Math.max(0, free), shortfall: Math.max(0, -free), packs: Math.floor(Math.max(0, free) / headsPerPack), remainder: Math.max(0, free) % headsPerPack };
}
export function applyOrderAction(input, action) {
  const p = normalizeOrderPlan(input);
  const week = harvestWeek(action.date);
  if (action.type === "pack") { p.headsPerPack = integer(action.heads, 1, "Heads per pack"); return p; }
  if (!week) throw new Error("Choose a valid harvest week.");
  if (action.type === "yield") {
    const expected = integer(action.expected, 0, "Expected heads");
    const actual = action.actual == null || action.actual === "" ? null : integer(action.actual, 0, "Actual heads");
    p.weeks[week] = { expected, actual, orders: p.weeks[week]?.orders || [] };
    return p;
  }
  const plan = p.weeks[week];
  if (!plan) throw new Error("Save this week's expected sellable heads first.");
  if (action.type === "reserve") {
    const ref = typeof action.ref === "string" ? action.ref.trim() : "";
    if (!textRef(ref)) throw new Error("Use an anonymous order code: letters, numbers, hyphens or underscores (up to 24).");
    if (plan.orders.some(o => o.ref.toUpperCase() === ref.toUpperCase())) throw new Error("This order code already exists for the week.");
    const count = integer(action.quantity, 1, "Order quantity");
    if (!["packs","heads"].includes(action.unit)) throw new Error("Choose heads or packs.");
    const heads = integer(count * (action.unit === "packs" ? p.headsPerPack : 1), 1, "Order heads");
    if (heads > orderSummary(plan, p.headsPerPack).available) throw new Error("This order exceeds the heads still available for the week.");
    plan.orders.push({ ref, heads, status: "reserved" });
    return p;
  }
  if (action.type === "fill" || action.type === "cancel") {
    const found = plan.orders.find(o => o.ref === action.ref);
    if (!found || found.status !== "reserved") throw new Error("This order is not currently reserved.");
    found.status = action.type === "fill" ? "filled" : "cancelled";
    return p;
  }
  throw new Error("Unsupported harvest order action.");
}
export function harvestWeekOptions(schedule, today) {
  const first = harvestWeek(today);
  const options = new Map();
  for (let i=0; i<4; i++) options.set(plusDays(first, i*7),0);
  for (const batch of schedule || []) {
    const week = harvestWeek(batch.harvestDate);
    if (week && week >= first) options.set(week, (options.get(week) || 0) + 1);
  }
  return [...options].sort((a,b) => a[0].localeCompare(b[0]));
}

export function renderOrderPlanner(input, selected, schedule, today) {
  const p = normalizeOrderPlan(input);
  const choices = harvestWeekOptions(schedule, today);
  const known = new Map(choices);
  for (const week of Object.keys(p.weeks)) if (!known.has(week)) known.set(week, 0);
  const date = harvestWeek(selected) || harvestWeek(today);
  const rec = p.weeks[date];
  const summary = rec ? orderSummary(rec, p.headsPerPack) : null;
  const e = x => String(x ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
  const rows = (rec?.orders || []).map(o => '<li><strong>'+e(o.ref)+'</strong> · '+o.heads+' heads · '+e(o.status)+
    (o.status === "reserved" ? ' <button type="button" class="btn small" data-action="harvest-fill" data-id="'+e(o.ref)+'">Fulfill</button> <button type="button" class="btn small" data-action="harvest-cancel" data-id="'+e(o.ref)+'">Cancel reservation</button>' : '')+'</li>').join("");
  const metrics = !summary ? '<p>Save a sellable-head estimate for this week first. A scheduled batch is not a head count.</p>' :
    '<div class="form-grid"><p>Expected <strong>'+rec.expected+'</strong></p><p>Actual <strong>'+(rec.actual ?? "Not recorded")+
    '</strong></p><p>Reserved <strong>'+summary.reserved+'</strong></p><p>Fulfilled <strong>'+summary.filled+
    '</strong></p><p>Available <strong>'+summary.available+' heads</strong></p><p>Available whole packs <strong>'+summary.packs+
    '</strong>'+ (summary.remainder ? ' + '+summary.remainder+' loose heads' : '')+'</p></div>'+
    (summary.shortfall ? '<p role="alert"><strong>Shortfall: '+summary.shortfall+' heads.</strong> Check open orders before promising more.</p>' : '');
  const options = [...known].sort((a,b)=>a[0].localeCompare(b[0])).map(([d,n])=>'<option value="'+e(d)+'" '+(d===date?'selected':'')+'>'+e(d)+(n?' · '+n+' scheduled batches':'')+'</option>').join("");
  return '<section class="operating-panel"><div class="section-head"><div><h2>Harvest orders</h2><p>Plan sellable heads and reservations by week, Monday through Sunday. Use anonymous order codes only. Data stays on this device unless you share a backup.</p></div></div>'+
    '<div class="form-grid"><label>Scheduled week<select id="harvest-week-pick">'+options+'</select></label><label>Any date in a week<input type="date" id="harvest-week-date" value="'+e(date)+'"></label></div>'+
    '<p>Week: <strong>'+e(date)+' through '+e(plusDays(date,6))+'</strong> ('+(known.get(date)||0)+' scheduled batches)</p>'+metrics+
    '<form id="harvest-yield-form" class="form-grid"><label>Expected sellable heads<input type="number" min="0" max="1000000" step="1" required name="expected" value="'+e(rec?.expected)+'"></label><label>Actual sellable heads (optional)<input type="number" min="0" max="1000000" step="1" name="actual" value="'+e(rec?.actual)+'"></label><div><button class="btn" type="submit">Save weekly yield</button></div></form>'+
    '<form id="harvest-pack-form" class="form-grid"><label>Heads per pack<input type="number" min="1" max="1000000" step="1" name="heads" required value="'+p.headsPerPack+'"></label><div><button class="btn" type="submit">Save pack size</button></div></form><p>Whole packs use the configured heads per pack. For 100 g packs, weigh your product before committing.</p>'+
    '<h3>Reservations</h3>'+(rec?'<form id="harvest-reserve-form" class="form-grid"><label>Anonymous order code<input name="ref" maxlength="24" required placeholder="ORD-01"></label><label>Quantity<input type="number" name="quantity" min="1" step="1" max="1000000" required></label><label>Unit<select name="unit"><option value="heads">Heads</option><option value="packs">Packs</option></select></label><div><button class="btn" type="submit">Reserve</button></div></form>':'')+
    (rows?'<ul>'+rows+'</ul>':'<p>No reservations for this week.</p>')+'</section>';
}
