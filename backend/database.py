import os
import mysql.connector

DB_HOST = os.getenv("MYSQL_HOST", "localhost")
DB_PORT = int(os.getenv("MYSQL_PORT", "3306"))
DB_USER = os.getenv("MYSQL_USER", "root")
DB_PASSWORD = os.getenv("MYSQL_PASSWORD", "")
DB_NAME = os.getenv("MYSQL_DATABASE", "carebridge_db")


def get_connection():
    return mysql.connector.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        database=DB_NAME,
    )


def init_db():
    conn = get_connection()
    cur = conn.cursor()

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS providers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(150) NOT NULL,
            role VARCHAR(100) NOT NULL,
            specialization VARCHAR(100) NOT NULL,
            facility VARCHAR(150) NOT NULL,
            location VARCHAR(120) NOT NULL,
            slots_json TEXT NOT NULL,
            is_available TINYINT(1) NOT NULL DEFAULT 1
        )
        """
    )
    try:
        cur.execute(
            "ALTER TABLE providers ADD COLUMN is_available TINYINT(1) NOT NULL DEFAULT 1"
        )
    except Exception:
        pass

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS appointments (
            id INT AUTO_INCREMENT PRIMARY KEY,
            provider_id INT NOT NULL,
            patient_name VARCHAR(150) NOT NULL,
            requester_email VARCHAR(150) DEFAULT '',
            slot VARCHAR(50) NOT NULL,
            reason VARCHAR(255) NOT NULL,
            status VARCHAR(40) NOT NULL DEFAULT 'Confirmed',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (provider_id) REFERENCES providers (id)
        )
        """
    )
    try:
        cur.execute(
            "ALTER TABLE appointments ADD COLUMN requester_email VARCHAR(150) DEFAULT ''"
        )
    except Exception:
        pass

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS assistance_providers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(150) NOT NULL,
            provider_type VARCHAR(100) NOT NULL,
            blood_group VARCHAR(20) NOT NULL,
            location VARCHAR(120) NOT NULL,
            availability VARCHAR(80) NOT NULL,
            contact_note VARCHAR(255) NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS medical_requests (
            id INT AUTO_INCREMENT PRIMARY KEY,
            requester_name VARCHAR(150) NOT NULL,
            requester_email VARCHAR(150) DEFAULT '',
            category VARCHAR(80) NOT NULL,
            blood_group VARCHAR(20) DEFAULT '',
            item_or_need VARCHAR(255) NOT NULL,
            location VARCHAR(120) NOT NULL,
            urgency VARCHAR(40) NOT NULL,
            status VARCHAR(40) NOT NULL DEFAULT 'Open',
            assigned_to VARCHAR(150) DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    try:
        cur.execute(
            "ALTER TABLE medical_requests ADD COLUMN requester_email VARCHAR(150) DEFAULT ''"
        )
    except Exception:
        pass

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS volunteer_tasks (
            id INT AUTO_INCREMENT PRIMARY KEY,
            requester_name VARCHAR(150) NOT NULL,
            requester_email VARCHAR(150) DEFAULT '',
            support_type VARCHAR(100) NOT NULL,
            details VARCHAR(255) NOT NULL,
            location VARCHAR(120) NOT NULL,
            preferred_time VARCHAR(100) NOT NULL,
            status VARCHAR(40) NOT NULL DEFAULT 'Pending',
            volunteer_name VARCHAR(150) DEFAULT '',
            progress_note VARCHAR(255) DEFAULT 'Awaiting volunteer pickup',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
        """
    )
    try:
        cur.execute(
            "ALTER TABLE volunteer_tasks ADD COLUMN requester_email VARCHAR(150) DEFAULT ''"
        )
    except Exception:
        pass

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(150) NOT NULL,
            email VARCHAR(150) NOT NULL UNIQUE,
            password VARCHAR(150) NOT NULL,
            role VARCHAR(40) NOT NULL,
            provider_id INT DEFAULT NULL
        )
        """
    )

    cur.execute("SELECT COUNT(*) FROM providers")
    (provider_count,) = cur.fetchone()
    if provider_count == 0:
        seed_providers = [
            ("Dr. Dhanesh Kamerkar", "Doctor", "Vascular Surgery", "Ruby Hall Clinic", "Wanowrie, Pune", '["10:00 AM", "2:00 PM", "6:00 PM"]', 1),
            ("Dr. Shardal Vidyadhar Date", "Doctor", "Vascular Surgery", "Deenanath Mangeshkar Hospital", "Erandwane, Pune", '["9:30 AM", "1:30 PM", "5:00 PM"]', 1),
            ("Dr. Nitin Pathak", "Doctor", "Vascular Surgery", "Jehangir Hospital", "Bund Garden, Pune", '["11:00 AM", "3:00 PM", "6:30 PM"]', 1),
            ("Dr. Kavita Krishna", "Doctor", "Rheumatologist", "Bharati Vidyapeeth Hospital", "Dhankawadi, Pune", '["10:30 AM", "2:30 PM", "5:30 PM"]', 1),
            ("Dr. Shweta Khopde", "Doctor", "Rheumatologist", "Manipal Hospital", "Baner, Pune", '["9:00 AM", "1:00 PM", "4:30 PM"]', 1),
            ("Dr. Vijay Sethia", "Doctor", "Burn Centre", "Siddharth Hospital (Pune Burns Unit)", "Warje, Pune", '["10:00 AM", "2:00 PM", "6:00 PM"]', 1),
            ("Dr. Santosh More", "Doctor", "Burn Centre", "Pune International Burns and Cosmetic Centre", "Bhosari, Pune", '["11:00 AM", "3:30 PM", "7:00 PM"]', 1),
            ("Dr. Rahul Dalal", "Doctor", "Burn Centre", "Jupiter Hospital", "Baner, Pune", '["9:30 AM", "1:30 PM", "5:00 PM"]', 1),
            ("Dr. Vishwanath Jigjinni", "Doctor", "Plastic Surgery", "Ruby Hall Clinic", "Sassoon Road, Pune", '["10:00 AM", "2:30 PM", "6:00 PM"]', 1),
            ("Dr. Abhishek Ghosh", "Doctor", "Plastic Surgery", "Ruby Hall Clinic", "Wanowrie, Pune", '["11:30 AM", "3:00 PM", "6:30 PM"]', 1),
            ("Dr. Chintan Gujarathi", "Doctor", "Plastic Surgery", "Manipal Hospital", "Kharadi, Pune", '["9:00 AM", "1:00 PM", "5:00 PM"]', 1),
            ("Dr. Rashmi Aderao", "Doctor", "Dermatology, Venereology, Leprosy", "Ruby Hall Clinic", "Sassoon Road, Pune", '["10:30 AM", "2:00 PM", "5:30 PM"]', 1),
            ("Dr. Ahad Munshi", "Doctor", "Dermatology, Venereology, Leprosy", "Ruby Hall Clinic", "Wanowrie, Pune", '["11:00 AM", "3:00 PM", "6:00 PM"]', 1),
            ("Dr. Bhagyashri Abak", "Doctor", "Dermatology, Venereology, Leprosy", "Ruby Hall Clinic", "Hinjawadi, Pune", '["9:30 AM", "1:30 PM", "4:30 PM"]', 1),
            ("Dr. Anand Shinde", "Doctor", "Obstetrics & Gynaecologist", "Deenanath Mangeshkar Hospital", "Erandwane, Pune", '["10:00 AM", "2:00 PM", "5:30 PM"]', 1),
            ("Dr. Girija Narendrakumar Wagh", "Doctor", "Obstetrics & Gynaecologist", "Bharati Vidyapeeth Hospital", "Dhankawadi, Pune", '["9:00 AM", "1:00 PM", "4:30 PM"]', 1),
            ("Dr. Balaji Nalwad", "Doctor", "Obstetrics & Gynaecologist", "Jehangir Hospital", "Bund Garden, Pune", '["11:00 AM", "3:00 PM", "6:30 PM"]', 1),
            ("Dr. Lalit Rawal", "Doctor", "NICU and Labour Room", "Ruby Hall Clinic", "Sassoon Road, Pune", '["10:00 AM", "2:00 PM", "6:00 PM"]', 1),
            ("Dr. Shilpa Kalane", "Doctor", "NICU and Labour Room", "Deenanath Mangeshkar Hospital", "Erandwane, Pune", '["9:30 AM", "1:30 PM", "5:00 PM"]', 1),
            ("Dr. Sagar Lad", "Doctor", "NICU and Labour Room", "Jehangir Hospital", "Bund Garden, Pune", '["11:00 AM", "3:30 PM", "7:00 PM"]', 1),
            ("Dr. Himesh Gandhi", "Doctor", "Urology and Uro-Oncology", "Ruby Hall Clinic", "Sassoon Road, Pune", '["10:30 AM", "2:30 PM", "6:00 PM"]', 1),
            ("Dr. Ashish Chaurasia", "Doctor", "Urology and Uro-Oncology", "Ruby Hall Clinic", "Hinjawadi, Pune", '["9:00 AM", "1:00 PM", "5:00 PM"]', 1),
            ("Dr. Subodh Shivde", "Doctor", "Urology and Uro-Oncology", "Deenanath Mangeshkar Hospital", "Erandwane, Pune", '["11:00 AM", "3:00 PM", "6:30 PM"]', 1),
        ]
        cur.executemany(
            """
            INSERT INTO providers
            (name, role, specialization, facility, location, slots_json, is_available)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            seed_providers,
        )

    cur.execute("SELECT COUNT(*) FROM users")
    (user_count,) = cur.fetchone()
    if user_count == 0:
        cur.execute("SELECT id, name FROM providers ORDER BY id ASC LIMIT 1")
        first_doc = cur.fetchone()
        doc_id = first_doc[0] if first_doc else None
        doc_name = first_doc[1] if first_doc else "Dr. Dhanesh Kamerkar"
        cur.executemany(
            """
            INSERT INTO users (name, email, password, role, provider_id)
            VALUES (%s, %s, %s, %s, %s)
            """,
            [
                ("Rohan Kulkarni", "rohan.user@example.com", "pass123", "user", None),
                (doc_name, "girish.doc@example.com", "pass123", "doctor", doc_id),
                ("Suhavi Kaur", "suhavi.vol@example.com", "pass123", "volunteer", None),
            ],
        )

    conn.commit()
    cur.close()
    conn.close()