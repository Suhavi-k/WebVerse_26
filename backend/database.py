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
            slots_json TEXT NOT NULL
            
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
            slot VARCHAR(50) NOT NULL,
            reason VARCHAR(255) NOT NULL,
            status VARCHAR(40) NOT NULL DEFAULT 'Confirmed',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (provider_id) REFERENCES providers (id)
        )
        """
    )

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

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS volunteer_tasks (
            id INT AUTO_INCREMENT PRIMARY KEY,
            requester_name VARCHAR(150) NOT NULL,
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

    conn.commit()
    cur.close()
    conn.close()