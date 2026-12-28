// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("./models.js");
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test("merger: announced ExxonMobil / Pioneer terms are reproduced", () => {
  const r = M.merger(M.XOM_PXD);
  near(r.offerPrice, 253, 1e-9);
  near(r.exchangeRatio, 2.3234, 1e-9);
  near(r.equityValue, 59500, 1e-6);
  near(r.enterpriseValue, 64500, 1e-6);
  near(r.newShares, 545, 2);            // 545m shares were actually issued at closing
  near(r.standaloneEPS, 9.52, 0.005);   // reported 2023 EPS excluding identified items
});

test("merger: breakeven synergies give exactly zero accretion", () => {
  for (const includeStepUp of [false, true]) for (const pctStock of [1, 0.5, 0]) {
    const i = { ...M.XOM_PXD, includeStepUp, pctStock };
    near(M.merger({ ...i, synergies: M.merger(i).breakevenSynergies }).accretion, 0, 1e-12);
  }
});

test("merger: an all-stock deal at a higher P/E than the buyer's is dilutive before synergies", () => {
  const r = M.merger({ ...M.XOM_PXD, synergies: 0 });
  assert.ok(r.dealPE > r.acqPE && r.accretion < 0);
});

test("nav: fitted decline returns the developed reserves in the 10-K", () => {
  const i = M.PXD_NAV;
  near(M.arpsCum(i.pdpRate, i.pdpB, M.fitPdpDecline(i), i.years), i.developedReserves, 1e-4);
});

test("nav: production stays within 1% of management's forecast, EBITDAX within 7%", () => {
  const r = M.nav(M.PXD_NAV).rows;
  [772, 827, 884, 949, 1022].forEach((q, k) => near(r[k].rate / q, 1, 0.01));
  [11372, 11119, 11018, 11085, 11326].forEach((e, k) => near(r[k].ebitdax / e, 1, 0.07));
});

test("nav: Arps volumes match direct integration of the rate curve", () => {
  const [q, b, d] = [700, 1.2, 0.4], n = 200000, h = 10 / n;
  let sum = 0;
  for (let k = 0; k < n; k++) sum += q * 0.365 * Math.pow(1 + b * d * (k + 0.5) * h, -1 / b) * h;
  near(M.arpsCum(q, b, d, 10), sum, 1e-5);
});

test("nav: yearly cash flows add up to the value, and the breakeven price reprices", () => {
  const i = M.PXD_NAV, r = M.nav(i);
  near(r.rows.reduce((a, y) => a + y.fcf * y.df, 0), r.ev, 1e-6);
  const p = M.navBreakevenWTI(i, 253);
  near(M.nav({ ...i, wti: Array(5).fill(p), longWTI: p }).perShare, 253, 1e-4);
});

test("banks: residual income equals a dividend discount model", () => {
  // With clean surplus accounting the two must agree once the terminal book is worth itself plus terminal residual income.
  for (const b of [...Object.values(M.BANKS), { ...M.BANKS.C, ...M.CITI_VIEW }]) {
    const r = M.residualIncome(b, M.RI_BASE), last = r.rows[4];
    const ddm = r.rows.reduce((a, y) => a + y.paid * y.df, 0) + (last.close + r.terminal) * last.df;
    near(ddm, r.value, 1e-8);
  }
});

test("banks: earning exactly the cost of equity is worth book value", () => {
  const b = { ...M.BANKS.C, roe: 0.0504 + 1.16 * 0.0425 };
  near(M.residualIncome(b, M.RI_BASE).value, b.book, 1e-9);
});

test("NV5: announced deal terms are reproduced", () => {
  const r = M.nv5Merger(M.NV5, M.NV5_DEAL);
  near(r.ev, 1700, 25);          // "approximately $1.7 billion"
  near(r.multiple, 10.3, 0.05);  // "approximately 10.3x"
  near(r.ownership, 0.40, 0.005);// "~40%"
  near(r.newDebt, 850, 1);       // committed term loan
});

test("NV5 LBO: sources equal uses, debt rolls forward, the bridge explains the gain", () => {
  const r = M.nv5LBO(M.NV5, M.NV5_LBO);
  near(r.debt0 + r.cashUsed + r.sponsor, r.uses, 1e-9);
  let d = r.debt0;
  for (const y of r.rows) { near(y.open, d, 1e-9); near(y.open - y.paydown, y.debt, 1e-9); d = y.debt; }
  near(r.bridge.growth + r.bridge.multiple + r.bridge.debt + r.bridge.fees, r.exitEquity - r.sponsor, 1e-9);
});

