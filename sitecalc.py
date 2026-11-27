# -*- coding: utf-8 -*-
"""selftaxlab 新增页面的参考实现（Python 侧），用于生成并核验测试向量。
与站内 JS 同一套公式：2026 联邦税级（Rev. Proc. 2025-32）、SS 工资基数 184,500、SE 因子 0.9235。
只做算术，不做判断。
用法：python _mt/sitecalc.py   （打印全部测试向量）
"""

# ── 税年常量：唯一来源。2027 只有 SSA 工资基数（2026-10 公布），
#    IRS 那几项故意留空，pick_year() 会抛错而不是悄悄借用 2026 的数。
TAX_YEARS = {
    2026: dict(
        ss_wage_base=184500,
        se_factor=0.9235,
        ss_rate=0.124, med_rate=0.029, addl_rate=0.009,
        addl_medicare={'single': 200000, 'hoh': 200000, 'mfj': 250000, 'mfs': 125000},
        std_ded={'single': 16100, 'hoh': 24150, 'mfj': 32200, 'mfs': 16100},
        brackets={
            'single': [(12400, .10), (50400, .12), (105700, .22), (201775, .24), (256225, .32), (640600, .35), (float('inf'), .37)],
            'hoh':    [(17700, .10), (67450, .12), (105700, .22), (201750, .24), (256200, .32), (640600, .35), (float('inf'), .37)],
            'mfj':    [(24800, .10), (100800, .12), (211400, .22), (403550, .24), (512450, .32), (768700, .35), (float('inf'), .37)],
            'mfs':    [(12400, .10), (50400, .12), (105700, .22), (201775, .24), (256225, .32), (384350, .35), (float('inf'), .37)],
        },
    ),
    2027: dict(ss_wage_base=192300, se_factor=0.9235,
               ss_rate=0.124, med_rate=0.029, addl_rate=0.009),
}
TAX_YEAR = 2026
REQUIRED = ('brackets', 'std_ded', 'addl_medicare', 'se_factor', 'ss_wage_base', 'ss_rate', 'med_rate', 'addl_rate')


def pick_year(y):
    c = TAX_YEARS.get(y)
    if not c:
        raise KeyError(f'No tax constants for {y}')
    missing = [k for k in REQUIRED if not c.get(k)]
    if missing:
        raise KeyError(f'Tax constants incomplete for {y}: {", ".join(missing)}')
    return c


_C = pick_year(TAX_YEAR)
BRACKETS = _C['brackets']
STD_DED = _C['std_ded']
SE_FACTOR = _C['se_factor']
SS_BASE = _C['ss_wage_base']
SS_RATE, MED_RATE, ADDL_RATE = _C['ss_rate'], _C['med_rate'], _C['addl_rate']
ADDL = _C['addl_medicare']


def income_tax(ti, status):
    tax, lower, detail = 0.0, 0.0, []
    for cap, rate in BRACKETS[status]:
        if ti > lower:
            amt = min(ti, cap) - lower
            tax += amt * rate
            detail.append((lower, cap, rate, amt, amt * rate))
            lower = cap
        else:
            break
    return tax, detail


def se_tax(profit, w2=0.0, status='single'):
    ne = profit * SE_FACTOR
    if ne < 400:
        return dict(ne=ne, ss=0.0, med=0.0, addl=0.0, total=0.0, ded=0.0)
    ss = min(ne, max(0.0, SS_BASE - w2)) * SS_RATE
    med = ne * MED_RATE
    addl = max(0.0, (ne + w2) - ADDL[status]) * ADDL_RATE
    total = ss + med + addl
    return dict(ne=ne, ss=ss, med=med, addl=addl, total=total, ded=0.5 * (ss + med))


def qbi_simple(profit, ti_pre_qbi):
    """简化口径：min(20% QBI, 20% taxable income before QBI)；不含 SSTB 相位与工资限制。"""
    return max(0.0, min(0.2 * profit, 0.2 * ti_pre_qbi))


def net_1099(gross, status='single'):
    se = se_tax(gross, 0.0, status)
    agi = gross - se['ded']
    ti_pre = max(0.0, agi - STD_DED[status])
    qbi = qbi_simple(gross, ti_pre)
    ti = max(0.0, ti_pre - qbi)
    it, _ = income_tax(ti, status)
    return dict(se=se['total'], ded=se['ded'], agi=agi, qbi=qbi, ti=ti, inc=it,
                total=se['total'] + it, net=gross - se['total'] - it)


