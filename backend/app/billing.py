"""Bill maths, amount-in-words and document numbering (REQ-BSJ-005, REQ-BSJ-006)."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal


def r2(v: float) -> float:
    return float(Decimal(str(v)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def line_total(qty: float, rate: float, discount: float) -> float:
    return r2(max(0.0, qty * rate - discount))


@dataclass
class Totals:
    subtotal: float
    deductible: float
    copay: float
    admin_charge: float
    self_pay: float
    tax: float
    payer_payable: float
    patient_payable: float
    paid_now: float
    patient_balance: float
    payer_balance: float

    def as_dict(self) -> dict:
        return self.__dict__.copy()


def compute_totals(
    lines: list[tuple[float, float, float]],
    mode: str,
    vat_rate: float,
    deductible: float = 0.0,
    copay_pct: float = 0.0,
    admin_charge: float = 0.0,
    paid_now: float | None = None,
) -> Totals:
    sub = r2(sum(line_total(q, r, d) for q, r, d in lines))
    tax = r2(sub * vat_rate / 100)
    if mode == "cash":
        ded, cop, adm, self_pay = 0.0, 0.0, 0.0, sub
        payer = 0.0
    else:
        ded = r2(min(deductible, sub))
        cop = r2(min(sub * copay_pct / 100, sub - ded)) if mode == "split" else 0.0
        adm = r2(admin_charge)
        self_pay = 0.0
        payer = r2(sub - ded - cop)
    patient = r2(self_pay + ded + cop + adm + tax)
    paid = patient if paid_now is None else r2(paid_now)
    return Totals(
        subtotal=sub, deductible=ded, copay=cop, admin_charge=adm, self_pay=self_pay,
        tax=tax, payer_payable=payer, patient_payable=patient, paid_now=paid,
        patient_balance=r2(patient - paid), payer_balance=payer,
    )


_ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
         "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
         "Eighteen", "Nineteen"]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _under1000(x: int) -> str:
    s = ""
    if x >= 100:
        s += _ONES[x // 100] + " Hundred"
        x %= 100
        if x:
            s += " "
    if x >= 20:
        s += _TENS[x // 10]
        if x % 10:
            s += "-" + _ONES[x % 10]
    elif x:
        s += _ONES[x]
    return s


def _whole(n: int) -> str:
    parts = []
    if n >= 1_000_000:
        parts.append(_under1000(n // 1_000_000) + " Million")
        n %= 1_000_000
    if n >= 1000:
        parts.append(_under1000(n // 1000) + " Thousand")
        n %= 1000
    if n:
        parts.append(_under1000(n))
    return " ".join(parts)


def amount_in_words(v: float) -> str:
    cents = int(Decimal(str(v)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) * 100)
    whole, fils = divmod(cents, 100)
    s = "AED " + (_whole(whole) or "Zero")
    if fils:
        s += " and " + _under1000(fils) + " Fils"
    return s + " only"


def financial_year(d: date, start_month: int = 4) -> str:
    """'26-27' for any date between April 2026 and March 2027 (start_month=4)."""
    y = d.year if d.month >= start_month else d.year - 1
    return f"{y % 100:02d}-{(y + 1) % 100:02d}"


def mpi_for(seq: int) -> str:
    return f"EBSJ-PT-{seq:05d}"


def encounter_no(fy: str, seq: int) -> str:
    return f"EBSJ/{fy}/ENC-{seq:05d}"


def receipt_no(fy: str, seq: int) -> str:
    return f"EBSJ/{fy}/ORD/RC-{seq:05d}"
