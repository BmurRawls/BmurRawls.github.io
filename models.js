/* Finance models used by every page on this site.
   Pure functions, no DOM. Works in the browser (window.Models) and in Node (require).
   Dollar amounts are US$ millions and share counts are millions unless noted. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Models = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** Find x in [lo, hi] where f(x) = 0. f must change sign once over the range. */
  function bisect(f, lo, hi, tol = 1e-9) {
    let flo = f(lo);
    if (flo * f(hi) > 0) return NaN;
    for (let i = 0; i < 200 && hi - lo > tol; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (flo * fm <= 0) hi = mid;
      else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  }

  /* ---------- 1. Merger model ---------- */

  // ExxonMobil / Pioneer, announced October 11, 2023. Sources are listed on the project page.
  const XOM_PXD = {
    acqNI: 38572,        // 2023 earnings excluding identified items
    acqShares: 4052,     // 2023 average diluted shares
    acqPrice: 253 / 2.3234, // XOM price implied by the announced terms
    tgtNI: 4894,         // 2023 net income to common
    tgtShares: 59500 / 253, // diluted shares implied by the $59.5bn equity value
    tgtPrice: 253 / 1.18,   // undisturbed price implied by the announced ~18% premium
    tgtNetDebt: 5000,    // $64.5bn enterprise value less $59.5bn equity value
    tgtEBITDAX: 9684,    // 2023
    tgtBookEquity: 23171,
    premium: 0.18,
    pctStock: 1,
    debtRate: 0.055,
    synergies: 1000,     // pre-tax; management guided ~$1bn beginning in year two
    taxRate: 0.23,
    stepUpLife: 20,
    includeStepUp: false,
  };

  function merger(i) {
    const offerPrice = i.tgtPrice * (1 + i.premium);
    const equityValue = offerPrice * i.tgtShares;
    const enterpriseValue = equityValue + i.tgtNetDebt;
    const exchangeRatio = offerPrice * i.pctStock / i.acqPrice;
    const newShares = exchangeRatio * i.tgtShares;
    const newDebt = equityValue * (1 - i.pctStock);
    const interest = newDebt * i.debtRate;
    const excess = Math.max(0, equityValue - i.tgtBookEquity);
    const assetStepUp = excess / (1 - i.taxRate); // grossed up for the deferred tax liability
    const extraDDA = i.includeStepUp ? assetStepUp / i.stepUpLife : 0;
    const afterTax = 1 - i.taxRate;
    const adjustments = (i.synergies - interest - extraDDA) * afterTax;
    const pfNI = i.acqNI + i.tgtNI + adjustments;
    const pfShares = i.acqShares + newShares;
    const standaloneEPS = i.acqNI / i.acqShares;
    const pfEPS = pfNI / pfShares;
    const breakevenSynergies =
      (standaloneEPS * pfShares - i.acqNI - i.tgtNI) / afterTax + interest + extraDDA;
    return {
      offerPrice, equityValue, enterpriseValue, exchangeRatio, newShares, newDebt, interest,
      assetStepUp, extraDDA, pfNI, pfShares, standaloneEPS, pfEPS,
      accretion: pfEPS / standaloneEPS - 1,
      breakevenSynergies,
      ownershipTarget: newShares / pfShares,
      contributionTarget: i.tgtNI / (i.acqNI + i.tgtNI),
      acqPE: i.acqPrice / standaloneEPS,
      dealPE: equityValue / i.tgtNI,
      evEBITDAX: enterpriseValue / i.tgtEBITDAX,
    };
  }

  /* ---------- 2. Oil and gas net asset value ---------- */

  // Pioneer Natural Resources at December 31, 2023. Sources are listed on the project page.
  const PXD_NAV = {
    // Strip prices on October 2, 2023 as used in the merger proxy, 2024 to 2028.
    wti: [82.95, 76.15, 71.54, 67.96, 65.07],
    gas: [3.41, 3.95, 3.97, 3.90, 3.81],
    longWTI: 65, longGas: 3.8,          // flat from 2029
    oilRealization: 77.03 / 77.63, nglRealization: 24.35 / 77.63, gasRealization: 2.59 / 2.74,
    oilMix: 372.127 / 714.730, nglMix: 181.864 / 714.730, gasPerBoe: 964.433 / 714.730, // 2023 volumes
    opex: 7.81, prodTaxPct: 3.02 / 49.79, // per BOE, and share of revenue
    gna: 359,                            // 2023, before merger costs
    taxRate: 0.22,
    // Existing wells: Arps decline fitted so 40-year output equals developed reserves.
    pdpRate: 724, pdpB: 1.2, developedReserves: 2226.8,
    // New wells: one average well (first-day rate in thousand boe/d), fitted to management's production forecast.
    wellRate: 0.770, wellB: 1.2, wellD: 1.2,
    capex: [4571, 4950, 5212, 5383, 5380], // management forecast, then flat at the 2028 pace
    wellCost: 9.1,                       // all-in $mm per well
    inventoryYears: 20,
    tier2Start: 10, tier2Factor: 0.75,   // later wells recover less
    discount: 0.10,
    netDebt: 4595, shares: 59500 / 253, years: 40,
  };

  /** Cumulative volume from a hyperbolic (Arps) decline. rate in thousand boe/d, result in million boe. */
  function arpsCum(rate, b, d, t) {
    const annual = rate * 365 / 1000;
    return b === 1 ? annual / d * Math.log(1 + d * t)
      : annual / (d * (1 - b)) * (1 - Math.pow(1 + b * d * t, 1 - 1 / b));
  }

  function fitPdpDecline(i) {
    return bisect(d => arpsCum(i.pdpRate, i.pdpB, d, i.years) - i.developedReserves, 0.01, 3);
  }

  function nav(i) {
    const pdpD = fitPdpDecline(i);
    const lastCapex = i.capex[i.capex.length - 1];
    const capexAt = y => y >= i.inventoryYears ? 0 : (i.capex[y] !== undefined ? i.capex[y] : lastCapex);
    const wellVol = k => (k === 0 ? arpsCum(i.wellRate, i.wellB, i.wellD, 0.5)
      : arpsCum(i.wellRate, i.wellB, i.wellD, k + 0.5) - arpsCum(i.wellRate, i.wellB, i.wellD, k - 0.5)); // million boe per well
    const vols = Array.from({ length: i.years }, (_, k) => wellVol(k));
    const rows = [];
    let pvPDP = 0, pvNew = 0, pvGNA = 0;
    for (let y = 0; y < i.years; y++) {
      const wti = y < 5 ? i.wti[y] + (i.wtiShift || 0) : i.longWTI;
      const gas = y < 5 ? i.gas[y] : i.longGas;
      const price = wti * (i.oilMix * i.oilRealization + i.nglMix * i.nglRealization) + gas * i.gasPerBoe * i.gasRealization;
      const margin = price * (1 - i.prodTaxPct) - i.opex;
      const pdp = arpsCum(i.pdpRate, i.pdpB, pdpD, y + 1) - arpsCum(i.pdpRate, i.pdpB, pdpD, y);
      let fresh = 0;
      for (let v = 0; v <= y; v++) fresh += capexAt(v) / i.wellCost * (v >= i.tier2Start ? i.tier2Factor : 1) * vols[y - v];
      const capex = capexAt(y), df = Math.pow(1 + i.discount, -(y + 0.5)), keep = 1 - i.taxRate;
      const cfPDP = pdp * margin * keep;
      const cfNew = (fresh * margin - capex) * keep; // drilling spend treated as deductible when spent
      // Overhead runs down with production once drilling stops.
      const gna = i.gna * Math.min(1, (pdp + fresh) / (i.pdpRate * 0.365));
      pvPDP += cfPDP * df; pvNew += cfNew * df; pvGNA += gna * keep * df;
      rows.push({ year: 2024 + y, wti, price, margin, pdp, fresh, rate: (pdp + fresh) / 0.365, pdpRate: pdp / 0.365, capex, gna,
        ebitdax: (pdp + fresh) * margin - gna, fcf: cfPDP + cfNew - gna * keep, df });
    }
    const ev = pvPDP + pvNew - pvGNA;
    return { pdpD, rows, pvPDP, pvNew, pvGNA, ev, equity: ev - i.netDebt, perShare: (ev - i.netDebt) / i.shares,
      wellEUR: vols.reduce((a, b) => a + b, 0) };
  }

  /** Flat WTI price from 2024 on that makes NAV per share equal a target price. */
  function navBreakevenWTI(i, target) {
    return bisect(p => nav({ ...i, wti: Array(5).fill(p), wtiShift: 0, longWTI: p }).perShare - target, 20, 200, 1e-7);
  }

  /* ---------- 3. Bank residual income ---------- */

  // Tangible book value per share from each bank's third-quarter 2026 release.
  // Forward P/E, beta and payout from S&P data on stockanalysis.com, December 28, 2026.
  // Prices are the December 24, 2026 close. eps is the forward consensus implied by the forward P/E.
  // payout is dividends plus buybacks as a share of earnings, capped at 90%.
  const bank = (name, price, book, eps, beta, payout) => ({ name, price, book, eps, beta, payout });
  const BANKS = {
    JPM: bank("JPMorgan Chase", 311.50, 112.64, 311.57 / 12.46, 1.03, 0.2772 + 0.0348 * 13.08),
    BAC: bank("Bank of America", 47.45, 29.14, 47.23 / 9.59, 1.19, 0.3047 + 0.0495 * 11.24),
    WFC: bank("Wells Fargo", 79.84, 44.46, 79.62 / 10.29, 0.92, 0.90),
    C: bank("Citigroup", 112.22, 101.59, 112.07 / 9.31, 1.16, 0.90),
    GS: bank("Goldman Sachs", 819.19, 341.43, 818.00 / 11.51, 1.28, 0.2878 + 0.0463 * 11.77),
    MS: bank("Morgan Stanley", 168.66, 53.96, 167.99 / 12.89, 1.23, 0.3649 + 0.0142 * 13.33),
  };
  const RI_BASE = { riskFree: 0.0504, erp: 0.0425, persistence: 1, years: 5 };
  // My Citigroup forecast: ROTCE of 12.9% in 2027, rising to 15.0% by 2030.
  const CITI_VIEW = { roe: 0.129, roeEnd: 0.15 };

  /** Residual income on tangible book: value = book + PV of (ROTCE - cost of equity) x opening book.
      ROTCE moves in a straight line from roe in year 1 to roeEnd in year 4, then holds. */
  function residualIncome(b, r) {
    const ke = r.ke !== undefined ? r.ke : r.riskFree + b.beta * r.erp;
    const roe = b.roe !== undefined ? b.roe : b.eps / b.book;
    const end = b.roeEnd !== undefined ? b.roeEnd : roe;
    const rows = [];
    let book = b.book, pv = 0;
    for (let t = 1; t <= r.years; t++) {
      const rate = roe + (end - roe) * Math.min(t - 1, 3) / 3;
      const earnings = rate * book, charge = ke * book, ri = earnings - charge, df = Math.pow(1 + ke, -t);
      const paid = earnings * b.payout, close = book + earnings - paid; // clean surplus
      pv += ri * df;
      rows.push({ t, rate, open: book, earnings, charge, ri, df, pv: ri * df, paid, close });
      book = close;
    }
    const last = rows[rows.length - 1];
    const terminal = last.ri * r.persistence / (1 + ke - r.persistence);
    const pvTerminal = terminal * last.df;
    const value = b.book + pv + pvTerminal;
    return { ke, roe, rows, pv, terminal, pvTerminal, value, upside: value / b.price - 1, pb: b.price / b.book, fairPB: value / b.book };
  }

  /** Return on equity the market price implies, other inputs held. */
  function impliedROE(b, r) {
    return bisect(roe => residualIncome({ ...b, roe, roeEnd: roe }, r).value - b.price, 0, 0.6);
  }

  /* ---------- Citigroup forecast by business (October 2026 class workbook) ---------- */

  // $ billions, except per share. Prices are from October 27, 2026. start holds rounded 2026 estimates;
  // each growth, spread and yield row is my assumption for 2027 to 2030.
  const CITI_FC = {
    price: 122.69, shares: 1.6552, book: 168.0, bookShare: 102.75, preTax2026: 28.54, stub: 65 / 365,
    start: { deposits: 1025, fees: 8.37, fixed: 17.94, equities: 7.38, banking: 5.2, lending: 1.5, bankingOther: 0.55, assets: 771, wealthDeposits: 420, cards: 178, wealthRevenue: 12.78, cardRevenue: 18.66, servicesRevenue: 25.79, otherRevenue: 6.37, coreCosts: 48.48, otherCosts: 7.94, provision: 10.63 },
    depositGrowth: [0.06, 0.055, 0.05, 0.05], depositSpread: [0.0168, 0.0166, 0.0165, 0.0165], feeGrowth: [0.08, 0.07, 0.07, 0.06],
    fixedGrowth: [0.01, 0.03, 0.03, 0.03], equityGrowth: [-0.03, 0.04, 0.04, 0.04],
    bankingGrowth: [0.12, 0.06, 0.06, 0.05], lendingGrowth: [0.02, 0.02, 0.02, 0.02],
    assetGrowth: [0.10, 0.09, 0.09, 0.08], assetYield: [0.0054, 0.0054, 0.0053, 0.0053], wealthDepositGrowth: [0.04, 0.04, 0.04, 0.04], wealthSpread: [0.0210, 0.0208, 0.0206, 0.0205],
    cardGrowth: [0.05, 0.05, 0.05, 0.045], cardYield: [0.1055, 0.1060, 0.1065, 0.1065], cardLoss: [0.041, 0.0415, 0.0415, 0.0415], cardReserve: 0.003,
    otherRevenue: [6.0, 5.6, 5.3, 5.1], otherCosts: [6.7, 6.1, 5.6, 5.3], costRatio: [0.538, 0.535, 0.533, 0.530],
    provisions: [2.92, 2.84, 2.81, 2.83], tax: 0.25, minority: [0.12, 0.10, 0.10, 0.10], preferred: 1.33,
    payout: [0.95, 0.90, 0.85, 0.85], dividend: [2.86, 3.12, 3.61, 3.80], buybackMultiple: [1.30, 1.35, 1.40, 1.45],
    ke: 0.05 + 1.10 * 0.0425 - 0.005, keLong: 0.05 + 1.124 * 0.0425 - 0.005, growth: 0.03,
    // The five levers on the page. Zero shifts and full savings give my forecast.
    depositShift: 0, costShift: 0, lossShift: 0, savings: 1, premium: 0.01, longROTCE: 0.14,
  };

  /** Four-year forecast by business line, then ten years of residual income plus a terminal value. */
  function citiForecast(i) {
    const s = i.start, years = [];
    let { deposits, fees, fixed, equities, banking, lending, assets, wealthDeposits, cards } = s;
    // Reconciling items: set so that 2026 ties to its pre-tax estimate, then held.
    const reconcile = i.preTax2026 - (s.servicesRevenue + s.fixed + s.equities + s.banking + s.lending + s.bankingOther + s.wealthRevenue + s.cardRevenue + s.otherRevenue - s.coreCosts - s.otherCosts - s.provision);
    let book = i.book, shares = i.shares;
    for (let t = 0; t < 4; t++) {
      const ramp = (t + 1) / 4, before = assets;
      deposits *= 1 + i.depositGrowth[t] + i.depositShift; fees *= 1 + i.feeGrowth[t];
      fixed *= 1 + i.fixedGrowth[t]; equities *= 1 + i.equityGrowth[t];
      banking *= 1 + i.bankingGrowth[t]; lending *= 1 + i.lendingGrowth[t];
      assets *= 1 + i.assetGrowth[t]; wealthDeposits *= 1 + i.wealthDepositGrowth[t]; cards *= 1 + i.cardGrowth[t];
      const services = deposits * i.depositSpread[t] + fees, markets = fixed + equities, bank = banking + lending + s.bankingOther;
      const wealth = (before + assets) / 2 * i.assetYield[t] + wealthDeposits * i.wealthSpread[t], card = cards * i.cardYield[t];
      const core = services + markets + bank + wealth + card, revenue = core + i.otherRevenue[t];
      const costs = core * (i.costRatio[t] + i.costShift * ramp) + s.otherCosts - i.savings * (s.otherCosts - i.otherCosts[t]);
      const credit = cards * (i.cardLoss[t] + i.lossShift + i.cardReserve) + i.provisions[t];
      const preTax = revenue - costs - credit + reconcile, income = preTax * (1 - i.tax) - i.minority[t] - i.preferred;
      const close = book + income * (1 - i.payout[t]), dividends = i.dividend[t] * shares;
      const end = shares - (income * i.payout[t] - dividends) / (i.buybackMultiple[t] * book / shares);
      years.push({ year: 2027 + t, services, markets, bank, wealth, card, other: i.otherRevenue[t], revenue, costs, credit, preTax, income, rotce: income / ((book + close) / 2), eps: income / ((shares + end) / 2), growth: close / book - 1 });
      book = close; shares = end;
    }
    const ke = i.ke + i.premium, last = years[3], path = [];
    let open = i.book, pv = 0;
    for (let t = 1; t <= 10; t++) {
      const k = Math.max(0, t - 4) / 6, y = years[t - 1];
      const rotce = y ? y.rotce : last.rotce + (i.longROTCE - last.rotce) * k, g = y ? y.growth : last.growth + (i.growth - last.growth) * k;
      pv += (rotce - ke) * open * Math.pow(1 + ke, -t);
      path.push({ year: 2026 + t, rotce, open }); open *= 1 + g;
    }
    const terminal = (i.longROTCE - i.keLong) * open / (i.keLong - i.growth) * Math.pow(1 + ke, -10);
    const value = (i.book + pv + terminal) * Math.pow(1 + ke, -i.stub) / (i.book / i.bookShare);
    return { years, path, ke, pv, terminal, value, upside: value / i.price - 1 };
  }

  /* ---------- Volatility targeting (2026 class presentation) ---------- */

  /** Exposure for an equal-weight portfolio of n stocks with the same volatility and pairwise correlation.
      Exposure = calm variance / current variance, up to cap. */
  const portfolioVol = (n, vol, corr) => vol * Math.sqrt(1 / n + (1 - 1 / n) * corr);
  const VOL_TARGET = { n: 16, calmVol: 0.28, calmCorr: 0.35, vol: 0.38, corr: 0.70, cap: 1 };
  function volTarget(i) {
    const calm = portfolioVol(i.n, i.calmVol, i.calmCorr), now = portfolioVol(i.n, i.vol, i.corr), fixed = portfolioVol(i.n, i.vol, i.calmCorr);
    const exposure = Math.min(i.cap, (calm / now) ** 2), blind = Math.min(i.cap, (calm / fixed) ** 2);
    return { calm, now, fixed, exposure, blind, risk: exposure * now, blindRisk: blind * now };
  }

  /* ---------- Frost Bank reverse residual income (October 2026 class memo) ---------- */

  // $ millions, except per share. Dates and prices are as of October 9, 2026.
  // Years 1 and 2 are fixed inputs. From year 3, revenue growth fades to longGrowth by year 10
  // and the adjusted pre-tax margin moves in a straight line to margin. Book grows with revenue.
  const FROST = {
    price: 150.24, shares: 62.15, book: 4477, ke: 0.0842, margin: 0.42, longGrowth: 0.03,
    revenue2: 2617, growth2: 0.053, margin2: 0.464, tax: 0.21,
    earnings: [728, 751], books: [4763, 5190],
    firstPeriod: 0.71, tailGrowth: 0.03,
    bookFactor: 0.05606, // normalized earnings x payout / book, so opening book is book x bookFactor / (ke - 3%)
  };
  function frostRI(i) {
    const rows = [];
    let revenue = i.revenue2, book = i.books[1], ri = 0, pv = 0;
    for (let t = 1; t <= 20; t++) {
      if (t <= 2) ri = i.earnings[t - 1] - i.ke * i.books[t - 1];
      else if (t <= 10) {
        const k = (t - 2) / 8, growth = i.growth2 + (i.longGrowth - i.growth2) * k, margin = i.margin2 + (i.margin - i.margin2) * k;
        revenue *= 1 + growth; book *= 1 + growth;
        const earnings = revenue * margin * (1 - i.tax);
        ri = earnings - i.ke * book;
        rows.push({ year: 2026 + t, revenue, margin, earnings, charge: i.ke * book, ri });
      } else ri *= 1 + i.tailGrowth;
      pv += ri / Math.pow(1 + i.ke, t - 1 + i.firstPeriod);
    }
    const openingBook = i.book * i.bookFactor / (i.ke - 0.03);
    return { rows, pv, openingBook, value: (openingBook + pv) / i.shares };
  }
  /** Adjusted pre-tax margin in 2036 that makes value equal the share price. */
  function frostImpliedMargin(i) {
    return bisect(margin => frostRI({ ...i, margin }).value - i.price, 0, 1);
  }

  /* ---------- 4. Engineering services: NV5, bought by Acuren or by a sponsor ---------- */

  // US$ millions. Terms and projections from the May 15, 2025 release and the July 2025 prospectus.
  const NV5 = {
    price: 18.85, shares: 65.9, debt: 214.75, cash: 50.4,
    years: [2025, 2026, 2027, 2028, 2029],
    ebitda: [163, 182, 199, 219, 240],   // NV5 management, May 2025
    ufcf: [51, 93, 108, 122, 136],
    depreciation: 17,                    // excludes acquired-intangible amortization
    taxRate: 0.25,
  };

  const NV5_DEAL = {
    offer: 23, cashPerShare: 10, buyerPrice: 10.57, buyerShares: 121.5,
    buyerDebt: 775, buyerEBITDA: 187, buyerDepreciation: 61, buyerInterest: 55,
    fees: 73, cashUsed: 97, newDebtRate: 0.0732, synergies: 20, hurdle: 0.10,
  };

  /** Strategic deal on 2025E adjusted (cash) earnings, which leave out acquired-intangible amortization. */
  function nv5Merger(n, d) {
    const cash = Math.min(d.cashPerShare, d.offer);
    const equityValue = d.offer * n.shares, ev = equityValue + n.debt - n.cash;
    const newShares = (d.offer - cash) * n.shares / d.buyerPrice;
    const newDebt = Math.max(0, cash * n.shares + n.debt + d.fees - d.cashUsed);
    const interest = newDebt * d.newDebtRate, keep = 1 - n.taxRate;
    const buyerNI = (d.buyerEBITDA - d.buyerDepreciation - d.buyerInterest) * keep;
    const targetNI = (n.ebitda[0] - n.depreciation) * keep; // before financing; its debt is repaid
    const pfNI = buyerNI + targetNI + (d.synergies - interest) * keep;
    const pfShares = d.buyerShares + newShares;
    const eps0 = buyerNI / d.buyerShares, eps1 = pfNI / pfShares;
    const roic = n.ebitda.map(e => (e - n.depreciation + d.synergies) * keep / (ev + d.fees));
    return { equityValue, ev, premium: d.offer / n.price - 1, multiple: ev / n.ebitda[0], multipleSyn: ev / (n.ebitda[0] + d.synergies),
      newShares, newDebt, interest, buyerNI, targetNI, pfNI, pfShares, eps0, eps1, accretion: eps1 / eps0 - 1,
      ownership: newShares / pfShares, leverage: (d.buyerDebt + newDebt) / (d.buyerEBITDA + n.ebitda[0] + d.synergies), roic };
  }

  const NV5_LBO = {
    offer: 23, leverage: 5.0, rate: 0.0432 + 0.04, feePct: 0.03, minCash: 10,
    planAchieved: 1, exitMultiple: 10.3, interestCap: 0.30,
  };

  /** Sponsor deal closing at the end of 2025, sold at the end of 2029. All free cash flow repays debt. */
  function nv5LBO(n, l) {
    const equityPrice = l.offer * n.shares, ev = equityPrice + n.debt - n.cash, fees = ev * l.feePct;
    const debt0 = n.ebitda[0] * l.leverage, cashUsed = n.cash - l.minCash;
    const uses = equityPrice + n.debt + fees, sponsor = uses - debt0 - cashUsed;
    let debt = debt0, cash = l.minCash, carry = 0;
    const rows = n.years.slice(1).map((year, k) => {
      const plan = n.ebitda[k + 1], ebitda = n.ebitda[0] + (plan - n.ebitda[0]) * l.planAchieved;
      const ufcf = n.ufcf[k + 1] - (plan - ebitda) * (1 - n.taxRate);
      const interest = debt * l.rate;
      const deductible = Math.min(interest + carry, l.interestCap * ebitda);
      carry += interest - deductible;
      const fcf = ufcf - interest + deductible * n.taxRate;
      const open = debt, paydown = Math.max(0, Math.min(debt, cash + fcf - l.minCash));
      debt -= paydown; cash += fcf - paydown;
      return { year, ebitda, ufcf, interest, deductible, shield: deductible * n.taxRate, fcf, open, paydown, debt, cash, leverage: debt / ebitda, coverage: ebitda / interest };
    });
    const last = rows[rows.length - 1];
    const exitEV = last.ebitda * l.exitMultiple, exitEquity = exitEV - last.debt + last.cash;
    const moic = exitEquity / sponsor;
    const entryMultiple = ev / n.ebitda[0];
    return { equityPrice, ev, fees, debt0, cashUsed, uses, sponsor, entryMultiple, rows, exitEV, exitEquity, moic,
      irr: moic > 0 ? Math.pow(moic, 1 / rows.length) - 1 : -1,
      bridge: { growth: (last.ebitda - n.ebitda[0]) * entryMultiple, multiple: (l.exitMultiple - entryMultiple) * last.ebitda,
        debt: (debt0 - l.minCash) - (last.debt - last.cash), fees: -fees } };
  }

  /** Highest price per share that still earns the target IRR. Exit value does not depend on the price paid. */
  function nv5MaxPrice(n, l, target) {
    const r = nv5LBO(n, l);
    const funding = r.exitEquity / Math.pow(1 + target, r.rows.length) + r.debt0 + r.cashUsed;
    return (funding - n.debt - l.feePct * (n.debt - n.cash)) / (1 + l.feePct) / n.shares;
  }

  /* ---------- 5. Options (European and American) ---------- */

  function normPdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }

  /** Standard normal CDF, double precision (Hart 1968, as published by G. West). */
  function normCdf(x) {
    const a = Math.abs(x);
    let c;
    if (a > 37) c = 0;
    else {
      const e = Math.exp(-a * a / 2);
      if (a < 7.07106781186547) {
        let n = 3.52624965998911e-2 * a + 0.700383064443688;
        n = n * a + 6.37396220353165; n = n * a + 33.912866078383; n = n * a + 112.079291497871;
        n = n * a + 221.213596169931; n = n * a + 220.206867912376;
        let d = 8.83883476483184e-2 * a + 1.75566716318264;
        d = d * a + 16.064177579207; d = d * a + 86.7807322029461; d = d * a + 296.564248779674;
        d = d * a + 637.333633378831; d = d * a + 793.826512519948; d = d * a + 440.413735824752;
        c = e * n / d;
      } else {
        const b = a + 1 / (a + 2 / (a + 3 / (a + 4 / (a + 0.65))));
        c = e / b / 2.506628274631;
      }
    }
    return x > 0 ? 1 - c : c;
  }

  /** Black-Scholes-Merton price and Greeks. Vega and rho per 1 point, theta per calendar day. */
  function bsm({ S, K, T, r, q, vol, type }) {
    const s = type === "put" ? -1 : 1, rt = Math.sqrt(T);
    const d1 = (Math.log(S / K) + (r - q + vol * vol / 2) * T) / (vol * rt), d2 = d1 - vol * rt;
    const dq = Math.exp(-q * T), dr = Math.exp(-r * T);
    return {
      price: s * (S * dq * normCdf(s * d1) - K * dr * normCdf(s * d2)),
      delta: s * dq * normCdf(s * d1),
      gamma: dq * normPdf(d1) / (S * vol * rt),
      vega: S * dq * normPdf(d1) * rt / 100,
      theta: (-S * dq * normPdf(d1) * vol / (2 * rt)
        - s * r * K * dr * normCdf(s * d2) + s * q * S * dq * normCdf(s * d1)) / 365,
      rho: s * K * T * dr * normCdf(s * d2) / 100,
    };
  }

  /** Cox-Ross-Rubinstein binomial tree. american = true checks early exercise at every node. */
  function crr({ S, K, T, r, q, vol, type }, steps = 500, american = true) {
    const s = type === "put" ? -1 : 1, dt = T / steps;
    const u = Math.exp(vol * Math.sqrt(dt)), d = 1 / u;
    const p = (Math.exp((r - q) * dt) - d) / (u - d), df = Math.exp(-r * dt);
    const v = new Float64Array(steps + 1);
    for (let j = 0; j <= steps; j++) v[j] = Math.max(0, s * (S * Math.pow(u, 2 * j - steps) - K));
    for (let n = steps - 1; n >= 0; n--) {
      for (let j = 0; j <= n; j++) {
        v[j] = df * (p * v[j + 1] + (1 - p) * v[j]);
        if (american) v[j] = Math.max(v[j], s * (S * Math.pow(u, 2 * j - n) - K));
      }
    }
    return v[0];
  }

  return {
    bisect, XOM_PXD, merger, PXD_NAV, arpsCum, fitPdpDecline, nav, navBreakevenWTI, FROST, frostRI, frostImpliedMargin, BANKS, RI_BASE, CITI_VIEW, CITI_FC, citiForecast, VOL_TARGET, portfolioVol, volTarget, residualIncome, impliedROE,
    NV5, NV5_DEAL, nv5Merger, NV5_LBO, nv5LBO, nv5MaxPrice, normCdf, bsm, crr,
  };
});
