import hashlib
import math
import os
import re
import secrets
import smtplib
import psycopg
from datetime import date, datetime, time, timedelta, timezone
from email.message import EmailMessage
from urllib.parse import urlparse
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from psycopg.types.json import Jsonb
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

app = FastAPI(title="HeyBrighty", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", "*").split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)


class Venue(BaseModel):
    slug: str
    name: str
    city: str
    description: str
    business_id: str | None = None
    location_id: str | None = None
    category: str | None = None
    price_level: int | None = None
    address: str | None = None
    distance_km: float | None = None
    open_now: bool | None = None


class EmailRequest(BaseModel):
    email: str


class CodeRequest(BaseModel):
    accepted_policy: Literal["pilot-1"] | None = None
    email: str
    code: str


class DemoSessionRequest(BaseModel):
    role: Literal["customer", "business", "employee", "admin"]


class SessionResponse(BaseModel):
    access_token: str
    refresh_token: str
    expires_at: datetime


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str | None = Field(default=None, max_length=100)
    avatar_url: str | None = Field(default=None, max_length=2048)


class PreferencesUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: Literal["fi", "en"] | None = None
    time_zone: str | None = Field(default=None, max_length=64)


class ConsentUpdate(BaseModel):
    purpose: Literal["marketing", "analytics", "ai_personalization"]
    granted: bool
    policy_version: str = Field(min_length=1, max_length=32)
    business_id: UUID | None = None
    program_id: UUID | None = None


class DeviceRegistration(BaseModel):
    platform: Literal["ios", "android"]
    token: str = Field(min_length=16, max_length=4096)


class DeletionConfirmation(BaseModel):
    email_confirmation: str


class BusinessCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    description_fi: str = Field(default="", max_length=2000)
    description_en: str = Field(default="", max_length=2000)
    category: Literal["cafe", "restaurant", "bakery", "salon", "other"] = "other"
    price_level: int | None = Field(default=None, ge=1, le=4)


class BusinessUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    published: bool | None = None
    description_fi: str | None = Field(default=None, max_length=2000)
    description_en: str | None = Field(default=None, max_length=2000)
    category: Literal["cafe", "restaurant", "bakery", "salon", "other"] | None = None
    price_level: int | None = Field(default=None, ge=1, le=4)


class LocationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: str = Field(default="", max_length=250)
    city: str = Field(min_length=1, max_length=100)
    postal_code: str = Field(default="", max_length=20)
    country: str = Field(default="FI", min_length=2, max_length=2)
    time_zone: str = Field(default="Europe/Helsinki", max_length=64)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class LocationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=1, max_length=120)
    address: str | None = Field(default=None, max_length=250)
    city: str | None = Field(default=None, min_length=1, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default=None, min_length=2, max_length=2)
    time_zone: str | None = Field(default=None, max_length=64)
    published: bool | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class OpeningHoursUpdate(BaseModel):
    weekday: int = Field(ge=0, le=6)
    closed: bool
    opens_at: time | None = None
    closes_at: time | None = None


class StaffInvitationRequest(BaseModel):
    email: str
    role: Literal["manager", "staff"]
    location_ids: list[UUID] = Field(default_factory=list, max_length=50)


class StaffInvitationAccept(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class TeamRoleUpdate(BaseModel):
    role: Literal["manager", "staff"]
    location_ids: list[UUID] = Field(default_factory=list, max_length=50)


class OwnershipTransfer(BaseModel):
    new_owner_user_id: UUID
    confirm: bool


class LoyaltyProgramCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    stamp_target: int = Field(ge=2, le=30)
    max_stamps_per_visit: int = Field(default=1, ge=1, le=10)
    reward_title_fi: str = Field(min_length=1, max_length=120)
    reward_title_en: str = Field(min_length=1, max_length=120)
    reward_terms_fi: str = Field(default="", max_length=1000)
    reward_terms_en: str = Field(default="", max_length=1000)
    reward_valid_days: int = Field(default=90, ge=1, le=365)


class LoyaltyProgramUpdate(BaseModel):
    active: bool


class MembershipJoin(BaseModel):
    program_id: UUID
    marketing_consent: bool = False


class ScanTokenCreate(BaseModel):
    purpose: Literal["earn", "redeem"]
    location_id: UUID
    program_id: UUID | None = None
    reward_id: UUID | None = None


class ScanPreviewRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class StampIssueRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)
    purchase_reference: str = Field(min_length=1, max_length=100)
    stamp_count: int = Field(default=1, ge=1, le=10)


class RewardRedeemRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class CampaignCreate(BaseModel):
    business_id: UUID
    title_fi: str = Field(min_length=1, max_length=120)
    title_en: str = Field(min_length=1, max_length=120)
    message_fi: str = Field(min_length=1, max_length=2000)
    message_en: str = Field(min_length=1, max_length=2000)
    offer_fi: str = Field(min_length=1, max_length=1000)
    offer_en: str = Field(min_length=1, max_length=1000)
    audience_type: Literal["all_consented", "inactive"]
    audience_inactive_days: int | None = Field(default=None, ge=1, le=365)
    budget_cents: int | None = Field(default=None, ge=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class CampaignUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title_fi: str | None = Field(default=None, min_length=1, max_length=120)
    title_en: str | None = Field(default=None, min_length=1, max_length=120)
    message_fi: str | None = Field(default=None, min_length=1, max_length=2000)
    message_en: str | None = Field(default=None, min_length=1, max_length=2000)
    offer_fi: str | None = Field(default=None, min_length=1, max_length=1000)
    offer_en: str | None = Field(default=None, min_length=1, max_length=1000)
    audience_type: Literal["all_consented", "inactive"] | None = None
    audience_inactive_days: int | None = Field(default=None, ge=1, le=365)
    budget_cents: int | None = Field(default=None, ge=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class OfferCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title_fi: str = Field(min_length=1,max_length=150)
    title_en: str = Field(min_length=1,max_length=150)
    description_fi: str = Field(min_length=1,max_length=1000)
    description_en: str = Field(min_length=1,max_length=1000)
    days: int = Field(ge=1,le=90)
    confirm: bool


class CampaignApproval(BaseModel):
    version: int = Field(ge=1)
    confirm: bool


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    business_id: UUID | None = None
    conversation_id: UUID | None = None
    locale: Literal["fi", "en"] = "fi"


class AIReportRequest(BaseModel):
    business_id: UUID
    locale: Literal["fi", "en"] = "fi"


class AIFeedbackRequest(BaseModel):
    conversation_id: UUID
    message_id: UUID | None = None
    reason: str = Field(min_length=1, max_length=100)
    details: str = Field(default="", max_length=2000)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def send_code(email: str, code: str) -> None:
    message = EmailMessage()
    message["From"] = "HeyBrighty <no-reply@heybrighty.local>"
    message["To"] = email
    message["Subject"] = "Your HeyBrighty sign-in code"
    message.set_content(
        f"Your HeyBrighty sign-in code is {code}. It expires in 10 minutes.\n"
        "If you did not request this code, ignore this email."
    )
    with smtplib.SMTP(
        os.getenv("MAIL_HOST", "mail"),
        int(os.getenv("MAIL_PORT", "1025")),
        timeout=5,
    ) as smtp:
        smtp.send_message(message)


def send_invitation(email: str, business_name: str, token: str) -> None:
    app_url = os.getenv("PUBLIC_APP_URL", "http://localhost:3000").rstrip("/")
    invite_url = f"{app_url}/invite?token={token}"
    message = EmailMessage()
    message["From"] = "HeyBrighty <no-reply@heybrighty.local>"
    message["To"] = email
    message["Subject"] = f"Invitation to join {business_name} on HeyBrighty"
    message.set_content(
        f"You have been invited to join {business_name} on HeyBrighty.\n"
        f"Open this link to accept within 7 days: {invite_url}\n\n"
        f"Sinut on kutsuttu liittymään yritykseen {business_name} HeyBrightyssä.\n"
        f"Hyväksy kutsu 7 päivän kuluessa: {invite_url}\n"
    )
    with smtplib.SMTP(
        os.getenv("MAIL_HOST", "mail"),
        int(os.getenv("MAIL_PORT", "1025")),
        timeout=5,
    ) as smtp:
        smtp.send_message(message)


def require_business_role(user_id: UUID, business_id: UUID, allowed: set[str]) -> str:
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT r.role
            FROM business.roles r
            JOIN business.accounts b ON b.id=r.business_id
            WHERE r.user_id=%s AND r.business_id=%s AND r.active
              AND b.status='active'
        """, (user_id, business_id)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Business not found")
    if row[0] not in allowed:
        raise HTTPException(status_code=403, detail="You do not have permission for this action")
    return row[0]


def require_platform_role(user_id: UUID, allowed: set[str]) -> str:
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT role FROM operations.platform_roles
            WHERE user_id=%s AND active AND role=ANY(%s)
            ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END LIMIT 1
        """, (user_id, list(allowed))).fetchone()
    if not row:
        raise HTTPException(status_code=403, detail="Platform support access is required")
    return row[0]


def require_location_role(
    db: psycopg.Connection,
    user_id: UUID,
    business_id: UUID,
    location_id: UUID,
    allowed: set[str],
) -> str:
    row = db.execute("""
        SELECT r.role
        FROM business.roles r
        JOIN business.accounts b ON b.id=r.business_id
        JOIN business.locations l ON l.business_id=b.id
        WHERE r.user_id=%s AND r.business_id=%s AND l.id=%s
          AND r.active AND b.status='active'
    """, (user_id, business_id, location_id)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Location not found")
    if row[0] not in allowed:
        raise HTTPException(status_code=403, detail="You do not have permission for this location")
    if row[0] == "staff":
        assigned = db.execute("""
            SELECT 1 FROM business.location_members
            WHERE user_id=%s AND location_id=%s
        """, (user_id, location_id)).fetchone()
        if not assigned:
            raise HTTPException(status_code=403, detail="You are not assigned to this location")
    return row[0]


def slug_base(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:48] or "business"


def validate_time_zone(value: str) -> None:
    try:
        ZoneInfo(value)
    except ZoneInfoNotFoundError as exc:
        raise HTTPException(status_code=422, detail="Unknown time zone") from exc


def write_outbox(
    db: psycopg.Connection,
    event_type: str,
    business_id: UUID | None,
    aggregate_id: str,
    payload: dict,
) -> None:
    db.execute("""
        INSERT INTO operations.outbox_events(
            event_type, business_id, aggregate_id, correlation_id, payload
        )
        VALUES (%s, %s, %s, %s, %s)
    """, (event_type, business_id, aggregate_id, secrets.token_urlsafe(16), Jsonb(_json_safe(payload))))


def record_audit(
    db: psycopg.Connection,
    actor_user_id: UUID | None,
    business_id: UUID | None,
    action: str,
    target_type: str,
    target_id: str | None,
    metadata: dict | None = None,
) -> None:
    db.execute("""
        INSERT INTO operations.audit_events(
            actor_user_id, business_id, action, target_type, target_id, metadata
        )
        VALUES (%s, %s, %s, %s, %s, %s)
    """, (
        actor_user_id, business_id, action, target_type, target_id, Jsonb(_json_safe(metadata or {})),
    ))


def add_inbox(
    db: psycopg.Connection,
    user_id: UUID,
    message_type: str,
    title_fi: str,
    title_en: str,
    body_fi: str,
    body_en: str,
    business_id: UUID | None = None,
    source_type: str | None = None,
    source_id: UUID | None = None,
) -> UUID:
    row = db.execute("""
        INSERT INTO notifications.inbox(
            user_id, message_type, title_fi, title_en, body_fi, body_en,
            business_id, source_type, source_id
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING id
    """, (
        user_id, message_type, title_fi, title_en, body_fi, body_en,
        business_id, source_type, source_id,
    )).fetchone()
    return row[0]


def _json_safe(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    return value


def get_session(authorization: str | None) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in to continue")
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Sign in to continue")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT s.id, s.user_id, s.expires_at, u.email, u.status, s.created_at
            FROM identity.sessions s
            JOIN identity.users u ON u.id=s.user_id
            WHERE s.token_digest=%s
              AND s.revoked_at IS NULL
              AND s.expires_at > now()
              AND u.status='active'
        """, (digest(token),)).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Your session has expired")
    return {
        "session_id": row[0],
        "user_id": row[1],
        "expires_at": row[2],
        "email": row[3],
        "status": row[4],
        "created_at": row[5],
    }


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    return email


def create_code(email: str) -> dict:
    normalized = normalize_email(email)
    code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (normalized,))
        recent = db.execute("""
            SELECT count(*) FROM identity.email_codes
            WHERE email=%s AND created_at > now() - interval '1 hour'
        """, (normalized,)).fetchone()[0]
        if recent >= 5:
            raise HTTPException(status_code=429, detail="Too many codes requested. Try again later.")
        db.execute("""
            UPDATE identity.email_codes
            SET consumed_at=now()
            WHERE email=%s AND consumed_at IS NULL
        """, (normalized,))
        db.execute("""
            INSERT INTO identity.email_codes(email, code_digest, expires_at)
            VALUES (%s, %s, %s)
        """, (normalized, digest(code), expires_at))
    send_code(normalized, code)
    return {"message": "A sign-in code was sent"}


@app.get("/health")
def health():
    try:
        with psycopg.connect(
            os.environ["DATABASE_URL"],
            connect_timeout=3,
            client_encoding="UTF8",
        ) as db:
            db.execute("SELECT 1")
        return {"ok": True, "database": "connected"}
    except Exception:
        return JSONResponse(
            status_code=503,
            content={"ok": False, "database": "unavailable"},
        )


@app.get("/v1/discover", response_model_exclude_none=True)
def discover(
    lang: Literal["fi", "en"] = "fi",
    q: str = Query("", max_length=80),
    city: str | None = Query(default=None, max_length=100),
    category: Literal["cafe", "restaurant", "bakery", "salon", "other"] | None = None,
    price_min: int | None = Query(default=None, ge=1, le=4),
    price_max: int | None = Query(default=None, ge=1, le=4),
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
    radius_km: float = Query(default=25, gt=0, le=100),
    open_now: bool = False,
) -> list[Venue]:
    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must be supplied together")
    if price_min is not None and price_max is not None and price_min > price_max:
        raise HTTPException(status_code=422, detail="Minimum price level exceeds maximum")
    query = q.strip()
    city_query = city.strip() if city else None
    result: list[Venue] = []
    now_utc = datetime.now(timezone.utc)
    with psycopg.connect(
        os.environ["DATABASE_URL"], connect_timeout=3, client_encoding="UTF8"
    ) as db:
        # Legacy directory view remains read-only; it is still database-backed, never a UI fallback.
        if category is None and price_min is None and price_max is None and latitude is None and not open_now:
            legacy = db.execute("""
                SELECT slug, name, city, CASE WHEN %s='fi' THEN fi ELSE en END
                FROM business.directory
                WHERE strpos(lower(name || ' ' || city || ' ' ||
                    CASE WHEN %s='fi' THEN fi ELSE en END), lower(%s)) > 0
                  AND (%s::text IS NULL OR lower(city)=lower(%s))
                ORDER BY name LIMIT 50
            """, (lang, lang, query, city_query, city_query)).fetchall()
            result.extend(Venue(slug=row[0], name=row[1], city=row[2], description=row[3]) for row in legacy)

        clauses = ["b.published", "l.published", "b.status='active'"]
        params: list = [lang]
        if query:
            clauses.append("""
                strpos(lower(b.name || ' ' || l.city || ' ' || l.address ||
                  CASE WHEN %s='fi' THEN b.description_fi ELSE b.description_en END),
                  lower(%s)) > 0
            """)
            params.extend([lang, query])
        if city_query:
            clauses.append("lower(l.city)=lower(%s)")
            params.append(city_query)
        if category:
            clauses.append("b.category=%s")
            params.append(category)
        if price_min is not None:
            clauses.append("b.price_level >= %s")
            params.append(price_min)
        if price_max is not None:
            clauses.append("b.price_level <= %s")
            params.append(price_max)
        venue_rows = db.execute(f"""
            SELECT l.slug, b.name, l.city,
              CASE WHEN %s='fi' THEN COALESCE(NULLIF(b.description_fi, ''), b.description)
                   ELSE COALESCE(NULLIF(b.description_en, ''), b.description) END,
              b.id, l.id, b.category, b.price_level, l.address,
              l.latitude, l.longitude, l.time_zone
            FROM business.accounts b
            JOIN business.locations l ON l.business_id=b.id
            WHERE {" AND ".join(clauses)}
            ORDER BY b.name, l.name LIMIT 200
        """, params).fetchall()
        for row in venue_rows:
            distance = None
            if latitude is not None and longitude is not None:
                if row[9] is None or row[10] is None:
                    continue
                distance = _distance_km(latitude, longitude, row[9], row[10])
                if distance > radius_km:
                    continue
            is_open = _is_open_now(db, row[5], row[11], now_utc)
            if open_now and not is_open:
                continue
            result.append(Venue(
                slug=row[0], name=row[1], city=row[2], description=row[3],
                business_id=str(row[4]), location_id=str(row[5]), category=row[6],
                price_level=row[7], address=row[8], distance_km=round(distance, 2) if distance is not None else None,
                open_now=is_open,
            ))
    if latitude is not None:
        result.sort(key=lambda venue: venue.distance_km if venue.distance_km is not None else math.inf)
    else:
        result.sort(key=lambda venue: venue.name.casefold())
    return result[:50]


def _distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_radius_km = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    a = math.sin(delta_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    return earth_radius_km * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _is_open_now(db: psycopg.Connection, location_id: UUID, time_zone: str, now_utc: datetime) -> bool:
    local_now = now_utc.astimezone(ZoneInfo(time_zone))
    today = local_now.weekday()
    current_time = local_now.time().replace(tzinfo=None)
    hours = db.execute("""
        SELECT weekday, opens_at, closes_at, closed
        FROM business.opening_hours WHERE location_id=%s
    """, (location_id,)).fetchall()
    for weekday, opens_at, closes_at, closed in hours:
        if closed:
            continue
        if opens_at < closes_at and weekday == today and opens_at <= current_time < closes_at:
            return True
        if opens_at > closes_at:
            if weekday == today and current_time >= opens_at:
                return True
            if (weekday + 1) % 7 == today and current_time < closes_at:
                return True
    return False


def public_offers(db, lang, business_id=None):
    rows = db.execute("""
        SELECT o.id, b.id, b.name, CASE WHEN %s='fi' THEN title_fi ELSE title_en END,
               CASE WHEN %s='fi' THEN o.description_fi ELSE o.description_en END, o.ends_at
        FROM marketing.offers o JOIN business.accounts b ON b.id=o.business_id
        WHERE b.published AND b.status='active' AND o.status='active'
          AND o.starts_at<=now() AND (o.ends_at IS NULL OR o.ends_at>now())
          AND (%s::uuid IS NULL OR b.id=%s)
          AND EXISTS (SELECT 1 FROM business.locations l WHERE l.business_id=b.id AND l.published)
        ORDER BY o.ends_at, o.id LIMIT 100
    """, (lang, lang, business_id, business_id)).fetchall()
    return [dict(id=str(r[0]), business_id=str(r[1]), business_name=r[2],
                 title=r[3], description=r[4], ends_at=r[5]) for r in rows]


@app.post("/v1/businesses/{business_id}/offers", status_code=201)
def publish_offer(business_id: UUID, request: OfferCreate, authorization: str | None=Header(default=None)):
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner"})
    if not request.confirm:
        raise HTTPException(status_code=422, detail="Confirm publication")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            INSERT INTO marketing.offers(business_id,title_fi,title_en,description_fi,description_en,
              coupon_code,status,ends_at,created_by)
            VALUES (%s,%s,%s,%s,%s,%s,'active',now()+make_interval(days=>%s),%s)
            RETURNING id,ends_at
        """, (business_id,request.title_fi,request.title_en,request.description_fi,request.description_en,
               secrets.token_urlsafe(12),request.days,session["user_id"])).fetchone()
        record_audit(db,session["user_id"],business_id,"offer.published","offer",str(row[0]))
    return {"id":row[0],"ends_at":row[1]}


@app.get("/v1/public/offers")
def list_public_offers(lang: Literal["fi","en"]="fi"):
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        return public_offers(db, lang)


@app.get("/v1/public/locations/{slug}")
def get_public_location(slug: str, lang: Literal["fi", "en"] = "fi") -> dict:
    with psycopg.connect(
        os.environ["DATABASE_URL"], connect_timeout=3, client_encoding="UTF8"
    ) as db:
        row = db.execute("""
            SELECT b.id, l.id, l.slug, b.name, l.name, l.address, l.city, l.postal_code,
              l.country, l.time_zone, b.category, b.price_level,
              CASE WHEN %s='fi' THEN COALESCE(NULLIF(b.description_fi, ''), b.description)
                   ELSE COALESCE(NULLIF(b.description_en, ''), b.description) END
            FROM business.locations l
            JOIN business.accounts b ON b.id=l.business_id
            WHERE l.slug=%s AND l.published AND b.published AND b.status='active'
        """, (lang, slug)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Public location not found")
        offers = public_offers(db, lang, row[0])
        programs = db.execute("""
            SELECT id,name,stamp_target FROM loyalty.programs
            WHERE business_id=%s AND active ORDER BY name
        """, (row[0],)).fetchall()
        hours = db.execute("""
            SELECT weekday, opens_at, closes_at, closed
            FROM business.opening_hours WHERE location_id=%s ORDER BY weekday
        """, (row[1],)).fetchall()
    return {
        "business_id": str(row[0]), "location_id": str(row[1]), "slug": row[2],
        "business_name": row[3], "location_name": row[4], "address": row[5],
        "city": row[6], "postal_code": row[7], "country": row[8],
        "time_zone": row[9], "category": row[10], "price_level": row[11],
        "description": row[12],
        "offers": offers,
        "programs": [dict(id=str(p[0]), name=p[1], stamp_target=p[2]) for p in programs],
        "opening_hours": [
            {"weekday": item[0], "opens_at": item[1], "closes_at": item[2], "closed": item[3]}
            for item in hours
        ],
    }


@app.post("/v1/auth/codes", status_code=202)
def create_email_code(request: EmailRequest) -> dict:
    return create_code(request.email)


@app.post("/v1/auth/register", status_code=202)
def register(request: EmailRequest) -> dict:
    return create_code(request.email)


@app.post("/v1/auth/login", status_code=202)
def login(request: EmailRequest) -> dict:
    return create_code(request.email)


@app.post("/v1/auth/recovery", status_code=202)
def recover_account(request: EmailRequest) -> dict:
    return create_code(request.email)


@app.post("/v1/demo/session", response_model=SessionResponse)
def create_demo_session(request: DemoSessionRequest) -> SessionResponse:
    if os.getenv("DEMO_MODE") != "1" or os.getenv("APP_ENV") != "demo":
        raise HTTPException(status_code=404, detail="Demo access is unavailable")
    email = {"customer": "demo.customer001@example.test", "business": "demo.owner01@example.test",
             "admin": "demo.admin@example.test", "employee": "demo.employee@example.test"}[request.role]
    token = secrets.token_urlsafe(32)
    refresh = secrets.token_urlsafe(48)
    refresh_until = datetime.now(timezone.utc) + timedelta(days=1)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        user = db.execute("""
            SELECT id FROM identity.users WHERE email=%s AND status='active'
        """, (email,)).fetchone()
        if not user:
            raise HTTPException(status_code=503, detail="Demo data is not initialized")
        db.execute("""
            INSERT INTO identity.sessions(user_id, token_digest, expires_at, refresh_digest, refresh_until)
            VALUES (%s, %s, %s, %s, %s)
        """, (user[0], digest(token), expires_at, digest(refresh), refresh_until))
    return SessionResponse(access_token=token, refresh_token=refresh, expires_at=expires_at)


@app.post("/v1/auth/verify", response_model=SessionResponse)
def verify_email_code(request: CodeRequest) -> SessionResponse:
    email = normalize_email(request.email)
    code = request.code.strip()
    if len(code) != 6 or not code.isdigit():
        raise HTTPException(status_code=422, detail="Enter the 6-digit code")
    failure_status = 401
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT id, code_digest, attempts
            FROM identity.email_codes
            WHERE email=%s
              AND consumed_at IS NULL
              AND expires_at > now()
              AND attempts < 5
            ORDER BY created_at DESC
            LIMIT 1
            FOR UPDATE
        """, (email,)).fetchone()
        if not row:
            failure_status = 401
        elif not secrets.compare_digest(row[1], digest(code)):
            if row:
                attempts = row[2] + 1
                db.execute("UPDATE identity.email_codes SET attempts=%s WHERE id=%s", (attempts, row[0]))
                if attempts >= 5:
                    db.execute("UPDATE identity.email_codes SET consumed_at=now() WHERE id=%s", (row[0],))
        else:
            if not request.accepted_policy and not db.execute(
                "SELECT 1 FROM identity.users WHERE email=%s", (email,)
            ).fetchone():
                raise HTTPException(status_code=422, detail="Accept the terms and privacy notice to register")
            db.execute("UPDATE identity.email_codes SET consumed_at=now(), attempts=attempts+1 WHERE id=%s", (row[0],))
            user = db.execute("""
                INSERT INTO identity.users(email)
                VALUES (%s)
                ON CONFLICT(email) DO UPDATE SET updated_at=now()
                RETURNING id, status
            """, (email,)).fetchone()
            if user[1] != "active":
                failure_status = 403
            else:
                failure_status = 200
                if request.accepted_policy:
                    record_audit(db, user[0], None, "policy.accepted", "policy", request.accepted_policy)
                add_inbox(db,user[0],"security.login","Uusi kirjautuminen","New sign-in",
                          "Tilillesi kirjauduttiin sähköpostikoodilla.","An email code was used to sign in to your account.")
                db.execute("""
                    INSERT INTO identity.profiles(user_id)
                    VALUES (%s) ON CONFLICT(user_id) DO NOTHING
                """, (user[0],))
                token = secrets.token_urlsafe(32)
                refresh = secrets.token_urlsafe(48)
                expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
                refresh_until = datetime.now(timezone.utc) + timedelta(days=30)
                db.execute("""
                    INSERT INTO identity.sessions(user_id, token_digest, expires_at, refresh_digest, refresh_until)
                    VALUES (%s, %s, %s, %s, %s)
                """, (user[0], digest(token), expires_at, digest(refresh), refresh_until))
    if failure_status == 401:
        raise HTTPException(status_code=401, detail="The code is invalid or expired")
    if failure_status == 403:
        raise HTTPException(status_code=403, detail="This account is not available")
    return SessionResponse(access_token=token, refresh_token=refresh, expires_at=expires_at)


@app.post("/v1/auth/refresh", response_model=SessionResponse)
def refresh_session(authorization: str | None = Header(default=None)) -> SessionResponse:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Refresh token required")
    token = secrets.token_urlsafe(32)
    refresh = secrets.token_urlsafe(48)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            UPDATE identity.sessions s
            SET token_digest=%s, refresh_digest=%s,
                expires_at=least(now()+interval '15 minutes', refresh_until), last_used_at=now()
            FROM identity.users u
            WHERE s.user_id=u.id AND u.status='active' AND s.refresh_digest=%s
              AND s.revoked_at IS NULL AND s.refresh_until>now()
            RETURNING s.expires_at
        """, (digest(token), digest(refresh), digest(authorization[7:].strip()))).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Refresh token invalid or expired")
    return SessionResponse(access_token=token, refresh_token=refresh, expires_at=row[0])


@app.post("/v1/auth/logout")
def logout(authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute("UPDATE identity.sessions SET revoked_at=now() WHERE id=%s", (session["session_id"],))
    return {"ok": True}


@app.get("/v1/me")
def me(authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        admin = db.execute("SELECT 1 FROM operations.platform_roles WHERE user_id=%s AND active AND role='admin'",
                           (session["user_id"],)).fetchone()
        profile = db.execute("""
            SELECT display_name, avatar_url, language, time_zone, updated_at
            FROM identity.profiles WHERE user_id=%s
        """, (session["user_id"],)).fetchone()
    return {
        "id": str(session["user_id"]),
        "email": session["email"],
        "status": session["status"],
        "is_admin": bool(admin),
        "profile": {
            "display_name": profile[0] if profile else "",
            "avatar_url": profile[1] if profile else None,
            "language": profile[2] if profile else "fi",
            "time_zone": profile[3] if profile else "Europe/Helsinki",
            "updated_at": profile[4] if profile else None,
        },
    }


@app.patch("/v1/me/profile")
def update_profile(request: ProfileUpdate, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    values = request.model_dump(exclude_unset=True)
    if "display_name" in values and values["display_name"] is None:
        raise HTTPException(status_code=422, detail="Display name cannot be null")
    if "display_name" in values:
        values["display_name"] = values["display_name"].strip()
    if "avatar_url" in values and values["avatar_url"] is not None:
        parsed_avatar = urlparse(values["avatar_url"])
        if parsed_avatar.scheme != "https" or not parsed_avatar.hostname:
            raise HTTPException(status_code=422, detail="Avatar URL must use HTTPS")
    if not values:
        raise HTTPException(status_code=422, detail="Provide at least one profile field")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute("INSERT INTO identity.profiles(user_id) VALUES (%s) ON CONFLICT DO NOTHING", (session["user_id"],))
        assignments = ", ".join(f"{key}=%s" for key in values)
        db.execute(
            f"UPDATE identity.profiles SET {assignments}, updated_at=now() WHERE user_id=%s",
            (*values.values(), session["user_id"]),
        )
    return me(authorization)


@app.patch("/v1/me/preferences")
def update_preferences(request: PreferencesUpdate, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    values = request.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=422, detail="Provide at least one preference")
    if "time_zone" in values:
        if values["time_zone"] is None:
            raise HTTPException(status_code=422, detail="Time zone cannot be empty")
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
        try:
            ZoneInfo(values["time_zone"])
        except ZoneInfoNotFoundError as exc:
            raise HTTPException(status_code=422, detail="Unknown time zone") from exc
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute("INSERT INTO identity.profiles(user_id) VALUES (%s) ON CONFLICT DO NOTHING", (session["user_id"],))
        assignments = ", ".join(f"{key}=%s" for key in values)
        db.execute(
            f"UPDATE identity.profiles SET {assignments}, updated_at=now() WHERE user_id=%s",
            (*values.values(), session["user_id"]),
        )
    return me(authorization)


@app.post("/v1/me/consents", status_code=201)
def record_consent(request: ConsentUpdate, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    if request.program_id and not request.business_id:
        raise HTTPException(status_code=422, detail="A program-specific consent requires a business ID")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        if request.program_id:
            program = db.execute("""
                SELECT 1 FROM loyalty.programs
                WHERE id=%s AND business_id=%s
            """, (request.program_id, request.business_id)).fetchone()
            if not program:
                raise HTTPException(status_code=404, detail="Program not found for this business")
        row = db.execute("""
            INSERT INTO identity.consents(
                user_id, purpose, granted, policy_version, business_id, program_id
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id, purpose, granted, policy_version, recorded_at, business_id, program_id
        """, (
            session["user_id"], request.purpose, request.granted, request.policy_version,
            request.business_id, request.program_id,
        )).fetchone()
        if request.purpose == "marketing" and request.business_id:
            db.execute("""
                UPDATE loyalty.memberships
                SET marketing_consent=%s, marketing_consent_at=now(), updated_at=now()
                WHERE user_id=%s AND business_id=%s
                  AND (%s::uuid IS NULL OR program_id=%s)
            """, (
                request.granted, session["user_id"], request.business_id,
                request.program_id, request.program_id,
            ))
            if not request.granted:
                write_outbox(
                    db, "consent.withdrawn", request.business_id, str(session["user_id"]),
                    {
                        "user_id": str(session["user_id"]),
                        "program_id": str(request.program_id) if request.program_id else None,
                    },
                )
    return {
        "id": str(row[0]),
        "purpose": row[1],
        "granted": row[2],
        "policy_version": row[3],
        "recorded_at": row[4],
        "business_id": str(row[5]) if row[5] else None,
        "program_id": str(row[6]) if row[6] else None,
    }


@app.get("/v1/me/consents")
def list_consents(authorization: str | None = Header(default=None)) -> list[dict]:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT DISTINCT ON (purpose, business_id, program_id)
              id, purpose, granted, policy_version, recorded_at, business_id, program_id
            FROM identity.consents WHERE user_id=%s
            ORDER BY purpose, business_id NULLS FIRST, program_id NULLS FIRST, recorded_at DESC
        """, (session["user_id"],)).fetchall()
    return [
        {
            "id": str(row[0]), "purpose": row[1], "granted": row[2],
            "policy_version": row[3], "recorded_at": row[4],
            "business_id": str(row[5]) if row[5] else None,
            "program_id": str(row[6]) if row[6] else None,
        }
        for row in rows
    ]


@app.post("/v1/devices", status_code=201)
def register_device(request: DeviceRegistration, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            INSERT INTO identity.device_tokens(user_id, platform, token)
            VALUES (%s, %s, %s)
            ON CONFLICT(token) DO UPDATE
            SET user_id=EXCLUDED.user_id, platform=EXCLUDED.platform, active=true, updated_at=now()
            WHERE identity.device_tokens.user_id=EXCLUDED.user_id
            RETURNING id, platform, active, created_at
        """, (session["user_id"], request.platform, request.token)).fetchone()
    if not row:
        raise HTTPException(status_code=409, detail="This device token is already registered to another account")
    return {"id": str(row[0]), "platform": row[1], "active": row[2], "created_at": row[3]}


@app.delete("/v1/devices/{device_id}")
def remove_device(device_id: str, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            UPDATE identity.device_tokens SET active=false, updated_at=now()
            WHERE id=%s AND user_id=%s RETURNING id
        """, (device_id, session["user_id"])).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Device not found")
    return {"ok": True}


@app.get("/v1/sessions")
def list_sessions(authorization: str | None = Header(default=None)) -> list[dict]:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT id, created_at, last_used_at, expires_at
            FROM identity.sessions
            WHERE user_id=%s AND revoked_at IS NULL AND expires_at > now()
            ORDER BY created_at DESC
        """, (session["user_id"],)).fetchall()
    return [{"id": str(row[0]), "created_at": row[1], "last_used_at": row[2], "expires_at": row[3]} for row in rows]


@app.delete("/v1/sessions/{session_id}")
def revoke_session(session_id: str, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            UPDATE identity.sessions SET revoked_at=now()
            WHERE id=%s AND user_id=%s AND revoked_at IS NULL
            RETURNING id
        """, (session_id, session["user_id"])).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"ok": True}


@app.post("/v1/me/export")
def export_account(authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        profile = db.execute("""
            SELECT display_name, avatar_url, language, time_zone, updated_at
            FROM identity.profiles WHERE user_id=%s
        """, (session["user_id"],)).fetchone()
        consents = db.execute("""
            SELECT purpose, granted, policy_version, recorded_at, business_id, program_id
            FROM identity.consents WHERE user_id=%s ORDER BY recorded_at
        """, (session["user_id"],)).fetchall()
        devices = db.execute("""
            SELECT platform, active, created_at, updated_at
            FROM identity.device_tokens WHERE user_id=%s
        """, (session["user_id"],)).fetchall()
        memberships = db.execute("""
            SELECT id, program_id, business_id, stamp_balance, lifetime_stamps,
              marketing_consent, marketing_consent_at, joined_at
            FROM loyalty.memberships WHERE user_id=%s ORDER BY joined_at
        """, (session["user_id"],)).fetchall()
        rewards = db.execute("""
            SELECT id, membership_id, business_id, title_fi, title_en, terms_fi, terms_en,
              status, unlocked_at, expires_at, redeemed_at
            FROM loyalty.rewards WHERE membership_id IN (
              SELECT id FROM loyalty.memberships WHERE user_id=%s
            ) ORDER BY unlocked_at
        """, (session["user_id"],)).fetchall()
        ledger = db.execute("""
            SELECT id, membership_id, business_id, visit_id, reward_id,
              entry_type, amount, balance_after, created_at
            FROM loyalty.stamp_ledger WHERE membership_id IN (
              SELECT id FROM loyalty.memberships WHERE user_id=%s
            ) ORDER BY created_at
        """, (session["user_id"],)).fetchall()
        roles = db.execute("""
            SELECT business_id, role, active, created_at, revoked_at
            FROM business.roles WHERE user_id=%s ORDER BY created_at
        """, (session["user_id"],)).fetchall()
        inbox = db.execute("""
            SELECT id, message_type, title_fi, title_en, body_fi, body_en, created_at, read_at
            FROM notifications.inbox WHERE user_id=%s ORDER BY created_at
        """, (session["user_id"],)).fetchall()
        conversations = db.execute("""
            SELECT id, business_id, created_at, updated_at
            FROM ai.conversations WHERE user_id=%s ORDER BY created_at
        """, (session["user_id"],)).fetchall()
        conversation_messages = db.execute("""
            SELECT m.id, m.conversation_id, m.role, m.content, m.provider, m.evidence, m.created_at
            FROM ai.messages m JOIN ai.conversations c ON c.id=m.conversation_id
            WHERE c.user_id=%s ORDER BY m.created_at
        """, (session["user_id"],)).fetchall()
    return {
        "exported_at": datetime.now(timezone.utc),
        "account": {"id": str(session["user_id"]), "email": session["email"], "status": session["status"]},
        "profile": (
            {"display_name": profile[0], "avatar_url": profile[1], "language": profile[2], "time_zone": profile[3], "updated_at": profile[4]}
            if profile else None
        ),
        "consents": [
            {
                "purpose": row[0], "granted": row[1], "policy_version": row[2],
                "recorded_at": row[3], "business_id": str(row[4]) if row[4] else None,
                "program_id": str(row[5]) if row[5] else None,
            }
            for row in consents
        ],
        "devices": [
            {"platform": row[0], "active": row[1], "created_at": row[2], "updated_at": row[3]}
            for row in devices
        ],
        "memberships": [
            {
                "id": str(row[0]), "program_id": str(row[1]), "business_id": str(row[2]),
                "stamp_balance": row[3], "lifetime_stamps": row[4], "marketing_consent": row[5],
                "marketing_consent_at": row[6], "joined_at": row[7],
            }
            for row in memberships
        ],
        "rewards": [
            {
                "id": str(row[0]), "membership_id": str(row[1]), "business_id": str(row[2]),
                "title_fi": row[3], "title_en": row[4], "terms_fi": row[5], "terms_en": row[6],
                "status": row[7], "unlocked_at": row[8], "expires_at": row[9], "redeemed_at": row[10],
            }
            for row in rewards
        ],
        "stamp_ledger": [
            {
                "id": str(row[0]), "membership_id": str(row[1]), "business_id": str(row[2]),
                "visit_id": str(row[3]) if row[3] else None,
                "reward_id": str(row[4]) if row[4] else None,
                "type": row[5], "amount": row[6], "balance_after": row[7], "created_at": row[8],
            }
            for row in ledger
        ],
        "business_roles": [
            {
                "business_id": str(row[0]), "role": row[1], "active": row[2],
                "created_at": row[3], "revoked_at": row[4],
            }
            for row in roles
        ],
        "inbox": [
            {
                "id": str(row[0]), "type": row[1], "title_fi": row[2], "title_en": row[3],
                "body_fi": row[4], "body_en": row[5], "created_at": row[6], "read_at": row[7],
            }
            for row in inbox
        ],
        "conversations": [
            {
                "id": str(row[0]), "business_id": str(row[1]) if row[1] else None,
                "created_at": row[2], "updated_at": row[3],
            }
            for row in conversations
        ],
        "conversation_messages": [
            {
                "id": str(row[0]), "conversation_id": str(row[1]), "role": row[2],
                "content": row[3], "provider": row[4], "evidence": row[5], "created_at": row[6],
            }
            for row in conversation_messages
        ],
    }


@app.delete("/v1/me", status_code=202)
def delete_account(
    request: DeletionConfirmation,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    if session["created_at"] < datetime.now(timezone.utc) - timedelta(minutes=15):
        raise HTTPException(status_code=403, detail="Sign in again before deleting your account")
    if os.getenv("APP_ENV") == "demo":
        raise HTTPException(status_code=403, detail="Shared demo accounts cannot be deleted")
    if normalize_email(request.email_confirmation) != session["email"]:
        raise HTTPException(status_code=422, detail="Email confirmation does not match")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        owned = db.execute("""
            SELECT count(*) FROM business.roles r
            JOIN business.accounts b ON b.id=r.business_id
            WHERE r.user_id=%s AND r.role='owner' AND r.active AND b.status='active'
        """, (session["user_id"],)).fetchone()[0]
        if owned:
            raise HTTPException(status_code=409, detail="Transfer ownership or close your businesses before deleting your account")
        row = db.execute("""
            INSERT INTO identity.deletion_requests(user_id)
            VALUES (%s) RETURNING id
        """, (session["user_id"],)).fetchone()
        db.execute("""
            UPDATE identity.users
            SET status='deletion_pending', email='deleted+' || id::text || '@deleted.local', updated_at=now()
            WHERE id=%s
        """, (session["user_id"],))
        db.execute("UPDATE identity.sessions SET revoked_at=now() WHERE user_id=%s", (session["user_id"],))
        db.execute("UPDATE identity.device_tokens SET active=false, updated_at=now() WHERE user_id=%s", (session["user_id"],))
        db.execute("""
            UPDATE business.roles SET active=false, revoked_at=now()
            WHERE user_id=%s AND active
        """, (session["user_id"],))
        db.execute("""
            UPDATE business.invitations SET status='revoked'
            WHERE invited_by=%s AND status='pending'
        """, (session["user_id"],))
        db.execute("""
            UPDATE identity.profiles SET display_name='', avatar_url=NULL, updated_at=now()
            WHERE user_id=%s
        """, (session["user_id"],))
        write_outbox(
            db, "account.deletion_requested", None, str(row[0]),
            {"user_id": str(session["user_id"]), "request_id": str(row[0])},
        )
    return {"request_id": str(row[0]), "status": "queued"}


@app.post("/v1/businesses", status_code=201)
def create_business(request: BusinessCreate, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    name = request.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Business name is required")
    slug = f"{slug_base(name)}-{secrets.token_hex(3)}"
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        business = db.execute("""
            INSERT INTO business.accounts(
              name, slug, description, description_fi, description_en, category, price_level
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id, name, slug, description, status, published, created_at
        """, (
            name, slug, request.description.strip(),
            request.description_fi.strip() or request.description.strip(),
            request.description_en.strip() or request.description.strip(),
            request.category, request.price_level,
        )).fetchone()
        db.execute("""
            INSERT INTO business.roles(business_id, user_id, role)
            VALUES (%s, %s, 'owner')
        """, (business[0], session["user_id"]))
        write_outbox(db, "business.created", business[0], str(business[0]), {"owner_user_id": str(session["user_id"])})
        record_audit(db, session["user_id"], business[0], "business.created", "business", str(business[0]))
    return {
        "id": str(business[0]),
        "name": business[1],
        "slug": business[2],
        "description": business[3],
        "status": business[4],
        "published": business[5],
        "created_at": business[6],
        "role": "owner",
    }


@app.get("/v1/businesses")
def list_businesses(authorization: str | None = Header(default=None)) -> list[dict]:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT b.id, b.name, b.slug, b.description, b.status, b.published, r.role
            FROM business.accounts b
            JOIN business.roles r ON r.business_id=b.id
            WHERE r.user_id=%s AND r.active AND b.status='active'
            ORDER BY b.name
        """, (session["user_id"],)).fetchall()
    return [
        {
            "id": str(row[0]), "name": row[1], "slug": row[2],
            "description": row[3], "status": row[4], "published": row[5], "role": row[6],
        }
        for row in rows
    ]


@app.get("/v1/businesses/{business_id}")
def get_business(business_id: UUID, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    role = require_business_role(session["user_id"], business_id, {"owner", "manager", "staff"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT id, name, slug, description, status, published, created_at, updated_at,
              description_fi, description_en, category, price_level
            FROM business.accounts WHERE id=%s
        """, (business_id,)).fetchone()
    return {
        "id": str(row[0]), "name": row[1], "slug": row[2], "description": row[3],
        "status": row[4], "published": row[5], "created_at": row[6], "updated_at": row[7],
        "description_fi": row[8], "description_en": row[9], "category": row[10],
        "price_level": row[11], "role": role,
    }


@app.patch("/v1/businesses/{business_id}")
def update_business(
    business_id: UUID,
    request: BusinessUpdate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    actor_role = require_business_role(session["user_id"], business_id, {"owner", "manager"})
    values = request.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=422, detail="Provide at least one business field")
    for key, value in values.items():
        if value is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be null")
        if key == "published" and actor_role != "owner":
            raise HTTPException(status_code=403, detail="Only an owner can publish a business")
        if isinstance(value, str):
            values[key] = value.strip()
            if not values[key] and key == "name":
                raise HTTPException(status_code=422, detail="Business name is required")
    if values.get("published") is True:
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
            location = db.execute("""
                SELECT 1 FROM business.locations
                WHERE business_id=%s AND published LIMIT 1
            """, (business_id,)).fetchone()
        if not location:
            raise HTTPException(status_code=409, detail="Publish at least one location before publishing this business")
    assignments = ", ".join(f"{key}=%s" for key in values)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute(
            f"UPDATE business.accounts SET {assignments}, updated_at=now() WHERE id=%s",
            (*values.values(), business_id),
        )
    return get_business(business_id, authorization)


@app.post("/v1/businesses/{business_id}/transfer-ownership")
def transfer_business_ownership(
    business_id: UUID,
    request: OwnershipTransfer,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    if not request.confirm:
        raise HTTPException(status_code=422, detail="Explicit ownership-transfer confirmation is required")
    require_business_role(session["user_id"], business_id, {"owner"})
    if request.new_owner_user_id == session["user_id"]:
        raise HTTPException(status_code=422, detail="Select another active manager")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        target = db.execute("""
            SELECT role FROM business.roles
            WHERE business_id=%s AND user_id=%s AND active FOR UPDATE
        """, (business_id, request.new_owner_user_id)).fetchone()
        if not target or target[0] != "manager":
            raise HTTPException(status_code=409, detail="Ownership can be transferred only to an active manager")
        db.execute("""
            UPDATE business.roles SET role='manager'
            WHERE business_id=%s AND user_id=%s AND active AND role='owner'
        """, (business_id, session["user_id"]))
        db.execute("""
            UPDATE business.roles SET role='owner'
            WHERE business_id=%s AND user_id=%s AND active
        """, (business_id, request.new_owner_user_id))
        write_outbox(
            db, "business.ownership_transferred", business_id, str(business_id),
            {"from_user_id": str(session["user_id"]), "to_user_id": str(request.new_owner_user_id)},
        )
        record_audit(
            db, session["user_id"], business_id, "business.ownership_transferred",
            "business", str(business_id), {"to_user_id": str(request.new_owner_user_id)},
        )
    return {
        "business_id": str(business_id),
        "former_owner_role": "manager",
        "new_owner_user_id": str(request.new_owner_user_id),
    }


@app.post("/v1/businesses/{business_id}/locations", status_code=201)
def create_location(
    business_id: UUID,
    request: LocationCreate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    validate_time_zone(request.time_zone)
    country = request.country.upper()
    slug = f"{slug_base(request.name)}-{secrets.token_hex(3)}"
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            INSERT INTO business.locations(
                business_id, slug, name, address, city, postal_code, country, time_zone, latitude, longitude
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id, slug, name, address, city, postal_code, country, time_zone, published, created_at,
              latitude, longitude
        """, (
            business_id, slug, request.name.strip(), request.address.strip(), request.city.strip(),
            request.postal_code.strip(), country, request.time_zone, request.latitude, request.longitude,
        )).fetchone()
        write_outbox(db, "business.location_created", business_id, str(row[0]), {"city": request.city.strip()})
    return {
        "id": str(row[0]), "slug": row[1], "name": row[2], "address": row[3],
        "city": row[4], "postal_code": row[5], "country": row[6], "time_zone": row[7],
        "published": row[8], "created_at": row[9], "latitude": row[10], "longitude": row[11],
    }


@app.get("/v1/businesses/{business_id}/locations")
def list_locations(
    business_id: UUID,
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager", "staff"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT id, slug, name, address, city, postal_code, country, time_zone, published,
              latitude, longitude
            FROM business.locations WHERE business_id=%s ORDER BY name
        """, (business_id,)).fetchall()
    return [
        {
            "id": str(row[0]), "slug": row[1], "name": row[2], "address": row[3],
            "city": row[4], "postal_code": row[5], "country": row[6], "time_zone": row[7],
            "published": row[8], "latitude": row[9], "longitude": row[10],
        }
        for row in rows
    ]


@app.patch("/v1/businesses/{business_id}/locations/{location_id}")
def update_location(
    business_id: UUID,
    location_id: UUID,
    request: LocationUpdate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    actor_role = require_business_role(session["user_id"], business_id, {"owner", "manager"})
    values = request.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=422, detail="Provide at least one location field")
    for key, value in values.items():
        if value is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be null")
        if key == "published" and actor_role != "owner":
            raise HTTPException(status_code=403, detail="Only an owner can publish a location")
        if isinstance(value, str):
            values[key] = value.strip()
    if "country" in values:
        values["country"] = values["country"].upper()
    if "time_zone" in values:
        validate_time_zone(values["time_zone"])
    if "latitude" in values or "longitude" in values:
        current = None
        if "latitude" not in values or "longitude" not in values:
            with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
                current = db.execute("""
                    SELECT latitude, longitude FROM business.locations
                    WHERE id=%s AND business_id=%s
                """, (location_id, business_id)).fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Location not found")
        latitude = values.get("latitude", current[0] if current else None)
        longitude = values.get("longitude", current[1] if current else None)
        if (latitude is None) != (longitude is None):
            raise HTTPException(status_code=422, detail="Latitude and longitude must be supplied together")
    assignments = ", ".join(f"{key}=%s" for key in values)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute(
            f"UPDATE business.locations SET {assignments}, updated_at=now() "
            "WHERE id=%s AND business_id=%s RETURNING id",
            (*values.values(), location_id, business_id),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Location not found")
    return next(location for location in list_locations(business_id, authorization) if location["id"] == str(location_id))


@app.get("/v1/businesses/{business_id}/locations/{location_id}/hours")
def get_opening_hours(
    business_id: UUID,
    location_id: UUID,
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager", "staff"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        exists = db.execute("""
            SELECT 1 FROM business.locations WHERE id=%s AND business_id=%s
        """, (location_id, business_id)).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail="Location not found")
        rows = db.execute("""
            SELECT weekday, opens_at, closes_at, closed
            FROM business.opening_hours WHERE location_id=%s ORDER BY weekday
        """, (location_id,)).fetchall()
    return [{"weekday": row[0], "opens_at": row[1], "closes_at": row[2], "closed": row[3]} for row in rows]


@app.put("/v1/businesses/{business_id}/locations/{location_id}/hours")
def set_opening_hours(
    business_id: UUID,
    location_id: UUID,
    entries: list[OpeningHoursUpdate],
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    if not entries:
        raise HTTPException(status_code=422, detail="Provide at least one opening-hours entry")
    weekdays = [entry.weekday for entry in entries]
    if len(weekdays) != len(set(weekdays)):
        raise HTTPException(status_code=422, detail="Each weekday can appear only once")
    for entry in entries:
        if entry.closed and (entry.opens_at is not None or entry.closes_at is not None):
            raise HTTPException(status_code=422, detail="Closed days cannot have opening times")
        if not entry.closed and (
            entry.opens_at is None or entry.closes_at is None or entry.opens_at == entry.closes_at
        ):
            raise HTTPException(status_code=422, detail="Open days require distinct opening and closing times")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        exists = db.execute("""
            SELECT 1 FROM business.locations WHERE id=%s AND business_id=%s
        """, (location_id, business_id)).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail="Location not found")
        for entry in entries:
            db.execute("""
                INSERT INTO business.opening_hours(location_id, weekday, opens_at, closes_at, closed)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT(location_id, weekday) DO UPDATE
                SET opens_at=EXCLUDED.opens_at, closes_at=EXCLUDED.closes_at,
                    closed=EXCLUDED.closed, updated_at=now()
            """, (location_id, entry.weekday, entry.opens_at, entry.closes_at, entry.closed))
    return get_opening_hours(business_id, location_id, authorization)


@app.get("/v1/businesses/{business_id}/team")
def list_team(business_id: UUID, authorization: str | None = Header(default=None)) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager", "staff"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT u.id, u.email, p.display_name, r.role, r.created_at
            FROM business.roles r
            JOIN identity.users u ON u.id=r.user_id
            LEFT JOIN identity.profiles p ON p.user_id=u.id
            WHERE r.business_id=%s AND r.active
            ORDER BY CASE r.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, u.email
        """, (business_id,)).fetchall()
    return [
        {"user_id": str(row[0]), "email": row[1], "display_name": row[2] or "", "role": row[3], "joined_at": row[4]}
        for row in rows
    ]


@app.post("/v1/businesses/{business_id}/invitations", status_code=201)
def invite_staff(
    business_id: UUID,
    request: StaffInvitationRequest,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    inviter_role = require_business_role(session["user_id"], business_id, {"owner", "manager"})
    if inviter_role == "manager" and request.role != "staff":
        raise HTTPException(status_code=403, detail="Managers may invite staff only")
    if request.role == "staff" and not request.location_ids:
        raise HTTPException(status_code=422, detail="Assign staff to at least one location")
    if request.role == "manager" and request.location_ids:
        raise HTTPException(status_code=422, detail="Locations are assigned to staff, not managers")
    email = normalize_email(request.email)
    token = secrets.token_urlsafe(32)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute("""
            UPDATE business.invitations SET status='expired'
            WHERE business_id=%s AND email=%s AND status='pending' AND expires_at<=now()
        """, (business_id, email))
        existing_member = db.execute("""
            SELECT 1 FROM business.roles r JOIN identity.users u ON u.id=r.user_id
            WHERE r.business_id=%s AND lower(u.email)=lower(%s) AND r.active
        """, (business_id, email)).fetchone()
        if existing_member:
            raise HTTPException(status_code=409, detail="This person is already a team member")
        pending = db.execute("""
            SELECT 1 FROM business.invitations
            WHERE business_id=%s AND email=%s AND status='pending' AND expires_at > now()
        """, (business_id, email)).fetchone()
        if pending:
            raise HTTPException(status_code=409, detail="An invitation is already pending")
        business = db.execute("SELECT name FROM business.accounts WHERE id=%s", (business_id,)).fetchone()
        if not business:
            raise HTTPException(status_code=404, detail="Business not found")
        if request.location_ids:
            locations = db.execute("""
                SELECT count(*) FROM business.locations
                WHERE business_id=%s AND id=ANY(%s)
            """, (business_id, request.location_ids)).fetchone()[0]
            if locations != len(set(request.location_ids)):
                raise HTTPException(status_code=422, detail="All assigned locations must belong to this business")
        row = db.execute("""
            INSERT INTO business.invitations(
                business_id, email, role, token_digest, invited_by, expires_at
            )
            VALUES (%s, %s, %s, %s, %s, now() + interval '7 days')
            RETURNING id, role, expires_at, created_at
        """, (business_id, email, request.role, digest(token), session["user_id"])).fetchone()
        for location_id in request.location_ids:
            db.execute("""
                INSERT INTO business.invitation_locations(business_id, invitation_id, location_id)
                VALUES (%s, %s, %s)
            """, (business_id, row[0], location_id))
    try:
        send_invitation(email, business[0], token)
    except (OSError, smtplib.SMTPException) as exc:
        raise HTTPException(status_code=503, detail="Invitation saved but email delivery failed; retry the invitation") from exc
    return {"id": str(row[0]), "email": email, "role": row[1], "expires_at": row[2], "created_at": row[3]}


@app.get("/v1/businesses/{business_id}/invitations")
def list_invitations(business_id: UUID, authorization: str | None = Header(default=None)) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT id, email, role, status, expires_at, created_at
            FROM business.invitations WHERE business_id=%s ORDER BY created_at DESC
        """, (business_id,)).fetchall()
    return [
        {"id": str(row[0]), "email": row[1], "role": row[2], "status": row[3], "expires_at": row[4], "created_at": row[5]}
        for row in rows
    ]


@app.delete("/v1/businesses/{business_id}/invitations/{invitation_id}")
def revoke_invitation(
    business_id: UUID,
    invitation_id: UUID,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    actor_role = require_business_role(session["user_id"], business_id, {"owner", "manager"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        sql = """
            UPDATE business.invitations SET status='revoked'
            WHERE id=%s AND business_id=%s AND status='pending'
        """
        params: tuple = (invitation_id, business_id)
        if actor_role == "manager":
            sql += " AND invited_by=%s AND role='staff'"
            params += (session["user_id"],)
        row = db.execute(sql + " RETURNING id", params).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Pending invitation not found")
    return {"ok": True}


@app.post("/v1/businesses/{business_id}/invitations/{invitation_id}/resend")
def resend_invitation(
    business_id: UUID,
    invitation_id: UUID,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    actor_role = require_business_role(session["user_id"], business_id, {"owner", "manager"})
    token = secrets.token_urlsafe(32)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        invitation = db.execute("""
            SELECT i.email, i.role, i.invited_by, b.name
            FROM business.invitations i
            JOIN business.accounts b ON b.id=i.business_id
            WHERE i.id=%s AND i.business_id=%s AND i.status='pending'
            FOR UPDATE OF i
        """, (invitation_id, business_id)).fetchone()
        if not invitation:
            raise HTTPException(status_code=404, detail="Pending invitation not found")
        if actor_role == "manager" and (invitation[2] != session["user_id"] or invitation[1] != "staff"):
            raise HTTPException(status_code=404, detail="Pending invitation not found")
        db.execute("""
            UPDATE business.invitations
            SET token_digest=%s, expires_at=now() + interval '7 days'
            WHERE id=%s
        """, (digest(token), invitation_id))
    try:
        send_invitation(invitation[0], invitation[3], token)
    except (OSError, smtplib.SMTPException) as exc:
        raise HTTPException(status_code=503, detail="Invitation remains pending; retry email delivery") from exc
    return {"id": str(invitation_id), "status": "pending", "resent": True}


@app.post("/v1/invitations/accept")
def accept_invitation(
    request: StaffInvitationAccept,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    status_code = None
    result = None
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        invite = db.execute("""
            SELECT id, business_id, email, role, status, expires_at
            FROM business.invitations WHERE token_digest=%s
            FOR UPDATE
        """, (digest(request.token),)).fetchone()
        if not invite:
            status_code = 404
        elif invite[4] != "pending":
            status_code = 410
        elif invite[5] <= datetime.now(timezone.utc):
            db.execute("UPDATE business.invitations SET status='expired' WHERE id=%s", (invite[0],))
            status_code = 410
        elif invite[2] != session["email"]:
            status_code = 403
        else:
            db.execute("""
                INSERT INTO business.roles(business_id, user_id, role)
                VALUES (%s, %s, %s)
                ON CONFLICT(business_id, user_id) DO UPDATE
                SET role=EXCLUDED.role, active=true, revoked_at=NULL
            """, (invite[1], session["user_id"], invite[3]))
            db.execute("""
                DELETE FROM business.location_members lm
                USING business.locations l
                WHERE lm.location_id=l.id AND lm.user_id=%s AND l.business_id=%s
            """, (session["user_id"], invite[1]))
            db.execute("""
                INSERT INTO business.location_members(location_id, user_id, assigned_by)
                SELECT il.location_id, %s, i.invited_by
                FROM business.invitation_locations il
                JOIN business.invitations i ON i.id=il.invitation_id
                WHERE il.invitation_id=%s
            """, (session["user_id"], invite[0]))
            db.execute("""
                UPDATE business.invitations
                SET status='accepted', accepted_user_id=%s, accepted_at=now()
                WHERE id=%s
            """, (session["user_id"], invite[0]))
            write_outbox(
                db, "business.staff_invited", invite[1], str(invite[0]),
                {"role": invite[3], "user_id": str(session["user_id"])},
            )
            record_audit(
                db, session["user_id"], invite[1], "staff.invitation_accepted",
                "invitation", str(invite[0]), {"role": invite[3]},
            )
            result = {"business_id": str(invite[1]), "role": invite[3], "status": "accepted"}
    if status_code == 404:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if status_code == 410:
        raise HTTPException(status_code=410, detail="Invitation has expired or was already used")
    if status_code == 403:
        raise HTTPException(status_code=403, detail="Sign in with the invited email address")
    return result


@app.patch("/v1/businesses/{business_id}/team/{user_id}")
def update_team_role(
    business_id: UUID,
    user_id: UUID,
    request: TeamRoleUpdate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner"})
    if request.role == "staff" and not request.location_ids:
        raise HTTPException(status_code=422, detail="Assign staff to at least one location")
    if request.role == "manager" and request.location_ids:
        raise HTTPException(status_code=422, detail="Locations are assigned to staff, not managers")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        if request.location_ids:
            locations = db.execute("""
                SELECT count(*) FROM business.locations
                WHERE business_id=%s AND id=ANY(%s)
            """, (business_id, request.location_ids)).fetchone()[0]
            if locations != len(set(request.location_ids)):
                raise HTTPException(status_code=422, detail="All assigned locations must belong to this business")
        row = db.execute("""
            UPDATE business.roles SET role=%s
            WHERE business_id=%s AND user_id=%s AND active AND role <> 'owner'
            RETURNING user_id, role
        """, (request.role, business_id, user_id)).fetchone()
        if row:
            db.execute("""
                DELETE FROM business.location_members lm
                USING business.locations l
                WHERE lm.location_id=l.id AND lm.user_id=%s AND l.business_id=%s
            """, (user_id, business_id))
            for location_id in request.location_ids:
                db.execute("""
                    INSERT INTO business.location_members(location_id, user_id, assigned_by)
                    VALUES (%s, %s, %s)
                """, (location_id, user_id, session["user_id"]))
    if not row:
        raise HTTPException(status_code=404, detail="Active non-owner team member not found")
    return {"user_id": str(row[0]), "role": row[1]}


@app.delete("/v1/businesses/{business_id}/team/{user_id}")
def remove_team_member(
    business_id: UUID,
    user_id: UUID,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner"})
    if user_id == session["user_id"]:
        raise HTTPException(status_code=409, detail="Transfer ownership before removing yourself")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            UPDATE business.roles SET active=false, revoked_at=now()
            WHERE business_id=%s AND user_id=%s AND active AND role <> 'owner'
            RETURNING user_id
        """, (business_id, user_id)).fetchone()
        if row:
            db.execute("""
                DELETE FROM business.location_members lm
                USING business.locations l
                WHERE lm.location_id=l.id AND lm.user_id=%s AND l.business_id=%s
            """, (user_id, business_id))
    if not row:
        raise HTTPException(status_code=404, detail="Active non-owner team member not found")
    return {"ok": True}


@app.post("/v1/businesses/{business_id}/programs", status_code=201)
def create_loyalty_program(
    business_id: UUID,
    request: LoyaltyProgramCreate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            INSERT INTO loyalty.programs(
                business_id, name, stamp_target, max_stamps_per_visit,
                reward_title_fi, reward_title_en, reward_terms_fi, reward_terms_en,
                reward_valid_days, created_by
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id, name, stamp_target, max_stamps_per_visit,
              reward_title_fi, reward_title_en, reward_terms_fi, reward_terms_en,
              reward_valid_days, active, created_at
        """, (
            business_id, request.name.strip(), request.stamp_target,
            request.max_stamps_per_visit, request.reward_title_fi.strip(),
            request.reward_title_en.strip(), request.reward_terms_fi.strip(),
            request.reward_terms_en.strip(), request.reward_valid_days, session["user_id"],
        )).fetchone()
        write_outbox(db, "loyalty.program_created", business_id, str(row[0]), {"stamp_target": request.stamp_target})
        record_audit(db, session["user_id"], business_id, "loyalty.program_created", "program", str(row[0]))
    return {
        "id": str(row[0]), "name": row[1], "stamp_target": row[2],
        "max_stamps_per_visit": row[3], "reward_title_fi": row[4],
        "reward_title_en": row[5], "reward_terms_fi": row[6],
        "reward_terms_en": row[7], "reward_valid_days": row[8],
        "active": row[9], "created_at": row[10],
    }


@app.get("/v1/businesses/{business_id}/programs")
def list_business_programs(
    business_id: UUID,
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager", "staff"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT id, name, stamp_target, max_stamps_per_visit,
              reward_title_fi, reward_title_en, reward_terms_fi, reward_terms_en,
              reward_valid_days, active, created_at
            FROM loyalty.programs WHERE business_id=%s ORDER BY created_at DESC
        """, (business_id,)).fetchall()
    return [
        {
            "id": str(row[0]), "name": row[1], "stamp_target": row[2],
            "max_stamps_per_visit": row[3], "reward_title_fi": row[4],
            "reward_title_en": row[5], "reward_terms_fi": row[6],
            "reward_terms_en": row[7], "reward_valid_days": row[8],
            "active": row[9], "created_at": row[10],
        }
        for row in rows
    ]


@app.patch("/v1/businesses/{business_id}/programs/{program_id}")
def set_loyalty_program_active(
    business_id: UUID,
    program_id: UUID,
    request: LoyaltyProgramUpdate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            UPDATE loyalty.programs SET active=%s, updated_at=now()
            WHERE id=%s AND business_id=%s
            RETURNING id
        """, (request.active, program_id, business_id)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Loyalty program not found")
    return {"id": str(program_id), "active": request.active}


@app.get("/v1/public/programs/{program_id}")
def get_public_program(program_id: UUID) -> dict:
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT p.id, p.business_id, b.name, p.name, p.stamp_target,
              p.reward_title_fi, p.reward_title_en, p.reward_terms_fi, p.reward_terms_en,
              p.reward_valid_days
            FROM loyalty.programs p
            JOIN business.accounts b ON b.id=p.business_id
            WHERE p.id=%s AND p.active AND b.published AND b.status='active'
        """, (program_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Public loyalty program not found")
    return {
        "id": str(row[0]), "business_id": str(row[1]), "business_name": row[2],
        "name": row[3], "stamp_target": row[4], "reward_title_fi": row[5],
        "reward_title_en": row[6], "reward_terms_fi": row[7],
        "reward_terms_en": row[8], "reward_valid_days": row[9],
    }


@app.post("/v1/memberships", status_code=201)
def join_membership(
    request: MembershipJoin,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        program = db.execute("""
            SELECT p.business_id, p.active, b.status
            FROM loyalty.programs p
            JOIN business.accounts b ON b.id=p.business_id
            WHERE p.id=%s
        """, (request.program_id,)).fetchone()
        if not program or not program[1] or program[2] != "active":
            raise HTTPException(status_code=404, detail="Loyalty program is unavailable")
        existing = db.execute("""
            SELECT id, stamp_balance, lifetime_stamps, marketing_consent, joined_at
            FROM loyalty.memberships WHERE program_id=%s AND user_id=%s
        """, (request.program_id, session["user_id"])).fetchone()
        if existing:
            return {
                "id": str(existing[0]), "program_id": str(request.program_id),
                "business_id": str(program[0]), "stamp_balance": existing[1],
                "lifetime_stamps": existing[2], "marketing_consent": existing[3],
                "joined_at": existing[4], "already_member": True,
            }
        row = db.execute("""
            INSERT INTO loyalty.memberships(
                program_id, business_id, user_id, marketing_consent, marketing_consent_at
            )
            VALUES (%s, %s, %s, %s, CASE WHEN %s THEN now() ELSE NULL END)
            RETURNING id, stamp_balance, lifetime_stamps, marketing_consent, joined_at
        """, (
            request.program_id, program[0], session["user_id"],
            request.marketing_consent, request.marketing_consent,
        )).fetchone()
        db.execute("""
            INSERT INTO identity.consents(
                user_id, purpose, granted, policy_version, business_id, program_id
            )
            VALUES (%s, 'marketing', %s, 'pilot-1', %s, %s)
        """, (session["user_id"], request.marketing_consent, program[0], request.program_id))
        write_outbox(
            db, "membership.created", program[0], str(row[0]),
            {"business_id": str(program[0]), "marketing_consent": request.marketing_consent},
        )
        add_inbox(
            db, session["user_id"], "membership.created",
            "Loyalty card added", "Loyalty card added",
            "Korttisi on lisätty lompakkoon.", "Your loyalty card is now in your wallet.",
            business_id=program[0], source_type="membership", source_id=row[0],
        )
    return {
        "id": str(row[0]), "program_id": str(request.program_id),
        "business_id": str(program[0]), "stamp_balance": row[1],
        "lifetime_stamps": row[2], "marketing_consent": row[3],
        "joined_at": row[4], "already_member": False,
    }


@app.get("/v1/me/wallet")
def get_wallet(authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        memberships = db.execute("""
            SELECT m.id, m.program_id, m.business_id, b.name, p.name, m.stamp_balance,
              m.lifetime_stamps, p.stamp_target, m.marketing_consent, m.joined_at
            FROM loyalty.memberships m
            JOIN loyalty.programs p ON p.id=m.program_id
            JOIN business.accounts b ON b.id=m.business_id
            WHERE m.user_id=%s AND b.status='active'
            ORDER BY b.name, p.name
        """, (session["user_id"],)).fetchall()
        rewards = db.execute("""
            SELECT r.id, r.membership_id, r.business_id, b.name, r.title_fi,
              r.title_en, r.terms_fi, r.terms_en, r.status, r.unlocked_at,
              r.expires_at, r.redeemed_at
            FROM loyalty.rewards r
            JOIN business.accounts b ON b.id=r.business_id
            JOIN loyalty.memberships m ON m.id=r.membership_id
            WHERE m.user_id=%s
            ORDER BY r.unlocked_at DESC
        """, (session["user_id"],)).fetchall()
    return {
        "snapshot_at": datetime.now(timezone.utc),
        "memberships": [
            {
                "id": str(row[0]), "program_id": str(row[1]), "business_id": str(row[2]),
                "business_name": row[3], "program_name": row[4], "stamp_balance": row[5],
                "lifetime_stamps": row[6], "stamp_target": row[7],
                "marketing_consent": row[8], "joined_at": row[9],
            }
            for row in memberships
        ],
        "rewards": [
            {
                "id": str(row[0]), "membership_id": str(row[1]), "business_id": str(row[2]),
                "business_name": row[3], "title_fi": row[4], "title_en": row[5],
                "terms_fi": row[6], "terms_en": row[7], "status": row[8],
                "unlocked_at": row[9], "expires_at": row[10], "redeemed_at": row[11],
            }
            for row in rewards
        ],
    }


@app.get("/v1/me/wallet/transactions")
def get_wallet_transactions(
    limit: int = Query(default=50, ge=1, le=100),
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT l.id, l.membership_id, l.business_id, b.name, l.visit_id,
              l.reward_id, l.entry_type, l.amount, l.balance_after, l.created_at
            FROM loyalty.stamp_ledger l
            JOIN loyalty.memberships m ON m.id=l.membership_id
            JOIN business.accounts b ON b.id=l.business_id
            WHERE m.user_id=%s
            ORDER BY l.created_at DESC LIMIT %s
        """, (session["user_id"], limit)).fetchall()
    return [
        {
            "id": str(row[0]), "membership_id": str(row[1]), "business_id": str(row[2]),
            "business_name": row[3], "visit_id": str(row[4]) if row[4] else None,
            "reward_id": str(row[5]) if row[5] else None, "type": row[6],
            "amount": row[7], "balance_after": row[8], "created_at": row[9],
        }
        for row in rows
    ]


@app.post("/v1/scan-tokens", status_code=201)
def create_scan_token(
    request: ScanTokenCreate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    if request.purpose == "earn" and (not request.program_id or request.reward_id):
        raise HTTPException(status_code=422, detail="Earning requires a program and no reward")
    if request.purpose == "redeem" and (not request.reward_id or request.program_id):
        raise HTTPException(status_code=422, detail="Redemption requires a reward and no program")
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=2)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        location = db.execute("""
            SELECT business_id FROM business.locations WHERE id=%s AND published
        """, (request.location_id,)).fetchone()
        if not location:
            raise HTTPException(status_code=404, detail="Public location not found")
        if request.purpose == "earn":
            membership = db.execute("""
                SELECT m.id FROM loyalty.memberships m
                JOIN loyalty.programs p ON p.id=m.program_id
                WHERE m.user_id=%s AND m.program_id=%s AND m.business_id=%s
                  AND p.active
            """, (session["user_id"], request.program_id, location[0])).fetchone()
            if not membership:
                raise HTTPException(status_code=404, detail="Join this program before earning stamps")
            membership_id = membership[0]
            reward_id = None
        else:
            reward = db.execute("""
                SELECT r.membership_id, r.business_id
                FROM loyalty.rewards r
                JOIN loyalty.memberships m ON m.id=r.membership_id
                WHERE r.id=%s AND m.user_id=%s AND r.status='available'
                  AND r.expires_at > now() AND r.business_id=%s
            """, (request.reward_id, session["user_id"], location[0])).fetchone()
            if not reward:
                raise HTTPException(status_code=404, detail="Available reward not found for this location")
            membership_id, reward_id = reward[0], request.reward_id
        db.execute("""
            UPDATE loyalty.scan_tokens SET consumed_at=now()
            WHERE membership_id=%s AND purpose=%s AND consumed_at IS NULL
        """, (membership_id, request.purpose))
        db.execute("""
            INSERT INTO loyalty.scan_tokens(
                token_digest, membership_id, business_id, location_id, purpose, reward_id, expires_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            digest(token), membership_id, location[0], request.location_id,
            request.purpose, reward_id, expires_at,
        ))
    return {"token": token, "purpose": request.purpose, "expires_at": expires_at}


@app.post("/v1/scans/preview")
def preview_scan(
    request: ScanPreviewRequest,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT t.id, t.membership_id, t.business_id, t.location_id, t.purpose,
              t.reward_id, t.expires_at, t.consumed_at, b.name, l.name,
              m.stamp_balance, p.stamp_target, p.name,
              r.title_fi, r.title_en, r.terms_fi, r.terms_en, r.status, r.expires_at
            FROM loyalty.scan_tokens t
            JOIN loyalty.memberships m ON m.id=t.membership_id
            JOIN loyalty.programs p ON p.id=m.program_id
            JOIN business.accounts b ON b.id=t.business_id
            JOIN business.locations l ON l.id=t.location_id
            LEFT JOIN loyalty.rewards r ON r.id=t.reward_id
            WHERE t.token_digest=%s
        """, (digest(request.token),)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="QR code is not recognized")
        require_location_role(db, session["user_id"], row[2], row[3], {"owner", "manager", "staff"})
        if row[7] or row[6] <= datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="QR code expired or already used")
        if row[4] == "earn":
            return {
                "purpose": "earn", "business_name": row[8], "location_name": row[9],
                "program_name": row[12], "stamp_balance": row[10],
                "stamp_target": row[11], "expires_at": row[6],
            }
        if row[17] != "available" or row[18] <= datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="Reward is no longer available")
        return {
            "purpose": "redeem", "business_name": row[8], "location_name": row[9],
            "reward_id": str(row[5]), "title_fi": row[13], "title_en": row[14],
            "terms_fi": row[15], "terms_en": row[16], "expires_at": row[18],
        }


def existing_visit_result(db: psycopg.Connection, visit_id: UUID) -> dict:
    visit = db.execute("""
        SELECT id, stamp_count, balance_after, created_at
        FROM loyalty.visits WHERE id=%s
    """, (visit_id,)).fetchone()
    rewards = db.execute("""
        SELECT id, title_fi, title_en, terms_fi, terms_en, expires_at
        FROM loyalty.rewards WHERE source_visit_id=%s ORDER BY unlocked_at
    """, (visit_id,)).fetchall()
    return {
        "visit_id": str(visit[0]), "stamp_count": visit[1],
        "stamp_balance": visit[2], "created_at": visit[3],
        "rewards_unlocked": [
            {
                "id": str(row[0]), "title_fi": row[1], "title_en": row[2],
                "terms_fi": row[3], "terms_en": row[4], "expires_at": row[5],
            }
            for row in rewards
        ],
    }


@app.post("/v1/stamps")
def issue_stamps(
    request: StampIssueRequest,
    authorization: str | None = Header(default=None),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> dict:
    session = get_session(authorization)
    if not idempotency_key or len(idempotency_key) > 128:
        raise HTTPException(status_code=422, detail="A valid Idempotency-Key header is required")
    purchase_reference = request.purchase_reference.strip()
    if not re.fullmatch(r"[A-Za-z0-9._:-]{1,100}", purchase_reference):
        raise HTTPException(status_code=422, detail="Purchase reference contains unsupported characters")
    token_hash = digest(request.token)
    request_hash = digest(f"{token_hash}\x1f{purchase_reference}\x1f{request.stamp_count}")
    try:
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
            scan = db.execute("""
                SELECT t.id, t.membership_id, t.business_id, t.location_id, t.purpose,
                  t.expires_at, t.consumed_at, m.program_id, m.stamp_balance, m.lifetime_stamps
                FROM loyalty.scan_tokens t
                JOIN loyalty.memberships m ON m.id=t.membership_id
                WHERE t.token_digest=%s
                FOR UPDATE OF t, m
            """, (token_hash,)).fetchone()
            if not scan:
                raise HTTPException(status_code=404, detail="QR code is not recognized")
            require_location_role(db, session["user_id"], scan[2], scan[3], {"owner", "manager", "staff"})
            if scan[4] != "earn":
                raise HTTPException(status_code=409, detail="QR code is not for earning stamps")
            existing = db.execute("""
                SELECT id, request_hash FROM loyalty.visits
                WHERE membership_id=%s AND idempotency_key=%s
            """, (scan[1], idempotency_key)).fetchone()
            if existing:
                if existing[1] != request_hash:
                    raise HTTPException(status_code=409, detail="Idempotency key was already used with different data")
                return existing_visit_result(db, existing[0])
            if scan[6] or scan[5] <= datetime.now(timezone.utc):
                raise HTTPException(status_code=410, detail="QR code expired or already used")
            program = db.execute("""
                SELECT stamp_target, max_stamps_per_visit, reward_title_fi,
                  reward_title_en, reward_terms_fi, reward_terms_en, reward_valid_days
                FROM loyalty.programs WHERE id=%s AND active
            """, (scan[7],)).fetchone()
            if not program:
                raise HTTPException(status_code=409, detail="Loyalty program is inactive")
            if request.stamp_count > program[1]:
                raise HTTPException(status_code=422, detail="Stamp count exceeds this program's per-visit limit")
            provisional_balance = scan[8] + request.stamp_count
            reward_count = provisional_balance // program[0]
            final_balance = provisional_balance % program[0]
            visit = db.execute("""
                INSERT INTO loyalty.visits(
                  membership_id, business_id, location_id, staff_user_id,
                  purchase_reference, idempotency_key, request_hash, stamp_count, balance_after
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id
            """, (
                scan[1], scan[2], scan[3], session["user_id"], purchase_reference,
                idempotency_key, request_hash, request.stamp_count, final_balance,
            )).fetchone()
            db.execute("UPDATE loyalty.scan_tokens SET consumed_at=now() WHERE id=%s", (scan[0],))
            write_outbox(
                db, "stamp.issued", scan[2], str(visit[0]),
                {"membership_id": str(scan[1]), "stamp_count": request.stamp_count},
            )
            record_audit(
                db, session["user_id"], scan[2], "loyalty.stamp_issued",
                "visit", str(visit[0]), {"stamp_count": request.stamp_count},
            )
            db.execute("""
                INSERT INTO loyalty.stamp_ledger(
                  membership_id, business_id, visit_id, actor_user_id,
                  entry_type, amount, balance_after
                )
                VALUES (%s, %s, %s, %s, 'stamp_issued', %s, %s)
            """, (
                scan[1], scan[2], visit[0], session["user_id"],
                request.stamp_count, provisional_balance,
            ))
            rewards = []
            member_user_id = db.execute(
                "SELECT user_id FROM loyalty.memberships WHERE id=%s", (scan[1],)
            ).fetchone()[0]
            rolling_balance = provisional_balance
            for _ in range(reward_count):
                rolling_balance -= program[0]
                reward = db.execute("""
                    INSERT INTO loyalty.rewards(
                      membership_id, business_id, program_id, source_visit_id,
                      title_fi, title_en, terms_fi, terms_en, expires_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, now() + make_interval(days => %s))
                    RETURNING id, title_fi, title_en, terms_fi, terms_en, expires_at
                """, (
                    scan[1], scan[2], scan[7], visit[0], program[2], program[3],
                    program[4], program[5], program[6],
                )).fetchone()
                db.execute("""
                    INSERT INTO loyalty.stamp_ledger(
                      membership_id, business_id, visit_id, reward_id, actor_user_id,
                      entry_type, amount, balance_after
                    )
                    VALUES (%s, %s, %s, %s, %s, 'reward_unlocked', %s, %s)
                """, (
                    scan[1], scan[2], visit[0], reward[0], session["user_id"],
                    -program[0], rolling_balance,
                ))
                rewards.append({
                    "id": str(reward[0]), "title_fi": reward[1], "title_en": reward[2],
                    "terms_fi": reward[3], "terms_en": reward[4], "expires_at": reward[5],
                })
                write_outbox(
                    db, "reward.unlocked", scan[2], str(reward[0]),
                    {"membership_id": str(scan[1]), "visit_id": str(visit[0])},
                )
                add_inbox(
                    db, member_user_id, "reward.unlocked",
                    "Palkinto avattu!", "Reward unlocked!",
                    f"Ansaitsit palkinnon: {reward[1]}.", f"You earned a reward: {reward[2]}.",
                    business_id=scan[2], source_type="reward", source_id=reward[0],
                )
            db.execute("""
                UPDATE loyalty.memberships
                SET stamp_balance=%s, lifetime_stamps=lifetime_stamps+%s, updated_at=now()
                WHERE id=%s
            """, (final_balance, request.stamp_count, scan[1]))
            return {
                "visit_id": str(visit[0]), "stamp_count": request.stamp_count,
                "stamp_balance": final_balance, "created_at": datetime.now(timezone.utc),
                "rewards_unlocked": rewards,
            }
    except psycopg.errors.UniqueViolation as exc:
        raise HTTPException(status_code=409, detail="Purchase reference or idempotency key was already used") from exc


@app.post("/v1/rewards/{reward_id}/redeem")
def redeem_reward(
    reward_id: UUID,
    request: RewardRedeemRequest,
    authorization: str | None = Header(default=None),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> dict:
    session = get_session(authorization)
    if not idempotency_key or len(idempotency_key) > 128:
        raise HTTPException(status_code=422, detail="A valid Idempotency-Key header is required")
    token_hash = digest(request.token)
    request_hash = digest(f"{token_hash}\x1f{reward_id}")
    expired = False
    result = None
    try:
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
            scan = db.execute("""
                SELECT t.id, t.membership_id, t.business_id, t.location_id, t.purpose,
                  t.reward_id, t.expires_at, t.consumed_at, m.stamp_balance
                FROM loyalty.scan_tokens t
                JOIN loyalty.memberships m ON m.id=t.membership_id
                WHERE t.token_digest=%s
                FOR UPDATE OF t, m
            """, (token_hash,)).fetchone()
            if not scan:
                raise HTTPException(status_code=404, detail="QR code is not recognized")
            require_location_role(db, session["user_id"], scan[2], scan[3], {"owner", "manager", "staff"})
            if scan[4] != "redeem" or scan[5] != reward_id:
                raise HTTPException(status_code=409, detail="QR code is not for this reward")
            existing = db.execute("""
                SELECT id, request_hash, redeemed_at FROM loyalty.redemptions
                WHERE reward_id=%s AND idempotency_key=%s
            """, (reward_id, idempotency_key)).fetchone()
            if existing:
                if existing[1] != request_hash:
                    raise HTTPException(status_code=409, detail="Idempotency key was already used with different data")
                return {"redemption_id": str(existing[0]), "reward_id": str(reward_id), "status": "redeemed", "redeemed_at": existing[2]}
            reward = db.execute("""
                SELECT status, expires_at FROM loyalty.rewards
                WHERE id=%s AND membership_id=%s AND business_id=%s
                FOR UPDATE
            """, (reward_id, scan[1], scan[2])).fetchone()
            if not reward:
                raise HTTPException(status_code=404, detail="Reward not found")
            if reward[0] != "available":
                raise HTTPException(status_code=409, detail="Reward is no longer available")
            if reward[1] <= datetime.now(timezone.utc):
                db.execute("UPDATE loyalty.rewards SET status='expired' WHERE id=%s", (reward_id,))
                expired = True
            elif scan[7] or scan[6] <= datetime.now(timezone.utc):
                raise HTTPException(status_code=410, detail="QR code expired or already used")
            else:
                redemption = db.execute("""
                    INSERT INTO loyalty.redemptions(
                      reward_id, membership_id, business_id, location_id,
                      staff_user_id, idempotency_key, request_hash
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, redeemed_at
                """, (
                    reward_id, scan[1], scan[2], scan[3], session["user_id"],
                    idempotency_key, request_hash,
                )).fetchone()
                db.execute("UPDATE loyalty.scan_tokens SET consumed_at=now() WHERE id=%s", (scan[0],))
                db.execute("""
                    UPDATE loyalty.rewards SET status='redeemed', redeemed_at=%s WHERE id=%s
                """, (redemption[1], reward_id))
                db.execute("""
                    INSERT INTO loyalty.stamp_ledger(
                      membership_id, business_id, reward_id, actor_user_id,
                      entry_type, amount, balance_after
                    )
                    VALUES (%s, %s, %s, %s, 'reward_redeemed', 0, %s)
                """, (scan[1], scan[2], reward_id, session["user_id"], scan[8]))
                write_outbox(
                    db, "reward.redeemed", scan[2], str(reward_id),
                    {"membership_id": str(scan[1]), "redemption_id": str(redemption[0])},
                )
                record_audit(
                    db, session["user_id"], scan[2], "loyalty.reward_redeemed",
                    "reward", str(reward_id), {"redemption_id": str(redemption[0])},
                )
                result = {
                    "redemption_id": str(redemption[0]), "reward_id": str(reward_id),
                    "status": "redeemed", "redeemed_at": redemption[1],
                }
    except psycopg.errors.UniqueViolation as exc:
        raise HTTPException(status_code=409, detail="Reward has already been redeemed") from exc
    if expired:
        raise HTTPException(status_code=410, detail="Reward has expired")
    return result


def _validate_campaign_dates(starts_at: datetime | None, ends_at: datetime | None) -> None:
    if starts_at and starts_at.tzinfo is None:
        raise HTTPException(status_code=422, detail="Campaign start time must include a time zone")
    if ends_at and ends_at.tzinfo is None:
        raise HTTPException(status_code=422, detail="Campaign end time must include a time zone")
    if starts_at and ends_at and ends_at <= starts_at:
        raise HTTPException(status_code=422, detail="Campaign end must be after its start")


def _campaign_values(row: tuple) -> dict:
    return {
        "id": str(row[0]), "business_id": str(row[1]), "title_fi": row[2],
        "title_en": row[3], "message_fi": row[4], "message_en": row[5],
        "offer_fi": row[6], "offer_en": row[7], "audience_type": row[8],
        "audience_inactive_days": row[9], "status": row[10], "version": row[11],
        "budget_cents": row[12], "starts_at": row[13], "ends_at": row[14],
        "created_at": row[15], "updated_at": row[16],
    }


def _campaign_snapshot(values: dict) -> dict:
    return {
        key: (value.isoformat() if isinstance(value, datetime) else value)
        for key, value in values.items()
        if key in {
            "title_fi", "title_en", "message_fi", "message_en", "offer_fi", "offer_en",
            "audience_type", "audience_inactive_days", "budget_cents", "starts_at", "ends_at",
        }
    }


def _select_campaign(db: psycopg.Connection, campaign_id: UUID) -> tuple | None:
    return db.execute("""
        SELECT id, business_id, title_fi, title_en, message_fi, message_en,
          offer_fi, offer_en, audience_type, audience_inactive_days, status, version,
          budget_cents, starts_at, ends_at, created_at, updated_at
        FROM marketing.campaigns WHERE id=%s
    """, (campaign_id,)).fetchone()


@app.post("/v1/campaigns", status_code=201)
def create_campaign(
    request: CampaignCreate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], request.business_id, {"owner", "manager"})
    _validate_campaign_dates(request.starts_at, request.ends_at)
    if request.audience_type == "inactive" and request.audience_inactive_days is None:
        raise HTTPException(status_code=422, detail="Inactive audiences require an inactivity period")
    if request.audience_type == "all_consented" and request.audience_inactive_days is not None:
        raise HTTPException(status_code=422, detail="Inactivity period is not used for all-consented audiences")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            INSERT INTO marketing.campaigns(
              business_id, created_by, title_fi, title_en, message_fi, message_en,
              offer_fi, offer_en, audience_type, audience_inactive_days,
              budget_cents, starts_at, ends_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
        """, (
            request.business_id, session["user_id"], request.title_fi.strip(), request.title_en.strip(),
            request.message_fi.strip(), request.message_en.strip(), request.offer_fi.strip(),
            request.offer_en.strip(), request.audience_type, request.audience_inactive_days,
            request.budget_cents, request.starts_at, request.ends_at,
        )).fetchone()
        campaign = _select_campaign(db, row[0])
        values = _campaign_values(campaign)
        db.execute("""
            INSERT INTO marketing.campaign_versions(campaign_id, version, snapshot, actor_user_id)
            VALUES (%s, %s, %s, %s)
        """, (row[0], 1, Jsonb(_campaign_snapshot(values)), session["user_id"]))
        write_outbox(db, "campaign.created", request.business_id, str(row[0]), {"version": 1})
        record_audit(db, session["user_id"], request.business_id, "campaign.created", "campaign", str(row[0]))
    return values


@app.get("/v1/businesses/{business_id}/campaigns")
def list_campaigns(
    business_id: UUID,
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT id FROM marketing.campaigns
            WHERE business_id=%s ORDER BY created_at DESC LIMIT 100
        """, (business_id,)).fetchall()
        return [_campaign_values(_select_campaign(db, row[0])) for row in rows]


@app.get("/v1/campaigns/{campaign_id}")
def get_campaign(campaign_id: UUID, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        campaign = _select_campaign(db, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    require_business_role(session["user_id"], campaign[1], {"owner", "manager"})
    return _campaign_values(campaign)


@app.patch("/v1/campaigns/{campaign_id}")
def update_campaign(
    campaign_id: UUID,
    request: CampaignUpdate,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        current = _select_campaign(db, campaign_id)
        if not current:
            raise HTTPException(status_code=404, detail="Campaign not found")
        require_business_role(session["user_id"], current[1], {"owner", "manager"})
        if current[10] in {"running", "completed", "cancelled"}:
            raise HTTPException(status_code=409, detail="This campaign can no longer be edited")
        values = request.model_dump(exclude_unset=True)
        if not values:
            raise HTTPException(status_code=422, detail="Provide at least one campaign field")
        for key, value in values.items():
            if value is None and key not in {"audience_inactive_days", "budget_cents", "starts_at", "ends_at"}:
                raise HTTPException(status_code=422, detail=f"{key} cannot be null")
            if isinstance(value, str):
                values[key] = value.strip()
        next_audience_type = values.get("audience_type", current[8])
        next_inactive_days = values.get("audience_inactive_days", current[9])
        if next_audience_type == "inactive" and next_inactive_days is None:
            raise HTTPException(status_code=422, detail="Inactive audiences require an inactivity period")
        if next_audience_type == "all_consented" and next_inactive_days is not None:
            raise HTTPException(status_code=422, detail="Inactivity period is not used for all-consented audiences")
        starts_at = values.get("starts_at", current[13])
        ends_at = values.get("ends_at", current[14])
        _validate_campaign_dates(starts_at, ends_at)
        next_version = current[11] + 1
        assignments = ", ".join(f"{key}=%s" for key in values)
        db.execute(
            f"UPDATE marketing.campaigns SET {assignments}, status='draft', version=%s, updated_at=now() WHERE id=%s",
            (*values.values(), next_version, campaign_id),
        )
        if current[10] in {"approved", "scheduled"}:
            db.execute("""
                INSERT INTO marketing.campaign_approvals(campaign_id, version, actor_user_id, decision)
                VALUES (%s, %s, %s, 'revoked')
            """, (campaign_id, current[11], session["user_id"]))
        updated = _campaign_values(_select_campaign(db, campaign_id))
        db.execute("""
            INSERT INTO marketing.campaign_versions(campaign_id, version, snapshot, actor_user_id)
            VALUES (%s, %s, %s, %s)
        """, (campaign_id, next_version, Jsonb(_campaign_snapshot(updated)), session["user_id"]))
        record_audit(db, session["user_id"], current[1], "campaign.edited", "campaign", str(campaign_id), {"version": next_version})
    return updated


@app.post("/v1/campaigns/{campaign_id}/approve")
def approve_campaign(
    campaign_id: UUID,
    request: CampaignApproval,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    if not request.confirm:
        raise HTTPException(status_code=422, detail="Explicit confirmation is required")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        campaign = db.execute("""
            SELECT id, business_id, status, version, audience_type, audience_inactive_days,
              starts_at, ends_at
            FROM marketing.campaigns WHERE id=%s FOR UPDATE
        """, (campaign_id,)).fetchone()
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found")
        require_business_role(session["user_id"], campaign[1], {"owner"})
        if campaign[2] != "draft" or campaign[3] != request.version:
            raise HTTPException(status_code=409, detail="Only a current draft can be approved")
        _validate_campaign_dates(campaign[6], campaign[7])
        if campaign[6] and campaign[6] <= datetime.now(timezone.utc):
            raise HTTPException(status_code=422, detail="Campaign start time must be in the future")
        if campaign[4] == "inactive":
            eligible = db.execute("""
                SELECT m.id FROM loyalty.memberships m
                JOIN identity.users u ON u.id=m.user_id
                WHERE m.business_id=%s AND m.marketing_consent AND u.status='active'
                  AND NOT EXISTS (
                    SELECT 1 FROM loyalty.visits v
                    WHERE v.membership_id=m.id
                      AND v.created_at >= now() - make_interval(days => %s)
                  )
                FOR UPDATE OF m
            """, (campaign[1], campaign[5])).fetchall()
        else:
            eligible = db.execute("""
                SELECT m.id FROM loyalty.memberships m
                JOIN identity.users u ON u.id=m.user_id
                WHERE m.business_id=%s AND m.marketing_consent AND u.status='active'
                FOR UPDATE OF m
            """, (campaign[1],)).fetchall()
        for membership in eligible:
            db.execute("""
                INSERT INTO marketing.campaign_audience(campaign_id, version, membership_id)
                VALUES (%s, %s, %s)
            """, (campaign_id, campaign[3], membership[0]))
        db.execute("""
            UPDATE marketing.campaigns SET status='approved', updated_at=now() WHERE id=%s
        """, (campaign_id,))
        db.execute("""
            INSERT INTO marketing.campaign_approvals(campaign_id, version, actor_user_id, decision)
            VALUES (%s, %s, %s, 'approved')
        """, (campaign_id, campaign[3], session["user_id"]))
        write_outbox(
            db, "campaign.approved", campaign[1], str(campaign_id),
            {"version": campaign[3], "eligible_count": len(eligible)},
        )
        record_audit(
            db, session["user_id"], campaign[1], "campaign.approved", "campaign",
            str(campaign_id), {"version": campaign[3], "eligible_count": len(eligible)},
        )
        add_inbox(
            db, session["user_id"], "campaign.approved",
            "Kampanja hyväksytty", "Campaign approved",
            f"Kampanjaversio {campaign[3]} hyväksyttiin. Viestejä ei lähetetty.",
            f"Campaign version {campaign[3]} was approved. No messages were sent.",
            business_id=campaign[1], source_type="campaign", source_id=campaign_id,
        )
    return {"id": str(campaign_id), "status": "approved", "eligible_count": len(eligible), "delivery_started": False}


@app.post("/v1/campaigns/{campaign_id}/cancel")
def cancel_campaign(campaign_id: UUID, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        campaign = _select_campaign(db, campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found")
        require_business_role(session["user_id"], campaign[1], {"owner", "manager"})
        if campaign[10] in {"completed", "cancelled"}:
            raise HTTPException(status_code=409, detail="Campaign is already closed")
        db.execute("""
            UPDATE marketing.campaigns SET status='cancelled', updated_at=now() WHERE id=%s
        """, (campaign_id,))
        db.execute("""
            INSERT INTO marketing.campaign_approvals(campaign_id, version, actor_user_id, decision)
            VALUES (%s, %s, %s, 'cancelled')
        """, (campaign_id, campaign[11], session["user_id"]))
        write_outbox(db, "campaign.cancelled", campaign[1], str(campaign_id), {"version": campaign[11]})
        record_audit(db, session["user_id"], campaign[1], "campaign.cancelled", "campaign", str(campaign_id))
    return {"id": str(campaign_id), "status": "cancelled"}


@app.get("/v1/campaigns/{campaign_id}/results")
def campaign_results(campaign_id: UUID, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        campaign = _select_campaign(db, campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found")
        require_business_role(session["user_id"], campaign[1], {"owner", "manager"})
        eligible = db.execute("""
            SELECT count(*) FROM marketing.campaign_audience
            WHERE campaign_id=%s AND version=%s
        """, (campaign_id, campaign[11])).fetchone()[0]
        events = db.execute("""
            SELECT event_type, count(*) FROM marketing.campaign_events
            WHERE campaign_id=%s GROUP BY event_type
        """, (campaign_id,)).fetchall()
    measured = {row[0]: row[1] for row in events}
    return {
        "campaign_id": str(campaign_id),
        "status": campaign[10],
        "version": campaign[11],
        "eligible": eligible,
        "delivery_configured": False,
        "sent": None,
        "accepted": measured.get("accepted"),
        "opened": measured.get("opened"),
        "visited": measured.get("visited"),
        "redeemed": measured.get("redeemed"),
        "skipped": measured.get("skipped"),
        "failed": measured.get("failed"),
    }


def _business_observation(db: psycopg.Connection, business_id: UUID, locale: str) -> dict:
    business = db.execute("""
        SELECT name, description_fi, description_en, category, price_level, published
        FROM business.accounts WHERE id=%s AND status='active'
    """, (business_id,)).fetchone()
    if not business:
        raise HTTPException(status_code=404, detail="Business not found")
    now = datetime.now(ZoneInfo("Europe/Helsinki"))
    period_start = (now - timedelta(days=7)).astimezone(timezone.utc)
    visits = db.execute("""
        SELECT count(*), count(DISTINCT membership_id)
        FROM loyalty.visits WHERE business_id=%s AND created_at >= %s
    """, (business_id, period_start)).fetchone()
    locations = db.execute("""
        SELECT count(*), count(*) FILTER (WHERE published)
        FROM business.locations WHERE business_id=%s
    """, (business_id,)).fetchone()
    gaps = []
    if not business[1]:
        gaps.append("description_fi")
    if not business[2]:
        gaps.append("description_en")
    if business[3] == "other":
        gaps.append("category")
    if locations[0] == 0:
        gaps.append("location")
    if not business[5]:
        gaps.append("public_profile")
    visits_count, unique_members = visits
    if locale == "fi":
        if visits_count == 0:
            observation = "Viimeisen 7 päivän aikana ei ole kirjattu vahvistettuja käyntejä."
            action = "Tarkista yritysprofiili ja aukioloajat ennen paikallisen näkyvyyden parantamista."
        else:
            observation = f"Viimeisen 7 päivän aikana kirjattiin {visits_count} vahvistettua käyntiä {unique_members} jäseneltä."
            action = "Vertaa seuraavan viikon käyntejä samaan viikonpäiväjaksoon ennen muutosten tekemistä."
    else:
        if visits_count == 0:
            observation = "No verified visits were recorded in the last 7 days."
            action = "Review the business profile and opening hours before working on local visibility."
        else:
            observation = f"{visits_count} verified visits from {unique_members} members were recorded in the last 7 days."
            action = "Compare next week's visits with the same weekday period before changing your offer."
    return {
        "observation": observation,
        "proposed_action": action,
        "uncertainty": "This uses recorded loyalty visits only; it does not estimate revenue or campaign impact.",
        "provider": "template",
        "live_model_configured": False,
        "period_start": period_start,
        "period_end": now.astimezone(timezone.utc),
        "sample_size": visits_count,
        "unique_members": unique_members,
        "profile_gaps": gaps,
        "evidence": [
            {
                "id": "verified_visits_last_7_days",
                "source": "loyalty.visits",
                "visit_count": visits_count,
                "unique_members": unique_members,
                "period_start": period_start,
                "period_end": now.astimezone(timezone.utc),
            },
            {
                "id": "business_profile_completeness",
                "source": "business.accounts_and_locations",
                "missing_fields": gaps,
                "published_locations": locations[1],
            },
        ],
    }


@app.get("/v1/businesses/{business_id}/metrics")
def get_business_metrics(
    business_id: UUID,
    date_from: date | None = None,
    date_to: date | None = None,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    local_now = datetime.now(ZoneInfo("Europe/Helsinki"))
    end_date = date_to or local_now.date()
    start_date = date_from or (end_date - timedelta(days=29))
    if end_date < start_date:
        raise HTTPException(status_code=422, detail="End date must not be before start date")
    start_utc = datetime.combine(start_date, time.min, tzinfo=ZoneInfo("Europe/Helsinki")).astimezone(timezone.utc)
    end_utc = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=ZoneInfo("Europe/Helsinki")).astimezone(timezone.utc)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            SELECT count(*), count(DISTINCT membership_id), COALESCE(sum(stamp_count), 0)
            FROM loyalty.visits
            WHERE business_id=%s AND created_at >= %s AND created_at < %s
        """, (business_id, start_utc, end_utc)).fetchone()
        repeat = db.execute("""
            SELECT count(*) FROM (
              SELECT membership_id FROM loyalty.visits
              WHERE business_id=%s AND created_at >= %s AND created_at < %s
              GROUP BY membership_id HAVING count(*) > 1
            ) repeated
        """, (business_id, start_utc, end_utc)).fetchone()[0]
        members = db.execute("""
            SELECT count(*) FROM loyalty.memberships
            WHERE business_id=%s AND joined_at >= %s AND joined_at < %s
        """, (business_id, start_utc, end_utc)).fetchone()[0]
        rewards = db.execute("""
            SELECT count(*) FILTER (WHERE entry_type='reward_unlocked'),
              count(*) FILTER (WHERE entry_type='reward_redeemed')
            FROM loyalty.stamp_ledger
            WHERE business_id=%s AND created_at >= %s AND created_at < %s
        """, (business_id, start_utc, end_utc)).fetchone()
    return {
        "business_id": str(business_id),
        "time_zone": "Europe/Helsinki",
        "period_start": start_utc,
        "period_end_exclusive": end_utc,
        "visits": row[0],
        "unique_members": row[1],
        "repeat_members": repeat,
        "new_memberships": members,
        "stamps_issued": row[2],
        "rewards_unlocked": rewards[0],
        "rewards_redeemed": rewards[1],
        "revenue_eur": None,
        "revenue_note": "Revenue is unavailable because no transaction data source is connected.",
        "source": "recorded loyalty visits and ledger entries",
    }


@app.get("/v1/businesses/{business_id}/seo")
def analyze_local_profile(business_id: UUID, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        content = _business_observation(db, business_id, "en")
        business = db.execute("""
            SELECT description_fi, description_en, category FROM business.accounts WHERE id=%s
        """, (business_id,)).fetchone()
    suggestions = []
    if not business[0]:
        suggestions.append({"field": "description_fi", "suggestion": "Add an accurate Finnish business description."})
    if not business[1]:
        suggestions.append({"field": "description_en", "suggestion": "Add an accurate English business description."})
    if business[2] == "other":
        suggestions.append({"field": "category", "suggestion": "Select the closest supported business category."})
    return {
        "business_id": str(business_id),
        "provider": "rule-based",
        "live_model_configured": False,
        "profile_gaps": content["profile_gaps"],
        "suggestions": suggestions,
    }


@app.get("/v1/businesses/{business_id}/today")
def get_today_briefing(
    business_id: UUID,
    locale: Literal["fi", "en"] = "fi",
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], business_id, {"owner", "manager"})
    local_date = datetime.now(ZoneInfo("Europe/Helsinki")).date()
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        previous = db.execute("""
            SELECT id, content, created_at FROM ai.reports
            WHERE business_id=%s AND report_type='daily' AND locale=%s
              AND (created_at AT TIME ZONE 'Europe/Helsinki')::date=%s
            ORDER BY created_at DESC LIMIT 1
        """, (business_id, locale, local_date)).fetchone()
        if previous:
            return {"id": str(previous[0]), **previous[1], "created_at": previous[2], "generated_today": True}
        content = _business_observation(db, business_id, locale)
        report = db.execute("""
            INSERT INTO ai.reports(business_id, actor_user_id, report_type, locale, provider, content)
            VALUES (%s, %s, 'daily', %s, 'template', %s)
            RETURNING id, created_at
        """, (business_id, session["user_id"], locale, Jsonb(_json_safe(content)))).fetchone()
        write_outbox(db, "briefing.generated", business_id, str(report[0]), {"locale": locale})
    return {"id": str(report[0]), **content, "created_at": report[1], "generated_today": True}


@app.post("/v1/ai-reports")
def create_ai_report(
    request: AIReportRequest,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    require_business_role(session["user_id"], request.business_id, {"owner", "manager"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        content = _business_observation(db, request.business_id, request.locale)
        row = db.execute("""
            INSERT INTO ai.reports(business_id, actor_user_id, report_type, locale, provider, content)
            VALUES (%s, %s, 'on_demand', %s, 'template', %s)
            RETURNING id, created_at
        """, (request.business_id, session["user_id"], request.locale, Jsonb(_json_safe(content)))).fetchone()
    return {"id": str(row[0]), **content, "created_at": row[1]}


@app.post("/v1/chat")
def chat(
    request: ChatRequest,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    message = request.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Message cannot be blank")
    business_name = None
    evidence = []
    if request.business_id:
        require_business_role(session["user_id"], request.business_id, {"owner", "manager"})
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
            business = db.execute("SELECT name FROM business.accounts WHERE id=%s", (request.business_id,)).fetchone()
            if not business:
                raise HTTPException(status_code=404, detail="Business not found")
            business_name = business[0]
            observation = _business_observation(db, request.business_id, request.locale)
            evidence = observation["evidence"]
    else:
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3, client_encoding="UTF8") as db:
            words = set(re.findall(r"[\w]+", message.casefold()))
            if words & {"stamps","stamp","rewards","reward","leimat","leimaa","palkinnot"}:
                cards = db.execute("""
                    SELECT m.id,b.name,m.stamp_balance,p.stamp_target,p.name
                    FROM loyalty.memberships m JOIN loyalty.programs p ON p.id=m.program_id
                    JOIN business.accounts b ON b.id=m.business_id
                    WHERE m.user_id=%s AND p.active AND b.status='active' ORDER BY b.name LIMIT 10
                """, (session["user_id"],)).fetchall()
                evidence = [dict(id=str(c[0]), source="loyalty.memberships",
                                 name=f"{c[1]} · {c[4]} · {c[2]}/{c[3]}") for c in cards]
            else:
                rows = db.execute("""
                    SELECT l.slug,b.name,l.city,b.category,b.id FROM business.locations l
                    JOIN business.accounts b ON b.id=l.business_id
                    WHERE l.published AND b.published AND b.status='active' ORDER BY b.name LIMIT 500
                """).fetchall()
                categories = {"cafes":"cafe","café":"cafe","cafés":"cafe","kahvila":"cafe",
                              "kahvilat":"cafe","ravintola":"restaurant","restaurants":"restaurant",
                              "leipomo":"bakery","bakeries":"bakery"}
                terms = {categories.get(w,w) for w in words}
                cities = {r[2].casefold() for r in rows} & terms
                kinds = terms & {"cafe","restaurant","bakery","salon","other"}
                wants_offers = bool(words & {"offer","offers","deals","edut","etu","tarjoukset"})
                offers = public_offers(db, request.locale) if wants_offers else []
                for slug,name,city,kind,bid in rows:
                    if cities and city.casefold() not in cities or kinds and kind not in kinds:
                        continue
                    if not (cities or kinds or wants_offers or words.intersection(name.casefold().split())):
                        continue
                    if wants_offers:
                        evidence.extend(dict(id=o["id"], source="marketing.offers",
                                             name=f"{name} · {city} · {o['title']} — {o['description']}")
                                        for o in offers if o["business_id"]==str(bid))
                    else:
                        evidence.append(dict(id=slug, source="business.locations", name=f"{name} · {city}"))
                evidence = evidence[:5]
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        if request.conversation_id:
            conversation = db.execute("""
                SELECT id, business_id FROM ai.conversations WHERE id=%s AND user_id=%s
            """, (request.conversation_id, session["user_id"])).fetchone()
            if not conversation or conversation[1] != request.business_id:
                raise HTTPException(status_code=404, detail="Conversation not found")
            conversation_id = conversation[0]
        else:
            row = db.execute("""
                INSERT INTO ai.conversations(user_id, business_id)
                VALUES (%s, %s) RETURNING id
            """, (session["user_id"], request.business_id)).fetchone()
            conversation_id = row[0]
        db.execute("""
            INSERT INTO ai.messages(conversation_id, role, content, provider)
            VALUES (%s, 'user', %s, 'template')
        """, (conversation_id, message))
        if request.business_id:
            if request.locale == "fi":
                answer = f"{business_name}: {observation['observation']} {observation['proposed_action']} Tämä vastaus käyttää tarkistettuja tietoja; live-tekoälymallia ei ole yhdistetty."
            else:
                answer = f"{business_name}: {observation['observation']} {observation['proposed_action']} This answer uses verified data; no live AI model is connected."
        elif evidence:
            venues = ", ".join(item["name"] for item in evidence)
            answer = (
                f"Vahvistetut tiedot: {venues}. Tämä on tietokantahaku, ei live-tekoälyvastaus."
                if request.locale == "fi"
                else f"Verified records: {venues}. This is a database search, not a live AI answer."
            )
        else:
            answer = (
                "En löytänyt julkaistua osumaa hakemistosta. Kokeile kaupungin tai yrityksen nimeä."
                if request.locale == "fi"
                else "I couldn't find a published directory match. Try a city or business name."
            )
        assistant = db.execute("""
            INSERT INTO ai.messages(conversation_id, role, content, provider, evidence)
            VALUES (%s, 'assistant', %s, 'template', %s)
            RETURNING id, created_at
        """, (conversation_id, answer, Jsonb(_json_safe(evidence)))).fetchone()
        db.execute("UPDATE ai.conversations SET updated_at=now() WHERE id=%s", (conversation_id,))
    return {
        "conversation_id": str(conversation_id),
        "message_id": str(assistant[0]),
        "answer": answer,
        "provider": "template",
        "live_model_configured": False,
        "evidence": evidence,
        "created_at": assistant[1],
    }


@app.get("/v1/conversations/{conversation_id}")
def get_conversation(
    conversation_id: UUID,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        conversation = db.execute("""
            SELECT id, business_id, created_at, updated_at FROM ai.conversations
            WHERE id=%s AND user_id=%s
        """, (conversation_id, session["user_id"])).fetchone()
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")
        rows = db.execute("""
            SELECT id, role, content, provider, evidence, created_at
            FROM ai.messages WHERE conversation_id=%s ORDER BY created_at
        """, (conversation_id,)).fetchall()
    return {
        "id": str(conversation[0]),
        "business_id": str(conversation[1]) if conversation[1] else None,
        "created_at": conversation[2],
        "updated_at": conversation[3],
        "messages": [
            {
                "id": str(row[0]), "role": row[1], "content": row[2],
                "provider": row[3], "evidence": row[4], "created_at": row[5],
            }
            for row in rows
        ],
    }


@app.post("/v1/ai-feedback", status_code=201)
def report_ai_feedback(
    request: AIFeedbackRequest,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        conversation = db.execute("""
            SELECT id FROM ai.conversations WHERE id=%s AND user_id=%s
        """, (request.conversation_id, session["user_id"])).fetchone()
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")
        if request.message_id:
            message = db.execute("""
                SELECT 1 FROM ai.messages WHERE id=%s AND conversation_id=%s AND role='assistant'
            """, (request.message_id, request.conversation_id)).fetchone()
            if not message:
                raise HTTPException(status_code=404, detail="Assistant message not found")
        row = db.execute("""
            INSERT INTO ai.feedback(user_id, conversation_id, message_id, reason, details)
            VALUES (%s, %s, %s, %s, %s) RETURNING id, status, created_at
        """, (
            session["user_id"], request.conversation_id, request.message_id,
            request.reason.strip(), request.details.strip(),
        )).fetchone()
    return {"id": str(row[0]), "status": row[1], "created_at": row[2]}


@app.get("/v1/me/inbox")
def get_inbox(
    limit: int = Query(default=50, ge=1, le=100),
    before: datetime | None = None,
    authorization: str | None = Header(default=None),
) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        profile = db.execute("SELECT language FROM identity.profiles WHERE user_id=%s", (session["user_id"],)).fetchone()
        locale = profile[0] if profile else "fi"
        rows = db.execute("""
            SELECT id, message_type, title_fi, title_en, body_fi, body_en,
              business_id, source_type, source_id, created_at, read_at
            FROM notifications.inbox
            WHERE user_id=%s AND (%s::timestamptz IS NULL OR created_at < %s)
            ORDER BY created_at DESC LIMIT %s
        """, (session["user_id"], before, before, limit)).fetchall()
        unread = db.execute("""
            SELECT count(*) FROM notifications.inbox WHERE user_id=%s AND read_at IS NULL
        """, (session["user_id"],)).fetchone()[0]
    return {
        "unread_count": unread,
        "items": [
            {
                "id": str(row[0]), "type": row[1],
                "title": row[2] if locale == "fi" else row[3],
                "body": row[4] if locale == "fi" else row[5],
                "business_id": str(row[6]) if row[6] else None,
                "source_type": row[7], "source_id": str(row[8]) if row[8] else None,
                "created_at": row[9], "read_at": row[10],
            }
            for row in rows
        ],
    }


@app.post("/v1/me/inbox/{item_id}/read")
def mark_inbox_read(item_id: UUID, authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        row = db.execute("""
            UPDATE notifications.inbox SET read_at=COALESCE(read_at, now())
            WHERE id=%s AND user_id=%s RETURNING id, read_at
        """, (item_id, session["user_id"])).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Inbox item not found")
    return {"id": str(row[0]), "read_at": row[1]}


@app.get("/v1/admin/health")
def admin_health(authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    require_platform_role(session["user_id"], {"support", "admin"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        db.execute("SELECT 1")
        db_status = "connected"
    return {"api": "healthy", "database": db_status, "checked_at": datetime.now(timezone.utc)}


@app.get("/v1/admin/audit")
def admin_audit(
    business_id: UUID | None = None,
    before: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    authorization: str | None = Header(default=None),
) -> list[dict]:
    session = get_session(authorization)
    require_platform_role(session["user_id"], {"support", "admin"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT id, actor_user_id, business_id, action, target_type, target_id, metadata, created_at
            FROM operations.audit_events
            WHERE (%s::uuid IS NULL OR business_id=%s)
              AND (%s::timestamptz IS NULL OR created_at < %s)
            ORDER BY created_at DESC LIMIT %s
        """, (business_id, business_id, before, before, limit)).fetchall()
    return [
        {
            "id": str(row[0]), "actor_user_id": str(row[1]) if row[1] else None,
            "business_id": str(row[2]) if row[2] else None, "action": row[3],
            "target_type": row[4], "target_id": row[5], "metadata": row[6],
            "created_at": row[7],
        }
        for row in rows
    ]


@app.get("/v1/admin/operations")
def admin_operations(authorization: str | None = Header(default=None)) -> dict:
    session = get_session(authorization)
    require_platform_role(session["user_id"], {"admin"})
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        jobs = db.execute("""
            SELECT status, count(*), min(created_at)
            FROM operations.jobs GROUP BY status ORDER BY status
        """).fetchall()
        pending_events = db.execute("""
            SELECT count(*), min(created_at) FROM operations.outbox_events WHERE published_at IS NULL
        """).fetchone()
    return {
        "jobs": [
            {"status": row[0], "count": row[1], "oldest_created_at": row[2]}
            for row in jobs
        ],
        "unpublished_outbox_events": pending_events[0],
        "oldest_unpublished_event": pending_events[1],
        "checked_at": datetime.now(timezone.utc),
    }
