/* ============================================================================
   1. DETERMINISTIC PRNG & MATHEMATICAL DISTRIBUTIONS (ZERO EXTERNAL LIBS)
   ============================================================================ */

class SeededRNG {
  constructor(seed) {
    this.state = (Number(seed) || 42) >>> 0;
  }
  next() {
    let t = (this.state += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  choice(n, size, replace = true) {
    const out = [];
    if (replace) {
      for (let i = 0; i < size; i++) out.push(Math.floor(this.next() * n));
    } else {
      const pool = Array.from({ length: n }, (_, i) => i);
      for (let i = 0; i < size && pool.length > 0; i++) {
        const idx = Math.floor(this.next() * pool.length);
        out.push(pool[idx]);
        pool.splice(idx, 1);
      }
    }
    return out;
  }
  choiceFromArray(arr, size, replace = true) {
    const idx = this.choice(arr.length, size, replace);
    return idx.map(i => arr[i]);
  }
  binomial(pArray) {
    const y = new Float64Array(pArray.length);
    for (let i = 0; i < pArray.length; i++) {
      y[i] = this.next() < pArray[i] ? 1.0 : 0.0;
    }
    return y;
  }
}

// Log Gamma (Lanczos approximation)
function logGamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

// Regularized lower incomplete gamma P(a, x)
function gammaincLower(a, x) {
  if (x <= 0) return 0.0;
  if (x < a + 1.0) {
    let ap = a;
    let del = 1.0 / a;
    let sum = del;
    for (let n = 1; n <= 200; n++) {
      ap += 1.0;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  } else {
    let b = x + 1.0 - a;
    let c = 1.0 / 1e-30;
    let d = 1.0 / b;
    let h = d;
    for (let i = 1; i <= 200; i++) {
      let an = -i * (i - a);
      b += 2.0;
      d = an * d + b;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1.0 / d;
      let del = d * c;
      h *= del;
      if (Math.abs(del - 1.0) < 1e-14) break;
    }
    return 1.0 - h * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
}

// Regularized incomplete beta I_x(a, b)
function betainc(x, a, b) {
  if (x <= 0) return 0.0;
  if (x >= 1) return 1.0;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1.0 - x));
  if (x < (a + 1.0) / (a + b + 2.0)) {
    return (bt * betacf(x, a, b)) / a;
  } else {
    return 1.0 - (bt * betacf(1.0 - x, b, a)) / b;
  }
}

function betacf(x, a, b) {
  const MAXIT = 200;
  const EPS = 1e-14;
  const FPMIN = 1e-30;
  let qab = a + b;
  let qap = a + 1.0;
  let qam = a - 1.0;
  let c = 1.0;
  let d = 1.0 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1.0 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    let m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1.0 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1.0 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1.0 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1.0 / d;
    let del = d * c;
    h *= del;
    if (Math.abs(del - 1.0) < EPS) break;
  }
  return h;
}

// Standard Normal CDF & Inverse
function normCDF(x) {
  return 0.5 * (1.0 + erf(x / Math.SQRT2));
}
function erf(x) {
  const sign = x >= 0 ? 1 : -1;
  x = Math.abs(x);
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return sign * y;
}
function normPPF(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const plow = 0.02425, phigh = 1 - plow;
  let q, r;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= phigh) {
    q = p - 0.5;
    r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
}

// Chi-Square CDF & PPF
function chi2CDF(x, k) {
  if (x <= 0) return 0.0;
  return gammaincLower(0.5 * k, 0.5 * x);
}
function chi2PPF(p, k) {
  let lo = 0.0, hi = Math.max(20.0, k + 12 * Math.sqrt(k));
  while (chi2CDF(hi, k) < p) hi *= 2.0;
  for (let i = 0; i < 65; i++) {
    const mid = 0.5 * (lo + hi);
    if (chi2CDF(mid, k) < p) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// Central F CDF & PPF
function fCDF(x, df1, df2) {
  if (x <= 0) return 0.0;
  const u = (df1 * x) / (df1 * x + df2);
  return betainc(u, 0.5 * df1, 0.5 * df2);
}
function fPPF(p, df1, df2) {
  let lo = 0.0, hi = 10.0;
  while (fCDF(hi, df1, df2) < p && hi < 1e9) hi *= 2.5;
  for (let i = 0; i < 65; i++) {
    const mid = 0.5 * (lo + hi);
    if (fCDF(mid, df1, df2) < p) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// Noncentral Chi-Square Survival Function (1 - CDF)
function ncx2SF(x, k, lambda) {
  if (x <= 0) return 1.0;
  if (lambda <= 1e-12) return 1.0 - chi2CDF(x, k);
  const halfLambda = 0.5 * lambda;
  const jMode = Math.max(0, Math.floor(halfLambda));
  let logWMode = -halfLambda + jMode * Math.log(halfLambda) - logGamma(jMode + 1);
  let cdf = 0.0;

  let w = Math.exp(logWMode);
  for (let j = jMode; j < jMode + 500; j++) {
    if (j > jMode) w *= halfLambda / j;
    const term = w * chi2CDF(x, k + 2 * j);
    cdf += term;
    if (w < 1e-14 && j > jMode + 10) break;
  }
  w = Math.exp(logWMode);
  for (let j = jMode - 1; j >= 0; j--) {
    w *= (j + 1) / halfLambda;
    const term = w * chi2CDF(x, k + 2 * j);
    cdf += term;
    if (w < 1e-14) break;
  }
  return Math.max(0.0, Math.min(1.0, 1.0 - cdf));
}

// Noncentral F Survival Function (1 - CDF)
function ncfSF(x, df1, df2, lambda) {
  if (x <= 0) return 1.0;
  if (lambda <= 1e-12) return 1.0 - fCDF(x, df1, df2);
  const u = (df1 * x) / (df1 * x + df2);
  const halfLambda = 0.5 * lambda;
  const jMode = Math.max(0, Math.floor(halfLambda));
  let logWMode = -halfLambda + jMode * Math.log(halfLambda) - logGamma(jMode + 1);
  let cdf = 0.0;

  let w = Math.exp(logWMode);
  for (let j = jMode; j < jMode + 500; j++) {
    if (j > jMode) w *= halfLambda / j;
    cdf += w * betainc(u, 0.5 * df1 + j, 0.5 * df2);
    if (w < 1e-14 && j > jMode + 10) break;
  }
  w = Math.exp(logWMode);
  for (let j = jMode - 1; j >= 0; j--) {
    w *= (j + 1) / halfLambda;
    cdf += w * betainc(u, 0.5 * df1 + j, 0.5 * df2);
    if (w < 1e-14) break;
  }
  return Math.max(0.0, Math.min(1.0, 1.0 - cdf));
}

// Student's t PPF
function tPPF(p, df) {
  if (p === 0.5) return 0.0;
  const sign = p < 0.5 ? -1 : 1;
  const target = p < 0.5 ? 2 * p : 2 * (1 - p);
  const fVal = fPPF(1.0 - target, 1, df);
  return sign * Math.sqrt(Math.max(0, fVal));
}

/* ============================================================================
   2. MATRIX & LINEAR ALGEBRA UTILITIES
   ============================================================================ */

function matZeros(rows, cols) {
  return Array.from({ length: rows }, () => new Float64Array(cols));
}

function matXtX(X) {
  const r = X.length, p = X[0].length;
  const M = matZeros(p, p);
  for (let i = 0; i < r; i++) {
    const row = X[i];
    for (let j = 0; j < p; j++) {
      const rj = row[j];
      if (rj === 0) continue;
      for (let k = j; k < p; k++) {
        M[j][k] += rj * row[k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) M[j][k] = M[k][j];
  }
  return M;
}

function matXtWX(X, w) {
  const r = X.length, p = X[0].length;
  const M = matZeros(p, p);
  for (let i = 0; i < r; i++) {
    const row = X[i];
    const wi = w[i];
    for (let j = 0; j < p; j++) {
      const w_rj = wi * row[j];
      if (w_rj === 0) continue;
      for (let k = j; k < p; k++) {
        M[j][k] += w_rj * row[k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) M[j][k] = M[k][j];
  }
  return M;
}

function matClone(A) {
  return A.map(row => new Float64Array(row));
}

function safeLogDet(M) {
  const n = M.length;
  const A = matClone(M);
  let sign = 1;
  let logDet = 0.0;

  for (let i = 0; i < n; i++) {
    let maxRow = i;
    let maxVal = Math.abs(A[i][i]);
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > maxVal) {
        maxVal = Math.abs(A[k][i]);
        maxRow = k;
      }
    }
    if (maxVal < 1e-12) return -Infinity;
    if (maxRow !== i) {
      const tmp = A[i]; A[i] = A[maxRow]; A[maxRow] = tmp;
      sign = -sign;
    }
    const pivot = A[i][i];
    if (pivot < 0) sign = -sign;
    logDet += Math.log(Math.abs(pivot));

    for (let k = i + 1; k < n; k++) {
      const factor = A[k][i] / pivot;
      for (let j = i + 1; j < n; j++) {
        A[k][j] -= factor * A[i][j];
      }
    }
  }
  if (sign <= 0 || !Number.isFinite(logDet)) return -Infinity;
  return logDet;
}

function matrixRank(M, tol = 1e-9) {
  const r = M.length, c = M[0].length;
  const A = matClone(M);
  let rank = 0;
  const rowUsed = new Array(r).fill(false);

  for (let col = 0; col < c; col++) {
    let pivotRow = -1;
    let maxVal = tol;
    for (let row = 0; row < r; row++) {
      if (!rowUsed[row] && Math.abs(A[row][col]) > maxVal) {
        maxVal = Math.abs(A[row][col]);
        pivotRow = row;
      }
    }
    if (pivotRow === -1) continue;
    rowUsed[pivotRow] = true;
    rank++;
    const pivot = A[pivotRow][col];
    for (let j = col; j < c; j++) A[pivotRow][j] /= pivot;
    for (let row = 0; row < r; row++) {
      if (row !== pivotRow && Math.abs(A[row][col]) > 1e-14) {
        const factor = A[row][col];
        for (let j = col; j < c; j++) A[row][j] -= factor * A[pivotRow][j];
      }
    }
  }
  return rank;
}

function matInv(M, ridge = 0.0) {
  const n = M.length;
  const A = matZeros(n, 2 * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = M[i][j] + (i === j ? ridge : 0.0);
    A[i][n + i] = 1.0;
  }

  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    let maxVal = Math.abs(A[i][i]);
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > maxVal) {
        maxVal = Math.abs(A[k][i]);
        pivotRow = k;
      }
    }
    if (maxVal < 1e-12) return null;
    if (pivotRow !== i) {
      const tmp = A[i]; A[i] = A[pivotRow]; A[pivotRow] = tmp;
    }
    const pivot = A[i][i];
    for (let j = 0; j < 2 * n; j++) A[i][j] /= pivot;
    for (let k = 0; k < n; k++) {
      if (k !== i) {
        const factor = A[k][i];
        for (let j = 0; j < 2 * n; j++) A[k][j] -= factor * A[i][j];
      }
    }
  }

  const Inv = matZeros(n, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) Inv[i][j] = A[i][n + j];
  }
  return Inv;
}

function matPinvSymmetric(M) {
  return matInv(M, 0.0) || matInv(M, 1e-9) || matZeros(M.length, M.length);
}

/* ============================================================================
   3. SUM-CODED MODEL MATRIX (PATSY C(Factor, Sum) EQUIVALENT)
   ============================================================================ */

function getCombinations(arr, k) {
  if (k === 1) return arr.map(e => [e]);
  const combs = [];
  for (let i = 0; i <= arr.length - k; i++) {
    const head = arr[i];
    const tailCombs = getCombinations(arr.slice(i + 1), k - 1);
    for (const tc of tailCombs) combs.push([head, ...tc]);
  }
  return combs;
}

function cartesianProduct(arrays) {
  return arrays.reduce((acc, curr) => {
    const res = [];
    for (const a of acc) {
      for (const b of curr) res.push([...a, b]);
    }
    return res;
  }, [[]]);
}

function buildSumCodedDesignMatrix(candidateRows, factorsDict, blockFactor, interactionOrder) {
  const sortedLevels = {};
  for (const [fName, levels] of Object.entries(factorsDict)) {
    sortedLevels[fName] = [...levels].sort();
  }

  const nonBlockFactors = Object.keys(factorsDict).filter(f => f !== blockFactor);
  if (nonBlockFactors.length === 0) {
    throw new Error("At least one non-block factor is required.");
  }

  const columnNames = ["Intercept"];
  const termGroups = {};
  const termDefinitions = [];

  let blockTermName = null;
  if (blockFactor) {
    blockTermName = `C(${blockFactor}, Sum)`;
    termDefinitions.push({
      termName: blockTermName,
      factors: [blockFactor],
      isBlock: true
    });
  }

  const maxOrder = Math.min(interactionOrder, nonBlockFactors.length);
  for (let order = 1; order <= maxOrder; order++) {
    const factorCombos = getCombinations(nonBlockFactors, order);
    for (const fCombo of factorCombos) {
      const tName = fCombo.map(f => `C(${f}, Sum)`).join(":");
      termDefinitions.push({
        termName: tName,
        factors: fCombo,
        isBlock: false
      });
    }
  }

  function encodeFactorSum(fName, val) {
    const lvls = sortedLevels[fName];
    const K = lvls.length;
    const out = new Float64Array(K - 1);
    const lastLevel = lvls[K - 1];
    if (val === lastLevel) {
      out.fill(-1.0);
    } else {
      const idx = lvls.indexOf(val);
      if (idx >= 0 && idx < K - 1) out[idx] = 1.0;
    }
    return out;
  }

  let currentCol = 1;
  for (const def of termDefinitions) {
    const { termName, factors, isBlock } = def;
    const levelIndexLists = factors.map(f => {
      const lvls = sortedLevels[f];
      return lvls.slice(0, lvls.length - 1).map((l, idx) => ({ f, label: l, idx }));
    });
    const combos = cartesianProduct(levelIndexLists);
    const startCol = currentCol;
    for (const c of combos) {
      const colLabel = c.map(item => `C(${item.f}, Sum)[S.${item.label}]`).join(":");
      columnNames.push(colLabel);
      currentCol++;
    }
    const stopCol = currentCol;
    def.combos = combos;
    def.startCol = startCol;
    def.stopCol = stopCol;

    if (!isBlock) {
      const indices = [];
      for (let idx = startCol; idx < stopCol; idx++) indices.push(idx);
      termGroups[termName] = indices;
    }
  }

  const nRows = candidateRows.length;
  const pParams = columnNames.length;
  const X_candidate = matZeros(nRows, pParams);

  for (let r = 0; r < nRows; r++) {
    const rowObj = candidateRows[r];
    X_candidate[r][0] = 1.0;

    const encodedFactors = {};
    for (const fName of Object.keys(factorsDict)) {
      encodedFactors[fName] = encodeFactorSum(fName, rowObj[fName]);
    }

    for (const def of termDefinitions) {
      let colPtr = def.startCol;
      for (const c of def.combos) {
        let prod = 1.0;
        for (const item of c) {
          prod *= encodedFactors[item.f][item.idx];
        }
        X_candidate[r][colPtr++] = prod;
      }
    }
  }

  const factorialComponent = `(${nonBlockFactors.map(f => `C(${f}, Sum)`).join(" + ")})**${interactionOrder}`;
  const formula = blockFactor ? `C(${blockFactor}, Sum) + ${factorialComponent}` : factorialComponent;

  return {
    X_candidate,
    columnNames,
    termGroups,
    pParams,
    formula,
    blockTermName
  };
}

/* ============================================================================
   4. STATISTICAL SIZING & POWER FUNCTIONS (FAITHFUL NOTEBOOK PORT)
   ============================================================================ */

function logit(p) {
  const c = Math.max(1e-10, Math.min(1.0 - 1e-10, p));
  return Math.log(c / (1.0 - c));
}

function expit(v) {
  const c = Math.max(-30.0, Math.min(30.0, v));
  return 1.0 / (1.0 + Math.exp(-c));
}

function proportionEffectSize(p1, p0) {
  return 2.0 * Math.asin(Math.sqrt(p1)) - 2.0 * Math.asin(Math.sqrt(p0));
}

function wilsonLowerBound(successes, total, confidence) {
  if (total <= 0) return 0.0;
  const z = normPPF(confidence);
  const phat = successes / total;
  const denom = 1.0 + (z * z) / total;
  const center = phat + (z * z) / (2.0 * total);
  const margin = z * Math.sqrt((phat * (1.0 - phat)) / total + (z * z) / (4.0 * total * total));
  return Math.max(0.0, (center - margin) / denom);
}

function thresholdPowerAtN(cfg, altValue, nRuns) {
  const twoSided = cfg.TEST_SIDEDNESS === "two-sided";
  if (cfg.RESPONSE_TYPE === "PROPORTIONAL") {
    const es = Math.abs(proportionEffectSize(altValue, cfg.P0));
    const zCrit = normPPF(1.0 - (twoSided ? cfg.ALPHA / 2.0 : cfg.ALPHA));
    const shift = es * Math.sqrt(nRuns);
    let pwr = 1.0 - normCDF(zCrit - shift);
    if (twoSided) pwr += normCDF(-zCrit - shift);
    return Math.max(0.0, Math.min(1.0, pwr));
  } else {
    const df = nRuns - 1;
    if (df < 1) return 0.0;
    const es = Math.abs(altValue);
    const nc = es * Math.sqrt(nRuns);
    if (twoSided) {
      const fCrit = fPPF(1.0 - cfg.ALPHA, 1, df);
      return ncfSF(fCrit, 1, df, nc * nc);
    } else {
      const tCrit = tPPF(1.0 - cfg.ALPHA, df);
      const fCrit = tCrit * tCrit;
      if (tCrit >= 0) {
        return ncfSF(fCrit, 1, df, nc * nc);
      }
      return 1.0 - normCDF(tCrit - nc);
    }
  }
}

function thresholdSampleSize(cfg, altValue) {
  if (cfg.RESPONSE_TYPE === "PROPORTIONAL") {
    const es = Math.abs(proportionEffectSize(altValue, cfg.P0));
    if (es <= 0) return Infinity;
    const twoSided = cfg.TEST_SIDEDNESS === "two-sided";
    const zAlpha = normPPF(1.0 - (twoSided ? cfg.ALPHA / 2.0 : cfg.ALPHA));
    const zBeta = normPPF(cfg.TARGET_POWER);
    let nEst = Math.pow((zAlpha + zBeta) / es, 2);
    return Math.max(2, Math.ceil(nEst));
  } else {
    const es = Math.abs(altValue);
    if (es <= 0) return Infinity;
    for (let n = 2; n <= 50000; n++) {
      if (thresholdPowerAtN(cfg, altValue, n) >= cfg.TARGET_POWER) return n;
    }
    return Infinity;
  }
}

function leastFavorableTermVector(invInfo, indices, betaMagnitude) {
  const k = indices.length;
  const covSub = matZeros(k, k);
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      covSub[i][j] = invInfo[indices[i]][indices[j]];
    }
  }
  const precSub = matPinvSymmetric(covSub);
  let minDiag = Infinity;
  let localPos = 0;
  for (let i = 0; i < k; i++) {
    if (precSub[i][i] < minDiag) {
      minDiag = precSub[i][i];
      localPos = i;
    }
  }
  const betaSub = new Float64Array(k);
  betaSub[localPos] = betaMagnitude;
  const noncentrality = Math.max(0.0, betaMagnitude * betaMagnitude * precSub[localPos][localPos]);
  return { betaSub, noncentrality };
}

function effectiveAlpha(cfg, numTerms) {
  if (cfg.MULTIPLICITY_METHOD === "BONFERRONI") return cfg.ALPHA / numTerms;
  return cfg.ALPHA;
}

function continuousOmnibusPower(cfg, X, termGroups, effectSize) {
  const nRuns = X.length, pParams = X[0].length;
  if (nRuns <= pParams) return { minPower: 0.0, termPower: {} };
  const info = matXtX(X);
  if (matrixRank(info) < pParams) return { minPower: 0.0, termPower: {} };

  const invInfo = matPinvSymmetric(info);
  const termKeys = Object.keys(termGroups);
  const alphaTerm = effectiveAlpha(cfg, termKeys.length);
  const dfError = nRuns - pParams;
  const termPower = {};
  let minPower = 1.0;

  for (const termName of termKeys) {
    const indices = termGroups[termName];
    const betaMag = Math.abs(effectSize) / 2.0;
    const { noncentrality } = leastFavorableTermVector(invInfo, indices, betaMag);
    const dfTerm = indices.length;
    const critVal = fPPF(1.0 - alphaTerm, dfTerm, dfError);
    const pwr = Math.max(0.0, Math.min(1.0, ncfSF(critVal, dfTerm, dfError, noncentrality)));
    termPower[termName] = pwr;
    if (pwr < minPower) minPower = pwr;
  }
  return { minPower, termPower };
}

function proportionalTermScenarios(X, termGroups, p0, p1) {
  const nRuns = X.length, pParams = X[0].length;
  const w0 = Math.max(1e-12, p0 * (1.0 - p0));
  const xtx = matXtX(X);
  const baseInfo = matZeros(pParams, pParams);
  for (let i = 0; i < pParams; i++) {
    for (let j = 0; j < pParams; j++) baseInfo[i][j] = w0 * xtx[i][j];
  }
  const invBaseInfo = matPinvSymmetric(baseInfo);
  const logitP0 = logit(p0);
  const logitP1 = logit(p1);
  const midpointLogit = 0.5 * (logitP0 + logitP1);
  const halfLogitDiff = 0.5 * (logitP1 - logitP0);

  const scenarios = {};
  for (const [termName, indices] of Object.entries(termGroups)) {
    const betaTrue = new Float64Array(pParams);
    let scenarioType = "";
    if (indices.length === 1) {
      betaTrue[0] = midpointLogit;
      betaTrue[indices[0]] = halfLogitDiff;
      scenarioType = "two-level endpoint";
    } else {
      const { betaSub } = leastFavorableTermVector(invBaseInfo, indices, halfLogitDiff);
      betaTrue[0] = midpointLogit;
      for (let k = 0; k < indices.length; k++) betaTrue[indices[k]] = betaSub[k];
      scenarioType = "multi-df coded LFC";
    }

    const probabilities = new Float64Array(nRuns);
    for (let i = 0; i < nRuns; i++) {
      let eta = 0.0;
      const row = X[i];
      for (let j = 0; j < pParams; j++) eta += row[j] * betaTrue[j];
      probabilities[i] = expit(eta);
    }

    scenarios[termName] = {
      indices,
      betaTrue,
      probabilities,
      scenarioType
    };
  }
  return scenarios;
}

function proportionalDesignWeights(problem, p0, p1) {
  const scenarios = proportionalTermScenarios(problem.X_candidate, problem.termGroups, p0, p1);
  const keys = Object.keys(scenarios);
  const nCand = problem.candidateCount;
  const weights = new Float64Array(nCand);
  if (keys.length === 0) {
    weights.fill(1.0);
    return weights;
  }
  for (let i = 0; i < nCand; i++) {
    let sum = 0.0;
    for (const k of keys) {
      const p = scenarios[k].probabilities[i];
      sum += p * (1.0 - p);
    }
    weights[i] = Math.max(1e-12, sum / keys.length);
  }
  return weights;
}

function proportionalApproximatePower(cfg, X, termGroups, p0, p1) {
  const nRuns = X.length, pParams = X[0].length;
  if (nRuns <= pParams) return { minPower: 0.0, termPower: {} };
  const termKeys = Object.keys(termGroups);
  const alphaTerm = effectiveAlpha(cfg, termKeys.length);
  const scenarios = proportionalTermScenarios(X, termGroups, p0, p1);
  const termPower = {};
  let minPower = 1.0;

  for (const termName of termKeys) {
    const sc = scenarios[termName];
    const indices = sc.indices;
    const probs = sc.probabilities;
    const weights = new Float64Array(nRuns);
    for (let i = 0; i < nRuns; i++) weights[i] = probs[i] * (1.0 - probs[i]);

    const info = matXtWX(X, weights);
    if (matrixRank(info) < pParams) {
      termPower[termName] = 0.0;
      minPower = 0.0;
      continue;
    }
    const invInfo = matPinvSymmetric(info);
    const k = indices.length;
    const covSub = matZeros(k, k);
    for (let a = 0; a < k; a++) {
      for (let b = 0; b < k; b++) covSub[a][b] = invInfo[indices[a]][indices[b]];
    }
    const precSub = matPinvSymmetric(covSub);
    let noncentrality = 0.0;
    for (let a = 0; a < k; a++) {
      const ba = sc.betaTrue[indices[a]];
      for (let b = 0; b < k; b++) {
        noncentrality += ba * precSub[a][b] * sc.betaTrue[indices[b]];
      }
    }
    const critVal = chi2PPF(1.0 - alphaTerm, k);
    const pwr = Math.max(0.0, Math.min(1.0, ncx2SF(critVal, k, Math.max(0.0, noncentrality))));
    termPower[termName] = pwr;
    if (pwr < minPower) minPower = pwr;
  }
  return { minPower, termPower };
}

function fitBinomialGLM_LLF(y, X, maxIter = 25) {
  const n = X.length, p = X[0].length;
  let beta = new Float64Array(p);
  const mu = new Float64Array(n);
  const w = new Float64Array(n);

  for (let iter = 0; iter < maxIter; iter++) {
    for (let i = 0; i < n; i++) {
      let eta = 0.0;
      const row = X[i];
      for (let j = 0; j < p; j++) eta += row[j] * beta[j];
      const pi = expit(eta);
      mu[i] = pi;
      w[i] = Math.max(1e-9, pi * (1.0 - pi));
    }

    const xtwx = matXtWX(X, w);
    const inv = matInv(xtwx, 1e-8);
    if (!inv) return null;

    const g = new Float64Array(p);
    for (let i = 0; i < n; i++) {
      const diff = y[i] - mu[i];
      const row = X[i];
      for (let j = 0; j < p; j++) g[j] += row[j] * diff;
    }

    let maxStep = 0.0;
    for (let j = 0; j < p; j++) {
      let delta = 0.0;
      for (let k = 0; k < p; k++) delta += inv[j][k] * g[k];
      beta[j] += delta;
      if (Math.abs(delta) > maxStep) maxStep = Math.abs(delta);
    }
    if (maxStep < 1e-5) break;
  }

  let llf = 0.0;
  for (let i = 0; i < n; i++) {
    let eta = 0.0;
    const row = X[i];
    for (let j = 0; j < p; j++) eta += row[j] * beta[j];
    const pi = Math.max(1e-12, Math.min(1.0 - 1e-12, expit(eta)));
    llf += y[i] === 1.0 ? Math.log(pi) : Math.log(1.0 - pi);
  }
  return Number.isFinite(llf) ? llf : null;
}

function proportionalMcPower(cfg, X, termGroups, p0, p1, nSims, rng) {
  const nRuns = X.length, pParams = X[0].length;
  if (nRuns <= pParams) return { minPower: 0.0, termPower: {}, termDetails: {} };

  const termKeys = Object.keys(termGroups);
  const alphaTerm = effectiveAlpha(cfg, termKeys.length);
  const scenarios = proportionalTermScenarios(X, termGroups, p0, p1);

  const termPower = {};
  const termDetails = {};
  let minPower = 1.0;

  for (const termName of termKeys) {
    const sc = scenarios[termName];
    const indicesSet = new Set(sc.indices);
    const reducedCols = [];
    for (let c = 0; c < pParams; c++) {
      if (!indicesSet.has(c)) reducedCols.push(c);
    }

    const X_reduced = matZeros(nRuns, reducedCols.length);
    for (let i = 0; i < nRuns; i++) {
      for (let j = 0; j < reducedCols.length; j++) {
        X_reduced[i][j] = X[i][reducedCols[j]];
      }
    }

    const critVal = chi2PPF(1.0 - alphaTerm, sc.indices.length);
    let sigCount = 0;
    let fitFailures = 0;

    for (let s = 0; s < nSims; s++) {
      const y = rng.binomial(sc.probabilities);
      let sumY = 0;
      for (let i = 0; i < nRuns; i++) sumY += y[i];
      if (sumY === 0 || sumY === nRuns) {
        fitFailures++;
        continue;
      }

      const llfFull = fitBinomialGLM_LLF(y, X);
      const llfRed = fitBinomialGLM_LLF(y, X_reduced);
      if (llfFull === null || llfRed === null) {
        fitFailures++;
        continue;
      }
      const stat = 2.0 * (llfFull - llfRed);
      if (Number.isFinite(stat) && stat > critVal) sigCount++;
    }

    const estPower = sigCount / nSims;
    termPower[termName] = estPower;
    if (estPower < minPower) minPower = estPower;

    termDetails[termName] = {
      significant: sigCount,
      nSims,
      fitFailures,
      lowerBound: wilsonLowerBound(sigCount, nSims, cfg.MC_CONFIDENCE),
      scenarioType: sc.scenarioType
    };
  }

  return { minPower, termPower, termDetails };
}

function meetsMcRequirement(cfg, estPower, termDetails) {
  if (!cfg.USE_CONSERVATIVE_MC_BOUND) return estPower >= cfg.TARGET_POWER;
  const keys = Object.keys(termDetails);
  if (keys.length === 0) return false;
  let minLB = 1.0;
  for (const k of keys) {
    if (termDetails[k].lowerBound < minLB) minLB = termDetails[k].lowerBound;
  }
  return minLB >= cfg.TARGET_POWER;
}

/* ============================================================================
   5. MULTI-START EXACT D-OPTIMAL COORDINATE EXCHANGE ENGINE
   ============================================================================ */

function generateDOptimalDesign(cfg, problem, nRuns, candidateWeights = null) {
  const nCand = problem.candidateCount;
  const pParams = problem.pParams;
  const weights = new Float64Array(nCand);
  if (!candidateWeights) {
    weights.fill(1.0);
  } else {
    for (let i = 0; i < nCand; i++) weights[i] = Math.max(1e-12, candidateWeights[i]);
  }

  const Z_candidate = matZeros(nCand, pParams);
  for (let i = 0; i < nCand; i++) {
    const sw = Math.sqrt(weights[i]);
    for (let j = 0; j < pParams; j++) {
      Z_candidate[i][j] = problem.X_candidate[i][j] * sw;
    }
  }

  let bestIndices = null;
  let bestLogDet = -Infinity;

  for (let restart = 0; restart < cfg.N_RESTARTS; restart++) {
    const rng = new SeededRNG(cfg.RANDOM_SEED + 100003 * nRuns + restart);
    let selectedIndices = [];

    if (!cfg.BLOCKING_FACTOR) {
      selectedIndices = rng.choice(nCand, nRuns, nRuns > nCand);
    } else {
      const blockLevels = cfg.FACTORS[cfg.BLOCKING_FACTOR];
      const nBlocks = blockLevels.length;
      const baseRuns = Math.floor(nRuns / nBlocks);
      const rem = nRuns % nBlocks;
      for (let pos = 0; pos < nBlocks; pos++) {
        const bLevel = blockLevels[pos];
        const req = baseRuns + (pos < rem ? 1 : 0);
        const candsInBlock = [];
        for (let idx = 0; idx < nCand; idx++) {
          if (problem.candidateRows[idx][cfg.BLOCKING_FACTOR] === bLevel) candsInBlock.push(idx);
        }
        const chosen = rng.choiceFromArray(candsInBlock, req, req > candsInBlock.length);
        selectedIndices.push(...chosen);
      }
    }

    const Z = selectedIndices.map(idx => new Float64Array(Z_candidate[idx]));
    let info = matXtX(Z);
    let currentLogDet = safeLogDet(info);

    for (let pass = 0; pass < cfg.MAX_EXCHANGE_PASSES; pass++) {
      let improved = false;
      for (let rowPos = 0; rowPos < nRuns; rowPos++) {
        const currIdx = selectedIndices[rowPos];
        const remZ = Z[rowPos];

        let candIndices = [];
        if (!cfg.BLOCKING_FACTOR) {
          for (let i = 0; i < nCand; i++) candIndices.push(i);
        } else {
          const selBlock = problem.candidateRows[currIdx][cfg.BLOCKING_FACTOR];
          for (let i = 0; i < nCand; i++) {
            if (problem.candidateRows[i][cfg.BLOCKING_FACTOR] === selBlock) candIndices.push(i);
          }
        }

        if (nRuns <= nCand) {
          const occupied = new Set(selectedIndices);
          occupied.delete(currIdx);
          candIndices = candIndices.filter(idx => !occupied.has(idx));
        }
        if (candIndices.length === 0) continue;

        const baseInfo = matClone(info);
        for (let a = 0; a < pParams; a++) {
          for (let b = 0; b < pParams; b++) baseInfo[a][b] -= remZ[a] * remZ[b];
        }
        const baseLogDet = safeLogDet(baseInfo);
        let bestIdx = currIdx;
        let bestRowLogDet = currentLogDet;

        if (Number.isFinite(baseLogDet)) {
          const baseInv = matInv(baseInfo, 0.0);
          if (baseInv) {
            for (const cIdx of candIndices) {
              const cz = Z_candidate[cIdx];
              let qf = 0.0;
              for (let a = 0; a < pParams; a++) {
                const cza = cz[a];
                if (cza === 0) continue;
                for (let b = 0; b < pParams; b++) qf += cza * baseInv[a][b] * cz[b];
              }
              const propLogDet = baseLogDet + Math.log(Math.max(1e-300, 1.0 + qf));
              if (cIdx !== currIdx && propLogDet > bestRowLogDet + 1e-10) {
                bestRowLogDet = propLogDet;
                bestIdx = cIdx;
              }
            }
          }
        } else {
          for (const cIdx of candIndices) {
            if (cIdx === currIdx) continue;
            const cz = Z_candidate[cIdx];
            const propInfo = matClone(baseInfo);
            for (let a = 0; a < pParams; a++) {
              for (let b = 0; b < pParams; b++) propInfo[a][b] += cz[a] * cz[b];
            }
            const propLogDet = safeLogDet(propInfo);
            if (propLogDet > bestRowLogDet + 1e-10) {
              bestRowLogDet = propLogDet;
              bestIdx = cIdx;
            }
          }
        }

        if (bestIdx !== currIdx) {
          const repZ = Z_candidate[bestIdx];
          for (let a = 0; a < pParams; a++) {
            for (let b = 0; b < pParams; b++) {
              info[a][b] = info[a][b] - remZ[a] * remZ[b] + repZ[a] * repZ[b];
            }
          }
          Z[rowPos] = new Float64Array(repZ);
          selectedIndices[rowPos] = bestIdx;
          currentLogDet = bestRowLogDet;
          improved = true;
        }
      }
      if (!improved) break;
    }

    if (currentLogDet > bestLogDet) {
      bestLogDet = currentLogDet;
      bestIndices = [...selectedIndices];
    }
  }

  const finalX = bestIndices.map(idx => new Float64Array(problem.X_candidate[idx]));
  const finalWeights = bestIndices.map(idx => weights[idx]);
  const finalRows = bestIndices.map(idx => ({ ...problem.candidateRows[idx] }));
  const singular = matrixRank(finalX) < pParams;
  const dCriterion = (singular || !Number.isFinite(bestLogDet))
    ? 0.0
    : Math.exp((bestLogDet - pParams * Math.log(nRuns)) / pParams);

  return {
    designRows: finalRows,
    X: finalX,
    selectedIndices: bestIndices,
    logDet: bestLogDet,
    dCriterion,
    singular,
    rowWeights: finalWeights
  };
}

function replicatedDesign(baseResult, nRuns) {
  const baseN = baseResult.designRows.length;
  const designRows = [];
  const X = [];
  const rowWeights = [];

  for (let i = 0; i < nRuns; i++) {
    const idx = i % baseN;
    designRows.push({ ...baseResult.designRows[idx] });
    X.push(new Float64Array(baseResult.X[idx]));
    rowWeights.push(baseResult.rowWeights[idx]);
  }

  const pParams = X[0].length;
  const Z = matZeros(nRuns, pParams);
  for (let i = 0; i < nRuns; i++) {
    const sw = Math.sqrt(Math.max(1e-12, rowWeights[i]));
    for (let j = 0; j < pParams; j++) Z[i][j] = X[i][j] * sw;
  }

  const logDet = safeLogDet(matXtX(Z));
  const singular = matrixRank(X) < pParams;
  const dCriterion = (singular || !Number.isFinite(logDet))
    ? 0.0
    : Math.exp((logDet - pParams * Math.log(nRuns)) / pParams);

  return {
    designRows,
    X,
    selectedIndices: [],
    logDet,
    dCriterion,
    singular,
    rowWeights
  };
}

/* ============================================================================
   6. APPLICATION STATE & UI CONTROLS
   ============================================================================ */

let APP_STATE = {
  factors: [
    { name: "F", levels: ["F1", "F2", "F3"] },
    { name: "D", levels: ["D1", "D2", "D3", "D4"] }
  ],
  visualRules: [],
  manualDisallowedKeys: new Set(),
  lastRunResults: null,
  lastProblem: null,
  lastConfig: null,
  logs: []
};

function showToast(msg) {
  const t = document.getElementById("toastMsg");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2300);
}

