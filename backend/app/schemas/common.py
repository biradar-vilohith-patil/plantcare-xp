def to_dict(row) -> dict:
    """Serialise a SQLAlchemy row to a plain dict (UUID/datetime are encoded by FastAPI)."""
    return {column.name: getattr(row, column.name) for column in row.__table__.columns}