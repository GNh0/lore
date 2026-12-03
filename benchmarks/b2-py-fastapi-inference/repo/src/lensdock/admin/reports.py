import csv
from datetime import datetime
import os
from pathlib import Path
import re

from sqlalchemy import select

from lensdock.admin.models import ClientApp
from lensdock.core.config import get_settings
from lensdock.core.db import SessionLocal
from lensdock.integrations.meter import fetch_monthly_usage


def write_usage_report(month: str, out_dir: str | Path | None = None) -> Path:
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise ValueError("월 형식은 YYYY-MM 이어야 합니다.")

    target = out_dir if out_dir is not None else get_settings().report_share_dir
    if not target:
        raise RuntimeError("REPORT_SHARE_DIR 설정이 없습니다.")
    target_dir = Path(target)

    year, mon = map(int, month.split("-"))
    start = datetime(year, mon, 1)
    end = datetime(year + 1, 1, 1) if mon == 12 else datetime(year, mon + 1, 1)

    rows = fetch_monthly_usage(start, end)
    with SessionLocal() as db:
        names = dict(db.execute(select(ClientApp.code, ClientApp.name)).all())

    ym = f"{year:04d}{mon:02d}"
    tmp_path = target_dir / f"usage-{ym}.csv.tmp"
    final_path = target_dir / f"usage-{ym}.csv"

    with tmp_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["client_code", "client_name", "model_code", "jobs", "units"])
        for row in rows:
            writer.writerow(
                [
                    row.client_code,
                    names.get(row.client_code, ""),
                    row.model_code,
                    row.jobs,
                    row.units,
                ]
            )

    os.replace(tmp_path, final_path)
    return final_path
