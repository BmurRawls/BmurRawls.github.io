/* Shared page helpers: number formats, input panels, tables and small SVG charts. */
window.UI = (() => {
  const $ = id => document.getElementById(id);
  const paren = (v, s) => (v < 0 && /[1-9]/.test(s) ? `(${s})` : s); // negatives in parentheses
  const num = (v, d = 0) => !isFinite(v) ? "n/a" : paren(v, Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (v, d = 1) => !isFinite(v) ? "n/a" : paren(v, (Math.abs(v) * 100).toFixed(d) + "%");
  const usd = (v, d = 2) => !isFinite(v) ? "n/a" : paren(v, "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const bn = (v, d = 1) => !isFinite(v) ? "n/a" : paren(v, "$" + (Math.abs(v) / 1000).toFixed(d) + "bn");
  const x = (v, d = 1) => !isFinite(v) ? "n/a" : v.toFixed(d) + "x";

  /** Build an input panel. Each field: {key, label, min, max, step, scale, pre, post, options, check}.
      scale turns a stored value into the displayed one (100 for percentages). */
  function inputs(host, fields, defaults, onChange) {
    const state = { ...defaults };
    const show = f => +(state[f.key] * (f.scale || 1)).toFixed(2);
    host.innerHTML = `<div class="hd"><h3>Change the inputs</h3><button type="button" id="reset">Reset</button></div>` + fields.map(f => {
      if (f.check) return `<label class="field" for="i-${f.key}">${f.label}<input type="checkbox" id="i-${f.key}"></label>`;
      if (f.options) return `<label class="field" for="i-${f.key}">${f.label}<select id="i-${f.key}">${f.options.map(o => `<option value="${o[0]}">${o[1]}</option>`).join("")}</select></label>`;
      const a = `min="${f.min}" max="${f.max}" step="${f.step}"`;
      return `<div class="field"><label for="i-${f.key}">${f.label}</label><span class="box">${f.pre || ""}<input type="number" inputmode="decimal" id="i-${f.key}" ${a}>${f.post || ""}</span><input type="range" id="r-${f.key}" aria-label="${f.label}, slider" ${a}></div>`;
    }).join("");
    const paint = () => fields.forEach(f => {
      const e = $("i-" + f.key);
      if (f.check) e.checked = !!state[f.key];
      else if (f.options) e.value = state[f.key];
      else e.value = $("r-" + f.key).value = show(f);
    });
    fields.forEach(f => {
      const e = $("i-" + f.key), r = $("r-" + f.key);
      if (f.check) return e.addEventListener("change", () => { state[f.key] = e.checked; onChange(state); });
      if (f.options) return e.addEventListener("change", () => { state[f.key] = e.value; onChange(state); });
      const set = v => { state[f.key] = Math.min(f.max, Math.max(f.min, v)) / (f.scale || 1); onChange(state); };
      e.addEventListener("input", () => { if (e.value !== "" && isFinite(+e.value)) { r.value = e.value; set(+e.value); } });
      e.addEventListener("change", paint);
      r.addEventListener("input", () => { e.value = r.value; set(+r.value); });
    });
    $("reset").addEventListener("click", () => { Object.assign(state, defaults); paint(); onChange(state); });
    paint();
    onChange(state);
  }

  const results = (host, rows) => { host.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(""); };

  /** Statement table. rows: [label, [cells], isTotal] */
  const table = (host, head, rows) => {
    host.innerHTML = `<table><thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(([l, c, sum]) =>
      `<tr${sum ? ' class="sum"' : ""}><th scope="row">${l}</th>${c.map(v => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  };

  /** Two-way sensitivity table. hit(value) shades a cell; now(col,row) outlines the live case. */
  const sens = (host, { corner, cols, rows, colFmt, rowFmt, f, fmt, hit, now }) => {
    host.innerHTML = `<table class="sens"><thead><tr><th scope="col">${corner}</th>${cols.map(c => `<th scope="col">${colFmt(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r =>
      `<tr><th scope="row">${rowFmt(r)}</th>${cols.map(c => { const v = f(c, r); return `<td class="${hit(v) ? "hit" : ""}${now && now(c, r) ? " now" : ""}">${fmt(v)}</td>`; }).join("")}</tr>`).join("")}</tbody></table>`;
  };

  /** Horizontal bars. rows: [label, value, text, highlighted] */
  const bars = (host, rows) => {
    const top = Math.max(...rows.map(r => r[1]));
    host.className = "bars";
    host.innerHTML = rows.map(([l, v, t, on]) => `<div class="bar${on ? " on" : ""}"><span>${l}</span><i style="width:${Math.max(0, v / top * 100)}%"></i><b>${t}</b></div>`).join("");
  };

  /** Redraw an SVG whenever its width changes. Returns a function that redraws now. */
  function svg(host, height, draw) {
    host.classList.add("plot");
    host.innerHTML = `<svg role="img" aria-label="${host.dataset.label || ""}"></svg><div class="tip"></div>`;
    const el = host.firstChild, tip = host.lastChild;
    const go = () => { const w = el.clientWidth; if (!w) return; el.setAttribute("viewBox", `0 0 ${w} ${height}`); el.setAttribute("height", height); el.innerHTML = draw(w, height); };
    new ResizeObserver(go).observe(host);
    el.addEventListener("pointermove", e => {
      const m = e.target.closest("[data-tip]");
      if (!m) { tip.style.display = "none"; return; }
      const b = host.getBoundingClientRect();
      tip.textContent = m.dataset.tip; tip.style.display = "block";
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.min(b.width - half, Math.max(half, e.clientX - b.left)) + "px"; tip.style.top = e.clientY - b.top + "px";
    });
    el.addEventListener("pointerleave", () => { tip.style.display = "none"; });
    return go;
  }

  /** Range chart ("football field"). rows: [label, low, high, note]; line marks a reference value. */
  const field = (host, get, height) => svg(host, height, (w, h) => {
    const { rows, line, lineText, min, max } = get();
    const narrow = w < 560, left = narrow ? 0 : 190, px = v => left + 34 + (v - min) / (max - min) * (w - left - 74);
    const top = 34, step = (h - top) / rows.length;
    const lx = px(line);
    return `<line x1="${lx}" x2="${lx}" y1="24" y2="${h}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 4"/><text class="b" x="${lx}" y="14" text-anchor="${lx < 90 ? "start" : "middle"}">${lineText}</text>` +
      rows.map(([l, a, b, note], i) => {
        const y = top + step * i + (narrow ? 26 : (step - 22) / 2), A = px(a), B = px(b);
        return `<g data-tip="${note}"><rect x="0" y="${top + step * i}" width="${w}" height="${step}" fill="transparent"/>` +
          `<text class="b" x="0" y="${narrow ? y - 8 : y + 16}">${l}</text><rect x="${A}" y="${y}" width="${Math.max(4, B - A)}" height="22" rx="4" fill="var(--mark)"/>` +
          `<text x="${A - 6}" y="${y + 16}" text-anchor="end" stroke="var(--bg)" stroke-width="4" paint-order="stroke">$${Math.round(a)}</text><text x="${B + 6}" y="${y + 16}" stroke="var(--bg)" stroke-width="4" paint-order="stroke">$${Math.round(b)}</text></g>`;
      }).join("");
  });

  /** Waterfall. steps: [label, value, isTotal]; fmt formats the labels. */
  const waterfall = (host, get, height, fmt) => svg(host, height, (w, h) => {
    const steps = get(); let run = 0; const s = steps.map(([l, v, t]) => { const a = t ? 0 : run; run = t ? v : run + v; return { l, v, t, a, b: run }; });
    const hi = Math.max(...s.flatMap(d => [d.a, d.b])), lo = Math.min(0, ...s.flatMap(d => [d.a, d.b])), y = v => 24 + (hi - v) / (hi - lo) * (h - 72), bw = w / s.length;
    return `<line x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mute)"/>` + s.map((d, i) => {
      const X = i * bw + bw * .16, W = bw * .68, T = y(Math.max(d.a, d.b)), H = Math.max(2, Math.abs(y(d.a) - y(d.b)));
      const words = d.l.split("|");
      return `<g data-tip="${words.join(" ")}: ${fmt(d.v)}"><rect x="${i * bw}" y="0" width="${bw}" height="${h}" fill="transparent"/><rect x="${X}" y="${T}" width="${W}" height="${H}" rx="3" fill="var(${d.t ? "--mark" : "--mute"})"/>` +
        (i < s.length - 1 ? `<line x1="${X + W}" x2="${X + bw}" y1="${y(d.b)}" y2="${y(d.b)}" stroke="var(--mute)"/>` : "") +
        `<text class="b" x="${X + W / 2}" y="${T - 7}" text-anchor="middle">${fmt(d.v)}</text>` + words.map((t, k) => `<text class="s" x="${X + W / 2}" y="${h - 24 + k * 17}" text-anchor="middle" ${w < 480 ? 'font-size="12"' : ""}>${t}</text>`).join("") + "</g>";
    }).join("");
  });

  /** Machined gauge: brushed dial, applied markers and a hand that turns to the live value.
      o: {min, max, step, fmt, face, light, title, unit, mark, markText}. Returns set(value, text). */
  function dial(host, o) {
    const A = v => -132 + 264 * (Math.min(o.max, Math.max(o.min, v)) - o.min) / (o.max - o.min);
    const id = host.id, n = Math.round((o.max - o.min) / o.step), turn = (v, body) => `<g transform="rotate(${A(v)})">${body}</g>`;
    let ring = "";
    for (let i = 0; i <= n * 5; i++) {
      const v = o.min + i * o.step / 5, major = i % 5 === 0, a = A(v) * Math.PI / 180;
      ring += turn(v, `<path d="M0-158V-${major ? 150 : 153}" stroke="var(--dt)" stroke-width="${major ? 1.4 : .7}" opacity="${major ? 1 : .7}"/>`);
      if (!major) continue;
      ring += turn(v, `<path d="M1.5-143h4.5v28h-4.5z" fill="#000" opacity=".28"/><path d="M-4-145h4v29h-4z" fill="url(#${id}h)"/><path d="M0-145h4v29h-4z" fill="url(#${id}l)"/>`);
      ring += `<text class="n" x="${174 * Math.sin(a)}" y="${-174 * Math.cos(a) + 4}" text-anchor="middle">${o.fmt(v)}</text>`;
    }
    const mark = o.mark === undefined ? "" : turn(o.mark, '<path d="M-7.5-161h15L0-146z" fill="var(--signal)"/>');
    host.className = "dial" + (o.light ? " light" : "");
    host.style.setProperty("--face", o.face);
    host.innerHTML = `<i class="bezel"></i><i class="ring"></i><i class="face"></i><svg viewBox="-200 -200 400 400" role="img" aria-label="${o.title}"><defs>
      <linearGradient id="${id}h" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#b9bec6"/></linearGradient>
      <linearGradient id="${id}l" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#8b9099"/><stop offset="1" stop-color="#5d626b"/></linearGradient>
      <radialGradient id="${id}c" cx=".38" cy=".32" r=".8"><stop stop-color="#fff"/><stop offset=".5" stop-color="#b4b9c1"/><stop offset="1" stop-color="#555a63"/></radialGradient></defs>
      ${ring}${mark}<text class="t" y="54" text-anchor="middle">${o.title}</text><text class="v" y="99" text-anchor="middle"></text><text class="u" y="117" text-anchor="middle">${o.unit || ""}</text>
      ${o.markText ? `<text class="m" y="138" text-anchor="middle">${o.markText}</text>` : ""}
      <g class="hand sh"><path d="M-7 0L-2-136h4L7 0L4 36h-8z" fill="#000" opacity=".3"/></g>
      <g class="hand"><path d="M-7 0L-1.6-136H0V36h-4z" fill="url(#${id}h)"/><path d="M7 0L1.6-136H0V36h4z" fill="url(#${id}l)"/><path d="M-1.6-112L0-128L1.6-112L2.6-46h-5.2z" fill="var(--signal)"/></g>
      <circle cx="1.5" cy="2.5" r="13" opacity=".35"/><circle r="12" fill="url(#${id}c)"/><circle r="4" fill="#3b3f46"/></svg><i class="glass"></i>`;
    const hands = host.querySelectorAll(".hand"), text = host.querySelector(".v");
    return (v, t) => { hands.forEach(h => { h.style.transform = `${h.classList.contains("sh") ? "translate(3px, 5px) " : ""}rotate(${A(v)}deg)`; }); text.textContent = t || o.fmt(v); };
  }

  return { $, num, pct, usd, bn, x, inputs, results, table, sens, bars, svg, field, waterfall, dial };
})();
