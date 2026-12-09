import json
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.database import get_connection, init_db

app = FastAPI(title="CareBridge – Healthcare & Human Welfare Coordination")

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"

app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


@app.on_event("startup")
def on_startup():
    init_db()


class LoginRequest(BaseModel):
    email: str
    password: str
    role: Optional[str] = None


class AppointmentCreate(BaseModel):
    provider_id: int
    patient_name: str
    slot: str
    reason: str


class AppointmentStatusUpdate(BaseModel):
    status: str


class MedicalRequestCreate(BaseModel):
    requester_name: str
    category: str
    blood_group: Optional[str] = ""
    item_or_need: str
    location: str
    urgency: str = "Normal"


class MedicalRequestUpdate(BaseModel):
    status: str
    assigned_to: Optional[str] = ""


class VolunteerTaskCreate(BaseModel):
    requester_name: str
    support_type: str
    details: str
    location: str
    preferred_time: str


class VolunteerTaskUpdate(BaseModel):
    status: str
    volunteer_name: Optional[str] = ""
    progress_note: Optional[str] = ""


def require_role(x_user_role: Optional[str], allowed_roles: set[str]):
    """Check optional X-User-Role header when sent by the frontend."""
    if x_user_role is None or not x_user_role.strip():
        return
    if x_user_role.strip().lower() not in allowed_roles:
        raise HTTPException(
            status_code=403,
            detail=f"Action requires one of these roles: {', '.join(sorted(allowed_roles))}",
        )


def serialize_provider(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "role": row["role"],
        "specialization": row["specialization"],
        "facility": row["facility"],
        "location": row["location"],
        "slots": json.loads(row["slots_json"]),
    }


@app.get("/")
def serve_index():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/login")
def login_user(payload: LoginRequest):
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        sql = """
            SELECT id, name, email, role, provider_id
            FROM users
            WHERE LOWER(email) = LOWER(%s) AND password = %s
        """
        params: list = [payload.email.strip()]
        params.append(payload.password)

        if payload.role and payload.role.strip():
            sql += " AND LOWER(role) = LOWER(%s)"
            params.append(payload.role.strip())

        cur.execute(sql, tuple(params))
        user = cur.fetchone()
        if not user:
            raise HTTPException(status_code=401, detail="Invalid email, password, or role")

        return {"user": user}
    finally:
        cur.close()
        conn.close()


@app.get("/api/state")
def get_all_state(
    search: str = "",
    specialization: str = "",
    location: str = "",
    blood_group: str = "",
    donor_location: str = "",
):
    conn = get_connection()
    cur = conn.cursor(dictionary=True)

    cur.execute("SELECT * FROM providers ORDER BY id ASC")
    prov_rows = cur.fetchall()
    providers = []
    for r in prov_rows:
        p = serialize_provider(r)
        if search:
            q = search.lower()
            haystack = f"{p['name']} {p['facility']} {p['specialization']} {p['location']}".lower()
            if q not in haystack:
                continue
        if specialization and specialization != "All" and p["specialization"] != specialization:
            continue
        if location and location != "All" and p["location"] != location:
            continue
        providers.append(p)

    all_providers = [serialize_provider(r) for r in prov_rows]

    cur.execute(
        """
        SELECT a.*, p.name AS provider_name, p.specialization, p.facility, p.location
        FROM appointments a
        JOIN providers p ON a.provider_id = p.id
        ORDER BY a.id DESC
        """
    )
    appointments = cur.fetchall()

    cur.execute("SELECT * FROM assistance_providers ORDER BY id ASC")
    don_rows = cur.fetchall()
    assistance_providers = []
    for item in don_rows:
        if blood_group and blood_group != "All" and item["blood_group"] != blood_group:
            continue
        if donor_location and donor_location != "All" and item["location"] != donor_location:
            continue
        assistance_providers.append(item)

    cur.execute("SELECT * FROM medical_requests ORDER BY id DESC")
    medical_requests = cur.fetchall()

    cur.execute("SELECT * FROM volunteer_tasks ORDER BY id DESC")
    volunteer_tasks = cur.fetchall()

    cur.close()
    conn.close()

    return {
        "providers": providers,
        "all_providers": all_providers,
        "appointments": appointments,
        "assistance_providers": assistance_providers,
        "medical_requests": medical_requests,
        "volunteer_tasks": volunteer_tasks,
    }


@app.post("/api/appointments")
def create_appointment(
    payload: AppointmentCreate,
    x_user_role: Optional[str] = Header(default=None),
):
    require_role(x_user_role, {"user"})

    conn = get_connection()
    cur = conn.cursor(dictionary=True)

    cur.execute("SELECT * FROM providers WHERE id = %s", (payload.provider_id,))
    prov = cur.fetchone()
    if not prov:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")

    slots = json.loads(prov["slots_json"])
    if payload.slot not in slots:
        cur.close()
        conn.close()
        raise HTTPException(status_code=400, detail="Selected slot is no longer available")

    updated_slots = [s for s in slots if s != payload.slot]
    cur.execute(
        "UPDATE providers SET slots_json = %s WHERE id = %s",
        (json.dumps(updated_slots), payload.provider_id),
    )

    cur.execute(
        """
        INSERT INTO appointments (provider_id, patient_name, slot, reason, status)
        VALUES (%s, %s, %s, %s, 'Confirmed')
        """,
        (
            payload.provider_id,
            payload.patient_name.strip(),
            payload.slot,
            payload.reason.strip() or "General Consultation",
        ),
    )
    appt_id = cur.lastrowid
    conn.commit()

    cur.execute(
        """
        SELECT a.*, p.name AS provider_name, p.specialization, p.facility, p.location
        FROM appointments a
        JOIN providers p ON a.provider_id = p.id
        WHERE a.id = %s
        """,
        (appt_id,),
    )
    created = cur.fetchone()
    cur.close()
    conn.close()

    return {"message": "Appointment confirmed", "appointment": created}


