"""Build the Excel models with live formulas, recalculate them with LibreOffice,
and check that they agree with models.js.

Usage: python3 build_workbooks.py   (needs openpyxl, LibreOffice and Node)
"""
import json, pathlib, subprocess, tempfile
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

ROOT = pathlib.Path(__file__).resolve().parent
BLUE, INK = "0000FF", "111318"
HEAD = PatternFill("solid", fgColor="1A3BE8")
INPUT = PatternFill("solid", fgColor="EEF1FF")
TOP = Border(top=Side(style="thin", color=INK))
NUM, USD, PCT, MULT = '#,##0_);(#,##0)', '$#,##0.00_);($#,##0.00)', '0.0%_);(0.0%)', '0.0"x"'


class Sheet:
    def __init__(self, wb, title, heading, note, widths):
        self.ws = wb.create_sheet(title)
        self.ws.sheet_view.showGridLines = False
        for col, w in widths.items():
            self.ws.column_dimensions[col].width = w
        self.ws["A1"] = heading
        self.ws["A1"].font = Font(name="Arial", size=14, bold=True)
        self.ws["A2"] = note
        self.ws["A2"].font = Font(name="Arial", size=9, italic=True, color="5A6072")

    def section(self, row, text, last="H"):
        for c in range(1, ord(last) - 63):
            self.ws.cell(row, c).fill = HEAD
        self.ws.cell(row, 1, text).font = Font(name="Arial", size=10, bold=True, color="FFFFFF")

    def put(self, ref, value, fmt=None, inp=False, bold=False, top=False):
        c = self.ws[ref]
        c.value = value
        c.font = Font(name="Arial", size=10, bold=bold, color=BLUE if inp else INK)
        if fmt: c.number_format = fmt
        if inp: c.fill = INPUT
        if top: c.border = TOP
        return c

    def line(self, row, label, value, fmt=NUM, inp=False, note=None, bold=False):
        self.put(f"A{row}", label, bold=bold)
        self.put(f"B{row}", value, fmt, inp, bold)
        if note:
            self.put(f"C{row}", note).font = Font(name="Arial", size=9, color="5A6072")


def merger():
    wb = Workbook(); wb.remove(wb.active)
    s = Sheet(wb, "Merger model", "ExxonMobil / Pioneer: accretion and dilution",
              "US$ and shares in millions except per share. Blue cells are inputs. Pro forma on 2023 reported results.",
              {"A": 44, "B": 14, "C": 12, "D": 12, "E": 12, "F": 12, "G": 12, "H": 12})
    s.section(4, "Inputs")
    L = [
        (5, "ExxonMobil 2023 earnings ex. identified items", 38572, NUM, "Q4 2023 earnings release"),
        (6, "ExxonMobil diluted shares", 4052, NUM, "Q4 2023 earnings release"),
        (7, "ExxonMobil share price", "=253/2.3234", USD, "Implied by $253 per share at a 2.3234 ratio"),
        (8, "Pioneer 2023 net income to common", 4894, NUM, "Q4 2023 earnings release"),
        (9, "Pioneer diluted shares", "=59500/253", '#,##0.0', "Implied by $59.5bn equity value"),
        (10, "Pioneer undisturbed share price", "=253/1.18", USD, "Implied by the ~18% announced premium"),
        (11, "Pioneer net debt", 5000, NUM, "$64.5bn enterprise value less equity value"),
        (12, "Pioneer 2023 EBITDAX", 9684, NUM, "Q4 2023 earnings release"),
        (13, "Pioneer book equity", 23171, NUM, "December 31, 2023"),
        (14, "Premium paid", 0.18, PCT, "Announced"),
        (15, "Share of price paid in stock", 1, PCT, "Announced: all stock"),
        (16, "Interest rate on new debt", 0.055, PCT, "Assumption, used only if part of the price is cash"),
        (17, "Pre-tax synergies", 1000, NUM, "Guided at ~$1bn beginning in year two"),
        (18, "Tax rate", 0.23, PCT, "Assumption"),
        (19, "Years to depreciate the asset write-up", 20, NUM, "Assumption"),
        (20, "Include write-up depreciation? (1 = yes)", 0, NUM, "Switch"),
    ]
    for r, a, v, f, n in L: s.line(r, a, v, f, True, n)
    s.section(22, "Purchase price")
    s.line(23, "Offer price per share", "=B10*(1+B14)", USD)
    s.line(24, "Equity value", "=B23*B9")
    s.line(25, "Enterprise value", "=B24+B11")
    s.line(26, "Exchange ratio", "=B23*B15/B7", '0.0000"x"')
    s.line(27, "New shares issued", "=B26*B9", '#,##0.0')
    s.line(28, "New debt", "=B24*(1-B15)")
    s.line(29, "Asset write-up, grossed up for deferred tax", "=MAX(0,B24-B13)/(1-B18)")
    s.line(30, "Enterprise value / EBITDAX", "=B25/B12", MULT)
    s.section(32, "Pro forma earnings")
    s.line(33, "ExxonMobil earnings", "=B5")
    s.line(34, "Pioneer earnings", "=B8")
    s.line(35, "Synergies after tax", "=B17*(1-B18)")
    s.line(36, "New interest after tax", "=-B28*B16*(1-B18)")
    s.line(37, "Write-up depreciation after tax", "=-IF(B20=1,B29/B19,0)*(1-B18)")
    s.line(38, "Pro forma earnings", "=SUM(B33:B37)", bold=True); s.ws["B38"].border = TOP
    s.line(39, "Pro forma diluted shares", "=B6+B27", '#,##0.0')
    s.section(41, "Result")
    s.line(42, "Standalone EPS", "=B5/B6", USD)
    s.line(43, "Pro forma EPS", "=B38/B39", USD)
    s.line(44, "Accretion / (dilution)", "=B43/B42-1", PCT, bold=True)
    s.line(45, "Synergies needed to break even", "=(B42*B39-B5-B8)/(1-B18)+B28*B16+IF(B20=1,B29/B19,0)")
    s.line(46, "Pioneer holders' ownership", "=B27/B39", PCT)
    s.line(47, "Pioneer's share of combined earnings", "=B8/(B5+B8)", PCT)
    s.line(48, "ExxonMobil P/E", "=B7/B42", MULT)
    s.line(49, "P/E paid for Pioneer", "=B24/B8", MULT)
    s.section(51, "Accretion / (dilution): premium paid across, pre-tax synergies down")
    for k, p in enumerate([0.0, 0.10, 0.18, 0.25, 0.35]): s.put(f"{'BCDEF'[k]}52", p, '0%', True)
    for j, syn in enumerate([0, 1000, 2000, 3000, 4000]):
        r = 53 + j; s.put(f"A{r}", syn, NUM, True)
        for c in "BCDEF":
            eq = f"$B$10*(1+{c}$52)*$B$9"
            s.put(f"{c}{r}", f"=(($B$5+$B$8+($A{r}-{eq}*(1-$B$15)*$B$16-IF($B$20=1,MAX(0,{eq}-$B$13)/(1-$B$18)/$B$19,0))*(1-$B$18))"
                             f"/($B$6+{eq}*$B$15/$B$7))/$B$42-1", PCT)
    return wb, "exxonmobil-pioneer-merger-model.xlsx"


