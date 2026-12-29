"""SQLAlchemy models mirroring supabase/migrations/0001_schema.sql.

The vector column on knowledge_chunks is written with raw SQL (see app/rag/ingest.py)
so the ORM does not need the pgvector Python package.
"""

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.database.session import Base


def _pk():
    return Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))


def _now():
    return Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


def _user_fk():
    return Column(UUID(as_uuid=True), ForeignKey("auth.users.id", ondelete="CASCADE"), nullable=False)


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(UUID(as_uuid=True), ForeignKey("auth.users.id", ondelete="CASCADE"), primary_key=True)
    email = Column(Text)
    full_name = Column(Text)
    avatar_url = Column(Text)
    created_at = _now()
    updated_at = _now()


class UserSettings(Base):
    __tablename__ = "user_settings"

    id = _pk()
    user_id = _user_fk()
    garden_name = Column(Text)
    bio = Column(Text)
    notify_alerts = Column(Boolean, nullable=False, server_default=text("true"))
    notify_email = Column(Boolean, nullable=False, server_default=text("false"))
    weekly_summary = Column(Boolean, nullable=False, server_default=text("true"))
    appearance = Column(Text, nullable=False, server_default=text("'light'"))
    units = Column(Text, nullable=False, server_default=text("'metric'"))
    created_at = _now()
    updated_at = _now()


class PlantSpecies(Base):
    __tablename__ = "plant_species"

    id = _pk()
    species = Column(Text, nullable=False, unique=True)
    common_name = Column(Text)
    min_soil_moisture = Column(Float)
    max_soil_moisture = Column(Float)
    min_temperature = Column(Float)
    max_temperature = Column(Float)
    min_humidity = Column(Float)
    max_humidity = Column(Float)
    min_light = Column(Float)
    max_light = Column(Float)
    notes = Column(Text)
    created_at = _now()


class Plant(Base):
    __tablename__ = "plants"

    id = _pk()
    user_id = _user_fk()
    name = Column(Text, nullable=False)
    species = Column(Text)
    location = Column(Text)
    image_url = Column(Text)
    care_notes = Column(Text)
    growth_stage = Column(Text, nullable=False, server_default=text("'unknown'"))
    health_status = Column(Text, nullable=False, server_default=text("'unknown'"))
    health_reason = Column(Text)
    last_reading_at = Column(DateTime(timezone=True))
    date_added = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    created_at = _now()
    updated_at = _now()


class Device(Base):
    __tablename__ = "devices"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="SET NULL"))
    device_id = Column(Text, nullable=False, unique=True)
    device_name = Column(Text)
    status = Column(Text, nullable=False, server_default=text("'active'"))
    key_prefix = Column(Text)
    api_key_hash = Column(Text, nullable=False)
    last_seen_at = Column(DateTime(timezone=True))
    last_error = Column(Text)
    last_error_at = Column(DateTime(timezone=True))
    notes = Column(Text)
    created_at = _now()
    updated_at = _now()


class SensorReading(Base):
    __tablename__ = "sensor_readings"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="CASCADE"), nullable=False)
    device_id = Column(Text)
    soil_moisture = Column(Float)
    temperature = Column(Float)
    humidity = Column(Float)
    light_intensity = Column(Float)
    recorded_at = Column(DateTime(timezone=True), nullable=False)
    received_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    source = Column(Text, nullable=False, server_default=text("'device'"))
    quality = Column(Text, nullable=False, server_default=text("'ok'"))
    missing_fields = Column(Text)
    created_at = _now()


class PlantHealthAssessment(Base):
    __tablename__ = "plant_health_assessments"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="CASCADE"), nullable=False)
    reading_id = Column(UUID(as_uuid=True), ForeignKey("sensor_readings.id", ondelete="SET NULL"))
    status = Column(Text, nullable=False)
    summary = Column(Text)
    issues_json = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    used_fallback = Column(Boolean, nullable=False, server_default=text("false"))
    assessed_at = _now()


class PlantAlert(Base):
    __tablename__ = "plant_alerts"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="CASCADE"), nullable=False)
    plant_name = Column(Text)
    alert_type = Column(Text, nullable=False)
    severity = Column(Text, nullable=False)
    message = Column(Text, nullable=False)
    metric = Column(Text)
    observed_value = Column(Float)
    expected_range = Column(Text)
    is_resolved = Column(Boolean, nullable=False, server_default=text("false"))
    resolved_at = Column(DateTime(timezone=True))
    created_at = _now()
    updated_at = _now()


class CareActivity(Base):
    __tablename__ = "care_activities"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="SET NULL"))
    plant_name = Column(Text)
    activity_type = Column(Text, nullable=False)
    description = Column(Text)
    completed_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    xp_awarded = Column(Integer, nullable=False, server_default=text("0"))
    dedupe_key = Column(Text)
    created_at = _now()


