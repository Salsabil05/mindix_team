"""FastAPI backend for the AI Performance & Sustainability Intelligence Platform."""
import hashlib
import hmac
import os
import re
import secrets
import sys
from datetime import datetime, timedelta

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import numpy as np  # noqa: F401
import pandas as pd
from jose import JWTError, jwt
from pydantic import BaseModel, EmailStr, Field, field_validator

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import db  # noqa: E402
from ml import user_models  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SECRET_KEY = os.environ.get("JWT_SECRET", secrets.token_hex(32))
ALGORITHM = "HS256"
TOKEN_TTL_HOURS = 24 * 7

app = FastAPI(title="AI Performance & Sustainability Intelligence")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                   "http://localhost:5174", "http://127.0.0.1:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer(auto_error=False)


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000).hex()


def create_token(user_id: int) -> str:
    exp = datetime.utcnow() + timedelta(hours=TOKEN_TTL_HOURS)
    return jwt.encode({"sub": str(user_id), "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(creds: HTTPAuthorizationCredentials = Depends(security)):
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload["sub"])
    except (JWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    return user


# ---------------------------------------------------------------------------
# Auth schemas
# ---------------------------------------------------------------------------

class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2)
    company_name: str = Field(min_length=2)
    email: EmailStr
    password: str = Field(min_length=8)
    confirm_password: str

    @field_validator("password")
    @classmethod
    def strong_password(cls, v):
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Password must contain letters and digits")
        return v

    @field_validator("confirm_password")
    @classmethod
    def passwords_match(cls, v, info):
        if "password" in info.data and v != info.data["password"]:
            raise ValueError("Passwords do not match")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    remember_me: bool = False


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    email: EmailStr
    code: str
    new_password: str = Field(min_length=8)


# ---------------------------------------------------------------------------
# Prediction schemas
# ---------------------------------------------------------------------------

class PredictIn(BaseModel):
    inputs: dict
    outputs: list[str] | None = None


class RecommendIn(BaseModel):
    config: dict
    priority: str = "balanced"


# ---------------------------------------------------------------------------
# Startup
# ---------------------------------------------------------------------------

@app.on_event("startup")
def startup():
    db.init_db()
    pass  # models load lazily on first use


# ---------------------------------------------------------------------------
# Auth endpoints
# ---------------------------------------------------------------------------

@app.post("/api/auth/register")
def register(body: RegisterIn):
    if db.get_user_by_email(body.email):
        raise HTTPException(400, "An account with this email already exists")
    salt = secrets.token_hex(16)
    pwd_hash = hash_password(body.password, salt)
    uid = db.create_user(body.full_name, body.company_name, body.email, pwd_hash, salt)
    user = db.get_user_by_id(uid)
    return {"token": create_token(uid), "user": _public_user(user)}


@app.post("/api/auth/login")
def login(body: LoginIn):
    user = db.get_user_by_email(body.email)
    if not user or not hmac.compare_digest(
        hash_password(body.password, user["salt"]), user["password_hash"]
    ):
        raise HTTPException(401, "Invalid email or password")
    return {"token": create_token(user["id"]), "user": _public_user(user)}


# in-memory reset codes (dev-grade; replace with email delivery in production)
_reset_codes: dict[str, str] = {}


@app.post("/api/auth/forgot-password")
def forgot_password(body: ForgotIn):
    user = db.get_user_by_email(body.email)
    if user:
        code = f"{secrets.randbelow(900000) + 100000}"
        _reset_codes[user["email"]] = code
        # In production this code would be emailed. For local dev it is returned.
        return {"message": "Reset code generated", "dev_code": code}
    return {"message": "If this email exists, a reset code was generated"}


@app.post("/api/auth/reset-password")
def reset_password(body: ResetIn):
    code = _reset_codes.get(body.email.lower())
    if not code or not hmac.compare_digest(code, body.code):
        raise HTTPException(400, "Invalid or expired reset code")
    user = db.get_user_by_email(body.email)
    if not user:
        raise HTTPException(404, "User not found")
    salt = secrets.token_hex(16)
    db.update_password(user["id"], hash_password(body.new_password, salt), salt)
    _reset_codes.pop(body.email.lower(), None)
    return {"message": "Password updated"}


@app.get("/api/auth/me")
def me(user=Depends(get_current_user)):
    analyses = db.count_analyses(user["id"])
    return {"user": _public_user(user), "analyses_count": analyses}


def _public_user(u):
    return {
        "id": u["id"],
        "full_name": u["full_name"],
        "company_name": u["company_name"],
        "email": u["email"],
        "created_at": u["created_at"],
    }


# ---------------------------------------------------------------------------
# Options for forms — powered by the user's own models + master dataset
# ---------------------------------------------------------------------------

@app.get("/api/options")
def options():
    try:
        return user_models.options()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(503, f"Models not ready: {exc}")


# ---------------------------------------------------------------------------
# Prediction endpoints — user's scikit-learn models (performance + energy)
# ---------------------------------------------------------------------------

MODEL_FOR_TYPE = {"performance": "performance", "energy": "energy"}


@app.post("/api/predict/{analysis_type}")
def predict_endpoint(analysis_type: str, body: PredictIn, user=Depends(get_current_user)):
    if analysis_type not in MODEL_FOR_TYPE:
        raise HTTPException(404, "Unknown analysis type")
    try:
        user_models.load_all()
        if analysis_type == "performance":
            all_preds = user_models.predict_performance(body.inputs)
        else:
            all_preds = user_models.predict_energy(body.inputs)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(422, f"Prediction failed: {exc}")

    analysis_id = db.save_analysis(user["id"], analysis_type, body.inputs,
                                   {"all": all_preds, "selected": all_preds})
    return {
        "analysis_id": analysis_id,
        "type": analysis_type,
        "outputs": all_preds,
        "all_outputs": all_preds,
    }


@app.post("/api/recommend")
def recommend_endpoint(body: RecommendIn, user=Depends(get_current_user)):
    priorities = {"lowest_energy", "best_performance", "balanced"}
    if body.priority not in priorities:
        raise HTTPException(400, "Invalid priority")
    try:
        result = user_models.recommend(body.config, body.priority)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(422, f"Recommendation failed: {exc}")

    db.save_analysis(
        user["id"], "recommendation",
        {"config": body.config, "priority": body.priority},
        result,
    )
    return result


# ---------------------------------------------------------------------------
# Analysis history
# ---------------------------------------------------------------------------

@app.get("/api/analyses")
def analyses(user=Depends(get_current_user)):
    return {"analyses": db.list_analyses(user["id"])}


@app.get("/api/analyses/{analysis_id}")
def analysis_detail(analysis_id: int, user=Depends(get_current_user)):
    item = db.get_analysis(user["id"], analysis_id)
    if not item:
        raise HTTPException(404, "Analysis not found")
    return item


@app.delete("/api/analyses/{analysis_id}")
def analysis_delete(analysis_id: int, user=Depends(get_current_user)):
    if not db.delete_analysis(user["id"], analysis_id):
        raise HTTPException(404, "Analysis not found")
    return {"deleted": True}


@app.delete("/api/analyses")
def analyses_clear(user=Depends(get_current_user)):
    with db.get_db() as conn:
        conn.execute("DELETE FROM analyses WHERE user_id=?", (user["id"],))
    return {"deleted": True}


@app.get("/api/health")
def health():
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
