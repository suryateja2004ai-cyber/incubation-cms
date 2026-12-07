# backend/app/database.py
import urllib.parse
from datetime import date, datetime
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session
from .config import settings
from .models import (
    Base, Password, Component, Visit, VisitorAttendance, StudentFaceEmbedding,
    ExamSession, ExamMarksEntry
)

def ensure_database_exists():
    """
    Connects to PostgreSQL default database to verify and auto-create the target database if missing.
    """
    try:
        url = urllib.parse.urlparse(settings.DATABASE_URL)
        target_db = url.path.lstrip("/") or "vrsec_incubation"
        
        # Build maintenance DB URL (connect to 'postgres' db)
        maintenance_url = urllib.parse.urlunparse((
            url.scheme,
            url.netloc,
            "/postgres",
            url.params,
            url.query,
            url.fragment
        ))
        
        m_engine = create_engine(maintenance_url, isolation_level="AUTOCOMMIT")
        with m_engine.connect() as conn:
            check_sql = text("SELECT 1 FROM pg_database WHERE datname = :dbname")
            exists = conn.execute(check_sql, {"dbname": target_db}).scalar()
            if not exists:
                print(f"[DATABASE] Target database '{target_db}' does not exist. Creating on localhost...")
                conn.execute(text(f'CREATE DATABASE "{target_db}"'))
                print(f"[DATABASE] Database '{target_db}' created successfully.")
            else:
                print(f"[DATABASE] Database '{target_db}' verified.")
        m_engine.dispose()
    except Exception as e:
        print(f"[DATABASE] Note on ensure_database_exists: {e}")

# Ensure database exists before creating the main engine
ensure_database_exists()