test("NV5 LBO: paying the maximum price earns exactly the target return", () => {
  for (const t of [0.15, 0.2, 0.25]) near(M.nv5LBO(M.NV5, { ...M.NV5_LBO, offer: M.nv5MaxPrice(M.NV5, M.NV5_LBO, t) }).irr, t, 1e-12);
});

const opt = { S: 100, K: 100, T: 1, r: 0.05, q: 0.02, vol: 0.2 };
test("options: put-call parity and the textbook price", () => {
  const c = M.bsm({ ...opt, type: "call" }), p = M.bsm({ ...opt, type: "put" });
  near(c.price - p.price, 100 * Math.exp(-0.02) - 100 * Math.exp(-0.05), 1e-10);
  near(M.bsm({ ...opt, q: 0, type: "call" }).price, 10.450583572185565, 1e-8);
});

test("options: Greeks match finite differences", () => {
  for (const type of ["call", "put"]) {
    const o = { ...opt, type }, g = M.bsm(o), f = (k, h) => (M.bsm({ ...o, [k]: o[k] + h }).price - M.bsm({ ...o, [k]: o[k] - h }).price) / (2 * h);
    near(g.delta, f("S", 1e-3), 1e-7);
    near(g.vega, f("vol", 1e-4) / 100, 1e-6);
    near(g.rho, f("r", 1e-4) / 100, 1e-6);
    near(g.theta, -f("T", 1e-4) / 365, 1e-6);
    near(g.gamma, (M.bsm({ ...o, S: 100.01 }).delta - M.bsm({ ...o, S: 99.99 }).delta) / 0.02, 1e-6);
  }
});

test("options: the tree converges to Black-Scholes and early exercise has value for puts", () => {
  const put = { ...opt, q: 0, type: "put" }, call = { ...opt, q: 0, type: "call" };
  near(M.crr(put, 1000, false), M.bsm(put).price, 0.003);
  near(M.crr(put, 1000), 6.0904, 0.003);                   // standard American put benchmark
  near(M.crr(call, 1000), M.crr(call, 1000, false), 1e-9); // no early exercise without dividends
});

test("banks: the Citigroup forecast rises to 15% by year 4 and holds", () => {
  const rates = M.residualIncome({ ...M.BANKS.C, ...M.CITI_VIEW }, M.RI_BASE).rows.map(y => y.rate);
  [0.129, 0.136, 0.143, 0.15, 0.15].forEach((want, i) => near(rates[i], want, 1e-9));
});

test("banks: value at the implied ROTCE equals the share price", () => {
  for (const b of Object.values(M.BANKS)) near(M.residualIncome({ ...b, roe: M.impliedROE(b, M.RI_BASE) }, M.RI_BASE).value, b.price, 1e-4);
});

test("Frost: the web model reproduces the memo's sensitivity table to within $1", () => {
  const margins = [0.376, 0.40, 0.42, 0.44, 0.464];
  const memo = { 0.0792: [166, 173, 179, 184, 191], 0.0842: [150, 157, 162, 167, 174], 0.0892: [136, 142, 147, 152, 158], 0.0942: [124, 129, 134, 139, 145] };
  for (const [ke, row] of Object.entries(memo)) row.forEach((v, j) => near(M.frostRI({ ...M.FROST, ke: +ke, margin: margins[j] }).value, v, 1));
  near(M.frostImpliedMargin(M.FROST), 0.376, 0.001);
});

test("Citigroup forecast: reproduces the memo's returns, earnings and value", () => {
  const r = M.citiForecast(M.CITI_FC);
  [0.129, 0.137, 0.144, 0.150].forEach((want, i) => near(r.years[i].rotce, want, 0.0006));
  near(r.years[2].eps, 18.14, 0.1);
  near(r.value, 163, 0.5);
});

test("Citigroup forecast: missing the cost savings hurts 2030 returns most", () => {
  const at = x => M.citiForecast({ ...M.CITI_FC, ...x }).years[3].rotce, cut = at({ savings: 0 });
  for (const x of [{ costShift: 0.02 }, { lossShift: 0.01 }, { depositShift: -0.025 }]) assert.ok(cut < at(x) && at(x) < at({}));
});

test("volatility targeting: exposure is calm variance over current variance", () => {
  near(M.portfolioVol(1, 0.3, 0.5), 0.3, 1e-12);
  near(M.portfolioVol(16, 0.3, 1), 0.3, 1e-12);
  const calm = M.volTarget({ ...M.VOL_TARGET, vol: M.VOL_TARGET.calmVol, corr: M.VOL_TARGET.calmCorr });
  near(calm.exposure, 1, 1e-12);
  const v = M.volTarget({ ...M.VOL_TARGET, cap: 5 });
  near(v.exposure * v.now ** 2, v.calm ** 2, 1e-12);
  assert.ok(v.exposure < v.blind);
});