def net_w2(salary, status='single'):
    ss = min(salary, SS_BASE) * 0.062
    med = salary * 0.0145
    addl = max(0.0, salary - ADDL[status]) * ADDL_RATE
    fica = ss + med + addl
    ti = max(0.0, salary - STD_DED[status])
    it, _ = income_tax(ti, status)
    return dict(fica=fica, ti=ti, inc=it, total=fica + it, net=salary - fica - it)


def scorp(profit, salary, status='single', payroll_cost=0.0):
    salary = min(salary, profit)
    ss_w = min(salary, SS_BASE)
    fica_ee = ss_w * 0.062 + salary * 0.0145
    fica_er = ss_w * 0.062 + salary * 0.0145
    addl_ee = max(0.0, salary - ADDL[status]) * ADDL_RATE
    total = fica_ee + fica_er + addl_ee
    flow = profit - salary - fica_er - payroll_cost
    return dict(fica_ee=fica_ee, fica_er=fica_er, addl=addl_ee, total=total, flow=flow)


def breakeven_1099(target_net, status='single'):
    lo, hi = 0.0, target_net * 3 + 200000
    for _ in range(200):
        mid = (lo + hi) / 2
        if net_1099(mid, status)['net'] < target_net:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def boundary_gross(status):
    """年毛收入取多少，AGI 恰好等于该身份的标准扣除额（所得税应为 0）。
    前提：净自雇所得 < SS 基数、≥400，所以 0.5×(12.4%+2.9%) 是常数。"""
    return round(STD_DED[status] / (1 - SE_FACTOR * 0.5 * (SS_RATE + MED_RATE)), 2)


def _m(x):
    return f'{x:,.2f}'


def main():
    print('=' * 78)
    print('A. 税级表（taxable income -> federal income tax）')
    print('=' * 78)
    for ti, st in [(50000, 'single'), (100000, 'mfj'), (200000, 'hoh'), (500000, 'single'), (40000, 'hoh')]:
        tax, det = income_tax(ti, st)
        marginal = det[-1][2] if det else 0.0
        print(f'  ti={ti:>8,} {st:5} tax={_m(tax):>12}  marginal={marginal:.0%}  effective={tax/ti:.2%}  after={_m(ti-tax):>12}')

    print()
    print('=' * 78)
    print('B. 1099 vs W-2')
    print('=' * 78)
    for g, st in [(80000, 'single'), (120000, 'single'), (200000, 'mfj'), (60000, 'hoh')]:
        a = net_1099(g, st)
        b = net_w2(g, st)
        print(f'  gross={g:>8,} {st:5}')
        print(f'    1099: SE={_m(a["se"]):>10} ded={_m(a["ded"]):>9} QBI={_m(a["qbi"]):>9} inc={_m(a["inc"]):>10} net={_m(a["net"]):>12}')
        print(f'    W-2 : FICA={_m(b["fica"]):>8} inc={_m(b["inc"]):>10} net={_m(b["net"]):>12}')
        print(f'    diff={_m(a["net"]-b["net"]):>12}   breakeven gross={_m(breakeven_1099(b["net"], st)):>12}')

    print()
    print('=' * 78)
    print('C. S-corp vs 独资（只算工资税差，不含州费与会计成本）')
    print('=' * 78)
    for profit, salary, st in [(150000, 80000, 'single'), (200000, 100000, 'single'),
                               (120000, 60000, 'mfj'), (90000, 60000, 'single')]:
        sole = se_tax(profit, 0.0, st)
        s = scorp(profit, salary, st, 0.0)
        save = sole['total'] - s['total']
        print(f'  profit={profit:>8,} salary={salary:>8,} {st:5}')
        print(f'    独资 SE={_m(sole["total"]):>10}（NE={_m(sole["ne"])}）  S-corp FICA={_m(s["total"]):>10}')
        print(f'    工资税差={_m(save):>10}  剩余 flow={_m(s["flow"])}  占利润 {save/profit:.2%}')


    print()
    print('=' * 78)
    print('D. 标准扣除额边界向量（每个身份一条；+$1 看首分税）')
    print('=' * 78)
    for st in ('single', 'hoh', 'mfj', 'mfs'):
        g = boundary_gross(st)
        a = net_1099(g, st)
        b = net_1099(g + 1, st)
        print(f'  {st:6} gross={_m(g):>11} AGI={_m(a["agi"]):>10} taxable={a["ti"]:.2f} '
              f'inc={_m(a["inc"]):>7} keeps={_m(a["net"]):>11}')
        print(f'         +$1  taxable={b["ti"]:.4f} inc={_m(b["inc"]):>7} keeps={_m(b["net"]):>11}')


if __name__ == '__main__':
    main()