def pioneer_nav():
    wb = Workbook(); wb.remove(wb.active)
    s = Sheet(wb, "Inputs", "Pioneer Natural Resources: net asset value", "US$ millions, volumes in thousand or million boe as labeled. Blue cells are inputs. Valuation date December 31, 2023.",
              {"A": 46, **{c: 12 for c in "BCDEFGH"}})
    s.section(4, "Prices and forecast years"); s.put("A5", "Year", bold=True)
    for k, c in enumerate("BCDEF"): s.put(f"{c}5", 2024 + k, '0', bold=True)
    s.put("G5", "2029 on", bold=True)
    for r, l, v, f in [(6, "WTI oil, $/bbl", [82.95, 76.15, 71.54, 67.96, 65.07, 65], USD), (7, "Henry Hub gas, $/Mcf", [3.41, 3.95, 3.97, 3.90, 3.81, 3.8], USD), (8, "Capital spending", [4571, 4950, 5212, 5383, 5380, "=F8"], NUM)]:
        s.put(f"A{r}", l)
        for c, x in zip("BCDEFG", v): s.put(f"{c}{r}", x, f, not isinstance(x, str))
    s.put("A9", "2024 to 2028: strip on October 2, 2023 and management capital plan, both from the merger proxy").font = Font(name="Arial", size=9, color="5A6072")
    s.section(11, "Operating inputs")
    for r, l, v, f, n in [
        (12, "Oil price realized, % of WTI", "=77.03/77.63", PCT, "2023 realized / NYMEX"), (13, "NGL price realized, % of WTI", "=24.35/77.63", PCT, "2023"), (14, "Gas price realized, % of Henry Hub", "=2.59/2.74", PCT, "2023"),
        (15, "Oil share of volumes", "=372.127/714.73", PCT, "2023"), (16, "NGL share of volumes", "=181.864/714.73", PCT, "2023"), (17, "Gas, Mcf per boe", "=964.433/714.73", '0.000', "2023"),
        (18, "Production cost, $/boe", 7.81, USD, "2023"), (19, "Production and ad valorem tax, % of revenue", "=3.02/49.79", PCT, "2023"), (20, "General and administrative", 359, NUM, "2023, before merger costs"), (21, "Tax rate", .22, PCT, "Assumption; close to the rate in management's forecast"),
        (23, "Existing wells: starting rate, thousand boe/d", 724, NUM, "Q4 2023 forecast"), (24, "Existing wells: b factor", 1.2, '0.00', "Assumption"), (25, "Existing wells: initial decline", None, '0.0000', "Fitted so that cell B26 equals developed reserves"),
        (28, "New well: starting rate, thousand boe/d", .77, '0.000', "Fitted to management's production forecast"), (29, "New well: b factor", 1.2, '0.00', "Fitted"), (30, "New well: initial decline", 1.2, '0.00', "Fitted"), (31, "All-in cost per well", 9.1, '0.0', "Assumption"),
        (32, "Years of drilling left (25 at most)", 20, NUM, "Assumption"), (33, "Year when lower-quality wells start", 10, NUM, "Assumption"), (34, "Lower-quality wells, % of a full well", .75, PCT, "Assumption"),
        (36, "Discount rate", .10, PCT, "SEC convention"), (37, "Net debt", 4595, NUM, "December 31, 2023"), (38, "Diluted shares", "=59500/253", '0.0', "Implied by $59.5bn at $253 per share")]:
        s.line(r, l, v if v is not None else node("M.fitPdpDecline(M.PXD_NAV)"), f, True, n)
    s.line(26, "Existing wells: 40-year volume, million boe", "=B23*0.365/(B25*(1-B24))*(1-(1+B24*B25*40)^(1-1/B24))", '#,##0.0', note="10-K developed reserves: 2,226.8")

    from openpyxl.utils import get_column_letter as L
    v = Sheet(wb, "New wells", "Volumes by drilling year", "Million boe. Each column is one year's drilling program; each row is a calendar year.", {"A": 10, "B": 12})
    v.put("A4", "Year", bold=True); v.put("B4", "One well", bold=True); v.put("A5", "Capital"); v.put("A6", "Wells"); v.put("A7", "Quality")
    for d in range(25):
        c = L(3 + d); src = f"Inputs!{'BCDEF'[d]}$8" if d < 5 else "Inputs!$G$8"
        v.put(f"{c}4", 2024 + d, '0', bold=True); v.put(f"{c}5", f"=IF({d}<Inputs!$B$32,{src},0)", NUM); v.put(f"{c}6", f"={c}5/Inputs!$B$31", NUM); v.put(f"{c}7", f"=IF({d}>=Inputs!$B$33,Inputs!$B$34,1)", '0%')
    cum = "Inputs!$B$28*0.365/(Inputs!$B$30*(1-Inputs!$B$29))*(1-(1+Inputs!$B$29*Inputs!$B$30*{t})^(1-1/Inputs!$B$29))"
    for y in range(40):
        r = 8 + y; v.put(f"A{r}", 2024 + y, '0')
        v.put(f"B{r}", "=" + cum.format(t=y + .5) + ("" if y == 0 else "-" + cum.format(t=y - .5)), '0.0000')
        for d in range(min(25, y + 1)): v.put(f"{L(3+d)}{r}", f"={L(3+d)}$6*{L(3+d)}$7*$B{8+y-d}", '0.0')

    n = Sheet(wb, "NAV", "Net asset value", "US$ millions. Mid-year discounting. Drilling spend is treated as deductible in the year it is spent.", {"A": 34, **{L(k): 12 for k in range(2, 16)}})
    n.section(4, "Result", "O")
    n.line(5, "Existing wells, after tax", "=SUMPRODUCT(J20:J59,N20:N59)"); n.line(6, "Undrilled locations, after tax", "=SUMPRODUCT(K20:K59,N20:N59)"); n.line(7, "Overhead, after tax", "=-SUMPRODUCT(L20:L59,N20:N59)")
    n.line(8, "Enterprise value", "=SUM(B5:B7)", bold=True); n.line(9, "Less net debt", "=-Inputs!B37"); n.line(10, "Equity value", "=B8+B9"); n.line(11, "NAV per share", "=B10/Inputs!B38", USD, bold=True)
    n.line(12, "ExxonMobil offer per share", 253, USD, True, "Announced October 11, 2023"); n.line(13, "Offer / NAV", "=B12/B11", '0.00"x"')
    n.section(17, "Annual cash flow", "O")
    heads = ["Year", "WTI", "Gas", "Price per boe", "Margin per boe", "Existing, mmboe", "New, mmboe", "Rate, mboe/d", "Capital", "Existing cash flow", "New cash flow", "Overhead", "Free cash flow", "Discount factor", "EBITDAX"]
    for k, h in enumerate(heads): n.put(f"{L(k+1)}19", h, bold=True).alignment = Alignment(wrap_text=True, horizontal="left" if k == 0 else "right")
    pc = "Inputs!$B$23*0.365/(Inputs!$B$25*(1-Inputs!$B$24))*(1-(1+Inputs!$B$24*Inputs!$B$25*{t})^(1-1/Inputs!$B$24))"
    for y in range(40):
        r = 20 + y; pcol = "BCDEF"[y] if y < 5 else "G"
        cells = [(2024 + y, '0'), (f"=Inputs!${pcol}$6", USD), (f"=Inputs!${pcol}$7", USD),
                 (f"=B{r}*(Inputs!$B$15*Inputs!$B$12+Inputs!$B$16*Inputs!$B$13)+C{r}*Inputs!$B$17*Inputs!$B$14", USD), (f"=D{r}*(1-Inputs!$B$19)-Inputs!$B$18", USD),
                 ("=" + pc.format(t=y + 1) + "-" + pc.format(t=y), '0.0'), (f"=SUM('New wells'!C{8+y}:AA{8+y})", '0.0'), (f"=(F{r}+G{r})/0.365", NUM), (f"='New wells'!{L(3+y)}5" if y < 25 else 0, NUM),
                 (f"=F{r}*E{r}*(1-Inputs!$B$21)", NUM), (f"=(G{r}*E{r}-I{r})*(1-Inputs!$B$21)", NUM), (f"=Inputs!$B$20*MIN(1,(F{r}+G{r})/(Inputs!$B$23*0.365))*(1-Inputs!$B$21)", NUM),
                 (f"=J{r}+K{r}-L{r}", NUM), (f"=(1+Inputs!$B$36)^-{y + .5}", '0.000'), (f"=(F{r}+G{r})*E{r}-L{r}/(1-Inputs!$B$21)", NUM)]
        for k, (x, f) in enumerate(cells): n.put(f"{L(k+1)}{r}", x, f)
    return wb, "pioneer-nav-model.xlsx"