@app.patch("/api/appointments/{appt_id}")
def update_appointment_status(
    appt_id: int,
    payload: AppointmentStatusUpdate,
    x_user_role: Optional[str] = Header(default=None),
):
    require_role(x_user_role, {"doctor", "user"})

    allowed = {"Confirmed", "Checked-In", "Completed", "Cancelled"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid status")

    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM appointments WHERE id = %s", (appt_id,))
    row = cur.fetchone()
    if not row:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail="Appointment not found")

    if payload.status == "Cancelled" and row["status"] != "Cancelled":
        cur.execute("SELECT * FROM providers WHERE id = %s", (row["provider_id"],))
        prov = cur.fetchone()
        if prov:
            slots = json.loads(prov["slots_json"])
            if row["slot"] not in slots:
                slots.append(row["slot"])
                cur.execute(
                    "UPDATE providers SET slots_json = %s WHERE id = %s",
                    (json.dumps(slots), row["provider_id"]),
                )

    cur.execute("UPDATE appointments SET status = %s WHERE id = %s", (payload.status, appt_id))
    conn.commit()
    cur.execute("SELECT * FROM appointments WHERE id = %s", (appt_id,))
    updated = cur.fetchone()
    cur.close()
    conn.close()
    return {"appointment": updated}


@app.post("/api/medical-requests")
def create_medical_request(
    payload: MedicalRequestCreate,
    x_user_role: Optional[str] = Header(default=None),
):
    require_role(x_user_role, {"user"})

    conn = get_connection()
    cur = conn.cursor(dictionary=True)

    bg = (payload.blood_group or "").strip()
    cur.execute(
        """
        INSERT INTO medical_requests
        (requester_name, category, blood_group, item_or_need, location, urgency, status, assigned_to)
        VALUES (%s, %s, %s, %s, %s, %s, 'Open', '')
        """,
        (
            payload.requester_name.strip(),
            payload.category.strip(),
            bg,
            payload.item_or_need.strip(),
            payload.location.strip(),
            payload.urgency.strip(),
        ),
    )
    req_id = cur.lastrowid
    conn.commit()
    cur.execute("SELECT * FROM medical_requests WHERE id = %s", (req_id,))
    created = cur.fetchone()
    cur.close()
    conn.close()
    return {"message": "Medical assistance request submitted", "request": created}


@app.patch("/api/medical-requests/{req_id}")
def update_medical_request(
    req_id: int,
    payload: MedicalRequestUpdate,
    x_user_role: Optional[str] = Header(default=None),
):
    require_role(x_user_role, {"volunteer", "doctor"})

    allowed = {"Open", "Matching", "Fulfilled", "Closed"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid status")

    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM medical_requests WHERE id = %s", (req_id,))
    row = cur.fetchone()
    if not row:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail="Request not found")

    assigned = payload.assigned_to.strip() if payload.assigned_to else row["assigned_to"]
    cur.execute(
        "UPDATE medical_requests SET status = %s, assigned_to = %s WHERE id = %s",
        (payload.status, assigned, req_id),
    )
    conn.commit()
    cur.execute("SELECT * FROM medical_requests WHERE id = %s", (req_id,))
    updated = cur.fetchone()
    cur.close()
    conn.close()
    return {"request": updated}


@app.post("/api/volunteer-tasks")
def create_volunteer_task(
    payload: VolunteerTaskCreate,
    x_user_role: Optional[str] = Header(default=None),
):
    require_role(x_user_role, {"user"})

    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """
        INSERT INTO volunteer_tasks
        (requester_name, support_type, details, location, preferred_time, status, volunteer_name, progress_note)
        VALUES (%s, %s, %s, %s, %s, 'Pending', '', 'Awaiting volunteer pickup')
        """,
        (
            payload.requester_name.strip(),
            payload.support_type.strip(),
            payload.details.strip(),
            payload.location.strip(),
            payload.preferred_time.strip(),
        ),
    )
    task_id = cur.lastrowid
    conn.commit()
    cur.execute("SELECT * FROM volunteer_tasks WHERE id = %s", (task_id,))
    created = cur.fetchone()
    cur.close()
    conn.close()
    return {"message": "Community support request posted", "task": created}


@app.patch("/api/volunteer-tasks/{task_id}")
def update_volunteer_task(
    task_id: int,
    payload: VolunteerTaskUpdate,
    x_user_role: Optional[str] = Header(default=None),
):
    require_role(x_user_role, {"volunteer"})

    allowed = {"Pending", "In Progress", "Completed"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid task status")

    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM volunteer_tasks WHERE id = %s", (task_id,))
    row = cur.fetchone()
    if not row:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail="Volunteer task not found")

    vol_name = payload.volunteer_name.strip() if payload.volunteer_name else row["volunteer_name"]
    note = payload.progress_note.strip() if payload.progress_note else row["progress_note"]

    if payload.status == "In Progress" and not vol_name:
        vol_name = "Assigned Volunteer"
    if payload.status == "Completed" and not payload.progress_note:
        note = "Completed and verified"

    cur.execute(
        """
        UPDATE volunteer_tasks
        SET status = %s, volunteer_name = %s, progress_note = %s
        WHERE id = %s
        """,
        (payload.status, vol_name, note, task_id),
    )
    conn.commit()
    cur.execute("SELECT * FROM volunteer_tasks WHERE id = %s", (task_id,))
    updated = cur.fetchone()
    cur.close()
    conn.close()
    return {"task": updated}