# Main SQLAlchemy Engine
engine = create_engine(
    settings.DATABASE_URL,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
    echo=settings.DEBUG
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def seed_initial_data(db: Session):
    """
    Seeds initial administrative accounts and foundational campus records if tables are empty.
    """
    try:
        # 1. Admin & Sub-Admin Accounts
        admin_check = db.query(Password).filter(Password.roll_number == "admin").first()
        if not admin_check:
            db.add(Password(
                roll_number="admin",
                password="admin123",
                student_name="Administrator",
                email="suryateja5570@gmail.com",
                role="admin",
                department="Incubation Management",
                phone_number="9876543210",
                academic_year_at_start=1,
                incubation_start_date=date(2026, 1, 1),
                retention_period_years=4,
                retention_end_date=date(2030, 1, 1)
            ))

        subadmin_check = db.query(Password).filter(Password.roll_number == "subadmin").first()
        if not subadmin_check:
            db.add(Password(
                roll_number="subadmin",
                password="subadmin123",
                student_name="Sub-Administrator",
                email="subadmin@vrsec.ac.in",
                role="substitute_admin",
                department="Lab Operations",
                phone_number="9876543211",
                academic_year_at_start=1,
                incubation_start_date=date(2026, 1, 1),
                retention_period_years=4,
                retention_end_date=date(2030, 1, 1)
            ))

        # 2. Harsha Vardhan (238W1A0477)
        harsha = db.query(Password).filter(Password.roll_number == "238W1A0477").first()
        if not harsha:
            db.add(Password(
                roll_number="238W1A0477",
                password="student123",
                student_name="Harsha Vardhan",
                email="238w1a0477@vrsec.ac.in",
                role="student",
                department="ECE",
                phone_number="9876543210",
                academic_year_at_start=1,
                incubation_start_date=date(2026, 11, 27),
                retention_period_years=4,
                retention_end_date=date(2030, 11, 27)
            ))
        elif harsha.student_name != "Harsha Vardhan":
            harsha.student_name = "Harsha Vardhan"
            harsha.email = "238w1a0477@vrsec.ac.in"

        # 3. Hema Priya (238W1A0481)
        hema = db.query(Password).filter(Password.roll_number == "238W1A0481").first()
        if not hema:
            db.add(Password(
                roll_number="238W1A0481",
                password="student123",
                student_name="Hema Priya",
                email="238w1a0481@vrsec.ac.in",
                role="student",
                department="ECE",
                phone_number="9876543213",
                academic_year_at_start=1,
                incubation_start_date=date(2026, 11, 27),
                retention_period_years=4,
                retention_end_date=date(2030, 11, 27)
            ))

        # 4. Standard Student Roster Seeds
        roster_seeds = [
            ("238W1A0401", "Aravind Kumar", "CSE", "9876543212"),
            ("238W1A0499", "Suresh Kumar", "ECE", "9876543211"),
            ("238W1A0455", "Pooja Sharma", "ECE", "9876500000"),
            ("238W1A0466", "Anil Kumar", "ECE", "9988776655"),
            ("238W1A05F1", "KONKA", "Electronics & Communication Engineering", "9491024745"),
            ("238W1A0412", "M. Sreeja", "ECE", "9876543212"),
            ("228W1A05G2", "RAJU", "Electronics & Communication Engineering", "77777777777"),
            ("238W1A0487", "Gundu. Jeevesh", "ECE", "9876543214"),
            ("238W1A0472", "bandaru Jyothendra", "ECE", "9876543215"),
            ("238W1A04A7", "naveen", "ECE", "9876543216"),
            ("238W1A04C0", "vaishnavi", "ECE", "9876543217"),
            ("238W1A04C3", "abraar basha", "ECE", "9876543218"),
            ("238W1A04C9", "venu raghava", "ECE", "9876543219"),
            ("248W5A0409", "teja naga sai", "ECE", "9876543220"),
        ]
        for roll, name, dept, phone in roster_seeds:
            if not db.query(Password).filter(Password.roll_number == roll).first():
                db.add(Password(
                    roll_number=roll,
                    password="student123",
                    student_name=name,
                    email=f"{roll.lower()}@vrsec.ac.in",
                    role="student",
                    department=dept,
                    phone_number=phone,
                    academic_year_at_start=1,
                    incubation_start_date=date(2026, 11, 27),
                    retention_period_years=4,
                    retention_end_date=date(2030, 11, 27)
                ))

        # 5. Core Hardware Inventory Seeds
        if db.query(Component).count() == 0:
            initial_components = [
                Component(id="ESP32-WROOM-01", name="ESP32-WROOM-32D Development Board", category="microcontrollers", total_quantity=15, available_quantity=12, description="Wi-Fi & Bluetooth Dual-Core MCU Module"),
                Component(id="ARDUINO-UNO-01", name="Arduino Uno R3 SMD", category="microcontrollers", total_quantity=20, available_quantity=18, description="ATmega328P Development Board"),
                Component(id="RASPI-4B-01", name="Raspberry Pi 4 Model B (4GB RAM)", category="microcontrollers", total_quantity=8, available_quantity=6, description="Single Board Computer"),
                Component(id="DHT22-SENS-01", name="DHT22 Digital Temperature & Humidity Sensor", category="sensors", total_quantity=25, available_quantity=22, description="High precision AM2302 sensor module"),
                Component(id="HCSR04-SENS-01", name="HC-SR04 Ultrasonic Distance Sensor", category="sensors", total_quantity=30, available_quantity=28, description="Sonar distance measurement module"),
                Component(id="SERVO-MG996R-01", name="MG996R High Torque Metal Gear Servo", category="actuators", total_quantity=12, available_quantity=10, description="Standard 180 degree robotic servo"),
                Component(id="L298N-DRIVER-01", name="L298N Dual H-Bridge Motor Driver Module", category="actuators", total_quantity=15, available_quantity=14, description="Dual DC / Stepper Motor Controller"),
                Component(id="LORA-SX1278-01", name="SX1278 Ra-02 LoRa Wireless Transceiver 433MHz", category="communication", total_quantity=10, available_quantity=8, description="Long-range wireless SPI transceiver"),
                Component(id="LM2596-BUCK-01", name="LM2596 DC-DC Step-Down Buck Converter", category="power", total_quantity=20, available_quantity=18, description="Adjustable 3A Voltage Regulator"),
                Component(id="SOLD-IRON-60W", name="60W Temperature Adjustable Soldering Iron Kit", category="tools", total_quantity=6, available_quantity=5, description="Precision ESD Safe Soldering Tool"),
            ]
            db.bulk_save_objects(initial_components)

        db.commit()
        print("[DATABASE] Seed data verification complete.")
    except Exception as e:
        db.rollback()
        print(f"[DATABASE] Seed error: {e}")

def init_db():
    """
    Initializes all SQLAlchemy database tables and verifies initial data.
    """
    print("[DATABASE] Initializing PostgreSQL tables via SQLAlchemy...")
    Base.metadata.create_all(bind=engine)
    print("[DATABASE] All tables created successfully.")

    # Auto-migrate any missing columns on existing PostgreSQL tables
    try:
        with engine.connect() as conn:
            component_cols = [
                ("location_photo_url", "VARCHAR(500)"),
                ("location_photo_ref", "VARCHAR(500)"),
                ("location_details", "VARCHAR(200)"),
                ("location", "VARCHAR(200)"),
                ("component_number", "VARCHAR(100)"),
                ("parent_category", "VARCHAR(100)"),
                ("category_id", "VARCHAR(100)"),
                ("tracking_mode", "VARCHAR(50) DEFAULT 'bulk'"),
                ("low_stock_threshold", "INTEGER DEFAULT 3"),
                ("default_overdue_days", "INTEGER DEFAULT 7"),
                ("individual_ids", "JSON"),
                ("damaged_quantity", "INTEGER DEFAULT 0"),
                ("lost_quantity", "INTEGER DEFAULT 0"),
                ("issued_quantity", "INTEGER DEFAULT 0"),
            ]
            # Passwords profile fields: branch, year, section
            password_cols = [
                ("branch", "VARCHAR(50) DEFAULT 'ECE'"),
                ("year", "INTEGER DEFAULT 2"),
                ("section", "VARCHAR(10) DEFAULT 'A'"),
                ("recovery_relative_phone_hash", "VARCHAR(255)"),
                ("is_cr", "BOOLEAN DEFAULT FALSE"),
            ]
            for col_name, col_type in password_cols:
                try:
                    conn.execute(text(f"ALTER TABLE passwords ADD COLUMN IF NOT EXISTS {col_name} {col_type};"))
                except Exception as ex:
                    print(f"[DATABASE] Note on migrating passwords.{col_name}: {ex}")

            # Populate defaults ONLY for student accounts (never force year/section/retention on faculty)
            conn.execute(text("""
                UPDATE passwords 
                SET branch = CASE 
                        WHEN department ILIKE '%CSE%' THEN 'CSE'
                        WHEN department ILIKE '%IT%' THEN 'IT'
                        WHEN department ILIKE '%Mech%' THEN 'MECH'
                        WHEN department ILIKE '%Civil%' THEN 'CIVIL'
                        ELSE 'ECE'
                    END
                WHERE branch IS NULL OR branch = '';
            """))
            conn.execute(text("UPDATE passwords SET year = COALESCE(academic_year_at_start, 2) WHERE year IS NULL AND (role = 'student' OR role IS NULL);"))
            conn.execute(text("UPDATE passwords SET section = 'A' WHERE (section IS NULL OR section = '') AND (role = 'student' OR role IS NULL);"))
            conn.execute(text("UPDATE passwords SET is_cr = FALSE WHERE is_cr IS NULL;"))
            conn.execute(text("""
                UPDATE passwords
                SET year = NULL,
                    section = NULL,
                    academic_year_at_start = NULL,
                    incubation_start_date = NULL,
                    retention_period_years = NULL,
                    retention_end_date = NULL
                WHERE LOWER(TRIM(COALESCE(role, ''))) IN ('faculty', 'mentor', 'teacher');
            """))

            for col_name, col_type in component_cols:
                try:
                    conn.execute(text(f"ALTER TABLE components ADD COLUMN IF NOT EXISTS {col_name} {col_type};"))
                except Exception as ex:
                    print(f"[DATABASE] Note on migrating {col_name}: {ex}")

            pub_cols = [
                ("domain", "VARCHAR(120) DEFAULT 'IoT & Embedded Systems'"),
                ("paper_type", "VARCHAR(60) DEFAULT 'conference'"),
                ("visibility", "VARCHAR(50) DEFAULT 'all'"),
            ]
            for col_name, col_type in pub_cols:
                try:
                    conn.execute(text(f"ALTER TABLE research_publications ADD COLUMN IF NOT EXISTS {col_name} {col_type};"))
                except Exception as ex:
                    print(f"[DATABASE] Note on migrating research_publications.{col_name}: {ex}")

            project_cols = [
                ("linkedin_link", "VARCHAR(300)"),
                ("budget", "INTEGER DEFAULT 0"),
                ("prototype_available", "BOOLEAN DEFAULT FALSE"),
                ("project_date", "DATE"),
                ("project_year", "INTEGER"),
                ("visibility", "VARCHAR(50) DEFAULT 'all'"),
            ]
            for col_name, col_type in project_cols:
                try:
                    conn.execute(text(f"ALTER TABLE projects ADD COLUMN IF NOT EXISTS {col_name} {col_type};"))
                except Exception as ex:
                    print(f"[DATABASE] Note on migrating projects.{col_name}: {ex}")

            att_cols = [
                ("attended_classes", "INTEGER"),
                ("total_classes", "INTEGER"),
                ("fraction_text", "VARCHAR(30)"),
            ]
            for col_name, col_type in att_cols:
                try:
                    conn.execute(text(f"ALTER TABLE student_attendance ADD COLUMN IF NOT EXISTS {col_name} {col_type};"))
                except Exception as ex:
                    print(f"[DATABASE] Note on migrating student_attendance.{col_name}: {ex}")
            conn.commit()
    except Exception as e:
        print(f"[DATABASE] Auto-migration notice: {e}")

    with SessionLocal() as db:
        seed_initial_data(db)