function switchTab(tabId, btn) {
  document.querySelectorAll(".tab-pane").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".nav-tab").forEach(el => el.classList.remove("active"));
  document.getElementById("tab-" + tabId).classList.add("active");
  btn.classList.add("active");
  if (tabId === "constraints") refreshCandidatePreview();
}

function toggleResponseSettings() {
  const rt = document.getElementById("RESPONSE_TYPE").value;
  document.getElementById("proportionalInputs").style.display = rt === "PROPORTIONAL" ? "grid" : "none";
  document.getElementById("continuousInputs").style.display = rt === "CONTINUOUS" ? "grid" : "none";
  document.getElementById("MATRIX_SIZING_VALUE").value = rt === "PROPORTIONAL" ? "0.20" : "1.00";
}

function handleFullFactorialToggle() {
  const ff = document.getElementById("FORCE_FULL_FACTORIAL").checked;
  if (ff) {
    document.getElementById("OPTIMIZATION_MODE").value = "REPLICATE";
  }
}

function renderFactorsEditor() {
  const container = document.getElementById("factorsContainer");
  container.innerHTML = "";
  APP_STATE.factors.forEach((f, idx) => {
    const div = document.createElement("div");
    div.className = "factor-item";
    div.innerHTML = `
      <input type="text" value="${f.name}" placeholder="Factor" onchange="updateFactorName(${idx}, this.value)">
      <input type="text" value="${f.levels.join(', ')}" placeholder="Levels (comma-separated)" onchange="updateFactorLevels(${idx}, this.value)">
      <button class="btn-icon" title="Remove Factor" onclick="removeFactorRow(${idx})">&times;</button>
    `;
    container.appendChild(div);
  });
  updateBlockingDropdown();
  renderVisualRuleDropdowns();
  refreshCandidatePreview();
}