def banks():
    wb = Workbook(); wb.remove(wb.active)
    s = Sheet(wb, "Residual income", "Big six banks: residual income valuation", "US$ per share. Blue cells are inputs. Tangible book value from September 2026, prices from December 2026. The last column is my Citigroup forecast; the others hold ROTCE flat. See the project page for sources.", {"A": 46, **{c: 13 for c in "BCDEFGH"}})
    B = node("M.BANKS"); B["C, my view"] = B["C"]; T = list(B); col = dict(zip(T, "BCDEFGH"))
    s.section(4, "Market inputs"); s.line(5, "Risk-free rate", .0504, '0.00%', True, "10-year Treasury, December 24, 2026"); s.line(6, "Equity risk premium", .0425, '0.00%', True, "Assumption"); s.line(7, "Share of excess return that survives each year after year 5", 1, '0%', True, "1 = lasts forever without growing"); s.ws["A7"].alignment = Alignment(wrap_text=True)
    s.section(9, "Bank inputs"); s.put("A10", "Bank", bold=True)
    labels = [(11, "Share price", "price", USD), (12, "Tangible book value per share", "book", USD), (13, "Forward earnings per share", "eps", USD), (14, "Beta", "beta", '0.00'), (15, "Share of earnings paid out", "payout", PCT)]
    for t, c in col.items():
        s.put(f"{c}10", t, bold=True).alignment = Alignment(horizontal="right")
        for r, l, k, f in labels: s.put(f"A{r}", l); s.put(f"{c}{r}", B[t][k], f, True)
    s.section(17, "Returns"); s.section(21, "Five-year forecast")
    names = {18: "ROTCE, year 1 (2027)", 19: "Cost of equity", 20: "ROTCE, year 4 on (2030)"}
    for r, l in names.items(): s.put(f"A{r}", l)
    for y in range(5):
        b0 = 22 + 6 * y
        for j, l in enumerate([f"Year {y+1}: opening tangible book value", "Earnings", "Charge for equity (cost of equity x book)", "Residual income", "Present value"]): s.put(f"A{b0+j}", l, bold=j == 3)
    for r, l in [(53, "Tangible book value today"), (54, "Present value of years 1 to 5"), (55, "Present value after year 5"), (56, "Value per share"), (57, "Value compared with price"), (58, "Price / tangible book"), (59, "Fair price / tangible book")]: s.put(f"A{r}", l, bold=r == 56)
    s.section(52, "Valuation")
    for c in col.values():
        mine = c == "H"
        s.put(f"{c}18", .129 if mine else f"={c}13/{c}12", PCT, mine); s.put(f"{c}20", .15 if mine else f"={c}18", PCT, mine); s.put(f"{c}19", f"=$B$5+{c}14*$B$6", PCT)
        for y in range(5):
            r = 22 + 6 * y
            s.put(f"{c}{r}", f"={c}12" if y == 0 else f"={c}{r-6}+{c}{r-5}*(1-{c}$15)", USD); s.put(f"{c}{r+1}", f"={c}{r}*({c}$18+({c}$20-{c}$18)*{min(y, 3)}/3)", USD); s.put(f"{c}{r+2}", f"={c}{r}*{c}$19", USD)
            s.put(f"{c}{r+3}", f"={c}{r+1}-{c}{r+2}", USD, bold=True); s.put(f"{c}{r+4}", f"={c}{r+3}/(1+{c}$19)^{y+1}", USD)
        s.put(f"{c}53", f"={c}12", USD); s.put(f"{c}54", f"={c}26+{c}32+{c}38+{c}44+{c}50", USD); s.put(f"{c}55", f"={c}50*$B$7/(1+{c}19-$B$7)", USD)
        s.put(f"{c}56", f"=SUM({c}53:{c}55)", USD, bold=True, top=True); s.put(f"{c}57", f"={c}56/{c}11-1", PCT); s.put(f"{c}58", f"={c}11/{c}12", '0.00"x"'); s.put(f"{c}59", f"={c}56/{c}12", '0.00"x"')
    return wb, "bank-residual-income-model.xlsx"


