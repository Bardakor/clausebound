"""Tables and sessions. The schema itself is created by the Alembic migrations."""

from collections.abc import AsyncIterator
from datetime import date, datetime
from functools import cache
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import Date, DateTime, ForeignKey, Index, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from clausebound.config import settings


class Base(DeclarativeBase):
    type_annotation_map = {  # noqa: RUF012 - SQLAlchemy reads this as a plain class attribute
        str: Text,
        datetime: DateTime(timezone=True),
        date: Date,
        dict[str, Any]: JSONB,
        list[str]: ARRAY(Text),
    }


class Workspace(Base):
    """A private copy of the demo for one visitor. Deleted with everything in it after a day."""

    __tablename__ = "workspaces"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(index=True)


class Claim(Base):
    __tablename__ = "claims"
    __table_args__ = (UniqueConstraint("workspace_id", "reference"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    reference: Mapped[str]
    member_id: Mapped[str]
    title: Mapped[str]
    submitted_on: Mapped[date]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    status: Mapped[str]
    invoice_text: Mapped[str]
    invoice_sha256: Mapped[str]
    attachments: Mapped[list[str]]
    simulated_outage: Mapped[bool] = mapped_column(default=False)

    runs: Mapped[list["Run"]] = relationship(order_by="Run.number", lazy="raise")
    decision: Mapped["Decision | None"] = relationship(lazy="raise")


class Run(Base):
    __tablename__ = "runs"
    __table_args__ = (
        UniqueConstraint("claim_id", "number"),
        UniqueConstraint("claim_id", "idempotency_key"),
        # Two tabs cannot analyse the same claim at once.
        Index(
            "one_running_run_per_claim",
            "claim_id",
            unique=True,
            postgresql_where=text("status = 'running'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    claim_id: Mapped[UUID] = mapped_column(ForeignKey("claims.id", ondelete="CASCADE"))
    number: Mapped[int]
    idempotency_key: Mapped[str]
    status: Mapped[str]
    provider: Mapped[str]
    mode: Mapped[str]
    corrections: Mapped[dict[str, Any]]
    result: Mapped[dict[str, Any] | None]
    started_at: Mapped[datetime]
    finished_at: Mapped[datetime | None]

    steps: Mapped[list["RunStep"]] = relationship(order_by="RunStep.seq", lazy="raise")


class RunStep(Base):
    """The audit trail. A trigger refuses updates, so a step cannot be rewritten."""

    __tablename__ = "run_steps"

    run_id: Mapped[UUID] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), primary_key=True)
    seq: Mapped[int] = mapped_column(primary_key=True)
    data: Mapped[dict[str, Any]]


class Decision(Base):
    """What a person decided. Kept apart from the recommendation it answers."""

    __tablename__ = "decisions"

    claim_id: Mapped[UUID] = mapped_column(ForeignKey("claims.id", ondelete="CASCADE"), primary_key=True)
    run_id: Mapped[UUID] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    action: Mapped[str]
    amount_cents: Mapped[int]
    reason: Mapped[str]
    decided_at: Mapped[datetime]


class Payment(Base):
    """What has been reimbursed, by benefit. Yearly limits and duplicates are read from here."""

    __tablename__ = "payments"
    __table_args__ = (Index("payments_by_member", "workspace_id", "member_id"),)

    claim_id: Mapped[UUID] = mapped_column(ForeignKey("claims.id", ondelete="CASCADE"), primary_key=True)
    category: Mapped[str] = mapped_column(primary_key=True)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    member_id: Mapped[str]
    claim_reference: Mapped[str]
    provider_registration: Mapped[str]
    service_date: Mapped[date]
    invoice_total_cents: Mapped[int]
    paid_cents: Mapped[int]


class RateLimit(Base):
    __tablename__ = "rate_limits"

    key: Mapped[str] = mapped_column(primary_key=True)
    window_start: Mapped[datetime] = mapped_column(primary_key=True)
    count: Mapped[int]


@cache
def engine() -> AsyncEngine:
    return create_async_engine(
        settings().database_url,
        pool_size=5,
        max_overflow=5,
        pool_pre_ping=True,
        pool_recycle=300,
        hide_parameters=True,  # Keeps invoices out of error logs.
        # Hosted Postgres sits behind a transaction pooler, which cannot keep prepared statements.
        connect_args={"prepare_threshold": None, "connect_timeout": 10},
    )


@cache
def sessions() -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine(), expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with sessions()() as session:
        yield session