function updateFactorName(idx, val) {
  const clean = val.trim() || `Factor_${idx + 1}`;
  APP_STATE.factors[idx].name = clean;
  renderFactorsEditor();
}

function updateFactorLevels(idx, val) {
  const lvls = val.split(",").map(s => s.trim()).filter(Boolean);
  if (lvls.length < 2) {
    alert("Each factor must have at least 2 levels.");
    renderFactorsEditor();
    return;
  }
  APP_STATE.factors[idx].levels = lvls;
  renderFactorsEditor();
}

function addFactorRow() {
  const nextChar = String.fromCharCode(65 + (APP_STATE.factors.length % 26));
  const name = APP_STATE.factors.some(f => f.name === nextChar) ? `X${APP_STATE.factors.length + 1}` : nextChar;
  APP_STATE.factors.push({ name, levels: [`${name}1`, `${name}2`] });
  renderFactorsEditor();
}

function removeFactorRow(idx) {
  if (APP_STATE.factors.length <= 1) {
    alert("At least one factor is required.");
    return;
  }
  APP_STATE.factors.splice(idx, 1);
  renderFactorsEditor();
}

function updateBlockingDropdown() {
  const sel = document.getElementById("BLOCKING_FACTOR");
  const prev = sel.value;
  sel.innerHTML = `<option value="">None (Unblocked)</option>`;
  for (const f of APP_STATE.factors) {
    const opt = document.createElement("option");
    opt.value = f.name;
    opt.textContent = f.name;
    if (f.name === prev) opt.selected = true;
    sel.appendChild(opt);
  }
}

