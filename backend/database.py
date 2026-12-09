import json
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "healthcare.db"


def get_connection():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_connection()
    cur = conn.cursor()

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS providers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            specialization TEXT NOT NULL,
            facility TEXT NOT NULL,
            location TEXT NOT NULL,
            slots_json TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            provider_id INTEGER NOT NULL,
            patient_name TEXT NOT NULL,
            slot TEXT NOT NULL,
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Confirmed',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (provider_id) REFERENCES providers (id)
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS assistance_providers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            provider_type TEXT NOT NULL,
            blood_group TEXT NOT NULL,
            location TEXT NOT NULL,
            availability TEXT NOT NULL,
            contact_note TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS medical_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            requester_name TEXT NOT NULL,
            category TEXT NOT NULL,
            blood_group TEXT DEFAULT '',
            item_or_need TEXT NOT NULL,
            location TEXT NOT NULL,
            urgency TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Open',
            assigned_to TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS volunteer_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            requester_name TEXT NOT NULL,
            support_type TEXT NOT NULL,
            details TEXT NOT NULL,
            location TEXT NOT NULL,
            preferred_time TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending',
            volunteer_name TEXT DEFAULT '',
            progress_note TEXT DEFAULT 'Awaiting volunteer pickup',
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    # Seed healthcare providers if empty
    if cur.execute("SELECT COUNT(*) FROM providers").fetchone()[0] == 0:
        sample_providers = [
            (
                "Dr. Meera Deshmukh",
                "General Physician",
                "General Medicine",
                "Sahyadri Care Clinic",
                "Kothrud, Pune",
                json.dumps(["10:30 AM", "11:15 AM", "04:00 PM", "05:15 PM"]),
            ),
            (
                "Dr. Rohan Kulkarni",
                "Cardiologist",
                "Cardiology",
                "Deccan Heart & Wellness Center",
                "Deccan, Pune",
                json.dumps(["09:45 AM", "12:00 PM", "03:30 PM"]),
            ),
            (
                "Dr. Ananya Joshi",
                "Pediatrician",
                "Pediatrics",
                "Kondhwa Community Hospital",
                "Kondhwa, Pune",
                json.dumps(["10:00 AM", "01:30 PM", "04:45 PM", "06:00 PM"]),
            ),
            (
                "Dr. Siddharth Patwardhan",
                "Orthopedic Specialist",
                "Orthopedics",
                "Shivajinagar Bone & Joint Clinic",
                "Shivajinagar, Pune",
                json.dumps(["11:00 AM", "02:15 PM", "05:00 PM"]),
            ),
        ]
        cur.executemany(
            """
            INSERT INTO providers (name, role, specialization, facility, location, slots_json)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            sample_providers,
        )

    # Seed donors & medical assistance providers if empty
    if cur.execute("SELECT COUNT(*) FROM assistance_providers").fetchone()[0] == 0:
        sample_assistance = [
            (
                "Aarav Nair",
                "Registered Blood Donor",
                "O+",
                "Kondhwa, Pune",
                "Available Today",
                "Verified volunteer donor; coordinates via hospital desk.",
            ),
            (
                "Sneha Gokhale",
                "Registered Blood Donor",
                "B+",
                "Kothrud, Pune",
                "Available Today",
                "Can travel within West Pune for urgent transfusion coordination.",
            ),
            (
                "Jan Seva Medicine Desk",
                "Essential Medicine Support",
                "N/A",
                "Deccan, Pune",
                "9 AM – 8 PM",
                "Helps locate authorized pharmacies & prescription assistance.",
            ),
            (
                "Vikramaditya More",
                "Registered Blood Donor",
                "A-",
                "Shivajinagar, Pune",
                "On Call",
                "Rare blood group registry member; available with prior notice.",
            ),
            (
                "Karuna Medical Aid Collective",
                "Medical Equipment & Supplies",
                "N/A",
                "Kondhwa, Pune",
                "Active Daily",
                "Coordinates oxygen concentrators, glucometers, and first-aid kits.",
            ),
        ]
        cur.executemany(
            """
            INSERT INTO assistance_providers
            (name, provider_type, blood_group, location, availability, contact_note)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            sample_assistance,
        )

    # Seed sample medical requests if empty
    if cur.execute("SELECT COUNT(*) FROM medical_requests").fetchone()[0] == 0:
        sample_med_requests = [
            (
                "Priya Shinde",
                "Blood",
                "O+",
                "2 units O+ blood needed for scheduled surgery support",
                "Kondhwa, Pune",
                "Urgent",
                "Matching",
                "Aarav Nair",
            ),
            (
                "Harish Tawde",
                "Medicine",
                "",
                "Insulin glargine & cold-pack delivery coordination",
                "Kothrud, Pune",
                "Normal",
                "Open",
                "",
            ),
        ]
        cur.executemany(
            """
            INSERT INTO medical_requests
            (requester_name, category, blood_group, item_or_need, location, urgency, status, assigned_to)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            sample_med_requests,
        )

    # Seed sample community volunteer tasks if empty
    if cur.execute("SELECT COUNT(*) FROM volunteer_tasks").fetchone()[0] == 0:
        sample_vol_tasks = [
            (
                "Nandini Chavan",
                "Hospital Transportation",
                "Drop-off and pick-up from home to Kondhwa Community Hospital for follow-up visit.",
                "Kondhwa, Pune",
                "Today, 2:00 PM",
                "Pending",
                "",
                "Awaiting volunteer pickup",
            ),
            (
                "Raghavendra Joshi (Senior Citizen)",
                "Elderly Care",
                "Weekly check-in call and grocery/pharmacy errand assistance.",
                "Deccan, Pune",
                "Tomorrow, 10:30 AM",
                "In Progress",
                "Tejaswini Patil",
                "Confirmed morning visit schedule with family contact",
            ),
            (
                "Farhan Shaikh",
                "Medical Supplies",
                "Pick up surgical dressings and BP monitor from clinic desk and deliver home.",
                "Shivajinagar, Pune",
                "Yesterday",
                "Completed",
                "Omkar Bhosale",
                "Delivered and confirmed receipt with family",
            ),
        ]
        cur.executemany(
            """
            INSERT INTO volunteer_tasks
            (requester_name, support_type, details, location, preferred_time, status, volunteer_name, progress_note)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            sample_vol_tasks,
        )

    conn.commit()
    conn.close()