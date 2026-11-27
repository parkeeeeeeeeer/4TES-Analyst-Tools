/* ============================================================================
    MATHEMATICAL & STATISTICAL ENGINE (PURE JS — ZERO EXTERNAL DEPENDENCIES)
    ============================================================================ */

  // Seeded PRNG (Mulberry32) for deterministic, reproducible Monte Carlo trials
  function createPRNG(seed) {
    let a = seed >>> 0;
    return function() {
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Log Gamma function (Lanczos approximation)
  function lnGamma(z) {
    const c = [
      76.18009172947146, -86.50532032941677, 24.01409824083091,
      -1.231739572450155, 0.001208650973866179, -0.000005395239384953
    ];
    let x = z, y = z;
    let tmp = x + 5.5;
    tmp -= (x + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015;
    for (let j = 0; j < 6; j++) ser += c[j] / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }

  // Regularized Lower Incomplete Gamma P(a, x)
  function lowerIncompleteGamma(a, x) {
    if (x <= 0) return 0;
    if (x < a + 1) {
      let ap = a, del = 1 / a, sum = del;
      for (let n = 1; n <= 200; n++) {
        ap += 1;
        del *= x / ap;
        sum += del;
        if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
      }
      return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
    } else {
      let b = x + 1 - a, c = 1 / 1e-30, d = 1 / b, h = d;
      for (let i = 1; i <= 200; i++) {
        let an = -i * (i - a);
        b += 2;
        d = an * d + b;
        if (Math.abs(d) < 1e-30) d = 1e-30;
        c = b + an / c;
        if (Math.abs(c) < 1e-30) c = 1e-30;
        d = 1 / d;
        let del = d * c;
        h *= del;
        if (Math.abs(del - 1.0) < 1e-12) break;
      }
      return 1.0 - (Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h);
    }
  }

  // Chi-Square CDF & Quantile (PPF via Newton-Raphson + Bisection safeguard)
  function chi2CDF(x, df) {
    if (x <= 0) return 0;
    return lowerIncompleteGamma(df / 2.0, x / 2.0);
  }

  function chi2PPF(p, df) {
    if (p <= 0) return 0;
    if (p >= 1) return Infinity;
    if (df === 2) return -2.0 * Math.log(1.0 - p); // Exact closed-form for df=2

    // Wilson-Hilferty initial guess
    const z = normPPF(p);
    const h = 2.0 / (9.0 * df);
    let x = df * Math.pow(Math.max(0.01, 1.0 - h + z * Math.sqrt(h)), 3);

    let low = 0, high = Math.max(df * 20, 500);
    for (let i = 0; i < 60; i++) {
      const cdf = chi2CDF(x, df);
      const err = cdf - p;
      if (Math.abs(err) < 1e-10) break;
      if (err < 0) low = x; else high = x;

      // PDF of Chi2(df)
      const pdf = Math.exp(((df / 2.0) - 1.0) * Math.log(x / 2.0) - (x / 2.0) - lnGamma(df / 2.0)) * 0.5;
      let nextX = x - err / (pdf || 1e-15);
      if (nextX <= low || nextX >= high) nextX = 0.5 * (low + high);
      x = nextX;
    }
    return x;
  }

  // Standard Normal Inverse CDF (Acklam's algorithm)
  function normPPF(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pLow = 0.02425, pHigh = 1.0 - pLow;
    let q, r;
    if (p < pLow) {
      q = Math.sqrt(-2.0 * Math.log(p));
      return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1.0);
    } else if (p <= pHigh) {
      q = p - 0.5;
      r = q * q;
      return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1.0);
    } else {
      q = Math.sqrt(-2.0 * Math.log(1.0 - p));
      return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1.0);
    }
  }

  // Poisson PMF, CDF, and Survival Function (SF)
  function poissonPMF(k, lambda) {
    if (lambda <= 0) return k === 0 ? 1 : 0;
    return Math.exp(k * Math.log(lambda) - lambda - lnGamma(k + 1));
  }

  function poissonCDF(k, lambda) {
    if (k < 0) return 0;
    let sum = 0;
    for (let i = 0; i <= Math.floor(k); i++) sum += poissonPMF(i, lambda);
    return Math.min(1.0, sum);
  }

  function poissonSF(k, lambda) {
    if (k < 0) return 1.0;
    return Math.max(0.0, 1.0 - poissonCDF(k, lambda));
  }

  // Random Poisson generator (Knuth / Inverse Transform)
  function samplePoisson(lambda, rng) {
    if (lambda < 30) {
      const L = Math.exp(-lambda);
      let k = 0, p = 1.0;
      do {
        k++;
        p *= rng();
      } while (p > L);
      return k - 1;
    } else {
      // Normal approximation for large lambda
      const u1 = Math.max(1e-12, rng()), u2 = rng();
      const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
      return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
    }
  }

  // Box-Muller Standard Normal sample
  function sampleNormal(rng) {
    const u1 = Math.max(1e-12, rng()), u2 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  /* ============================================================================
    CORE R.A.M. APPLICATION STATE & CALCULATORS
    ============================================================================ */
  let globalPlans = { plan1: null, plan2: null, plan3: null, theta1: 72, theta0: 144, thetabad: 36 };

  function switchTab(tabId, btn) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    btn.classList.add('active');
  }

  function resetDefaults() {
    document.getElementById('inp_mtbcf').value = "72.0";
    document.getElementById('inp_budget').value = "120.0";
    document.getElementById('inp_d').value = "2.0";
    document.getElementById('inp_alpha').value = "0.20";
    document.getElementById('inp_beta').value = "0.20";
    document.getElementById('inp_mttrf').value = "2.0";
    document.getElementById('inp_dm').value = "1.50";
    document.getElementById('inp_sigma').value = "0.60";
    document.getElementById('inp_mintasks').value = "7";
    document.getElementById('inp_mldt').value = "4.0";
    document.getElementById('inp_trials').value = "10000";
    document.getElementById('inp_seed').value = "42";
    recalcAll(true);
  }

  function buildOutcomeTableHTML(target, hours, conf, maxC) {
    let html = `<thead><tr>
      <th>Observed Failures (r)</th>
      <th>Lower MTBCF Bound (h)</th>
      <th>Upper MTBCF Bound (h)</th>
      <th style="text-align:center;">Pass Requirement (r ≤ ${maxC})</th>
      <th>P(Exact Count)</th>
      <th>P(≥ This Count)</th>
    </tr></thead><tbody>`;

    const expected = hours / target;
    for (let r = 0; r <= maxC + 2; r++) {
      const lower = (2.0 * hours) / chi2PPF(conf, 2 * (r + 1));
      const upper = r === 0 ? Infinity : (2.0 * hours) / chi2PPF(1.0 - conf, 2 * r);
      const pass = r <= maxC;
      const pExact = poissonPMF(r, expected) * 100.0;
      const pGe = poissonSF(r - 1, expected) * 100.0;

      html += `<tr class="${pass ? 'pass-row' : 'fail-row'}">
        <td><strong>${r}</strong></td>
        <td>${lower.toFixed(1)}</td>
        <td>${!isFinite(upper) ? 'Infinity' : upper.toFixed(1)}</td>
        <td style="text-align:center;"><span class="badge ${pass ? 'badge-green' : 'badge-red'}">${pass ? 'YES' : 'NO'}</span></td>
        <td>${pExact.toFixed(1)}%</td>
        <td>${pGe.toFixed(1)}%</td>
      </tr>`;
    }
    html += `</tbody>`;
    return html;
  }

  function recalcAll(forceSim = false) {
    const theta1 = Math.max(1, parseFloat(document.getElementById('inp_mtbcf').value) || 72.0);
    const availHours = Math.max(1, parseFloat(document.getElementById('inp_budget').value) || 120.0);
    const d = Math.max(1.05, parseFloat(document.getElementById('inp_d').value) || 2.0);
    const alpha = Math.min(0.49, Math.max(0.01, parseFloat(document.getElementById('inp_alpha').value) || 0.20));
    const beta = Math.min(0.49, Math.max(0.01, parseFloat(document.getElementById('inp_beta').value) || 0.20));
    const conf = 1.0 - alpha;

    const theta0 = theta1 * d;
    const thetabad = theta1 / d;

    document.getElementById('lbl_theta0').textContent = `${theta0.toFixed(1)}h`;
    document.getElementById('lbl_thetabad').textContent = `${thetabad.toFixed(1)}h`;

    // --- APPROACH 1: FIXED-RESOURCE DEMONSTRATION ---
    let plan1 = null;
    for (let c = 0; c < 30; c++) {
      const df = 2 * (c + 1);
      const reqTime = (theta1 / 2.0) * chi2PPF(conf, df);
      if (reqTime <= availHours) {
        plan1 = {
          failures: c,
          time: availHours,
          reqMinTime: reqTime,
          probPassThreshold: poissonCDF(c, availHours / theta1),
          probPassObjective: poissonCDF(c, availHours / theta0),
          powerVsDegraded: 1.0 - poissonCDF(c, availHours / thetabad)
        };
      } else {
        break;
      }
    }

    const minC0Hours = (theta1 / 2.0) * chi2PPF(conf, 2);
    if (plan1) {
      document.getElementById('app1_status').textContent = `Best Fit (${availHours.toFixed(0)}h)`;
      document.getElementById('app1_status').className = 'badge badge-amber';
      document.getElementById('app1_time').textContent = `${availHours.toFixed(1)}h`;
      document.getElementById('app1_c').textContent = `${plan1.failures}`;
      document.getElementById('app1_metrics').innerHTML = `
        <li><span>Contractor Pass Prob (@ θ₀=${theta0.toFixed(0)}h):</span> <strong style="color:#34d399;">${(plan1.probPassObjective*100).toFixed(1)}%</strong></li>
        <li><span>Threshold Pass Prob (@ θ₁=${theta1.toFixed(0)}h):</span> <strong>${(plan1.probPassThreshold*100).toFixed(1)}%</strong></li>
        <li><span>Warfighter Protection (@ θ_bad=${thetabad.toFixed(0)}h):</span> <strong style="color:#60a5fa;">${(plan1.powerVsDegraded*100).toFixed(1)}% Power</strong></li>
      `;
      document.getElementById('tbl1_sub').textContent = `Test Time = ${availHours.toFixed(1)}h | Max Allowable Failures (c) = ${plan1.failures}`;
      document.getElementById('tbl_app1').innerHTML = buildOutcomeTableHTML(theta1, availHours, conf, plan1.failures);
    } else {
      document.getElementById('app1_status').textContent = 'Budget Too Low';
      document.getElementById('app1_status').className = 'badge badge-red';
      document.getElementById('app1_time').textContent = `${availHours.toFixed(1)}h`;
      document.getElementById('app1_c').textContent = 'N/A';
      document.getElementById('app1_metrics').innerHTML = `
        <li style="color:#f87171;">❌ Budget of ${availHours.toFixed(1)}h is below the absolute minimum required for c=0 (${minC0Hours.toFixed(1)}h).</li>
      `;
      document.getElementById('tbl1_sub').textContent = `Insufficient test hours for c = 0 demonstration`;
      document.getElementById('tbl_app1').innerHTML = '';
    }

    // --- APPROACH 2: CONTRACTUAL ACCEPTANCE PLAN ---
    let plan2 = null;
    for (let c = 0; c < 100; c++) {
      const df = 2 * (c + 1);
      const testTime = (theta0 / 2.0) * chi2PPF(alpha, df);
      const probAcceptBad = poissonCDF(c, testTime / theta1);
      const actualPower = 1.0 - probAcceptBad;
      if (actualPower >= (1.0 - beta)) {
        plan2 = { failures: c, time: testTime, power: actualPower };
        break;
      }
    }

    if (plan2) {
      document.getElementById('app2_time').textContent = `${plan2.time.toFixed(1)}h`;
      document.getElementById('app2_c').textContent = `${plan2.failures}`;
      document.getElementById('app2_metrics').innerHTML = `
        <li><span>Contractor Pass Prob (@ θ₀=${theta0.toFixed(0)}h):</span> <strong style="color:#34d399;">${((1-alpha)*100).toFixed(1)}%</strong></li>
        <li><span>Government Protection (@ θ₁=${theta1.toFixed(0)}h):</span> <strong style="color:#60a5fa;">Rejects ${(plan2.power*100).toFixed(1)}%</strong></li>
        <li><span>Schedule Relief Needed:</span> <strong style="color:#fbbf24;">+${Math.max(0, plan2.time - availHours).toFixed(1)}h</strong></li>
      `;
      document.getElementById('tbl2_sub').textContent = `Test Time = ${plan2.time.toFixed(1)}h | Max Allowable Failures (c) = ${plan2.failures}`;
      document.getElementById('tbl_app2').innerHTML = buildOutcomeTableHTML(theta1, plan2.time, conf, plan2.failures);
    }

    // --- APPROACH 3: OPERATIONAL SCREENING PLAN ---
    const cScreen = 0;
    const testTimeScreen = (thetabad / 2.0) * chi2PPF(1.0 - beta, 2);
    const powerScreen = 1.0 - poissonCDF(cScreen, testTimeScreen / thetabad);
    const plan3 = { failures: cScreen, time: testTimeScreen, power: powerScreen };

    document.getElementById('app3_time').textContent = `${plan3.time.toFixed(1)}h`;
    document.getElementById('app3_c').textContent = `${plan3.failures}`;
    document.getElementById('app3_metrics').innerHTML = `
      <li><span>Contractor Pass Prob (@ θ₀=${theta0.toFixed(0)}h):</span> <strong style="color:#34d399;">${(poissonCDF(0, plan3.time/theta0)*100).toFixed(1)}%</strong></li>
      <li><span>Threshold Pass Prob (@ θ₁=${theta1.toFixed(0)}h):</span> <strong>${(poissonCDF(0, plan3.time/theta1)*100).toFixed(1)}%</strong></li>
      <li><span>Warfighter Protection (@ θ_bad=${thetabad.toFixed(0)}h):</span> <strong style="color:#60a5fa;">${(plan3.power*100).toFixed(1)}% Power</strong></li>
    `;
    document.getElementById('tbl3_sub').textContent = `Test Time = ${plan3.time.toFixed(1)}h | Max Allowable Failures (c) = 0`;
    document.getElementById('tbl_app3').innerHTML = buildOutcomeTableHTML(theta1, plan3.time, conf, 0);

    // --- EXECUTIVE SUMMARY ---
    document.getElementById('exec_header_benchmarks').innerHTML = `
      Contractual Baseline (θ₁): <strong>${theta1.toFixed(1)}h</strong> &nbsp;|&nbsp;
      Design Objective (θ₀): <strong>${theta0.toFixed(1)}h (${d.toFixed(1)}x)</strong> &nbsp;|&nbsp;
      Severe Degradation Floor (θ_bad): <strong>${thetabad.toFixed(1)}h (${(1/d).toFixed(2)}x)</strong>
    `;
    document.getElementById('exec_briefing_cards').innerHTML = `
      <div class="briefing-item">
        <h5>1. Fixed-Resource Plan (${availHours.toFixed(1)}h | c = ${plan1 ? plan1.failures : 'N/A'})</h5>
        <p><strong>Context:</strong> Strictly constrained by current range schedule.</p>
        <p><strong>Impact:</strong> ${plan1 ? `Strong warfighter protection (${(plan1.powerVsDegraded*100).toFixed(1)}% catch rate at ${thetabad.toFixed(1)}h), but imposes high vendor risk (${(plan1.probPassObjective*100).toFixed(1)}% pass rate at ${theta0.toFixed(1)}h).` : `Budget insufficient; requires at least ${minC0Hours.toFixed(1)}h.`}</p>
      </div>
      <div class="briefing-item">
        <h5>2. Contractual Acceptance (${plan2 ? plan2.time.toFixed(1) : 'N/A'}h | c = ${plan2 ? plan2.failures : 'N/A'})</h5>
        <p><strong>Context:</strong> Perfectly balances Contractor Risk (α=${alpha}) and Gov Risk (β=${beta}).</p>
        <p><strong>Impact:</strong> Securing schedule relief achieves ${(plan2.power*100).toFixed(1)}% rejection power while restoring vendor pass probability to a fair ${((1-alpha)*100).toFixed(0)}%.</p>
      </div>
      <div class="briefing-item">
        <h5>3. Operational Screening (${plan3.time.toFixed(1)}h | c = 0)</h5>
        <p><strong>Context:</strong> Absolute minimum "Smoke Detector" window.</p>
        <p><strong>Impact:</strong> Bare minimum exposure to intercept a catastrophically degraded ${thetabad.toFixed(1)}h system with ${(plan3.power*100).toFixed(1)}% statistical power.</p>
      </div>
    `;

    globalPlans = { plan1, plan2, plan3, theta1, theta0, thetabad, alpha, beta, d };

    // Render Charts
    drawOCCurves();
    drawSizingCurve();

    // Update Maintainability
    recalcMaintainability(alpha, beta);

    // Run Simulations
    if (forceSim) {
      runRdtMonteCarlo();
    }
    runAvailabilitySim();
  }

  /* ============================================================================
    TAB 2: HTML5 CANVAS VISUALIZATION ENGINE (OC CURVES & SIZING CURVE)
    ============================================================================ */
  function drawOCCurves() {
    const canvas = document.getElementById('canvas_oc');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const { plan1, plan2, plan3, theta1, theta0, thetabad } = globalPlans;
    const panels = [
      { plan: plan1, title: "Approach 1: Fixed-Resource" },
      { plan: plan2, title: "Approach 2: Contractual Acceptance" },
      { plan: plan3, title: "Approach 3: Operational Screening" }
    ];

    const panelW = canvas.width / 3;
    const pad = { top: 52, right: 26, bottom: 52, left: 56 };
    const plotW = panelW - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;
    const maxTheta = theta0 * 1.5;

    panels.forEach((p, idx) => {
      const ox = idx * panelW;
      ctx.save();
      ctx.translate(ox, 0);

      // Background & Grid
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, panelW, canvas.height);

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 5; i++) {
        const y = pad.top + (plotH * i) / 5;
        ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + plotW, y); ctx.stroke();
        ctx.fillStyle = "#475569";
        ctx.font = "11px sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(((1 - i * 0.2)).toFixed(1), pad.left - 8, y + 4);
      }

      const xTicks = 5;
      for (let i = 0; i <= xTicks; i++) {
        const val = (maxTheta * i) / xTicks;
        const x = pad.left + (plotW * i) / xTicks;
        ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + plotH); ctx.stroke();
        ctx.fillStyle = "#475569";
        ctx.font = "11px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(val.toFixed(0), x, pad.top + plotH + 18);
      }

      // Axes border
      ctx.strokeStyle = "#94a3b8";
      ctx.strokeRect(pad.left, pad.top, plotW, plotH);

      // Titles & Labels
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.title, panelW / 2, 22);
      ctx.font = "12px sans-serif";
      ctx.fillStyle = "#334155";
      ctx.fillText(p.plan ? `(Exposure = ${p.plan.time.toFixed(1)}h, Max Allowed Failures = ${p.plan.failures})` : `(Budget Insufficient)`, panelW / 2, 39);

      ctx.fillText("True System MTBCF (hours)", panelW / 2, canvas.height - 12);
      ctx.save();
      ctx.translate(16, pad.top + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText("Probability of Passing Test", 0, 0);
      ctx.restore();

      if (p.plan) {
        const T = p.plan.time, c = p.plan.failures;

        // OC Curve Line
        ctx.strokeStyle = "#5B2C6F";
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        const steps = 180;
        for (let s = 1; s <= steps; s++) {
          const th = (maxTheta * s) / steps;
          const prob = poissonCDF(c, T / th);
          const px = pad.left + (th / maxTheta) * plotW;
          const py = pad.top + (1.0 - prob) * plotH;
          if (s === 1) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Callout Markers (theta_bad, theta_1, theta_0)
        const markers = [
          { val: thetabad, color: "#B03A2E", label: `θ_bad (${thetabad.toFixed(0)}h)`, dx: 26, dy: -16 },
          { val: theta1,   color: "#17202A", label: `θ₁ (${theta1.toFixed(0)}h)`,     dx: 26, dy: -14 },
          { val: theta0,   color: "#1E8449", label: `θ₀ (${theta0.toFixed(0)}h)`,     dx: -36, dy: 24 }
        ];

        markers.forEach(m => {
          const prob = poissonCDF(c, T / m.val);
          const px = pad.left + (m.val / maxTheta) * plotW;
          const py = pad.top + (1.0 - prob) * plotH;

          // Dashed vertical line
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = m.color;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(px, pad.top); ctx.lineTo(px, pad.top + plotH); ctx.stroke();
          ctx.restore();

          // Point circle
          ctx.fillStyle = m.color;
          ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5; ctx.stroke();

          // Pill badge
          const txt = `${(prob * 100).toFixed(1)}%`;
          ctx.font = "bold 11px sans-serif";
          const tw = ctx.measureText(txt).width + 12;
          const thBox = 20;
          const bx = Math.min(pad.left + plotW - tw - 2, Math.max(pad.left + 2, px + m.dx - tw / 2));
          const by = Math.min(pad.top + plotH - thBox - 2, Math.max(pad.top + 2, py + m.dy - thBox / 2));

          ctx.fillStyle = "rgba(255,255,255,0.94)";
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, thBox, 4);
          ctx.fill(); ctx.stroke();

          ctx.fillStyle = m.color;
          ctx.textAlign = "center";
          ctx.fillText(txt, bx + tw / 2, by + 14);
        });
      }
      ctx.restore();
    });
  }

  function drawSizingCurve() {
    const canvas = document.getElementById('canvas_sizing');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const { plan2, theta0, alpha } = globalPlans;
    const cVals = Array.from({ length: 11 }, (_, i) => i);
    const reqHours = cVals.map(c => (theta0 / 2.0) * chi2PPF(alpha, 2 * (c + 1)));
    const maxH = Math.max(...reqHours) * 1.15;

    const pad = { top: 58, right: 40, bottom: 54, left: 72 };
    const plotW = canvas.width - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = pad.top + (plotH * i) / 5;
      const val = maxH * (1 - i / 5);
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + plotW, y); ctx.stroke();
      ctx.fillStyle = "#475569";
      ctx.font = "11px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(val.toFixed(0) + "h", pad.left - 10, y + 4);
    }

    cVals.forEach((c, idx) => {
      const x = pad.left + (plotW * idx) / 10;
      ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + plotH); ctx.stroke();
      ctx.fillStyle = "#475569";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(c, x, pad.top + plotH + 20);
    });

    ctx.strokeStyle = "#94a3b8";
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    // Title & Axis Labels
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Approach 2: Required Test Duration vs. Allowable Failures (Designed to Pass θ₀=${theta0.toFixed(0)}h with ${((1-alpha)*100).toFixed(0)}% Confidence)`, canvas.width / 2, 28);
    ctx.font = "12px sans-serif";
    ctx.fillText("Maximum Allowable Critical Failures (c)", canvas.width / 2, canvas.height - 14);

    ctx.save();
    ctx.translate(20, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Required Operating Test Hours (T)", 0, 0);
    ctx.restore();

    // Plot line
    ctx.strokeStyle = "#D35400";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    cVals.forEach((c, idx) => {
      const px = pad.left + (plotW * idx) / 10;
      const py = pad.top + plotH - (reqHours[idx] / maxH) * plotH;
      if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Nodes & Badges
    const optC = plan2 ? plan2.failures : -1;
    cVals.forEach((c, idx) => {
      const hr = reqHours[idx];
      const px = pad.left + (plotW * idx) / 10;
      const py = pad.top + plotH - (hr / maxH) * plotH;
      const isOpt = c === optC;

      ctx.fillStyle = isOpt ? "#27AE60" : "#D35400";
      ctx.beginPath();
      ctx.arc(px, py, isOpt ? 8 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isOpt ? "#000000" : "#ffffff";
      ctx.lineWidth = isOpt ? 2 : 1.2;
      ctx.stroke();

      // Badge
      const label = `${hr.toFixed(1)}h`;
      ctx.font = isOpt ? "bold 11px sans-serif" : "10.5px sans-serif";
      const tw = ctx.measureText(label).width + 10;
      const th = 19;
      const bx = px - tw / 2;
      const by = py - 28;

      ctx.fillStyle = isOpt ? "#E8F8F5" : "rgba(255,255,255,0.92)";
      ctx.strokeStyle = isOpt ? "#27AE60" : "#D35400";
      ctx.lineWidth = isOpt ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 4);
      ctx.fill(); ctx.stroke();

      ctx.fillStyle = isOpt ? "#117864" : "#BA4A00";
      ctx.textAlign = "center";
      ctx.fillText(label, px, by + 13);
    });
  }

  /* ============================================================================
    TAB 3: RDT MONTE CARLO VALIDATOR
    ============================================================================ */
  function loadMcPreset(appNum) {
    const { plan1, plan2, plan3, theta1 } = globalPlans;
    const p = appNum === 1 ? plan1 : (appNum === 2 ? plan2 : plan3);
    if (!p) return;
    document.getElementById('mc_time').value = p.time.toFixed(1);
    document.getElementById('mc_c').value = p.failures;
    document.getElementById('mc_true_mtbcf').value = theta1.toFixed(1);
    runRdtMonteCarlo();
  }

  function runRdtMonteCarlo() {
    const T = Math.max(1, parseFloat(document.getElementById('mc_time').value) || 120.0);
    const c = Math.max(0, parseInt(document.getElementById('mc_c').value) || 0);
    const trueMtbcf = Math.max(1, parseFloat(document.getElementById('mc_true_mtbcf').value) || 72.0);
    const trials = Math.max(100, parseInt(document.getElementById('inp_trials').value) || 10000);
    const seed = parseInt(document.getElementById('inp_seed').value) || 42;

    const rng = createPRNG(seed);
    const expectedFailures = T / trueMtbcf;

    let passCount = 0;
    for (let i = 0; i < trials; i++) {
      if (samplePoisson(expectedFailures, rng) <= c) passCount++;
    }

    const empRate = (passCount / trials) * 100.0;
    const anaRate = poissonCDF(c, expectedFailures) * 100.0;
    const delta = Math.abs(empRate - anaRate);

    document.getElementById('mc_emp_rate').textContent = `${empRate.toFixed(2)}%`;
    document.getElementById('mc_ana_rate').textContent = `${anaRate.toFixed(2)}%`;
    document.getElementById('mc_delta').textContent = `${delta.toFixed(2)}%`;

    const banner = document.getElementById('mc_assessment_banner');
    if (delta <= 1.0) {
      banner.style.borderLeftColor = "#10b981";
      banner.innerHTML = `<h4 style="color:#34d399;">✔ Excellent Validation (|Δ| = ${delta.toFixed(2)}% ≤ 1.00%)</h4>
        <p style="font-size:0.84rem;">Across ${trials.toLocaleString()} synthetic test campaigns of a ${trueMtbcf.toFixed(1)}h MTBCF system, empirical pass rates match closed-form Poisson theory within normal stochastic noise. Publication-ready.</p>`;
    } else if (delta <= 2.0) {
      banner.style.borderLeftColor = "#f59e0b";
      banner.innerHTML = `<h4 style="color:#fbbf24;">⚠️ Acceptable Variation (|Δ| = ${delta.toFixed(2)}%)</h4>
        <p style="font-size:0.84rem;">Passable stochastic drift. Increase trials to 100,000 in the sidebar to compress standard error.</p>`;
    } else {
      banner.style.borderLeftColor = "#ef4444";
      banner.innerHTML = `<h4 style="color:#f87171;">❌ High Variance Warning (|Δ| = ${delta.toFixed(2)}% &gt; 2.00%)</h4>
        <p style="font-size:0.84rem;">Check sample size (Trials N=${trials}) or input parameters.</p>`;
    }
  }

  /* ============================================================================
    TAB 4: MAINTAINABILITY DEMONSTRATION ENGINE (MIL-HDBK-470A METHOD 1)
    ============================================================================ */
  function recalcMaintainability(alpha, beta) {
    const thetaM = Math.max(0.1, parseFloat(document.getElementById('inp_mttrf').value) || 2.0);
    const dM = Math.max(1.05, parseFloat(document.getElementById('inp_dm').value) || 1.50);
    const sigmaLn = Math.max(0.05, parseFloat(document.getElementById('inp_sigma').value) || 0.60);
    const minTasks = Math.max(1, parseInt(document.getElementById('inp_mintasks').value) || 7);

    const theta0M = thetaM / dM;
    const zAlpha = normPPF(1.0 - alpha);
    const zBeta = normPPF(1.0 - beta);

    const nExact = Math.pow((zAlpha + zBeta) / Math.log(dM), 2) * Math.pow(sigmaLn, 2);
    const nRec = Math.max(minTasks, Math.ceil(nExact));

    const critLogLimit = Math.log(thetaM) - zAlpha * (sigmaLn / Math.sqrt(nRec));
    const critLimit = Math.exp(critLogLimit);

    document.getElementById('maint_n').textContent = `n = ${nRec} tasks`;
    document.getElementById('maint_crit').textContent = `≤ ${critLimit.toFixed(2)} hrs`;

    document.getElementById('maint_report_list').innerHTML = `
      <li><span>Contractual MTTRF Threshold (θ_M):</span> <strong>${thetaM.toFixed(2)} clock hours</strong></li>
      <li><span>Maintainability Design Objective (θ₀_M):</span> <strong style="color:#34d399;">${theta0M.toFixed(2)} clock hours (θ_M / ${dM.toFixed(2)})</strong></li>
      <li><span>Maintainability Discrimination Ratio (d_M):</span> <strong>${dM.toFixed(2)}x spread</strong></li>
      <li><span>Assumed Log-Scale Std Deviation (σ_ln):</span> <strong>${sigmaLn.toFixed(2)} (Standard Electronics)</strong></li>
      <li><span>Confidence (1-α) / Statistical Power (1-β):</span> <strong>${((1-alpha)*100).toFixed(0)}% / ${((1-beta)*100).toFixed(0)}%</strong></li>
      <li><span>Unconstrained Raw Formula Sample Size:</span> <strong>${nExact.toFixed(2)} tasks</strong></li>
      <li><span>Testing Mechanism:</span> <strong>Simulated Fault Insertion (FMECA Stratified)</strong></li>
    `;

    document.getElementById('maint_conclusion_box').innerHTML = `
      <h4>✔ Decision Rule for Field Evaluation</h4>
      <p style="font-size:0.85rem;">To prove our <strong>${thetaM.toFixed(2)}-hour MTTRF</strong> requirement with <strong>${((1-alpha)*100).toFixed(0)}% confidence</strong>, maintenance personnel must physically demonstrate <strong>n = ${nRec}</strong> injected FMECA faults, and the <strong>geometric mean</strong> of their repair times must clock in at <strong>≤ ${critLimit.toFixed(2)} hours</strong>.</p>
    `;
  }

  /* ============================================================================
    TAB 5: JOINT AVAILABILITY (Ai / Ao) STOCHASTIC SIMULATOR
    ============================================================================ */
  function runAvailabilitySim() {
    const mtbcf = Math.max(1, parseFloat(document.getElementById('inp_mtbcf').value) || 72.0);
    const mttrf = Math.max(0.1, parseFloat(document.getElementById('inp_mttrf').value) || 2.0);
    const mldt = Math.max(0, parseFloat(document.getElementById('inp_mldt').value) || 4.0);
    const sigmaLn = Math.max(0.05, parseFloat(document.getElementById('inp_sigma').value) || 0.60);
    const duration = Math.max(1, parseFloat(document.getElementById('inp_budget').value) || 120.0);
    const trials = Math.max(100, parseInt(document.getElementById('inp_trials').value) || 10000);
    const seed = parseInt(document.getElementById('inp_seed').value) || 42;

    const ai = (mtbcf / (mtbcf + mttrf)) * 100.0;
    const ao = (mtbcf / (mtbcf + mttrf + mldt)) * 100.0;
    const penalty = ai - ao;

    document.getElementById('avail_ai').textContent = `${ai.toFixed(2)}%`;
    document.getElementById('avail_ao').textContent = `${ao.toFixed(2)}%`;
    document.getElementById('avail_penalty').textContent = `${penalty.toFixed(2)}%`;

    const rng = createPRNG(seed);
    const expectedFailures = duration / mtbcf;
    const muLn = Math.log(mttrf) - (sigmaLn * sigmaLn) / 2.0;

    const simAo = new Float64Array(trials);
    let sumAo = 0, minAo = 100.0, maxAo = 0.0;

    for (let i = 0; i < trials; i++) {
      const fCount = samplePoisson(expectedFailures, rng);
      if (fCount === 0) {
        simAo[i] = 100.0;
      } else {
        let totalDowntime = 0;
        for (let f = 0; f < fCount; f++) {
          const repair = Math.exp(muLn + sigmaLn * sampleNormal(rng));
          const delay = mldt > 0 ? -mldt * Math.log(Math.max(1e-12, rng())) : 0;
          totalDowntime += (repair + delay);
        }
        const uptime = duration - totalDowntime;
        simAo[i] = Math.max(0.0, (uptime / duration) * 100.0);
      }
      sumAo += simAo[i];
      if (simAo[i] < minAo) minAo = simAo[i];
      if (simAo[i] > maxAo) maxAo = simAo[i];
    }

    const meanAo = sumAo / trials;
    document.getElementById('sim_ao_mean').textContent = `${meanAo.toFixed(2)}%`;
    document.getElementById('sim_ao_min').textContent = `${minAo.toFixed(2)}%`;
    document.getElementById('sim_ao_max').textContent = `${maxAo.toFixed(2)}%`;

    document.getElementById('avail_sim_narrative').innerHTML = `
      <h4>Stochastic Risk & Mission Readiness Findings (${trials.toLocaleString()} Campaigns)</h4>
      <p style="font-size:0.84rem; margin-bottom:6px;">• <strong>The Logistics Penalty:</strong> Supply chain & administrative latency (MLDT = ${mldt.toFixed(1)}h) imposes a <strong>${penalty.toFixed(2)}% readiness penalty</strong> against the hardware ceiling (${ai.toFixed(2)}% → ${ao.toFixed(2)}%).</p>
      <p style="font-size:0.84rem;">• <strong>Operational Volatility:</strong> While steady-state average readiness is <strong>${meanAo.toFixed(2)}%</strong>, clustered Poisson failures coupled with lognormal repair tails and exponential supply delays can drive single-campaign readiness down to <strong>${minAo.toFixed(2)}%</strong>.</p>
    `;

    drawAvailHistogram(simAo, meanAo);
  }

  function drawAvailHistogram(simAo, meanAo) {
    const canvas = document.getElementById('canvas_avail_hist');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const bins = 20; // 5% buckets from 0% to 100%
    const counts = new Array(bins).fill(0);
    for (let i = 0; i < simAo.length; i++) {
      let idx = Math.min(bins - 1, Math.floor((simAo[i] / 100.0) * bins));
      counts[idx]++;
    }
    const maxCount = Math.max(...counts, 1);

    const pad = { top: 28, right: 24, bottom: 42, left: 54 };
    const plotW = canvas.width - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Bars
    const barW = plotW / bins;
    counts.forEach((cnt, i) => {
      const bh = (cnt / maxCount) * plotH;
      const bx = pad.left + i * barW + 2;
      const by = pad.top + plotH - bh;
      ctx.fillStyle = i >= 18 ? "#10b981" : (i >= 14 ? "#3b82f6" : "#ef4444");
      ctx.fillRect(bx, by, barW - 4, bh);
    });

    // Mean line
    const meanX = pad.left + (meanAo / 100.0) * plotW;
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(meanX, pad.top); ctx.lineTo(meanX, pad.top + plotH); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#b45309";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`Sim Mean: ${meanAo.toFixed(1)}%`, meanX - 6, pad.top + 14);

    // Axes
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1;
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    for (let p = 0; p <= 100; p += 20) {
      const x = pad.left + (p / 100) * plotW;
      ctx.fillStyle = "#334155";
      ctx.font = "11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${p}%`, x, pad.top + plotH + 16);
    }
    ctx.fillText("Simulated Campaign Operational Availability (Aₒ)", canvas.width / 2, canvas.height - 8);
  }

  // Initialize on load
  window.addEventListener('DOMContentLoaded', () => {
    recalcAll(true);
  });