class XPTransaction(Base):
    __tablename__ = "xp_transactions"

    id = _pk()
    user_id = _user_fk()
    activity_id = Column(UUID(as_uuid=True), ForeignKey("care_activities.id", ondelete="SET NULL"))
    activity_type = Column(Text)
    plant_id = Column(UUID(as_uuid=True))
    xp_earned = Column(Integer, nullable=False)
    reason = Column(Text)
    dedupe_key = Column(Text)
    created_at = _now()


class Achievement(Base):
    __tablename__ = "achievements"

    id = _pk()
    name = Column(Text, nullable=False, unique=True)
    description = Column(Text)
    xp_requirement = Column(Integer, nullable=False, server_default=text("0"))
    criteria = Column(Text, nullable=False)
    icon = Column(Text)
    sort_order = Column(Integer, nullable=False, server_default=text("0"))
    created_at = _now()


class UserAchievement(Base):
    __tablename__ = "user_achievements"
    __table_args__ = (UniqueConstraint("user_id", "achievement_id"),)

    id = _pk()
    user_id = _user_fk()
    achievement_id = Column(UUID(as_uuid=True), ForeignKey("achievements.id", ondelete="CASCADE"), nullable=False)
    achievement_name = Column(Text)
    earned_at = _now()


class Dataset(Base):
    __tablename__ = "datasets"

    id = _pk()
    user_id = _user_fk()
    name = Column(Text, nullable=False)
    source = Column(Text)
    license = Column(Text)
    file_sha256 = Column(Text)
    row_count = Column(Integer)
    column_count = Column(Integer)
    columns_json = Column(JSONB)
    target_column = Column(Text, nullable=False)
    task_type = Column(Text)
    stats_json = Column(JSONB)
    notes = Column(Text)
    created_at = _now()


class MLModel(Base):
    __tablename__ = "ml_models"
    __table_args__ = (UniqueConstraint("user_id", "version"),)

    id = _pk()
    user_id = _user_fk()
    name = Column(Text, nullable=False)
    version = Column(Integer, nullable=False)
    algorithm = Column(Text, nullable=False)
    algorithm_label = Column(Text)
    task_type = Column(Text, nullable=False)
    target_column = Column(Text, nullable=False)
    feature_names_json = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    metrics_json = Column(JSONB)
    comparison_json = Column(JSONB)
    confusion_json = Column(JSONB)
    artifact_path = Column(Text, nullable=False)
    dataset_id = Column(UUID(as_uuid=True), ForeignKey("datasets.id", ondelete="SET NULL"))
    dataset_name = Column(Text)
    row_count = Column(Integer)
    trained_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    is_active = Column(Boolean, nullable=False, server_default=text("false"))
    notes = Column(Text)
    created_at = _now()


class PlantPrediction(Base):
    __tablename__ = "plant_predictions"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="CASCADE"))
    plant_name = Column(Text)
    model_id = Column(UUID(as_uuid=True), ForeignKey("ml_models.id", ondelete="SET NULL"))
    model_name = Column(Text)
    task_type = Column(Text)
    prediction = Column(Text, nullable=False)
    confidence = Column(Float)
    detail_json = Column(JSONB)
    features_json = Column(JSONB)
    trigger = Column(Text, nullable=False, server_default=text("'manual'"))
    created_at = _now()


class KnowledgeDocument(Base):
    __tablename__ = "knowledge_documents"

    id = _pk()
    user_id = Column(UUID(as_uuid=True), ForeignKey("auth.users.id", ondelete="CASCADE"))
    title = Column(Text, nullable=False)
    source_url = Column(Text)
    species = Column(Text)
    content = Column(Text)
    storage_path = Column(Text)
    license_note = Column(Text)
    created_at = _now()


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"

    id = _pk()
    document_id = Column(UUID(as_uuid=True), ForeignKey("knowledge_documents.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("auth.users.id", ondelete="CASCADE"))
    doc_title = Column(Text)
    source_url = Column(Text)
    species = Column(Text)
    content = Column(Text, nullable=False)
    chunk_index = Column(Integer, nullable=False, server_default=text("0"))
    created_at = _now()


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id = _pk()
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="SET NULL"))
    title = Column(Text)
    created_at = _now()
    updated_at = _now()


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = _pk()
    session_id = Column(UUID(as_uuid=True), ForeignKey("chat_sessions.id", ondelete="CASCADE"), nullable=False)
    user_id = _user_fk()
    plant_id = Column(UUID(as_uuid=True), ForeignKey("plants.id", ondelete="SET NULL"))
    plant_name = Column(Text)
    question = Column(Text, nullable=False)
    answer = Column(Text)
    sources = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    grounded = Column(Boolean, nullable=False, server_default=text("false"))
    retrieval_note = Column(Text)
    created_at = _now()