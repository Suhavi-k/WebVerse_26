import json
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.database import get_connection, init_db

app = FastAPI(title="CareBridge — Healthcare & Human Welfare Coordination")

BASE_DIR = __file__
from pathlib import Path

ROOT_DIR = Path(BASE_DIR).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"

app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


@app.on_event("startup")
def on_startup():
    init_db()


# --- Pydantic Models ---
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


# --- Helpers ---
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


# --- Frontend & Health ---
@app.get("/")
def serve_index():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/api/health")
def health():
    return {"status": "ok"}


# --- Unified State Snapshot ---
@app.get("/api/state")
def get_all_state(
    search: str = "",
    specialization: str = "",
    location: str = "",
    blood_group: str = "",
    donor_location: str = "",
):
    conn = get_connection()
    cur = conn.cursor()

    # Providers (with optional search/specialization/location filters)
    prov_rows = cur.execute("SELECT * FROM providers ORDER BY id ASC").fetchall()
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

    # All providers (unfiltered) for dropdowns & reference
    all_providers = [serialize_provider(r) for r in prov_rows]

    # Appointments joined with provider details
    appt_rows = cur.execute(
        """
        SELECT a.*, p.name AS provider_name, p.specialization, p.facility, p.location
        FROM appointments a
        JOIN providers p ON a.provider_id = p.id
        ORDER BY a.id DESC
        """
    ).fetchall()
    appointments = [dict(r) for r in appt_rows]

    # Assistance providers / donors
    don_rows = cur.execute("SELECT * FROM assistance_providers ORDER BY id ASC").fetchall()
    assistance_providers = []
    for r in don_rows:
        item = dict(r)
        if blood_group and blood_group != "All":
            if item["blood_group"] != blood_group:
                continue
        if donor_location and donor_location != "All" and item["location"] != donor_location:
            continue
        assistance_providers.append(item)

    # Medical & blood requests
    med_rows = cur.execute("SELECT * FROM medical_requests ORDER BY id DESC").fetchall()
    medical_requests = [dict(r) for r in med_rows]

    # Volunteer tasks
    vol_rows = cur.execute("SELECT * FROM volunteer_tasks ORDER BY id DESC").fetchall()
    volunteer_tasks = [dict(r) for r in vol_rows]

    conn.close()

    return {
        "providers": providers,
        "all_providers": all_providers,
        "appointments": appointments,
        "assistance_providers": assistance_providers,
        "medical_requests": medical_requests,
        "volunteer_tasks": volunteer_tasks,
    }


