from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.complaint import ReferenceCounter


def next_complaint_reference(db: Session, now: datetime | None = None) -> str:
    """Generate SWR-YYYY-NNNNN transactionally using a row-locked counter."""
    current = now or datetime.now(timezone.utc)
    year = current.year
    counter = db.execute(
        select(ReferenceCounter).where(ReferenceCounter.year == year).with_for_update()
    ).scalar_one_or_none()
    if counter is None:
        counter = ReferenceCounter(year=year, last_value=0)
        db.add(counter)
        db.flush()
    counter.last_value += 1
    db.flush()
    return f"SWR-{year}-{counter.last_value:05d}"