/* ============================================================================
   7. CONSTRAINT BUILDER (VISUAL RULES + PYTHON/JS EXPRESSION + MANUAL CHECKS)
   ============================================================================ */

function renderVisualRuleDropdowns() {
  const row = document.getElementById("newRuleRow");
  if (!row) return;
  row.innerHTML = "";
  for (const f of APP_STATE.factors) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.alignItems = "center";
    wrap.style.gap = "0.3rem";
    const opts = [`<option value="*">Any ${f.name}</option>`]
      .concat(f.levels.map(l => `<option value="${l}">${f.name} == "${l}"</option>`))
      .join("");
    wrap.innerHTML = `<select data-rule-factor="${f.name}" style="font-size:0.78rem;">${opts}</select>`;
    row.appendChild(wrap);
  }
}

function addVisualRule() {
  const selects = document.querySelectorAll("[data-rule-factor]");
  const conditions = {};
  selects.forEach(s => {
    if (s.value !== "*") conditions[s.getAttribute("data-rule-factor")] = s.value;
  });
  if (Object.keys(conditions).length === 0) {
    alert("Select at least one specific factor level to create an exclusion rule.");
    return;
  }
  APP_STATE.visualRules.push({ id: Date.now() + Math.random(), conditions });
  renderActiveVisualRules();
  refreshCandidatePreview();
}

function removeVisualRule(id) {
  APP_STATE.visualRules = APP_STATE.visualRules.filter(r => r.id !== id);
  renderActiveVisualRules();
  refreshCandidatePreview();
}

function clearAllRules() {
  APP_STATE.visualRules = [];
  APP_STATE.manualDisallowedKeys.clear();
  document.getElementById("customConstraintExpr").value = "";
  renderActiveVisualRules();
  refreshCandidatePreview();
}

function allowAllManualRows() {
  APP_STATE.manualDisallowedKeys.clear();
  refreshCandidatePreview();
}

function renderActiveVisualRules() {
  const list = document.getElementById("activeRulesList");
  if (APP_STATE.visualRules.length === 0) {
    list.innerHTML = `<div style="font-size:0.8rem; color:var(--text-muted);">No visual exclusion rules defined.</div>`;
    return;
  }
  list.innerHTML = APP_STATE.visualRules.map((r, i) => {
    const desc = Object.entries(r.conditions).map(([k, v]) => `<code>row["${k}"] == "${v}"</code>`).join(" AND ");
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-input); padding:0.45rem 0.75rem; border-radius:6px; border:1px solid var(--border); font-size:0.82rem;">
        <span><strong>Rule #${i + 1}:</strong> Disallow when ${desc}</span>
        <button class="btn-icon" style="height:24px; width:24px;" onclick="removeVisualRule(${r.id})">&times;</button>
      </div>
    `;
  }).join("");
}

function compileCustomExpression(exprStr) {
  const trimmed = (exprStr || "").trim();
  const statusEl = document.getElementById("exprStatusMsg");
  if (!trimmed) {
    if (statusEl) {
      statusEl.textContent = "Expression valid (No custom expression active).";
      statusEl.style.color = "var(--success)";
    }
    return () => false;
  }
  let jsExpr = trimmed
    .replace(/^return\s+/i, "")
    .replace(/\band\b/g, "&&")
    .replace(/\bor\b/g, "||")
    .replace(/\bnot\b/g, "!")
    .replace(/\bTrue\b/g, "true")
    .replace(/\bFalse\b/g, "false");
  try {
    const fn = new Function("row", `return Boolean(${jsExpr});`);
    const sampleRow = {};
    APP_STATE.factors.forEach(f => sampleRow[f.name] = f.levels[0]);
    fn(sampleRow);
    if (statusEl) {
      statusEl.textContent = `Active filter compiled: ${jsExpr}`;
      statusEl.style.color = "var(--success)";
    }
    return fn;
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Syntax Warning: ${err.message}`;
      statusEl.style.color = "var(--danger)";
    }
    return () => false;
  }
}

function rowKey(rowObj) {
  return APP_STATE.factors.map(f => `${f.name}:${rowObj[f.name]}`).join("|");
}

function evaluateRowDisallowed(rowObj, customFn) {
  const key = rowKey(rowObj);
  const byManual = APP_STATE.manualDisallowedKeys.has(key);
  const byVisual = APP_STATE.visualRules.some(r =>
    Object.entries(r.conditions).every(([fName, val]) => rowObj[fName] === val)
  );
  let byExpr = false;
  try { byExpr = Boolean(customFn(rowObj)); } catch (_) { byExpr = false; }
  return {
    disallowed: byManual || byVisual || byExpr,
    reasons: [
      byManual ? "Manual Checkbox" : null,
      byVisual ? "Visual Rule" : null,
      byExpr ? "Custom Expression" : null
    ].filter(Boolean)
  };
}

