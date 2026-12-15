from sqlalchemy import BigInteger, Integer, JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase


BigIntPK = BigInteger().with_variant(Integer, "sqlite")
JSONColumn = JSON().with_variant(JSONB, "postgresql")


class Base(DeclarativeBase):
    pass
