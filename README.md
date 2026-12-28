# Brandon Murillo: valuation and merger models

Finance student at the Rawls College of Business, Texas Tech University.
Live site: [bmurrawls.github.io](https://bmurrawls.github.io)

| Project | Question | Result | Excel |
|---|---|---|---|
| [Pioneer NAV](https://bmurrawls.github.io/pioneer-nav.html) | What was Pioneer worth when ExxonMobil bought it? | $247 a share, against $253 paid | [Model](pioneer-nav-model.xlsx) |
| [ExxonMobil / Pioneer](https://bmurrawls.github.io/exxon-pioneer-merger.html) | Did the deal add to earnings per share? | Yes, once synergies pass about $400 million | [Model](exxonmobil-pioneer-merger-model.xlsx) |
| [Citigroup and five XLF banks](https://bmurrawls.github.io/bank-residual-income.html) | What return does the share price already assume? | 11.0% for Citigroup, against my forecast of 15% by 2030 | [Model](bank-residual-income-model.xlsx) |
| [Acuren / NV5](https://bmurrawls.github.io/nv5-merger-lbo.html) | Could a sponsor have matched a strategic buyer for an engineering firm? | Only if management's full plan came true | [Model](nv5-merger-lbo-model.xlsx) |
| [Options lab](https://bmurrawls.github.io/options-lab.html) | What is early exercise worth? | $1.08 on a one-year put, stock $100, strike $110 | |

## Undergraduate projects

From the Student Managed Investment Fund course (FIN 4326), fall 2026. [All of them](https://bmurrawls.github.io/undergraduate.html).

- [Citigroup forecast to 2030](https://bmurrawls.github.io/smif-citigroup-forecast.html), by business line ([Excel model](citigroup-forecast-model.xlsx))
- [Volatility targeting in financials](https://bmurrawls.github.io/smif-volatility-targeting.html), a test of a 2026 research paper
- [Frost Bank vs. Texas Capital](https://bmurrawls.github.io/smif-frost-texas-capital.html), with a live reverse residual income model
- [Three financials stock ideas](https://bmurrawls.github.io/smif-three-financials.html): State Street, Citigroup, First Citizens
- [Gator Capital manager review](https://bmurrawls.github.io/smif-gator-capital.html)

## How it is built

Plain HTML, CSS and JavaScript with no build step. Open `index.html` to run it.

- `models.js` holds every model as a plain function, with inputs and sources in comments.
- `ui.js` draws the gauges, inputs, tables and charts.
- The `*-model.xlsx` files are the Excel versions. Blue cells are inputs, black cells are formulas.
- `build_workbooks.py` builds the Excel files and checks them against `models.js`.

## Checks

```
node --test                        # deal terms, debt schedules, option benchmarks
python3 build_workbooks.py   # needs openpyxl and LibreOffice
```

Student work for education. Not investment advice.
