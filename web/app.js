/* Renders the inlined STATE_SUMMARY into readable charts. No dependencies. */
(function () {
  const data = window.STATE_SUMMARY;
  const app = document.getElementById("app");
  if (!data) return;

  const agg = data.aggregates;
  const find = (pred) => agg.filter(pred);
  const fmt = (n) => n.toLocaleString();
  const pct = (x) => (x * 100).toFixed(1) + "%";

  const DISABILITY_NAMES = {
    autism: "Autism",
    deaf_blindness: "Deaf-blindness",
    developmental_delay: "Developmental delay",
    emotional_disturbance: "Emotional disturbance",
    hearing_impairment: "Hearing impairment",
    intellectual_disability: "Intellectual disability",
    multiple_disabilities: "Multiple disabilities",
    orthopedic_impairment: "Orthopedic impairment",
    other_health_impairment: "Other health impairment",
    specific_learning_disability: "Specific learning disability",
    speech_language_impairment: "Speech or language impairment",
    traumatic_brain_injury: "Traumatic brain injury",
    visual_impairment: "Visual impairment",
  };

  document.getElementById("subtitle").textContent =
    `${data.stateName} · special education · counts published for school years shown on each chart`;

  // ---- Horizontal bar chart helper ----
  function barChart(rows, { alt = false } = {}) {
    const max = Math.max(...rows.map((r) => r.value), 1);
    const wrap = document.createElement("div");
    wrap.className = "bars";
    for (const r of rows) {
      const row = document.createElement("div");
      row.className = "bar-row";
      const w = ((r.value / max) * 100).toFixed(1);
      row.innerHTML =
        `<div class="bar-label">${r.label}</div>` +
        `<div class="bar-track"><div class="bar-fill${alt ? " alt" : ""}" style="width:${w}%"></div></div>` +
        `<div class="bar-value">${r.display ?? fmt(r.value)}</div>`;
      wrap.appendChild(row);
    }
    return wrap;
  }

  function card(title, caption) {
    const c = document.createElement("div");
    c.className = "card";
    c.innerHTML = `<h2>${title}</h2>` + (caption ? `<p class="caption">${caption}</p>` : "");
    return c;
  }

  app.innerHTML = "";

  // ---- 1. Headline: identification rate ----
  const rate = data.rates.find((r) => r.metric === "special_ed_identification_rate");
  if (rate) {
    const c = card("How many students receive special education?");
    const h = document.createElement("div");
    h.className = "headline";
    h.innerHTML =
      `<span class="big">${pct(rate.rate)}</span>` +
      `<span class="big-label">of public-school students in ${data.stateName} are served under IDEA` +
      ` — ${fmt(rate.numerator)} students.</span>`;
    c.appendChild(h);
    c.insertAdjacentHTML("beforeend", `<p class="note">${rate.note}</p>`);
    app.appendChild(c);
  }

  // ---- 2. Disability category breakdown ----
  const ideaYear = (data.sources.find((s) => s.id === "idea-618") || {}).year;
  const byCat = find(
    (a) =>
      a.source === "idea-618" &&
      a.environment === "Total, School Age" &&
      a.sex === "total" &&
      a.disability !== "all_students" &&
      a.value > 0,
  )
    .map((a) => ({ label: DISABILITY_NAMES[a.disability] || a.disability, value: a.value }))
    .sort((x, y) => y.value - x.value);
  if (byCat.length) {
    const c = card(
      "Which disability categories?",
      `IDEA Part B child count, ages 6-21, ${ideaYear}. Each student is counted in one primary category.`,
    );
    c.appendChild(barChart(byCat));
    app.appendChild(c);
  }

  // ---- 3. Educational environment (inclusion / LRE) ----
  const total = find(
    (a) => a.source === "idea-618" && a.disability === "all_students" && a.environment === "Total, School Age" && a.sex === "total",
  )[0];
  if (total) {
    const envs = find(
      (a) =>
        a.source === "idea-618" &&
        a.disability === "all_students" &&
        a.sex === "total" &&
        a.environment &&
        a.environment !== "Total, School Age" &&
        !a.environment.includes("Early Childhood") &&
        a.value > 0,
    )
      .map((a) => ({ label: a.environment, value: a.value, display: pct(a.value / total.value) }))
      .sort((x, y) => y.value - x.value);
    if (envs.length) {
      const c = card(
        "Where are students taught? (Least Restrictive Environment)",
        `Share of special-education students ages 6-21 by educational setting, ${ideaYear}. ` +
          `Higher time in a regular class means more inclusion.`,
      );
      c.appendChild(barChart(envs));
      app.appendChild(c);
    }
  }

  // ---- 4. Equity gap: chronic absenteeism ----
  const crdcYear = (data.sources.find((s) => s.id === "urban-crdc") || {}).year;
  const rateFor = (disability) => {
    const abs = find((a) => a.dataset === "crdc-chronic-absenteeism" && a.disability === disability && a.sex === "total")[0];
    const enr = find((a) => a.dataset === "crdc-enrollment" && a.disability === disability && a.sex === "total")[0];
    return abs && enr && enr.value > 0 ? abs.value / enr.value : null;
  };
  const idea = rateFor("idea_any");
  const all = rateFor("all_students");
  if (idea != null && all != null) {
    const c = card(
      "Equity gap: chronic absenteeism",
      `Civil Rights Data Collection, ${crdcYear}. Chronically absent = missed 15+ school days.`,
    );
    const cmp = document.createElement("div");
    cmp.className = "compare";
    cmp.innerHTML =
      `<div class="stat"><div class="num">${pct(all)}</div><div class="lbl">All students</div></div>` +
      `<div class="stat"><div class="num">${pct(idea)}</div><div class="lbl">Students served under IDEA</div></div>` +
      `<div class="stat"><div class="num gap">+${pct(idea - all)}</div><div class="lbl">Gap</div></div>`;
    c.appendChild(cmp);
    app.appendChild(c);
  }
})();