function generateFullCartesianRows() {
  const fNames = APP_STATE.factors.map(f => f.name);
  const fLevels = APP_STATE.factors.map(f => f.levels);
  const prod = cartesianProduct(fLevels);
  return prod.map(comb => {
    const obj = {};
    fNames.forEach((n, i) => obj[n] = comb[i]);
    return obj;
  });
}

function toggleManualCandidateRow(key, checked) {
  if (!checked) APP_STATE.manualDisallowedKeys.add(key);
  else APP_STATE.manualDisallowedKeys.delete(key);
  refreshCandidatePreview();
}

function refreshCandidatePreview() {
  const allRows = generateFullCartesianRows();
  const exprFn = compileCustomExpression(document.getElementById("customConstraintExpr")?.value || "");
  let disallowedCount = 0;

  const headEl = document.getElementById("candidateTableHead");
  const bodyEl = document.getElementById("candidateTableBody");
  const fNames = APP_STATE.factors.map(f => f.name);

  if (headEl) {
    headEl.innerHTML = `<tr>
      <th>Allow</th>
      <th>#</th>
      ${fNames.map(n => `<th>${n}</th>`).join("")}
      <th>Status / Constraint Source</th>
    </tr>`;
  }

  const rowsHtml = [];
  allRows.forEach((r, idx) => {
    const key = rowKey(r);
    const ev = evaluateRowDisallowed(r, exprFn);
    if (ev.disallowed) disallowedCount++;
    const isManualAllowed = !APP_STATE.manualDisallowedKeys.has(key);
    const statusBadge = ev.disallowed
      ? `<span class="pill pill-danger">Disallowed (${ev.reasons.join(", ")})</span>`
      : `<span class="pill pill-ok">Feasible</span>`;

    rowsHtml.push(`<tr>
      <td><input type="checkbox" ${isManualAllowed ? "checked" : ""} onchange="toggleManualCandidateRow('${key.replace(/'/g, "\\'")}', this.checked)"></td>
      <td class="mono">${idx + 1}</td>
      ${fNames.map(n => `<td class="mono">${r[n]}</td>`).join("")}
      <td>${statusBadge}</td>
    </tr>`);
  });

  if (bodyEl) bodyEl.innerHTML = rowsHtml.join("");
  const totalEl = document.getElementById("totalCartCount");
  if (totalEl) totalEl.textContent = allRows.length;
  const badgeEl = document.getElementById("disallowedBadge");
  if (badgeEl) badgeEl.textContent = disallowedCount;
}

/* ============================================================================
   8. MAIN SIZING ENGINE CONTROLLER & NARRATIVE GENERATOR
   ============================================================================ */

function readConfigurationFromUI() {
  const EFFORT_CONFIG = {
    TEST:   { restarts: 2,  mc_main: 150,  mc_search: 100, mc_plot: 100, exchange_passes: 4 },
    DRAFT:  { restarts: 4,  mc_main: 500,  mc_search: 100, mc_plot: 100, exchange_passes: 8 },
    NORMAL: { restarts: 10, mc_main: 2000, mc_search: 250, mc_plot: 200, exchange_passes: 12 },
    HIGH:   { restarts: 25, mc_main: 5000, mc_search: 500, mc_plot: 500, exchange_passes: 20 }
  };

  const effortKey = document.getElementById("COMPUTATIONAL_EFFORT").value;
  const eff = EFFORT_CONFIG[effortKey] || EFFORT_CONFIG.DRAFT;

  const factorsDict = {};
  APP_STATE.factors.forEach(f => { factorsDict[f.name] = [...f.levels]; });

  const diffs = document.getElementById("DIFFS_TO_DETECT").value
    .split(",").map(v => parseFloat(v.trim())).filter(v => !isNaN(v) && v > 0);
  const snrs = document.getElementById("SNR_VALUES").value
    .split(",").map(v => parseFloat(v.trim())).filter(v => !isNaN(v) && Math.abs(v) > 0);

  const blockFactorVal = document.getElementById("BLOCKING_FACTOR").value || null;
  const blockSizeRaw = parseInt(document.getElementById("BLOCK_SIZE").value, 10);
  const searchStartRaw = parseInt(document.getElementById("SEARCH_START_N").value, 10);

  let optMode = document.getElementById("OPTIMIZATION_MODE").value;
  const forceFF = document.getElementById("FORCE_FULL_FACTORIAL").checked;
  if (forceFF) optMode = "REPLICATE";

  return {
    OPTIMIZATION_MODE: optMode,
    RESPONSE_TYPE: document.getElementById("RESPONSE_TYPE").value,
    P0: parseFloat(document.getElementById("P0").value),
    DIFFS_TO_DETECT: diffs,
    SNR_VALUES: snrs,
    TEST_SIDEDNESS: document.getElementById("TEST_SIDEDNESS").value,
    FACTORS: factorsDict,
    INTERACTION_ORDER: parseInt(document.getElementById("INTERACTION_ORDER").value, 10),
    BLOCKING_FACTOR: blockFactorVal,
    BLOCK_SIZE: isNaN(blockSizeRaw) ? null : blockSizeRaw,
    FORCE_FULL_FACTORIAL: forceFF,
    TARGET_POWER: parseFloat(document.getElementById("TARGET_POWER").value),
    ALPHA: parseFloat(document.getElementById("ALPHA").value),
    MULTIPLICITY_METHOD: document.getElementById("MULTIPLICITY_METHOD").value,
    USE_CONSERVATIVE_MC_BOUND: document.getElementById("USE_CONSERVATIVE_MC_BOUND").checked,
    MC_CONFIDENCE: parseFloat(document.getElementById("MC_CONFIDENCE").value),
    MAX_ALLOWABLE_RUNS: parseInt(document.getElementById("MAX_ALLOWABLE_RUNS").value, 10) || 2000,
    SEARCH_START_N: isNaN(searchStartRaw) ? null : searchStartRaw,
    COARSE_SEARCH_STEP: parseInt(document.getElementById("COARSE_SEARCH_STEP").value, 10) || 18,
    FINE_SEARCH_STEP: parseInt(document.getElementById("FINE_SEARCH_STEP").value, 10) || 1,
    MC_SCREEN_MARGIN: 0.03,
    MC_SEARCH_STEP: parseInt(document.getElementById("MC_SEARCH_STEP").value, 10) || 6,
    MC_REFINE_EXACT_N: document.getElementById("MC_REFINE_EXACT_N").checked,
    PLOT_POINTS: parseInt(document.getElementById("PLOT_POINTS").value, 10) || 12,
    MATRIX_SIZING_VALUE: parseFloat(document.getElementById("MATRIX_SIZING_VALUE").value) || 0.20,
    COMPUTATIONAL_EFFORT: effortKey,
    APPLY_PLOT_SMOOTHING: document.getElementById("APPLY_PLOT_SMOOTHING").checked,
    RANDOM_SEED: parseInt(document.getElementById("RANDOM_SEED").value, 10) || 42,
    N_RESTARTS: eff.restarts,
    N_SIMS_MAIN: eff.mc_main,
    N_SIMS_SEARCH: eff.mc_search,
    N_SIMS_PLOT: eff.mc_plot,
    MAX_EXCHANGE_PASSES: eff.exchange_passes
  };
}

function getInteractionLabel(order) {
  if (order === 1) return "Main Effects";
  if (order === 2) return "Main Effects and Two-Way Interactions";
  return `Main Effects Through ${order}-Way Interactions`;
}

function blockMultiplier(cfg) {
  if (!cfg.BLOCKING_FACTOR) return 1;
  return cfg.FACTORS[cfg.BLOCKING_FACTOR].length;
}

function alignToBlock(cfg, n, roundUp = true) {
  const mult = blockMultiplier(cfg);
  if (n <= 0) return mult;
  if (n % mult === 0) return Math.floor(n);
  return roundUp ? Math.ceil(n / mult) * mult : Math.floor(n / mult) * mult;
}

function selectBaseBlockSize(cfg, problem) {
  if (cfg.FORCE_FULL_FACTORIAL) return problem.candidateCount;
  const minEst = alignToBlock(cfg, problem.pParams + 1);
  if (cfg.BLOCKING_FACTOR && cfg.BLOCK_SIZE) {
    const req = cfg.FACTORS[cfg.BLOCKING_FACTOR].length * cfg.BLOCK_SIZE;
    return Math.max(minEst, alignToBlock(cfg, req));
  }
  return minEst;
}

function generateStockNarrative(cfg, threshN, totalN, baseBlockSize, repeats, nDisallowed, interactionLabel, val, achievedPower) {
  const sideStr = cfg.TEST_SIDEDNESS === "larger"
    ? "one-sided (greater than)"
    : cfg.TEST_SIDEDNESS === "smaller"
    ? "one-sided (less than)"
    : "two-sided";

  let narrative = "";
  if (cfg.RESPONSE_TYPE === "PROPORTIONAL") {
    narrative = `THRESHOLD BASELINE: The test team can determine if the system meets the threshold proportion of ${cfg.P0} using a ${sideStr} test with a target power of ${(cfg.TARGET_POWER * 100).toFixed(0)}% and a significance level (α) of ${cfg.ALPHA} after collecting ${Math.round(threshN)} representative baseline samples. `;
  } else {
    narrative = `THRESHOLD BASELINE: The test team can determine if the system meets a continuous threshold with a Signal-to-Noise Ratio (SNR) of ${val} using a ${sideStr} test with a target power of ${(cfg.TARGET_POWER * 100).toFixed(0)}% and a significance level (α) of ${cfg.ALPHA} after collecting ${Math.round(threshN)} representative baseline samples. `;
  }

  narrative += `\n\nMULTIVARIATE DOE: To evaluate ${interactionLabel} across the operational envelope `;
  if (achievedPower && achievedPower >= (cfg.TARGET_POWER - 0.005)) {
    narrative += `with at least ${(cfg.TARGET_POWER * 100).toFixed(0)}% power, `;
  } else {
    const pct = achievedPower ? (achievedPower * 100).toFixed(1) : "0.0";
    narrative += `(constrained to a maximum budget of ${cfg.MAX_ALLOWABLE_RUNS} runs, achieving ${pct}% maximum power), `;
  }

  if (cfg.OPTIMIZATION_MODE === "ITERATIVE") {
    narrative += `an iterative D-optimal design consisting of ${Math.round(totalN)} total flight test runs is required.`;
  } else {
    narrative += `a ${baseBlockSize}-run D-optimal base block was mathematically generated. To meet the statistical power requirements, this base block is replicated ${Number(repeats.toFixed(2))} times, resulting in a recommended test matrix of ${Math.round(totalN)} total runs.`;
  }

  if (cfg.BLOCKING_FACTOR) {
    narrative += ` The matrix explicitly enforces blocking across '${cfg.BLOCKING_FACTOR}' to ensure balanced execution and statistically isolate block-to-block variance.`;
  } else {
    narrative += ` The matrix is unblocked.`;
  }

  if (cfg.RESPONSE_TYPE === "PROPORTIONAL") {
    narrative += ` This test size allows the team to reliably distinguish a true system proportion of ${val} from the ${cfg.P0} threshold.`;
  } else {
    narrative += ` (Note: An SNR of ${val} represents the ratio of the detectable signal to the system's inherent standard deviation).`;
  }

  if (nDisallowed > 0) {
    narrative += ` During generation, ${nDisallowed} physically or operationally impossible factor combinations were constrained and removed from the candidate space.`;
  }

  if (cfg.MAX_ALLOWABLE_RUNS && totalN >= cfg.MAX_ALLOWABLE_RUNS && achievedPower < (cfg.TARGET_POWER - 0.005)) {
    narrative += `\n\n[!] TEST RISK WARNING: Target power of ${(cfg.TARGET_POWER * 100).toFixed(0)}% was NOT achieved within the hard budget limit of ${cfg.MAX_ALLOWABLE_RUNS} runs. Test risk is elevated.`;
  }

  return narrative;
}