def nv5():
    wb = Workbook(); wb.remove(wb.active)
    w = {"A": 48, **{c: 12 for c in "BCDEFGH"}}
    a = Sheet(wb, "Inputs", "NV5 Global: strategic buyer or sponsor", "US$ and shares in millions except per share. Blue cells are inputs.", w)
    a.section(4, "NV5")
    for r, l, v, f, n in [(5, "Share price before the deal", 18.85, USD, "Close, May 14, 2025"), (6, "Offer per share", 23, USD, "Announced"), (7, "Diluted shares", 65.9, '0.0', "Merger consideration of $1,515.6mm / $23"), (8, "Debt", 214.75, '0.0', "Pro forma note 5 of the prospectus"), (9, "Cash", 50.4, '0.0', "December 28, 2024"),
                          (10, "Depreciation, excluding acquired intangibles", 17, NUM, "2024 D&A less intangible amortization"), (11, "Tax rate", .25, PCT, "Statutory rate used in the prospectus")]: a.line(r, l, v, f, True, n)
    a.put("A13", "NV5 management projections, May 2025", bold=True)
    for k, c in enumerate("BCDEF"):
        a.put(f"{c}13", 2025 + k, '0"E"', bold=True); a.put(f"{c}14", [163, 182, 199, 219, 240][k], NUM, True); a.put(f"{c}15", [51, 93, 108, 122, 136][k], NUM, True)
    a.put("A14", "Adjusted EBITDA"); a.put("A15", "Unlevered free cash flow")
    a.section(17, "Acuren and the deal")
    for r, l, v, f, n in [(18, "Cash per NV5 share", 10, USD, "Announced"), (19, "Acuren share price", 10.57, USD, "Close, May 14, 2025"), (20, "Acuren shares", 121.5, '0.0', "December 31, 2024"), (21, "Acuren 2025E adjusted EBITDA", 187, NUM, "Acuren management projections"), (22, "Acuren depreciation, excluding acquired intangibles", 61, NUM, "Estimate from 2024 results"), (23, "Acuren interest", 55, NUM, "Estimate: $775mm at 7.1%"), (24, "Acuren debt", 775, NUM, "Term loan before issuance costs"),
                          (25, "Fees and costs", 73, NUM, "$40.9mm financing, $32.0mm NV5 costs"), (26, "Balance sheet cash used", 97, NUM, "Set so that new debt matches the $850mm term loan"), (27, "Rate on new debt", .0732, '0.00%', "Prospectus"), (28, "Cost synergies", 20, NUM, "Announced")]: a.line(r, l, v, f, True, n)
    a.section(30, "Sponsor case")
    for r, l, v, f, n in [(31, "Debt, x 2025E EBITDA", 5, MULT, "Assumption"), (32, "Interest rate", "=0.0432+0.04", '0.00%', "7.32% deal rate less 3.0% margin, plus 400bp"), (33, "Fees, % of enterprise value", .03, PCT, "Assumption"), (34, "Minimum cash", 10, NUM, "Assumption"), (35, "Share of planned EBITDA growth achieved", 1, '0%', "Assumption"), (36, "Exit multiple", 10.3, MULT, "Same as entry"), (37, "Interest deduction cap, % of EBITDA", .3, '0%', "Section 163(j)")]: a.line(r, l, v, f, True, n)
    m = Sheet(wb, "Merger", "Acuren buys NV5", "Adjusted (cash) earnings: acquired-intangible amortization and stock compensation are left out, as both companies report them.", w)
    m.section(4, "Price")
    for r, l, v, f in [(5, "Equity value", "=Inputs!B6*Inputs!B7", NUM), (6, "Enterprise value", "=B5+Inputs!B8-Inputs!B9", NUM), (7, "Premium to last close", "=Inputs!B6/Inputs!B5-1", PCT), (8, "EV / 2025E EBITDA", "=B6/Inputs!B14", MULT), (9, "EV / 2025E EBITDA with synergies", "=B6/(Inputs!B14+Inputs!B28)", MULT), (10, "New Acuren shares", "=(Inputs!B6-Inputs!B18)*Inputs!B7/Inputs!B19", '0.0'), (11, "New debt", "=Inputs!B18*Inputs!B7+Inputs!B8+Inputs!B25-Inputs!B26", NUM), (12, "Interest on new debt", "=B11*Inputs!B27", '0.0')]: m.line(r, l, v, f)
    m.section(14, "Adjusted earnings, 2025E")
    for r, l, v, f in [(15, "Acuren", "=(Inputs!B21-Inputs!B22-Inputs!B23)*(1-Inputs!B11)", '0.0'), (16, "NV5, debt free", "=(Inputs!B14-Inputs!B10)*(1-Inputs!B11)", '0.0'), (17, "Synergies after tax", "=Inputs!B28*(1-Inputs!B11)", '0.0'), (18, "New interest after tax", "=-B12*(1-Inputs!B11)", '0.0_);(0.0)'), (19, "Combined", "=SUM(B15:B18)", '0.0'), (20, "Combined shares", "=Inputs!B20+B10", '0.0'), (21, "Acuren adjusted EPS alone", "=B15/Inputs!B20", USD), (22, "Combined adjusted EPS", "=B19/B20", USD), (23, "Accretion", "=B22/B21-1", PCT), (24, "NV5 holders' ownership", "=B10/B20", PCT), (25, "Debt / EBITDA with synergies", "=(Inputs!B24+B11)/(Inputs!B21+Inputs!B14+Inputs!B28)", MULT)]: m.line(r, l, v, f, bold=r in (19, 23))
    m.section(27, "Return on invested capital"); m.put("A28", "Year", bold=True); m.put("A29", "After-tax operating profit with synergies"); m.put("A30", "Return on price paid plus fees", bold=True)
    for k, c in enumerate("BCDEF"): m.put(f"{c}28", f"=Inputs!{c}13", '0"E"', bold=True); m.put(f"{c}29", f"=(Inputs!{c}14-Inputs!$B$10+Inputs!$B$28)*(1-Inputs!$B$11)", '0.0'); m.put(f"{c}30", f"={c}29/($B$6+Inputs!$B$25)", PCT, bold=True)
    b = Sheet(wb, "LBO", "A sponsor buys NV5", "Closes at the end of 2025, sold at the end of 2029. Interest on opening balances, so there is no circular reference.", w)
    b.section(4, "Sources and uses")
    for r, l, v in [(5, "Equity purchase price", "=Inputs!B6*Inputs!B7"), (6, "Refinanced debt", "=Inputs!B8"), (7, "Fees", "=(B5+B6-Inputs!B9)*Inputs!B33"), (8, "Total uses", "=SUM(B5:B7)"), (9, "New debt", "=Inputs!B31*Inputs!B14"), (10, "Cash on hand", "=Inputs!B9-Inputs!B34"), (11, "Sponsor equity", "=B8-B9-B10")]: b.line(r, l, v, '#,##0.0', bold=r in (8, 11))
    b.section(13, "Forecast and debt"); b.put("A14", "Year", bold=True)
    for j, l in enumerate(["EBITDA", "Unlevered free cash flow", "Interest", "Deductible interest", "Disallowed interest carried forward", "Free cash flow after interest", "Opening debt", "Debt repaid", "Closing debt", "Debt / EBITDA", "EBITDA / interest"]): b.put(f"A{15+j}", l)
    for k, c in enumerate("BCDE"):
        i, p = "CDEF"[k], "BCDE"[k - 1] if k else None
        for j, (x, f) in enumerate([(f"=Inputs!$B$14+(Inputs!{i}14-Inputs!$B$14)*Inputs!$B$35", '0.0'), (f"=Inputs!{i}15-(Inputs!{i}14-{c}15)*(1-Inputs!$B$11)", '0.0'), (f"={c}21*Inputs!$B$32", '0.0'), (f"=MIN({c}17+{p+'19' if p else '0'},Inputs!$B$37*{c}15)", '0.0'), (f"={c}17+{p+'19' if p else '0'}-{c}18", '0.0'),
                                    (f"={c}16-{c}17+{c}18*Inputs!$B$11", '0.0'), (f"={p}23" if p else "=B9", '0.0'), (f"=MAX(0,MIN({c}21,{c}20))", '0.0'), (f"={c}21-{c}22", '0.0'), (f"={c}23/{c}15", MULT), (f"={c}15/{c}17", MULT)]): b.put(f"{c}{15+j}", x, f)
        b.put(f"{c}14", f"=Inputs!{i}13", '0"E"', bold=True)
    b.section(27, "Returns")
    mp = "=((B29/(1+{t})^4+B9+B10)-Inputs!B8-Inputs!B33*(Inputs!B8-Inputs!B9))/(1+Inputs!B33)/Inputs!B7"
    for r, l, v, f in [(28, "Exit enterprise value", "=E15*Inputs!B36", '#,##0.0'), (29, "Exit equity", "=B28-E23+Inputs!B34", '#,##0.0'), (30, "Multiple of money", "=B29/B11", '0.00"x"'), (31, "IRR", "=B30^(1/4)-1", PCT), (32, "Highest price for a 20% IRR", mp.format(t=.2), USD), (33, "Highest price for a 25% IRR", mp.format(t=.25), USD)]: b.line(r, l, v, f, bold=r in (30, 31))
    return wb, "nv5-merger-lbo-model.xlsx"


