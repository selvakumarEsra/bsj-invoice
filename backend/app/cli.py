"""Admin CLI — staff accounts are created/reset outside the billing UI (REQ-BSJ-007.A2).

    uv run python -m app.cli create-user cashier03 --name "Fatima" --staff-id EBSJ-ST-003
    uv run python -m app.cli create-user admin02 --name "Clinic manager" --role Admin
    uv run python -m app.cli reset-password cashier02
    uv run python -m app.cli unlock cashier02
    uv run python -m app.cli seed
"""
from __future__ import annotations

import argparse
import getpass
import sys

from sqlmodel import Session, select

from .auth import hash_password
from .db import engine, init_db
from .models import User
from .seed import seed


def _pw(args) -> str:
    if args.password:
        return args.password
    a = getpass.getpass("Password: ")
    if a != getpass.getpass("Repeat: "):
        sys.exit("Passwords do not match.")
    return a


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create-user")
    c.add_argument("username")
    c.add_argument("--name", default=None)
    c.add_argument("--staff-id", default=None)
    c.add_argument("--password", default=None)
    c.add_argument("--role", choices=["Cashier", "Admin"], default="Cashier")
    r = sub.add_parser("reset-password")
    r.add_argument("username")
    r.add_argument("--password", default=None)
    u = sub.add_parser("unlock")
    u.add_argument("username")
    sub.add_parser("seed")
    args = ap.parse_args(argv)

    init_db()
    if args.cmd == "seed":
        seed()
        print("Seeded.")
        return
    with Session(engine) as s:
        user = s.exec(select(User).where(User.username == args.username)).first()
        if args.cmd == "create-user":
            if user:
                sys.exit(f"User {args.username} already exists.")
            s.add(User(username=args.username, staff_id=args.staff_id,
                       display_name=args.name or args.username, role=args.role,
                       password_hash=hash_password(_pw(args))))
        else:
            if not user:
                sys.exit(f"No user {args.username}.")
            if args.cmd == "reset-password":
                user.password_hash = hash_password(_pw(args))
            user.failed_count = 0
            user.locked_until = None
            s.add(user)
        s.commit()
    print("Done.")


if __name__ == "__main__":
    main()