function buildAlternatives(cfg) {
  if (cfg.RESPONSE_TYPE === "CONTINUOUS") {
    return cfg.SNR_VALUES.map(v => Math.abs(v));
  }
  const alts = [];
  for (const diff of cfg.DIFFS_TO_DETECT) {
    let p1;
    if (cfg.TEST_SIDEDNESS === "larger") p1 = cfg.P0 + diff;
    else if (cfg.TEST_SIDEDNESS === "smaller") p1 = cfg.P0 - diff;
    else {
      const up = cfg.P0 + diff, dn = cfg.P0 - diff;
      const upValid = up > 0 && up < 1;
      const dnValid = dn > 0 && dn < 1;
      if (upValid && dnValid) p1 = Math.abs(up - 0.5) < Math.abs(dn - 0.5) ? up : dn;
      else if (upValid) p1 = up;
      else if (dnValid) p1 = dn;
      else throw new Error(`Difference ${diff} creates invalid two-sided alternatives from P0=${cfg.P0}.`);
    }
    if (!(p1 > 0 && p1 < 1)) {
      throw new Error(`Alternative proportion p1=${p1.toFixed(3)} must be strictly between 0 and 1.`);
    }
    alts.push(Number(p1.toFixed(6)));
  }
  return alts;
}

function logLine(msg) {
  APP_STATE.logs.push(msg);
}