# --- 1. Appointments ---
@app.post("/api/appointments")
def create_appointment(payload: AppointmentCreate):
    conn = get_connection()
    cur = conn.cursor()

    prov = cur.execute("SELECT * FROM providers WHERE id = ?", (payload.provider_id,)).fetchone()
    if not prov:
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")

    slots = json.loads(prov["slots_json"])
    if payload.slot not in slots:
        conn.close()
        raise HTTPException(status_code=400, detail="Selected slot is no longer available")

    # Remove booked slot so double-booking cannot happen
    updated_slots = [s for s in slots if s != payload.slot]
    cur.execute(
        "UPDATE providers SET slots_json = ? WHERE id = ?",
        (json.dumps(updated_slots), payload.provider_id),
    )

    cur.execute(
        """
        INSERT INTO appointments (provider_id, patient_name, slot, reason, status)
        VALUES (?, ?, ?, ?, 'Confirmed')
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

    created = cur.execute(
        """
        SELECT a.*, p.name AS provider_name, p.specialization, p.facility, p.location
        FROM appointments a
        JOIN providers p ON a.provider_id = p.id
        WHERE a.id = ?
        """,
        (appt_id,),
    ).fetchone()
    conn.close()

    return {"message": "Appointment confirmed", "appointment": dict(created)}


@app.patch("/api/appointments/{appt_id}")
def update_appointment_status(appt_id: int, payload: AppointmentStatusUpdate):
    allowed = {"Confirmed", "Checked-In", "Completed", "Cancelled"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid status")

    conn = get_connection()
    cur = conn.cursor()
    row = cur.execute("SELECT * FROM appointments WHERE id = ?", (appt_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Appointment not found")

    # If cancelled, restore slot back to provider
    if payload.status == "Cancelled" and row["status"] != "Cancelled":
        prov = cur.execute("SELECT * FROM providers WHERE id = ?", (row["provider_id"],)).fetchone()
        if prov:
            slots = json.loads(prov["slots_json"])
            if row["slot"] not in slots:
                slots.append(row["slot"])
                cur.execute(
                    "UPDATE providers SET slots_json = ? WHERE id = ?",
                    (json.dumps(slots), row["provider_id"]),
                )

    cur.execute("UPDATE appointments SET status = ? WHERE id = ?", (payload.status, appt_id))
    conn.commit()
    updated = cur.execute("SELECT * FROM appointments WHERE id = ?", (appt_id,)).fetchone()
    conn.close()
    return {"appointment": dict(updated)}


# --- 2. Medical & Blood Requests ---
@app.post("/api/medical-requests")
def create_medical_request(payload: MedicalRequestCreate):
    conn = get_connection()
    cur = conn.cursor()

    bg = (payload.blood_group or "").strip()
    cur.execute(
        """
        INSERT INTO medical_requests
        (requester_name, category, blood_group, item_or_need, location, urgency, status, assigned_to)
        VALUES (?, ?, ?, ?, ?, ?, 'Open', '')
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
    created = cur.execute("SELECT * FROM medical_requests WHERE id = ?", (req_id,)).fetchone()
    conn.close()
    return {"message": "Medical assistance request submitted", "request": dict(created)}


@app.patch("/api/medical-requests/{req_id}")
def update_medical_request(req_id: int, payload: MedicalRequestUpdate):
    allowed = {"Open", "Matching", "Fulfilled", "Closed"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid status")

    conn = get_connection()
    cur = conn.cursor()
    row = cur.execute("SELECT * FROM medical_requests WHERE id = ?", (req_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Request not found")

    assigned = payload.assigned_to.strip() if payload.assigned_to else row["assigned_to"]
    cur.execute(
        "UPDATE medical_requests SET status = ?, assigned_to = ? WHERE id = ?",
        (payload.status, assigned, req_id),
    )
    conn.commit()
    updated = cur.execute("SELECT * FROM medical_requests WHERE id = ?", (req_id,)).fetchone()
    conn.close()
    return {"request": dict(updated)}


# --- 3. Community Volunteer Tasks ---
@app.post("/api/volunteer-tasks")
def create_volunteer_task(payload: VolunteerTaskCreate):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO volunteer_tasks
        (requester_name, support_type, details, location, preferred_time, status, volunteer_name, progress_note)
        VALUES (?, ?, ?, ?, ?, 'Pending', '', 'Awaiting volunteer pickup')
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
    created = cur.execute("SELECT * FROM volunteer_tasks WHERE id = ?", (task_id,)).fetchone()
    conn.close()
    return {"message": "Community support request posted", "task": dict(created)}


@app.patch("/api/volunteer-tasks/{task_id}")
def update_volunteer_task(task_id: int, payload: VolunteerTaskUpdate):
    allowed = {"Pending", "In Progress", "Completed"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid task status")

    conn = get_connection()
    cur = conn.cursor()
    row = cur.execute("SELECT * FROM volunteer_tasks WHERE id = ?", (task_id,)).fetchone()
    if not row:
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
        SET status = ?, volunteer_name = ?, progress_note = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (payload.status, vol_name, note, task_id),
    )
    conn.commit()
    updated = cur.execute("SELECT * FROM volunteer_tasks WHERE id = ?", (task_id,)).fetchone()
    conn.close()
    return {"task": dict(updated)}