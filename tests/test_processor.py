"""End-to-end: raw notifications -> SQLite ledger, including dedupe and transfers."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

import pytest

from engine import RawNotification, Status
from engine.processor import LedgerProcessor
from engine.store import LedgerStore


@pytest.fixture
def proc(tmp_path) -> LedgerProcessor:
    store = LedgerStore(tmp_path / "ledger.db")
    store.open()
    yield LedgerProcessor(store, owners=["홍길동"])
    store.close()


def _raw(package: str, title: str, body: str, at: str, sub: str | None = None) -> RawNotification:
    return RawNotification(package=package, title=title, text=body, big_text=body, sub_text=sub,
                           post_time=datetime.fromisoformat(at))  # fmt: skip


SMS = "com.samsung.android.messaging"


def test_one_payment_three_notifications(proc: LedgerProcessor) -> None:
    a = proc.process(
        _raw(
            "com.hanaskcard.paycla",
            "(결제) 19,800원",
            "과일가게 / 신용(일시불,1*2*) / 11.07 20:23 / 누적이용금액 1,141,938원",
            "2026-11-07T20:23:05+09:00",
        )
    )
    b = proc.process(_raw("com.samsung.android.spay", "₩19,800 결제 완료", "과일가게", "2026-11-07T20:23:20+09:00"))
    c = proc.process(
        _raw(
            SMS,
            "하나카드결재",
            "[Web발신]\n하나1*2*승인 홍*동 19,800원 일시불 11/07 20:23 과일가게 누적1,141,938원",
            "2026-11-07T20:23:40+09:00",
        )
    )
    assert a.new_transaction
    assert b.merged and b.transaction_id == a.transaction_id
    assert c.merged and c.transaction_id == a.transaction_id
    rows = proc.store.list_transactions(date(2026, 11, 1), date(2026, 11, 30))
    assert len(rows) == 1
    tx = rows[0]
    assert tx["amount"] == 19800
    assert set(tx["source_kinds"]) == {"card_app", "pay_app", "card_sms"}
    assert tx["account_label"] == "하나1*2*"
    assert tx["issuer"] == "하나카드"


def test_identical_repost_ignored(proc: LedgerProcessor) -> None:
    body = "[Web발신]\n현대 사업구매전용 승인\n홍*동\n100,000원 일시불\n11/05 23:24\n네이버파이\n누적1,586,315원"
    outs = [proc.process(_raw(SMS, "1577-6200", body, f"2026-11-05T23:24:{s:02d}+09:00")) for s in (10, 20, 30)]
    assert outs[0].new_transaction
    assert not outs[1].new_transaction and not outs[2].new_transaction
    assert len(proc.store.list_transactions(date(2026, 11, 5), date(2026, 11, 5))) == 1


def test_same_amount_two_purchases(proc: LedgerProcessor) -> None:
    for minute, cum in ((22, "1,122,138"), (23, "1,127,138")):
        proc.process(
            _raw(
                SMS,
                "하나카드결재",
                f"[Web발신]\n하나1*2*승인 홍*동 5,000원 일시불 11/07 20:{minute} 가게 누적{cum}원",
                f"2026-11-07T20:{minute}:30+09:00",
            )
        )
    assert len(proc.store.list_transactions(date(2026, 11, 7), date(2026, 11, 7))) == 2


def test_transfer_pair_between_own_accounts(proc: LedgerProcessor) -> None:
    out = proc.process(_raw("com.kakaobank.channel", "출금 500,000원", "생활비(1111) → 김가게\n잔액 0원", "2026-11-05T06:55:00+09:00"))
    assert out.transaction["kind"] == "expense"
    inn = proc.process(
        _raw("viva.republica.toss", "500,000원 입금", "김가게 → 내 토스뱅크 통장", "2026-11-05T06:56:00+09:00", sub="토스뱅크")
    )
    # same amount out of one account and into another within minutes -> both legs become a transfer
    assert inn.transaction["kind"] == "transfer"
    rows = proc.store.list_transactions(date(2026, 11, 5), date(2026, 11, 5))
    assert {r["kind"] for r in rows} == {"transfer"}
    # the transfer total counts the money once, not once per leg
    day = proc.store.daily_totals(date(2026, 11, 5), date(2026, 11, 5))["2026-11-05"]
    assert day["transfer"] == 500000
    assert day["expense"] == 0 and day["income"] == 0


def test_personal_sms_not_stored(proc: LedgerProcessor) -> None:
    out = proc.process(_raw(SMS, "010-1111-2222", "입금 50,000원 했어요", "2026-11-05T06:55:00+09:00"))
    assert out.status is Status.DROPPED
    assert out.raw_id is None


def test_schedule_dedup(proc: LedgerProcessor) -> None:
    body = "[Web발신]\n[롯데카드]11/16출금예정2,668,841원"
    first = proc.process(_raw(SMS, "롯데카드", body, "2026-11-06T09:46:00+09:00"))
    second = proc.process(_raw(SMS, "롯데카드", body, "2026-11-08T09:46:00+09:00"))
    assert first.schedule_id is not None
    assert second.schedule_id is None
    assert len(proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))) == 1


def test_bill_total_replaces_per_card_notices(proc: LedgerProcessor) -> None:
    # two per-card SMS notices for the same due date, then the combined 알림톡 total
    proc.process(_raw(SMS, "1577-6000", "[Web발신]\n[현대카드] 홍*동님 11/12결제금액 1,009,601원(11/04기준)", "2026-11-05T10:50:00+09:00"))
    proc.process(
        _raw(
            SMS,
            "1577-6000",
            "[Web발신]\n[현대카드] 홍*동님 11/12결제금액 151,910원 연회비10,000원포함(11/04기준)",
            "2026-11-05T10:40:00+09:00",
        )
    )
    total = (
        "[현대카드] 결제예정 금액 사전 안내\n\n홍길동 회원님,\n12일은 현대카드 이용 금액 결제일입니다.\n\n"
        "[결제 정보]\n- 결제금액 : 1,161,511원 (10일 기준)"
    )
    proc.process(_raw("com.kakao.talk", "현대카드", total, "2026-11-10T15:47:12+09:00"))
    rows = proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))
    assert [(r["issuer"], r["amount"], r["due_date"]) for r in rows] == [("현대카드", "1161511", "2026-11-12")]


def test_bill_notices_that_dont_add_up_stay_separate(proc: LedgerProcessor) -> None:
    proc.process(_raw(SMS, "1577-6000", "[Web발신]\n[현대카드] 홍*동님 11/12결제금액 100,000원", "2026-11-05T10:50:00+09:00"))
    proc.process(_raw(SMS, "1577-6000", "[Web발신]\n[현대카드] 홍*동님 11/12결제금액 50,000원", "2026-11-05T10:51:00+09:00"))
    proc.process(_raw(SMS, "1577-6000", "[Web발신]\n[현대카드] 홍*동님 11/12결제금액 70,000원", "2026-11-05T10:52:00+09:00"))
    assert len(proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))) == 3


def test_daily_totals_and_refund(proc: LedgerProcessor) -> None:
    proc.process(
        _raw(
            SMS, "롯데카드", "[Web발신]\n가게\n10,000원 승인\n홍*동 롯데1234\n일시불 11/06 10:00\n누적10,000원", "2026-11-06T10:00:10+09:00"
        )
    )
    proc.process(_raw(SMS, "롯데카드", "[Web발신]\n가게\n3,000원 취소완료\n홍*동 롯데1234\n11/06", "2026-11-06T18:00:00+09:00"))
    totals = proc.store.daily_totals(date(2026, 11, 1), date(2026, 11, 30))
    assert totals["2026-11-06"]["expense"] == 10000
    assert totals["2026-11-06"]["refund"] == 3000
    assert totals["2026-11-06"]["net_expense"] == 7000


def test_category_learning(proc: LedgerProcessor) -> None:
    body = "[Web발신]\n현대 MY BUSINESS 승인\n홍*동\n{amt}원 일시불\n11/09 {t}\n주식회사거래처\n누적{cum}원"
    first = proc.process(_raw(SMS, "1577-6200", body.format(amt="65,140", t="09:50", cum="100,000"), "2026-11-09T09:50:10+09:00"))
    second = proc.process(_raw(SMS, "1577-6200", body.format(amt="1,000", t="10:50", cum="101,000"), "2026-11-09T10:50:10+09:00"))
    assert first.transaction["category"] is None
    proc.edit(first.transaction_id, {"category": "사업비"})
    assert proc.store.get_transaction(second.transaction_id)["category"] == "사업비"
    third = proc.process(_raw(SMS, "1577-6200", body.format(amt="2,000", t="11:50", cum="103,000"), "2026-11-09T11:50:10+09:00"))
    assert third.transaction["category"] == "사업비"


def test_excluded_account_not_counted(proc: LedgerProcessor) -> None:
    proc.process(
        _raw(
            SMS,
            "롯데카드",
            "[Web발신]\n가게\n10,000원 승인\n홍*동 롯데법인1234\n일시불 11/06 10:00\n누적10,000원",
            "2026-11-06T10:00:10+09:00",
        )
    )
    acc = next(a for a in proc.store.list_accounts() if a["label"] == "롯데법인1234")
    proc.store.update_account(acc["id"], include=0, owner_type="business")
    assert proc.store.daily_totals(date(2026, 11, 1), date(2026, 11, 30)) == {}


def test_same_bill_with_new_title_is_not_duplicated(proc: LedgerProcessor) -> None:
    # a row stored by an older version under a generic title, then the same bill reported again
    proc.store.insert_schedule("카카오뱅크", "대출 원리금 납입", Decimal("1725651"), date(2026, 11, 23), None)
    proc.process(
        _raw(
            "com.kakaobank.channel",
            "대출 원리금 1,725,651원  납입 예정",
            "주택담보대출(0000)의 원리금 납입일은 2026.11.23입니다.\n납입예정금액: 1,725,651원",
            "2026-11-16T11:49:47+09:00",
        )
    )
    rows = proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))
    assert [(r["title"], r["amount"]) for r in rows] == [("주택담보대출(0000) 원리금 납입", "1725651")]


def test_own_transfer_arriving_late_pairs_with_income(proc: LedgerProcessor) -> None:
    # the receiving sub account shows only a memo, so it was stored as income first
    inn = proc.process(_raw("viva.republica.toss", "10,000원 입금", "할머니용돈 → 내 토스뱅크 서브 통장", "2026-11-21T11:01:54+09:00"))
    assert inn.transaction["kind"] == "income"
    proc.process(_raw("viva.republica.toss", "10,000원 자동이체", "내 토스뱅크 통장 → 홍길동 (할머니용돈)", "2026-11-21T11:01:54+09:00"))
    rows = proc.store.list_transactions(date(2026, 11, 21), date(2026, 11, 21))
    assert {r["kind"] for r in rows} == {"transfer"}


def test_card_bill_transfer_does_not_pair_with_income(proc: LedgerProcessor) -> None:
    proc.process(_raw("viva.republica.toss", "50,000원 입금", "김친구 → 내 토스뱅크 통장", "2026-11-21T11:00:00+09:00"))
    proc.process(_raw("viva.republica.toss", "요금납부 50,000원 출금", "내 토스뱅크 통장 → 현대카드", "2026-11-21T11:01:00+09:00"))
    kinds = sorted(r["kind"] for r in proc.store.list_transactions(date(2026, 11, 21), date(2026, 11, 21)))
    assert kinds == ["income", "transfer"]


def test_editing_income_to_transfer_keeps_direction(proc: LedgerProcessor) -> None:
    out = proc.process(_raw("viva.republica.toss", "30,000원 입금", "김친구 → 내 토스뱅크 통장", "2026-11-21T11:00:00+09:00"))
    row = proc.edit(out.transaction_id, {"kind": "transfer"})
    assert row["direction"] == "in"
    day = proc.store.daily_totals(date(2026, 11, 21), date(2026, 11, 21))["2026-11-21"]
    assert day["transfer"] == 0  # an incoming leg is not counted as money moved out


def test_bank_account_auto_alias_by_last4_and_toss(proc: LedgerProcessor) -> None:
    # First notification creates 개인사업자통장(3196); regular interest uses 입출금통장(3196)
    proc.process(_raw("com.kakaobank.channel", "출금 10,000원", "개인사업자통장(3196) → 가게\n잔액 50,000원", "2026-11-20T10:00:00+09:00"))
    proc.process(
        _raw("com.kakaobank.channel", "오늘은 정기이자 받는 날!", "입출금통장(3196)에 10원이 입금되었어요.", "2026-11-28T10:45:19+09:00")
    )
    kakao_accs = [a for a in proc.store.list_accounts() if a["issuer"] == "카카오뱅크"]
    assert len(kakao_accs) == 1
    assert kakao_accs[0]["label"] == "카카오뱅크 개인사업자통장(3196)"
    assert kakao_accs[0]["owner_type"] == "business"
    assert kakao_accs[0]["tx_count"] == 2

    # Toss vs TossBank prefix for the same account
    proc.process(_raw("viva.republica.toss", "5,000원 입금", "김친구 → 내 토스뱅크 통장", "2026-11-20T11:00:00+09:00", sub="토스뱅크"))
    proc.process(_raw("viva.republica.toss", "3,000원 출금", "내 토스뱅크 통장 → 카페", "2026-11-20T12:00:00+09:00", sub="토스"))
    toss_accs = [a for a in proc.store.list_accounts() if "토스" in (a["issuer"] or "")]
    assert len(toss_accs) == 1
    assert toss_accs[0]["tx_count"] == 2


def test_manual_account_merge_and_alias_persistence(proc: LedgerProcessor) -> None:
    proc.process(
        _raw(
            SMS, "롯데카드", "[Web발신]\n가게\n10,000원 승인\n홍*동 롯데1234\n일시불 11/06 10:00\n누적10,000원", "2026-11-06T10:00:10+09:00"
        )
    )
    proc.process(
        _raw(
            SMS, "롯데카드", "[Web발신]\n가게\n20,000원 승인\n홍*동 롯데1*3*\n일시불 11/06 11:00\n누적30,000원", "2026-11-06T11:00:10+09:00"
        )
    )
    accs = {a["label"]: a["id"] for a in proc.store.list_accounts()}
    assert proc.store.merge_accounts(accs["롯데1*3*"], accs["롯데1234"])
    remaining = proc.store.list_accounts()
    assert len(remaining) == 1
    assert remaining[0]["label"] == "롯데1234"
    assert remaining[0]["tx_count"] == 2
    # Future notification with the merged alias lands on the target account
    proc.process(
        _raw(
            SMS, "롯데카드", "[Web발신]\n가게\n5,000원 승인\n홍*동 롯데1*3*\n일시불 11/06 12:00\n누적35,000원", "2026-11-06T12:00:10+09:00"
        )
    )
    assert len(proc.store.list_accounts()) == 1
    assert proc.store.list_accounts()[0]["tx_count"] == 3


def test_owner_type_auto_detect_and_filtering(proc: LedgerProcessor) -> None:
    proc.process(
        _raw(
            SMS,
            "1577-6200",
            "[Web발신]\n현대 MY BUSINESS 승인\n홍*동\n50,000원 일시불\n11/09 09:50\n거래처\n누적50,000원",
            "2026-11-09T09:50:10+09:00",
        )
    )
    proc.process(
        _raw(
            SMS,
            "국민카드",
            "[Web발신]\nKB국민카드3368승인\n홍*동님\n12,000원 일시불\n11/09 12:00\n스타벅스\n누적12,000원",
            "2026-11-09T12:00:10+09:00",
        )
    )
    accs = {a["label"]: a["owner_type"] for a in proc.store.list_accounts()}
    assert accs["현대 MY BUSINESS"] == "business"
    assert accs["KB국민카드3368"] == "personal"

    start, end = date(2026, 11, 1), date(2026, 11, 30)
    assert proc.store.daily_totals(start, end, owner_type="business")["2026-11-09"]["net_expense"] == 50000
    assert proc.store.daily_totals(start, end, owner_type="personal")["2026-11-09"]["net_expense"] == 12000
    assert len(proc.store.list_transactions(start, end, owner_type="business")) == 1
    assert len(proc.store.list_transactions(start, end, owner_type="personal")) == 1


def test_schedule_auto_matches_payment_and_manual_toggle(proc: LedgerProcessor) -> None:
    proc.process(_raw(SMS, "1577-6000", "[Web발신]\n[현대카드] 홍*동님 11/12결제금액 19,100원", "2026-11-05T10:50:00+09:00"))
    scheds = proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))
    assert len(scheds) == 1 and scheds[0]["paid_tx_id"] is None

    pay = proc.process(
        _raw("viva.republica.toss", "요금납부 19,100원 출금", "내 토스뱅크 통장 → 현대카드", "2026-11-12T19:06:55+09:00", sub="토스뱅크")
    )
    scheds = proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))
    assert scheds[0]["paid_tx_id"] == pay.transaction_id

    proc.store.set_schedule_paid(scheds[0]["id"], False)
    assert proc.store.list_schedules(date(2026, 11, 1), date(2026, 11, 30))[0]["paid_tx_id"] is None


def test_budgets_crud(proc: LedgerProcessor) -> None:
    assert proc.store.list_budgets() == {}
    proc.store.set_budget("__total__", 2000000)
    proc.store.set_budget("식비", 500000)
    assert proc.store.list_budgets() == {"__total__": 2000000, "식비": 500000}
    proc.store.set_budget("식비", None)
    assert proc.store.list_budgets() == {"__total__": 2000000}