def citi():
    wb = Workbook(); wb.remove(wb.active)
    s = Sheet(wb, "Citigroup", "Citigroup: forecast by business and residual income value",
              "US$ billions except per share. Blue cells are inputs. 2026 starting values are analyst estimates from October 27, 2026, rounded; 2027 to 2030 assumptions are mine.",
              {"A": 50, **{c: 12 for c in "BCDEFGHIJKL"}})
    B = node("M.CITI_FC"); S = B["start"]; Y = "CDEF"
    def years(row, first, n):
        for k in range(n): s.put(f"{chr(66 + k)}{row}", first + k, "0", bold=True).alignment = Alignment(horizontal="right")
    def row(r, label, base, f, fmt='#,##0.0_);(#,##0.0)', inp=False, bold=False, base_inp=False):
        s.put(f"A{r}", label, bold=bold)
        if base is not None: s.put(f"B{r}", base, fmt, base_inp, bold)
        for k, c in enumerate(Y): s.put(f"{c}{r}", f[k] if isinstance(f, list) else f.format(c=c, p=chr(ord(c) - 1), k=k + 1), fmt, inp, bold)
    s.section(4, "What if", "L")
    for r, l, k, f in [(5, "Share of planned legacy savings delivered", "savings", "0%"), (6, "Core cost ratio in 2030, change", "costShift", "0.00%"), (7, "Card loss rate, change", "lossShift", "0.00%"), (8, "Services deposit growth, change", "depositShift", "0.00%"), (9, "Extra return for Citigroup's risk", "premium", "0.00%"), (10, "ROTCE from 2036 on", "longROTCE", "0.00%")]: s.line(r, l, B[k], f, True)
    P = "0.00%"
    s.section(12, "Assumptions", "L"); years(13, 2026, 5)
    for r, l, k in [(14, "Services deposit growth", "depositGrowth"), (15, "Services deposit spread", "depositSpread"), (16, "Services fee growth", "feeGrowth"), (17, "Fixed income markets growth", "fixedGrowth"), (18, "Equity markets growth", "equityGrowth"), (19, "Investment banking growth", "bankingGrowth"), (20, "Corporate lending growth", "lendingGrowth"), (21, "Wealth client asset growth", "assetGrowth"), (22, "Wealth fee yield on average assets", "assetYield"), (23, "Wealth deposit growth", "wealthDepositGrowth"), (24, "Wealth deposit spread", "wealthSpread"), (25, "Card loan growth", "cardGrowth"), (26, "Card revenue yield", "cardYield"), (27, "Card loss rate", "cardLoss"), (28, "Core cost ratio", "costRatio"), (29, "Payout of earnings, dividends and buybacks", "payout")]:
        row(r, l, None, B[k], P, True)
    row(30, "Buyback price / tangible book", None, B["buybackMultiple"], '0.00"x"', True); row(31, "Dividend per share", None, B["dividend"], USD, True)
    row(32, "Legacy and other costs, planned", S["otherCosts"], B["otherCosts"], '0.00', True, base_inp=True); row(33, "Other credit provisions", None, B["provisions"], '0.00', True); row(34, "Minority interests", None, B["minority"], '0.00', True)
    s.section(36, "Drivers and revenue", "L"); years(37, 2026, 5)
    for r, l, k, g in [(38, "Services deposits", "deposits", "14}+$B$8"), (39, "Services fees", "fees", "16}"), (40, "Fixed income markets", "fixed", "17}"), (41, "Equity markets", "equities", "18}"), (42, "Investment banking", "banking", "19}"), (43, "Corporate lending", "lending", "20}"), (44, "Wealth client assets", "assets", "21}"), (45, "Wealth deposits", "wealthDeposits", "23}"), (46, "Card loans", "cards", "25}")]:
        row(r, l, S[k], "={p}" + str(r) + "*(1+{c}" + g.replace("}", "") + ")", '#,##0.0', base_inp=True)
    row(47, "Other banking revenue", S["bankingOther"], "={p}47", '0.00', base_inp=True)
    row(48, "Services revenue", S["servicesRevenue"], "={c}38*{c}15+{c}39", base_inp=True); row(49, "Markets revenue", "=B40+B41", "={c}40+{c}41"); row(50, "Banking revenue", "=B42+B43+B47", "={c}42+{c}43+{c}47")
    row(51, "Wealth revenue", S["wealthRevenue"], "=AVERAGE({p}44,{c}44)*{c}22+{c}45*{c}24", base_inp=True); row(52, "Card revenue", S["cardRevenue"], "={c}46*{c}26", base_inp=True); row(53, "Legacy and other revenue", S["otherRevenue"], B["otherRevenue"], inp=True, base_inp=True)
    row(54, "Total revenue", "=SUM(B48:B53)", "=SUM({c}48:{c}53)", bold=True)
    s.section(56, "Earnings and returns", "L"); years(57, 2026, 5)
    row(58, "Core costs", S["coreCosts"], "=SUM({c}48:{c}52)*({c}28+$B$6*{k}/4)", base_inp=True); row(59, "Legacy and other costs", "=B32", "=$B$32-$B$5*($B$32-{c}32)")
    row(60, "Credit costs", S["provision"], "={c}46*({c}27+$B$7+$B$75)+{c}33", base_inp=True); row(61, "Reconciling items, held at the 2026 level", "=B62-(B54-B58-B59-B60)", "=$B$61", '0.00_);(0.00)')
    row(62, "Pre-tax income", B["preTax2026"], "={c}54-{c}58-{c}59-{c}60+{c}61", base_inp=True); row(63, "Net income to common", None, "={c}62*(1-$B$73)-{c}34-$B$74", bold=True)
    row(64, "Tangible common equity, year end", B["book"], "={p}64+{c}63*(1-{c}29)", base_inp=True); row(65, "Shares, year end (billions)", B["shares"], "={p}65-({c}63*{c}29-{c}31*{p}65)/({c}30*{p}64/{p}65)", '0.000', base_inp=True)
    row(66, "Earnings per share", None, "={c}63/AVERAGE({p}65,{c}65)", USD); row(67, "ROTCE", None, "={c}63/AVERAGE({p}64,{c}64)", PCT, bold=True)
    s.section(69, "Valuation inputs", "L")
    for r, l, v, f in [(70, "Share price, October 27, 2026", B["price"], USD), (71, "Tangible book value per share, end of 2026", B["bookShare"], USD), (72, "Cost of equity before the extra return", "=5%+1.1*4.25%-0.5%", P), (73, "Tax rate", B["tax"], "0%"), (74, "Preferred dividends", B["preferred"], "0.00"), (75, "Card reserve build", B["cardReserve"], P), (76, "Long-run cost of equity", "=5%+1.124*4.25%-0.5%", P), (77, "Long-run growth", B["growth"], P), (78, "Years from the price date to the end of 2026", "=65/365", "0.000")]: s.line(r, l, v, f, True)
    s.line(79, "Cost of equity", "=B72+B9", P)
    s.section(81, "Ten years of residual income", "L"); years(82, 2027, 10)
    for r, l in [(83, "ROTCE"), (84, "Growth in tangible equity"), (85, "Opening tangible equity"), (86, "Residual income"), (87, "Present value")]: s.put(f"A{r}", l)
    for t in range(1, 11):
        c, p = chr(65 + t), chr(64 + t)
        s.put(f"{c}83", f"={chr(66 + t)}67" if t < 5 else f"=$E$83+($B$10-$E$83)*{t - 4}/6", PCT); s.put(f"{c}84", f"={chr(66 + t)}64/{c}64-1" if t < 5 else f"=$E$84+($B$77-$E$84)*{t - 4}/6", PCT)
        s.put(f"{c}85", "=B64" if t == 1 else f"={p}85*(1+{p}84)", '#,##0.0'); s.put(f"{c}86", f"=({c}83-$B$79)*{c}85", '0.0_);(0.0)'); s.put(f"{c}87", f"={c}86/(1+$B$79)^{t}", '0.0_);(0.0)')
    s.section(89, "Value", "L")
    s.line(90, "Tangible equity, end of 2026", "=B64", '#,##0.0'); s.line(91, "Present value of ten years", "=SUM(B87:K87)", '#,##0.0'); s.line(92, "Present value after 2036", "=(B10-B76)*K85*(1+K84)/(B76-B77)/(1+B79)^10", '#,##0.0')
    s.line(93, "Value per share today", "=SUM(B90:B92)/(1+B79)^B78/(B64/B71)", USD, bold=True); s.line(94, "Value compared with price", "=B93/B70-1", PCT)
    s.ws.freeze_panes = "B4"
    return wb, "citigroup-forecast-model.xlsx"