function executeEngine() {
  const btn = document.getElementById("runEngineBtn");
  btn.disabled = true;
  btn.innerHTML = `<span>⏳ Running Sizing &amp; Monte Carlo Engine...</span>`;

  setTimeout(() => {
    try {
      APP_STATE.logs = [];
      const cfg = readConfigurationFromUI();
      const allCartRows = generateFullCartesianRows();
      const exprFn = compileCustomExpression(document.getElementById("customConstraintExpr")?.value || "");

      const candidateRows = [];
      for (const r of allCartRows) {
        if (!evaluateRowDisallowed(r, exprFn).disallowed) candidateRows.push(r);
      }
      const nDisallowed = allCartRows.length - candidateRows.length;
      if (candidateRows.length === 0) {
        throw new Error("All candidate combinations were removed by constraints.");
      }

      for (const [fName, lvls] of Object.entries(cfg.FACTORS)) {
        const obs = new Set(candidateRows.map(r => r[fName]));
        for (const l of lvls) {
          if (!obs.has(l)) {
            throw new Error(`Constraints eliminated all rows for level '${l}' in factor '${fName}'.`);
          }
        }
      }

      const dm = buildSumCodedDesignMatrix(candidateRows, cfg.FACTORS, cfg.BLOCKING_FACTOR, cfg.INTERACTION_ORDER);
      const candRank = matrixRank(dm.X_candidate);
      if (candRank < dm.pParams) {
        throw new Error(`Constrained candidate space is rank-deficient (Rank=${candRank}, Parameters=${dm.pParams}). Relax constraints or reduce interaction order.`);
      }

      const problem = {
        candidateRows,
        X_candidate: dm.X_candidate,
        columnNames: dm.columnNames,
        termGroups: dm.termGroups,
        pParams: dm.pParams,
        candidateRank: candRank,
        candidateCount: candidateRows.length,
        nDisallowed,
        formula: dm.formula
      };

      const alternatives = buildAlternatives(cfg);

      logLine("==========================================================================================");
      logLine(`DOE STATISTICAL SIZING ENGINE | Formula: ${problem.formula}`);
      logLine(`Candidate combinations: ${problem.candidateCount} (Disallowed: ${problem.nDisallowed}) | Rank: ${problem.candidateRank}/${problem.pParams}`);
      logLine(`Mode: ${cfg.OPTIMIZATION_MODE} | Response: ${cfg.RESPONSE_TYPE} | Effort: ${cfg.COMPUTATIONAL_EFFORT}`);
      logLine("==========================================================================================");

      let continuousBaseDesign = null;
      if (cfg.OPTIMIZATION_MODE === "REPLICATE" && cfg.RESPONSE_TYPE === "CONTINUOUS") {
        const baseN = selectBaseBlockSize(cfg, problem);
        continuousBaseDesign = generateDOptimalDesign(cfg, problem, baseN, null);
        logLine(`[*] Continuous Replicate Base Block: ${baseN} runs | D-criterion=${continuousBaseDesign.dCriterion.toFixed(4)}`);
      }

      const sharedDesignCache = {};
      const allResults = [];

      for (const altVal of alternatives) {
        const label = cfg.RESPONSE_TYPE === "PROPORTIONAL"
          ? `p0=${cfg.P0.toFixed(2)}, p1=${altVal.toFixed(2)}, |Δ|=${Math.abs(altVal - cfg.P0).toFixed(2)}`
          : `SNR=${altVal.toFixed(2)}`;

        logLine(`\n[*] Evaluating Condition: ${label}`);
        const threshN = thresholdSampleSize(cfg, altVal);

        let conditionBaseDesign = continuousBaseDesign;
        if (cfg.OPTIMIZATION_MODE === "REPLICATE" && cfg.RESPONSE_TYPE === "PROPORTIONAL") {
          const baseN = selectBaseBlockSize(cfg, problem);
          const condWeights = proportionalDesignWeights(problem, cfg.P0, altVal);
          conditionBaseDesign = generateDOptimalDesign(cfg, problem, baseN, condWeights);
          logLine(`    [*] Proportional Replicate Base Block: ${baseN} runs | D-criterion=${conditionBaseDesign.dCriterion.toFixed(4)}`);
        }

        const res = findRequiredDesign(cfg, problem, altVal, conditionBaseDesign, sharedDesignCache);

        const baseBlockSize = conditionBaseDesign ? conditionBaseDesign.designRows.length : res.nRuns;
        const repeats = baseBlockSize > 0 ? res.nRuns / baseBlockSize : 1;

        const narrative = generateStockNarrative(
          cfg, threshN, res.nRuns, baseBlockSize, repeats,
          problem.nDisallowed, getInteractionLabel(cfg.INTERACTION_ORDER),
          altVal, res.achievedPower
        );

        allResults.push({
          label,
          alternative: altVal,
          thresholdN: threshN,
          result: res,
          baseDesign: conditionBaseDesign,
          narrative
        });
      }

      APP_STATE.lastConfig = cfg;
      APP_STATE.lastProblem = problem;
      APP_STATE.lastRunResults = { allResults, sharedDesignCache };

      updateDashboardUI();
      showToast("Sizing & Optimization Complete!");
    } catch (err) {
      alert("Engine Error: " + err.message);
      logLine("[ERROR] " + err.message);
      document.getElementById("engineLogConsole").textContent = APP_STATE.logs.join("\n");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span>⚡ Run Sizing &amp; Optimization Engine</span>`;
    }
  }, 30);
}

function findRequiredDesign(cfg, problem, altVal, baseDesign, sharedDesignCache) {
  let minN = problem.pParams + 1;
  if (cfg.SEARCH_START_N !== null) minN = Math.max(minN, cfg.SEARCH_START_N);
  minN = alignToBlock(cfg, minN, true);

  let maxN = alignToBlock(cfg, cfg.MAX_ALLOWABLE_RUNS, false);
  if (maxN < minN) throw new Error("MAX_ALLOWABLE_RUNS is below minimum estimable N.");

  const coarseStep = alignToBlock(cfg, Math.max(1, cfg.COARSE_SEARCH_STEP));
  const fineStep = alignToBlock(cfg, Math.max(1, cfg.FINE_SEARCH_STEP));
  const mcStep = alignToBlock(cfg, Math.max(1, cfg.MC_SEARCH_STEP));

  const candidateWeights = cfg.RESPONSE_TYPE === "PROPORTIONAL"
    ? proportionalDesignWeights(problem, cfg.P0, altVal)
    : null;

  const altKey = altVal.toFixed(8);
  const mcCache = {};

  function getDesign(nRuns) {
    const key = `${cfg.RESPONSE_TYPE}|${altKey}|${cfg.OPTIMIZATION_MODE}|${nRuns}`;
    if (!sharedDesignCache[key]) {
      sharedDesignCache[key] = cfg.OPTIMIZATION_MODE === "ITERATIVE"
        ? generateDOptimalDesign(cfg, problem, nRuns, candidateWeights)
        : replicatedDesign(baseDesign, nRuns);
    }
    return sharedDesignCache[key];
  }

  function approxPower(nRuns) {
    const design = getDesign(nRuns);
    if (design.singular) return { power: 0.0, termPower: {}, design };
    const res = cfg.RESPONSE_TYPE === "CONTINUOUS"
      ? continuousOmnibusPower(cfg, design.X, problem.termGroups, altVal)
      : proportionalApproximatePower(cfg, design.X, problem.termGroups, cfg.P0, altVal);
    return { power: res.minPower, termPower: res.termPower, design };
  }

  function runMC(nRuns, nSims) {
    const k = `${nRuns}_${nSims}`;
    if (mcCache[k]) return mcCache[k];
    const design = getDesign(nRuns);
    const seed = cfg.RANDOM_SEED + 1000000 + nRuns * 1000 + nSims + Math.floor(altVal * 100000);
    const rng = new SeededRNG(seed);
    const out = proportionalMcPower(cfg, design.X, problem.termGroups, cfg.P0, altVal, nSims, rng);
    mcCache[k] = out;
    return out;
  }

  logLine(`    [*] Search range: N=${minN} to N=${maxN} | coarse=${coarseStep} | fine=${fineStep} | MC step=${mcStep}`);

  let coarseHitN = null;
  let priorCoarseN = minN;
  for (let n = minN; n <= maxN; n += coarseStep) {
    const { power } = approxPower(n);
    logLine(`    [~] Coarse N=${String(n).padStart(4)} | approx. minimum power=${(power * 100).toFixed(1)}%`);
    if (power >= cfg.TARGET_POWER) {
      coarseHitN = n;
      break;
    }
    priorCoarseN = n;
  }

  let approxThresholdN = null;
  if (coarseHitN !== null) {
    const fineStart = alignToBlock(cfg, Math.max(minN, priorCoarseN));
    const fineEnd = alignToBlock(cfg, coarseHitN);
    for (let n = fineStart; n <= fineEnd; n += fineStep) {
      const { power } = approxPower(n);
      if (power >= cfg.TARGET_POWER) {
        approxThresholdN = n;
        logLine(`    [.] Fine search hit at N=${n} | approx. power=${(power * 100).toFixed(1)}%`);
        break;
      }
    }
  }

  if (cfg.RESPONSE_TYPE === "CONTINUOUS") {
    if (approxThresholdN !== null) {
      const { power, termPower, design } = approxPower(approxThresholdN);
      return {
        nRuns: approxThresholdN,
        design,
        achievedPower: power,
        termPower,
        termMcDetails: {},
        budgetLimited: false,
        candidateWeights
      };
    }
    const { power, termPower, design } = approxPower(maxN);
    return {
      nRuns: maxN,
      design,
      achievedPower: power,
      termPower,
      termMcDetails: {},
      budgetLimited: true,
      candidateWeights
    };
  }

  if (approxThresholdN === null) {
    logLine(`    [!] Approximate target power not reached within budget. Running MC at N=${maxN}...`);
    const fbDesign = getDesign(maxN);
    const fbMC = runMC(maxN, cfg.N_SIMS_MAIN);
    return {
      nRuns: maxN,
      design: fbDesign,
      achievedPower: fbMC.minPower,
      termPower: fbMC.termPower,
      termMcDetails: fbMC.termDetails,
      budgetLimited: true,
      candidateWeights
    };
  }

  let mcStartN = approxThresholdN;
  const mcTrigger = Math.max(0.05, cfg.TARGET_POWER - cfg.MC_SCREEN_MARGIN);
  while (mcStartN <= maxN && approxPower(mcStartN).power < mcTrigger) {
    mcStartN += mcStep;
  }
  if (mcStartN > maxN) mcStartN = maxN;

  let gridPassN = null;
  let gridPassResult = null;

  for (let n = mcStartN; n <= maxN; n += mcStep) {
    const { power: scrPwr, design } = approxPower(n);
    const mcScr = runMC(n, cfg.N_SIMS_SEARCH);
    logLine(`        [MC Screen] N=${String(n).padStart(4)} | approx=${(scrPwr * 100).toFixed(1)}% | MC screen=${(mcScr.minPower * 100).toFixed(1)}%`);

    if (meetsMcRequirement(cfg, mcScr.minPower, mcScr.termDetails)) {
      const mcVer = runMC(n, cfg.N_SIMS_MAIN);
      logLine(`        [MC Verify] N=${String(n).padStart(4)} | verified power=${(mcVer.minPower * 100).toFixed(1)}% (${cfg.N_SIMS_MAIN} sims)`);
      if (meetsMcRequirement(cfg, mcVer.minPower, mcVer.termDetails)) {
        gridPassN = n;
        gridPassResult = {
          nRuns: n,
          design,
          achievedPower: mcVer.minPower,
          termPower: mcVer.termPower,
          termMcDetails: mcVer.termDetails,
          budgetLimited: false,
          candidateWeights
        };
        break;
      }
    }
  }

  if (gridPassResult !== null) {
    if (!cfg.MC_REFINE_EXACT_N) return gridPassResult;
    const refineStart = alignToBlock(cfg, approxThresholdN);
    for (let n = refineStart; n <= gridPassN; n += fineStep) {
      const { design } = approxPower(n);
      const mcVer = runMC(n, cfg.N_SIMS_MAIN);
      logLine(`        [MC Refine] N=${String(n).padStart(4)} | verified power=${(mcVer.minPower * 100).toFixed(1)}%`);
      if (meetsMcRequirement(cfg, mcVer.minPower, mcVer.termDetails)) {
        return {
          nRuns: n,
          design,
          achievedPower: mcVer.minPower,
          termPower: mcVer.termPower,
          termMcDetails: mcVer.termDetails,
          budgetLimited: false,
          candidateWeights
        };
      }
    }
    return gridPassResult;
  }

  const fbDesign = getDesign(maxN);
  const fbMC = runMC(maxN, cfg.N_SIMS_MAIN);
  return {
    nRuns: maxN,
    design: fbDesign,
    achievedPower: fbMC.minPower,
    termPower: fbMC.termPower,
    termMcDetails: fbMC.termDetails,
    budgetLimited: true,
    candidateWeights
  };
}

/* ============================================================================
   9. RENDERING DASHBOARD, PLOTS, NARRATIVES & EXPORTS
   ============================================================================ */

function getSelectedRecordIndex() {
  const { allResults } = APP_STATE.lastRunResults;
  const cfg = APP_STATE.lastConfig;
  let bestIdx = 0;
  let bestDiff = Infinity;
  allResults.forEach((rec, i) => {
    const metric = cfg.RESPONSE_TYPE === "PROPORTIONAL"
      ? Math.abs(rec.alternative - cfg.P0)
      : rec.alternative;
    const d = Math.abs(metric - cfg.MATRIX_SIZING_VALUE);
    if (d < bestDiff) {
      bestDiff = d;
      bestIdx = i;
    }
  });
  return bestIdx;
}

function updateDashboardUI() {
  const cfg = APP_STATE.lastConfig;
  const problem = APP_STATE.lastProblem;
  const { allResults, sharedDesignCache } = APP_STATE.lastRunResults;
  const selIdx = getSelectedRecordIndex();
  const selRec = allResults[selIdx];

  document.getElementById("kpiFormula").textContent = problem.formula;
  document.getElementById("kpiModeSub").textContent = `${cfg.RESPONSE_TYPE} | ${cfg.OPTIMIZATION_MODE} | ${cfg.COMPUTATIONAL_EFFORT} Effort`;
  document.getElementById("kpiCandidates").textContent = `${problem.candidateCount} Feasible`;
  document.getElementById("kpiDisallowedSub").textContent = `${problem.nDisallowed} combinations constrained out`;
  document.getElementById("kpiRank").textContent = `${problem.candidateRank} / ${problem.pParams}`;
  const numTerms = Object.keys(problem.termGroups).length;
  document.getElementById("kpiAlphaSub").textContent = `Per-Term α: ${effectiveAlpha(cfg, numTerms).toFixed(4)} (${cfg.MULTIPLICITY_METHOD})`;
  document.getElementById("kpiExportN").textContent = `${selRec.result.nRuns} Runs`;
  document.getElementById("kpiExportCond").textContent = selRec.label;
  document.getElementById("matrixCountBadge").textContent = selRec.result.nRuns;

  const tbody = document.getElementById("summaryTableBody");
  tbody.innerHTML = allResults.map((rec, idx) => {
    const r = rec.result;
    let minLBText = "N/A";
    if (Object.keys(r.termMcDetails).length > 0) {
      const minLB = Math.min(...Object.values(r.termMcDetails).map(d => d.lowerBound));
      minLBText = `${(minLB * 100).toFixed(1)}%`;
    }
    const statusBadge = r.budgetLimited
      ? `<span class="pill pill-danger">Budget Limited</span>`
      : `<span class="pill pill-ok">Target Met</span>`;
    const isSelectedTag = idx === selIdx ? ` <span class="pill pill-info">Selected</span>` : "";
    const termStr = Object.entries(r.termPower)
      .map(([k, v]) => `${k.replace(/C\(([^,]+),\s*Sum\)/g, "$1")}: ${(v * 100).toFixed(1)}%`)
      .join(" | ");

    return `<tr>
      <td class="mono"><strong>${rec.label}</strong>${isSelectedTag}</td>
      <td class="mono">${rec.thresholdN}</td>
      <td class="mono"><strong>${r.nRuns}</strong></td>
      <td class="mono">${(r.achievedPower * 100).toFixed(1)}%</td>
      <td class="mono">${minLBText}</td>
      <td class="mono">${r.design.dCriterion.toFixed(4)}</td>
      <td>${statusBadge}</td>
      <td style="font-size:0.76rem; color:var(--text-muted);">${termStr}</td>
      <td><button class="btn-secondary" onclick="exportConditionCSV(${idx})">CSV</button></td>
    </tr>`;
  }).join("");

  const narSel = document.getElementById("narrativeConditionSelect");
  const matSel = document.getElementById("matrixScenarioSelect");
  const optsHtml = allResults.map((r, i) => `<option value="${i}" ${i === selIdx ? "selected" : ""}>${r.label} (${r.result.nRuns} runs)</option>`).join("");
  narSel.innerHTML = optsHtml;
  matSel.innerHTML = optsHtml;

  renderSelectedNarrative();
  renderMatrixTab();
  drawDualPowerPlots(cfg, problem, allResults, sharedDesignCache);
  document.getElementById("engineLogConsole").textContent = APP_STATE.logs.join("\n");
}

function renderSelectedNarrative() {
  if (!APP_STATE.lastRunResults) return;
  const idx = parseInt(document.getElementById("narrativeConditionSelect").value, 10) || 0;
  const rec = APP_STATE.lastRunResults.allResults[idx];
  const r = rec.result;
  const cfg = APP_STATE.lastConfig;

  let diagBlock = `\n\n--- TERM-LEVEL POWER & DIAGNOSTICS (${rec.label}) ---\n`;
  for (const [tName, pwr] of Object.entries(r.termPower)) {
    const det = r.termMcDetails[tName];
    if (det) {
      diagBlock += `• ${tName}: Est. Power = ${(pwr * 100).toFixed(1)}% | ${Math.round(cfg.MC_CONFIDENCE * 100)}% Wilson LB = ${(det.lowerBound * 100).toFixed(1)}% | Fit Failures = ${det.fitFailures}/${det.nSims} (${det.scenarioType})\n`;
    } else {
      diagBlock += `• ${tName}: Omnibus Power = ${(pwr * 100).toFixed(1)}%\n`;
    }
  }
  document.getElementById("narrativeOutput").textContent = rec.narrative + diagBlock;
}

function renderMatrixTab() {
  if (!APP_STATE.lastRunResults) return;
  const idx = parseInt(document.getElementById("matrixScenarioSelect").value, 10) || 0;
  const rec = APP_STATE.lastRunResults.allResults[idx];
  const r = rec.result;
  const fNames = Object.keys(APP_STATE.lastConfig.FACTORS);

  document.getElementById("matKpiCond").textContent = rec.label;
  document.getElementById("matKpiRuns").textContent = `${r.nRuns} Runs`;
  document.getElementById("matKpiPower").textContent = `${(r.achievedPower * 100).toFixed(1)}%`;
  document.getElementById("matKpiDCrit").textContent = r.design.dCriterion.toFixed(4);

  document.getElementById("runMatrixTableHead").innerHTML = `<tr><th>Run_Order</th>${fNames.map(f => `<th>${f}</th>`).join("")}</tr>`;
  document.getElementById("runMatrixTableBody").innerHTML = r.design.designRows.map((row, i) => `
    <tr>
      <td class="mono">${i + 1}</td>
      ${fNames.map(f => `<td class="mono">${row[f]}</td>`).join("")}
    </tr>
  `).join("");

  const countsMap = new Map();
  for (const row of r.design.designRows) {
    const k = fNames.map(f => row[f]).join("||");
    countsMap.set(k, (countsMap.get(k) || 0) + 1);
  }
  const sortedEntries = [...countsMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  document.getElementById("allocationTableHead").innerHTML = `<tr>${fNames.map(f => `<th>${f}</th>`).join("")}<th>Allocated Runs</th><th>Share</th></tr>`;
  document.getElementById("allocationTableBody").innerHTML = sortedEntries.map(([k, cnt]) => {
    const vals = k.split("||");
    const pct = ((cnt / r.nRuns) * 100).toFixed(1);
    return `<tr>
      ${vals.map(v => `<td class="mono">${v}</td>`).join("")}
      <td class="mono"><strong>${cnt}</strong></td>
      <td class="mono">${pct}%</td>
    </tr>`;
  }).join("");
}

function randomizeDisplayedMatrix() {
  if (!APP_STATE.lastRunResults) return;
  const idx = parseInt(document.getElementById("matrixScenarioSelect").value, 10) || 0;
  const rows = APP_STATE.lastRunResults.allResults[idx].result.design.designRows;
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = rows[i]; rows[i] = rows[j]; rows[j] = tmp;
  }
  renderMatrixTab();
  showToast("Physical execution order randomized (allocation counts preserved)!");
}

/* ============================================================================
   10. HIGH-RESOLUTION DUAL CANVAS POWER CURVE RENDERER
   ============================================================================ */

function drawDualPowerPlots(cfg, problem, allResults, sharedDesignCache) {
  const canvas = document.getElementById("powerCanvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  const palette = ["#0284c7", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0d9488"];
  const blockText = cfg.BLOCKING_FACTOR ? `Blocked by ${cfg.BLOCKING_FACTOR}` : "Unblocked";

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 15px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(
    `${cfg.RESPONSE_TYPE} Response Power Analysis — ${getInteractionLabel(cfg.INTERACTION_ORDER)} | ${blockText} | ${cfg.OPTIMIZATION_MODE} Design`,
    W / 2, 24
  );

  const threshSeries = [];
  const factSeries = [];

  allResults.forEach((rec, sIdx) => {
    const color = palette[sIdx % palette.length];
    const altVal = rec.alternative;
    const threshN = rec.thresholdN;
    const factN = rec.result.nRuns;

    if (Number.isFinite(threshN)) {
      const maxT = Math.max(Math.ceil(threshN * 1.5), 20);
      const pts = [];
      for (let n = 2; n <= maxT; n++) {
        pts.push({ x: n, y: thresholdPowerAtN(cfg, altVal, n) });
      }
      threshSeries.push({ label: rec.label, color, targetN: threshN, pts });
    }

    const plotStart = alignToBlock(cfg, problem.pParams + 1);
    const plotEnd = Math.max(factN + 3 * blockMultiplier(cfg), problem.pParams + 12);
    const xSet = new Set();
    for (let i = 0; i < cfg.PLOT_POINTS; i++) {
      const raw = Math.round(plotStart + (i / (cfg.PLOT_POINTS - 1)) * (plotEnd - plotStart));
      xSet.add(alignToBlock(cfg, Math.max(plotStart, raw)));
    }
    xSet.add(factN);
    const xVals = [...xSet].sort((a, b) => a - b);

    const fPts = [];
    for (const n of xVals) {
      const key = `PLOT|${cfg.RESPONSE_TYPE}|${altVal.toFixed(8)}|${cfg.OPTIMIZATION_MODE}|${n}`;
      if (!sharedDesignCache[key]) {
        sharedDesignCache[key] = cfg.OPTIMIZATION_MODE === "ITERATIVE"
          ? generateDOptimalDesign(cfg, problem, n, rec.result.candidateWeights)
          : replicatedDesign(rec.baseDesign, n);
      }
      const d = sharedDesignCache[key];
      let pwr = 0.0;
      if (!d.singular) {
        pwr = cfg.RESPONSE_TYPE === "CONTINUOUS"
          ? continuousOmnibusPower(cfg, d.X, problem.termGroups, altVal).minPower
          : proportionalApproximatePower(cfg, d.X, problem.termGroups, cfg.P0, altVal).minPower;
      }
      fPts.push({ x: n, y: pwr });
    }

    if (cfg.APPLY_PLOT_SMOOTHING && fPts.length >= 3) {
      let maxSoFar = 0;
      for (const p of fPts) {
        if (p.y > maxSoFar) maxSoFar = p.y;
        p.y = maxSoFar;
      }
      const sm = fPts.map((p, i) => {
        if (i === 0 || i === fPts.length - 1) return p.y;
        return 0.25 * fPts[i - 1].y + 0.5 * p.y + 0.25 * fPts[i + 1].y;
      });
      fPts.forEach((p, i) => p.y = sm[i]);
    }

    factSeries.push({ label: rec.label, color, targetN: factN, pts: fPts });
  });

  drawSingleSubplot(ctx, {
    x0: 62, y0: 54, w: 480, h: 330,
    title: "One-Sample Threshold Power",
    series: threshSeries,
    targetPower: cfg.TARGET_POWER
  });

  drawSingleSubplot(ctx, {
    x0: 625, y0: 54, w: 480, h: 330,
    title: "Factorial-Model Omnibus Power",
    series: factSeries,
    targetPower: cfg.TARGET_POWER
  });
}

function drawSingleSubplot(ctx, opts) {
  const { x0, y0, w, h, title, series, targetPower } = opts;

  let minX = Infinity, maxX = -Infinity;
  series.forEach(s => s.pts.forEach(p => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }));
  if (!Number.isFinite(minX)) { minX = 2; maxX = 20; }
  if (maxX <= minX) maxX = minX + 10;

  const mapX = x => x0 + ((x - minX) / (maxX - minX)) * w;
  const mapY = y => y0 + h - (Math.max(0, Math.min(1.05, y)) / 1.05) * h;

  ctx.fillStyle = "#1e293b";
  ctx.font = "bold 13px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, x0 + w / 2, y0 - 10);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  for (let p = 0; p <= 1.0; p += 0.2) {
    const py = mapY(p);
    ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x0 + w, py); ctx.stroke();
    ctx.fillStyle = "#475569";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText((p * 100).toFixed(0) + "%", x0 - 7, py + 4);
  }

  const xTicks = 6;
  for (let i = 0; i <= xTicks; i++) {
    const xv = Math.round(minX + (i / xTicks) * (maxX - minX));
    const px = mapX(xv);
    ctx.beginPath(); ctx.moveTo(px, y0); ctx.lineTo(px, y0 + h); ctx.stroke();
    ctx.fillStyle = "#475569";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(xv), px, y0 + h + 16);
  }

  ctx.strokeStyle = "#94a3b8";
  ctx.strokeRect(x0, y0, w, h);

  ctx.fillStyle = "#1e293b";
  ctx.font = "bold 12px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Total Runs (N)", x0 + w / 2, y0 + h + 36);

  ctx.save();
  ctx.translate(x0 - 42, y0 + h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("Statistical Power", 0, 0);
  ctx.restore();

  const ty = mapY(targetPower);
  ctx.save();
  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 1.8;
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(x0, ty); ctx.lineTo(x0 + w, ty); ctx.stroke();
  ctx.restore();

  series.forEach(s => {
    if (s.targetN >= minX && s.targetN <= maxX) {
      const vx = mapX(s.targetN);
      ctx.save();
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.3;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(vx, y0); ctx.lineTo(vx, y0 + h); ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    s.pts.forEach((pt, idx) => {
      const px = mapX(pt.x), py = mapY(pt.y);
      if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.fillStyle = s.color;
    s.pts.forEach(pt => {
      ctx.beginPath();
      ctx.arc(mapX(pt.x), mapY(pt.y), 3, 0, 2 * Math.PI);
      ctx.fill();
    });
  });

  const legItems = [
    ...series.map(s => ({ text: `${s.label} (N=${s.targetN})`, color: s.color, dash: false })),
    { text: `Target Power (${(targetPower * 100).toFixed(0)}%)`, color: "#ef4444", dash: true }
  ];
  const legW = 215, legH = legItems.length * 18 + 10;
  const lx = x0 + w - legW - 8, ly = y0 + h - legH - 8;
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fillRect(lx, ly, legW, legH);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.strokeRect(lx, ly, legW, legH);

  legItems.forEach((it, i) => {
    const iy = ly + 14 + i * 18;
    ctx.save();
    ctx.strokeStyle = it.color;
    ctx.lineWidth = 2;
    if (it.dash) ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(lx + 8, iy - 3); ctx.lineTo(lx + 26, iy - 3); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#1e293b";
    ctx.font = "10.5px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(it.text, lx + 32, iy);
  });
}

/* ============================================================================
   11. ONE-CLICK COPY & DOWNLOAD HELPERS (CSV & PNG)
   ============================================================================ */

function copyNarrativeText() {
  const txt = document.getElementById("narrativeOutput").textContent;
  navigator.clipboard.writeText(txt).then(() => showToast("TEMP Narrative copied to clipboard!"));
}

function copyEngineLog() {
  const txt = document.getElementById("engineLogConsole").textContent;
  navigator.clipboard.writeText(txt).then(() => showToast("Engine log copied to clipboard!"));
}

function downloadPlotPNG() {
  const canvas = document.getElementById("powerCanvas");
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = "DOE_Power_Curve.png";
  a.click();
  showToast("Downloaded DOE_Power_Curve.png!");
}

function buildCSVContentForRecord(rec) {
  const cfg = APP_STATE.lastConfig;
  const problem = APP_STATE.lastProblem;
  const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
  const fNames = Object.keys(cfg.FACTORS);

  const metadata = [
    "# ==============================================================================",
    "# DEPARTMENT OF WAR - TEST AND EVALUATION DESIGN EXPORT",
    `# Date Generated: ${nowStr}`,
    `# Response Type: ${cfg.RESPONSE_TYPE}`,
    `# Condition: ${rec.label}`,
    `# Optimization Mode: ${cfg.OPTIMIZATION_MODE}`,
    `# Formula: ${problem.formula}`,
    `# Target Power: ${cfg.TARGET_POWER.toFixed(3)}`,
    `# Achieved Minimum Omnibus Power: ${rec.result.achievedPower.toFixed(4)}`,
    `# Alpha: ${cfg.ALPHA}`,
    `# Multiplicity Method: ${cfg.MULTIPLICITY_METHOD}`,
    `# Blocking Factor: ${cfg.BLOCKING_FACTOR || "None"}`,
    `# Computational Effort: ${cfg.COMPUTATIONAL_EFFORT}`,
    `# Monte Carlo Conservative Bound Enabled: ${cfg.USE_CONSERVATIVE_MC_BOUND}`,
    `# Monte Carlo One-Sided Wilson Confidence: ${cfg.MC_CONFIDENCE}`,
    "# Proportional Threshold Method:",
    "#   Original Code 2 NormalIndPower / proportion_effectsize calculation",
    "# Proportional Factorial Design:",
    "#   Robust local logistic D-optimality using X'W X",
    "# Proportional Factorial Test:",
    "#   Binomial GLM likelihood-ratio omnibus effect test",
    "# Multi-Level Factor Rule:",
    "#   Midpoint-centered least-favorable coded-coefficient alternative",
    "# =============================================================================="
  ].join("\n");

  const header = ["Run_Order", ...fNames].join(",");
  const rows = rec.result.design.designRows.map((r, i) =>
    [i + 1, ...fNames.map(f => `"${String(r[f]).replace(/"/g, '""')}"`)].join(",")
  );
  return metadata + "\n" + header + "\n" + rows.join("\n") + "\n";
}

function triggerCSVDownload(csvText, filename) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Downloaded ${filename}!`);
}

function exportConditionCSV(idx) {
  if (!APP_STATE.lastRunResults) return;
  const rec = APP_STATE.lastRunResults.allResults[idx];
  const csv = buildCSVContentForRecord(rec);
  triggerCSVDownload(csv, `DOE_Optimized_Run_Matrix_${idx + 1}.csv`);
}

function downloadSelectedCSV() {
  if (!APP_STATE.lastRunResults) return;
  const selIdx = getSelectedRecordIndex();
  exportConditionCSV(selIdx);
}

function downloadActiveMatrixCSV() {
  if (!APP_STATE.lastRunResults) return;
  const idx = parseInt(document.getElementById("matrixScenarioSelect").value, 10) || 0;
  exportConditionCSV(idx);
}

window.addEventListener("DOMContentLoaded", () => {
  renderFactorsEditor();
  renderActiveVisualRules();
  showToast("DOE Sizing & Optimization Engine Ready!");
});