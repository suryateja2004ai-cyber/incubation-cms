import psycopg

conn = psycopg.connect('postgresql://postgres:postgres@localhost:5432/vrsec_incubation')
cur = conn.cursor()

cur.execute("""
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'passwords' 
    ORDER BY ordinal_position;
""")
print("passwords columns:", cur.fetchall())

cur.execute("""
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public'
    ORDER BY table_name;
""")
print("all tables:", [r[0] for r in cur.fetchall()])

cur.execute("SELECT roll_number, student_name, role, department FROM passwords LIMIT 5;")
print("sample passwords:", cur.fetchall())

conn.close()
