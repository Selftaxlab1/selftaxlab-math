// 校验站点页面里的 JS 是否与参考向量同值（不依赖浏览器）
// 用法：node verify_pages.js [site_src_dir]
//   site_src_dir 默认 ../_site_src（即 selftaxlab.com 的页面源码目录）。
//   若你只有本 repo，可先把站点的四个 .html 计算页拷进该目录再运行。
const fs = require('fs');
const path = require('path');

const DIR = process.argv[2] || path.join(__dirname, '..', '_site_src');

function loadPage(file, scriptIndex) {
  const html = fs.readFileSync(path.join(DIR, file), 'utf8');
  const blocks = [...html.matchAll(/<script(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]);
  return blocks[scriptIndex];
}

// 假 DOM：按 id 取值，记录 textContent
function makeDom(values) {
  const store = {};
  for (const [k, v] of Object.entries(values)) store[k] = { value: v, textContent: '', innerHTML: '', style: {} };
  return {
    getElementById: id => {
      if (!store[id]) store[id] = { value: '', textContent: '', innerHTML: '', style: {} };
      return store[id];
    },
    _store: store,
  };
}

function run(js, values) {
  const dom = makeDom(values);
  const tail = `
;return { calc: typeof calc === 'function' ? calc : null,
          TAX_YEAR: typeof TAX_YEAR !== 'undefined' ? TAX_YEAR : null,
          TAX_YEARS: typeof TAX_YEARS !== 'undefined' ? TAX_YEARS : null };`;
  const fn = new Function('document', js + tail);
  const o = fn(dom);
  if (typeof o.calc !== 'function') throw new Error('calc not found');
  o.calc();
  const out = {};
  for (const [k, v] of Object.entries(dom._store)) if (v.textContent) out[k] = v.textContent;
  return { out, store: dom._store, TAX_YEAR: o.TAX_YEAR, TAX_YEARS: o.TAX_YEARS };
}

let fails = 0;
function check(label, got, want) {
  const ok = String(got).trim() === String(want).trim();
  if (!ok) fails++;
  console.log(`${ok ? '  OK ' : '  ** FAIL'}  ${label}: got ${got}  want ${want}`);
}

// ---------- 0. 常量时效（发布前红灯）----------
// 规则：页面算的是哪一年，就必须真的还在那一年。跨年且没有完整的新年常量 → 直接判失败，
// 不许上线。2027 只有 SSA 工资基数，IRS 那几项等 Rev. Proc.，所以 2027 现在是「不完整」。
console.log('\n0. 常量时效检查（跨年红灯）');
const TODAY_YEAR = new Date().getFullYear();
const PAGES = [
  ['tax-bracket-calculator.html', loadPage('tax-bracket-calculator.html', 0), { ti: 50000, filing: 'single' }],
  ['1099-vs-w2-calculator.html', loadPage('1099-vs-w2-calculator.html', 0), { gross: 80000, salary: 80000, filing: 'single' }],
  ['quarterly-tax-estimator.html', loadPage('quarterly-tax-estimator.html', 0), { profit: 60000, w2: 0, filing: 'single' }],
  ['self-employment-tax-calculator.html', loadPage('self-employment-tax-calculator.html', 0), { profit: 60000, w2: 0, filing: 'single' }],
  ['freelance-hourly-rate-calculator.html', loadPage('freelance-hourly-rate-calculator.html', 0), { target: 60000, expenses: 5000, hours: 1600, filing: 'single' }],
];
for (const [name, js, defaults] of PAGES) {
  const meta = run(js, defaults);
  if (meta.TAX_YEAR === null) { fails++; console.log(`  ** FAIL  ${name}: 找不到 TAX_YEAR`); continue; }
  if (TODAY_YEAR > meta.TAX_YEAR) {
    fails++;
    console.log(`  ** FAIL  ${name}: 页面算 ${meta.TAX_YEAR} 年，今天已是 ${TODAY_YEAR} — ` +
      `先把 ${TODAY_YEAR} 的常量补齐再把 TAX_YEAR 改过去，否则不许上线`);
  } else {
    const nx = meta.TAX_YEARS && meta.TAX_YEARS[meta.TAX_YEAR + 1];
    const state = !nx ? '无下一年' : (nx.brackets ? '下一年已完整' : '下一年仅工资基数（待 IRS 公布，属预期）');
    console.log(`  OK    ${name}: 页面 ${meta.TAX_YEAR} 年 / 今天 ${TODAY_YEAR} → ${state}`);
  }
}

// ---------- A. tax-bracket-calculator ----------
console.log('\nA. tax-bracket-calculator.html');
const aJs = loadPage('tax-bracket-calculator.html', 0);
const A = [
  { ti: 50000, filing: 'single', tax: '$5,752.00', marg: '12%', eff: '11.50%', after: '$44,248.00' },
  { ti: 100000, filing: 'mfj', tax: '$11,504.00', marg: '12%', eff: '11.50%', after: '$88,496.00' },
  { ti: 200000, filing: 'hoh', tax: '$38,787.00', marg: '24%', eff: '19.39%', after: '$161,213.00' },
  { ti: 500000, filing: 'single', tax: '$143,769.25', marg: '35%', eff: '28.75%', after: '$356,230.75' },
];
for (const c of A) {
  const { out } = run(aJs, { ti: c.ti, filing: c.filing });
  console.log(` ti=${c.ti} ${c.filing}`);
  check('tax', out['r-tax'], c.tax);
  check('marginal', out['r-marg'], c.marg);
  check('effective', out['r-eff'], c.eff);
  check('after', out['r-after'], c.after);
}

// ---------- B. 1099-vs-w2-calculator ----------
console.log('\nB. 1099-vs-w2-calculator.html');
const bJs = loadPage('1099-vs-w2-calculator.html', 0);
const B = [
  { gross: 80000, salary: 80000, filing: 'single', se: '$11,303.64', net: '$63,352.53', w2net: '$65,110.00', be: '$82,283.95' },
  { gross: 120000, salary: 120000, filing: 'single', se: '$16,955.46', net: '$91,538.22', w2net: '$93,250.00', be: '$122,462.50' },
  { gross: 200000, salary: 200000, filing: 'mfj', se: '$28,234.30', net: '$155,293.52', w2net: '$159,321.00', be: '$205,037.03' },
  { gross: 60000, salary: 60000, filing: 'hoh', se: '$8,477.73', net: '$48,841.60', w2net: '$51,462.00', be: '$63,405.39' },
];
for (const c of B) {
  const { out } = run(bJs, { gross: c.gross, salary: c.salary, filing: c.filing });
  console.log(` gross=${c.gross} salary=${c.salary} ${c.filing}`);
  check('SE tax', out['a-se'], c.se);
  check('1099 keeps', out['a-net'], c.net);
  check('W-2 keeps', out['b-net'], c.w2net);
  check('break-even', out['breakeven'], c.be);
}

// ---------- D. 标准扣除额边界向量（每个身份一条）----------
// gross 取到 AGI 恰好等于该身份的标准扣除额 → 应税所得 0、所得税 0；
// 再加 1 美元 → 应税所得约 0.74，所得税 $0.07。读者按评论者建议补的那组。
// 判别力：若代码把 HoH 读成 single 列，这一行会算出 $805.00 而不是 $0.00；
// MFJ 读成 single 列则是 $1,610.00。MFS 与 single 扣除额同为 16,100，
// 这条无法区分二者（法定同额），只用于补齐身份网格。
console.log('\nD. 标准扣除额边界向量');
const D = [
  { filing: 'single', gross: 17323.89, inc: '$0.00', net: '$14,876.10' },
  { filing: 'single', gross: 17324.89, inc: '$0.07', net: '$14,876.89' },
  { filing: 'hoh',    gross: 25985.84, inc: '$0.00', net: '$22,314.16' },
  { filing: 'hoh',    gross: 25986.84, inc: '$0.07', net: '$22,314.94' },
  { filing: 'mfj',    gross: 34647.79, inc: '$0.00', net: '$29,752.21' },
  { filing: 'mfj',    gross: 34648.79, inc: '$0.07', net: '$29,753.00' },
  { filing: 'mfs',    gross: 17323.89, inc: '$0.00', net: '$14,876.10' },
];
for (const c of D) {
  const { out } = run(bJs, { gross: c.gross, salary: 0, filing: c.filing });
  console.log(` gross=${c.gross} ${c.filing}`);
  check('income tax', out['a-inc'], c.inc);
  check('1099 keeps', out['a-net'], c.net);
}

// ---------- E. 附加医保税门槛分支（每个身份的门槛各一条）----------
// 门槛 statutory 不随通胀：single/hoh 200k、mfj 250k、mfs 125k。
// 这次把 SE 页 threshold 从硬编码三元式改成 ADDL[filing]，必须锁住这条分支：
// 若误读成 single 的 20 万门槛，mfs/mfj 两行会分别算出 $0.00 / $527.22 而非真值。
console.log('\nE. 附加医保税门槛向量（self-employment-tax-calculator）');
const seJs = loadPage('self-employment-tax-calculator.html', 0);
const E = [
  // profit 使 NE=profit*0.9235 越过该身份门槛；w2=0
  { profit: 140000, filing: 'mfs',    addl: '$38.61',  total: '$19,819.98', wrong: '$0.00' },   // 门槛125k
  { profit: 280000, filing: 'mfj',    addl: '$77.22',  total: '$30,454.04', wrong: '$527.22' }, // 门槛250k
  { profit: 232000, filing: 'single', addl: '$128.27', total: '$29,219.58', wrong: '$128.27' }, // 门槛200k（基准）
];
for (const c of E) {
  const { out } = run(seJs, { profit: c.profit, w2: 0, filing: c.filing });
  console.log(` profit=${c.profit} ${c.filing}`);
  check('addl medicare', out['r-addl'], c.addl);
  check('SE total',      out['r-total'], c.total);
}

// ---------- F. freelance-hourly-rate-calculator（2026-11-28 新页，#239 批准）----------
// 反解页：输入目标到手+开销+计费小时 → 解所需毛收入/时薪/W-2 等价工资。
// 向量先由 Python 参考实现算出（net==target 自检过），再锁进这里。
// 判别力（$400 门槛对）：target=350 行 NE<400 → 无 SE 税，gross=target 整；
// 若代码忽略门槛，该行会解出 ≈$407.55 而非 $350.00。
console.log('\nF. freelance-hourly-rate-calculator.html');
const fJs = loadPage('freelance-hourly-rate-calculator.html', 0);
const F = [
  { target: 60000, expenses: 5000, hours: 1600, filing: 'single', gross: '$80,643.15', rate: '$50.40/hr', se: '$10,688.04', qbi: '$10,839.83', inc: '$4,955.12', w2: '$72,736.32' },
  { target: 100000, expenses: 10000, hours: 1800, filing: 'single', gross: '$142,172.80', rate: '$78.98/hr', se: '$18,675.42', qbi: '$21,347.02', inc: '$13,497.38', w2: '$129,822.97' },
  { target: 80000, expenses: 8000, hours: 1500, filing: 'mfj', gross: '$107,303.60', rate: '$71.54/hr', se: '$14,031.15', qbi: '$12,017.61', inc: '$5,272.45', w2: '$94,138.15' },
  { target: 50000, expenses: 3000, hours: 1000, filing: 'hoh', gross: '$64,505.42', rate: '$64.51/hr', se: '$8,690.44', qbi: '$6,602.04', inc: '$2,814.98', w2: '$58,180.46' },
  { target: 500, expenses: 0, hours: 500, filing: 'single', gross: '$582.27', rate: '$1.16/hr', se: '$82.27', qbi: '$0.00', inc: '$0.00', w2: '$541.42' },
  { target: 350, expenses: 0, hours: 500, filing: 'single', gross: '$350.00', rate: '$0.70/hr', se: '$0.00', qbi: '$0.00', inc: '$0.00', w2: '$378.99' },
];
for (const c of F) {
  const { out } = run(fJs, { target: c.target, expenses: c.expenses, hours: c.hours, filing: c.filing });
  console.log(` target=${c.target} exp=${c.expenses} hrs=${c.hours} ${c.filing}`);
  check('gross', out['r-gross'], c.gross);
  check('rate', out['r-rate'], c.rate);
  check('SE tax', out['r-se'], c.se);
  check('QBI', out['r-qbi'], c.qbi);
  check('income tax', out['r-inc'], c.inc);
  check('W-2 equiv', out['r-w2'], c.w2);
  check('net check', out['r-net'], fmt2(c.target));
}
function fmt2(n){ return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