def node(expr):
    js = f"const M=require('{ROOT}/models.js');console.log(JSON.stringify({expr}))"
    return json.loads(subprocess.check_output(["node", "-e", js]))


def main():
    out = ROOT
    with tempfile.TemporaryDirectory() as tmp:
        for build in (merger, pioneer_nav, banks, nv5, citi):
            wb, name = build()
            for ws in wb:
                ws.freeze_panes = "B4"; ws.page_setup.orientation = "landscape"; ws.page_setup.fitToHeight = 0; ws.sheet_properties.pageSetUpPr.fitToPage = True
                for row in ws.iter_rows(min_row=3, min_col=2, max_col=8):
                    for c in row:
                        if c.column > 2 and isinstance(c.value, str) and not c.value.startswith("="): c.alignment = Alignment(horizontal="left")
            wb.save(f"{tmp}/{name}")
            # LibreOffice recalculates and stores values, so previews and Protected View show numbers.
            subprocess.run(["soffice", "--headless", "--convert-to", "xlsx", "--outdir", str(out), f"{tmp}/{name}"], check=True, capture_output=True)

    book = {k: load_workbook(out / f, data_only=True) for k, f in {
        "m": "exxonmobil-pioneer-merger-model.xlsx", "p": "pioneer-nav-model.xlsx", "b": "bank-residual-income-model.xlsx", "n": "nv5-merger-lbo-model.xlsx", "c": "citigroup-forecast-model.xlsx"}.items()}
    J = node("""(()=>{const x=M.XOM_PXD,r=M.merger(x),p=M.nav(M.PXD_NAV),g=M.nv5Merger(M.NV5,M.NV5_DEAL),l=M.nv5LBO(M.NV5,M.NV5_LBO),c=M.citiForecast(M.CITI_FC);
      return {m:[r.pfEPS,r.accretion,r.breakevenSynergies,r.newShares,M.merger({...x,premium:.35,synergies:4000}).accretion],
      p:[p.pvPDP,p.pvNew,-p.pvGNA,p.ev,p.perShare,p.rows[4].rate,p.rows[39].fcf,p.rows[0].ebitdax],
      b:[...Object.values(M.BANKS),{...M.BANKS.C,...M.CITI_VIEW}].map(k=>M.residualIncome(k,M.RI_BASE).value),
      n:[g.newDebt,g.accretion,g.ownership,g.leverage,g.roic[4],l.sponsor,l.rows[3].debt,l.moic,l.irr,M.nv5MaxPrice(M.NV5,M.NV5_LBO,.2),M.nv5MaxPrice(M.NV5,M.NV5_LBO,.25)],
      c:[...c.years.map(y=>y.rotce),...c.years.map(y=>y.eps),c.years[3].revenue,c.years[3].costs,c.pv,c.terminal,c.value]}})()""")
    at = lambda k, sheet, cells: [book[k][sheet][c].value for c in cells.split()]
    X = {"m": at("m", "Merger model", "B43 B44 B45 B27 F57"), "p": at("p", "NAV", "B5 B6 B7 B8 B11 H24 M59 O20"), "b": at("b", "Residual income", "B56 C56 D56 E56 F56 G56 H56"),
         "n": at("n", "Merger", "B11 B23 B24 B25 F30") + at("n", "LBO", "B11 E23 B30 B31 B32 B33"),
         "c": at("c", "Citigroup", "C67 D67 E67 F67 C66 D66 E66 F66 F54") + [sum(at("c", "Citigroup", "F58 F59"))] + at("c", "Citigroup", "B91 B92 B93")}
    errors = [f"{ws.title}!{c.coordinate}" for wb in book.values() for ws in wb for row in ws.iter_rows() for c in row if isinstance(c.value, str) and c.value.startswith("#")]
    assert not errors, errors
    n = 0
    for k in J:
        for js, xl in zip(J[k], X[k], strict=True):
            assert abs(js - xl) <= 1e-6 * max(1, abs(js)), (k, js, xl); n += 1
    print(f"Workbooks built. {n} figures agree between Excel and models.js; no formula errors.")


if __name__ == "__main__":
    main()
