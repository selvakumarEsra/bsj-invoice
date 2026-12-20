from datetime import date

from app import billing


def test_cash_totals():
    t = billing.compute_totals([(1, 150, 0), (1, 100, 0)], "cash", 0)
    assert t.subtotal == 250 and t.self_pay == 250 and t.patient_payable == 250
    assert t.payer_payable == 0 and t.patient_balance == 0


def test_copay_split_matches_design_sample():
    t = billing.compute_totals([(1, 250, 0)], "split", 0, copay_pct=20)
    assert (t.patient_payable, t.payer_payable) == (50, 200)


def test_insurance_direct():
    t = billing.compute_totals([(1, 250, 0)], "insurance", 0)
    assert (t.patient_payable, t.payer_payable) == (0, 250)


def test_vat_and_discount():
    t = billing.compute_totals([(2, 100, 10)], "cash", 5)
    assert t.subtotal == 190 and t.tax == 9.5 and t.patient_payable == 199.5
    assert billing.line_total(1, 10, 50) == 0


def test_amount_in_words():
    assert billing.amount_in_words(250) == "AED Two Hundred Fifty only"
    assert billing.amount_in_words(10.5) == "AED Ten and Fifty Fils only"
    assert billing.amount_in_words(1000) == "AED One Thousand only"
    assert billing.amount_in_words(1234.05) == "AED One Thousand Two Hundred Thirty-Four and Five Fils only"
    assert billing.amount_in_words(0) == "AED Zero only"


def test_numbering():
    assert billing.financial_year(date(2026, 12, 14)) == "26-27"
    assert billing.financial_year(date(2027, 3, 31)) == "26-27"
    assert billing.financial_year(date(2027, 4, 1)) == "27-28"
    assert billing.mpi_for(412) == "EBSJ-PT-00412"
    assert billing.encounter_no("26-27", 981) == "EBSJ/26-27/ENC-00981"
    assert billing.receipt_no("26-27", 1544) == "EBSJ/26-27/ORD/RC-01544"
