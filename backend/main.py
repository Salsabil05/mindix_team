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
from ml import common, predictor, recommend  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SECRET_KEY = os.environ.get("JWT_SECRET", secrets.token_hex(32))
ALGORITHM = "HS256"
TOKEN_TTL_HOURS = 24 * 7

app = FastAPI(title="AI Performance & Sustainability Intelligence")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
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
    predictor.load_all()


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
# Options for forms
# ---------------------------------------------------------------------------

def _prep(name):
    """Return preprocessor dict, loading from disk if the model isn't loaded."""
    if name in predictor.MODELS:
        return predictor.MODELS[name]["prep"]
    import joblib
    path = os.path.join(predictor.PREP_DIR, f"{name}_preprocessor.joblib")
    return joblib.load(path)


@app.get("/api/options")
def options():
    perf = _prep("performance")
    water = _prep("water")
    levels = perf["cat_levels"]
    _ = water  # preprocessor presence check only

    # context window raw values + numeric ranges, sampled from dataset
    _, env = common.load_datasets()
    ctx_values = sorted(env["ContextWindow"].dropna().astype(str).unique().tolist())
    lengths = sorted(env["length"].dropna().astype(str).unique().tolist())

    def rng(col):
        s = pd.to_numeric(env[col], errors="coerce").dropna()
        return {"min": float(s.min()), "max": float(s.max()), "median": float(s.median())}

    return {
        "categorical": {
            "Size": levels["Size"],
            "Hardware": levels["Hardware"],
            "Host": levels["Host"],
            "length": lengths,
            "Model": levels["Model"],
            "ContextWindow": ctx_values,
        },
        "numeric": {
            "Query Length": rng("Query Length"),
            "GPUs Power Draw": rng("GPUs Power Draw"),
            "Non-GPUs Power Draw": rng("Non-GPUs Power Draw"),
            "Max GPU Power Utilization": rng("Max GPU Power Utilization"),
            "Min GPU Power Utilization": rng("Min GPU Power Utilization"),
            "Non-GPU Power Utilization": rng("Non-GPU Power Utilization"),
            "PUE": rng("PUE"),
            "WUE (Site)": rng("WUE (Site)"),
            "WUE (Source)": rng("WUE (Source)"),
        },
        "targets": {
            "water": list(common.WATER_TARGETS),
        },
        "target_meta": {"water": common.TARGET_META["water"]},
    }


# ---------------------------------------------------------------------------
# Prediction endpoints
# ---------------------------------------------------------------------------

MODEL_FOR_TYPE = {"water": "water"}


@app.post("/api/predict/{analysis_type}")
def predict_endpoint(analysis_type: str, body: PredictIn, user=Depends(get_current_user)):
    if analysis_type not in MODEL_FOR_TYPE:
        raise HTTPException(404, "Unknown analysis type")
    name = MODEL_FOR_TYPE[analysis_type]
    try:
        all_preds = predictor.predict(name, body.inputs)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(422, f"Prediction failed: {exc}")

    targets = list(all_preds.keys())
    selected = body.outputs or targets
    selected = [t for t in selected if t in all_preds]
    outputs = {t: all_preds[t] for t in selected}

    analysis_id = db.save_analysis(user["id"], analysis_type, body.inputs,
                                   {"all": all_preds, "selected": outputs})
    return {
        "analysis_id": analysis_id,
        "type": analysis_type,
        "outputs": outputs,
        "all_outputs": all_preds,
        "target_meta": common.TARGET_META[analysis_type],
    }


@app.post("/api/recommend")
def recommend_endpoint(body: RecommendIn, user=Depends(get_current_user)):
    priorities = {"lowest_water", "most_consistent"}
    if body.priority not in priorities:
        raise HTTPException(400, "Invalid priority")
    try:
        result = recommend.recommend(body.config, body.priority)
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
