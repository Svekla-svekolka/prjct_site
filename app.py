import os
import sqlite3
from functools import wraps
from flask import Flask, request, jsonify
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
CORS(app)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "beet_clicker.db")


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def row_to_dict(row):
    return dict(row) if row is not None else None


def ensure_db():
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                display_name TEXT DEFAULT '',
                score INTEGER NOT NULL DEFAULT 0,
                level INTEGER NOT NULL DEFAULT 1
            );
        """)
        cur.execute("PRAGMA table_info(users)")
        columns = {col["name"] for col in cur.fetchall()}
        if "score" not in columns:
            cur.execute("ALTER TABLE users ADD COLUMN score INTEGER NOT NULL DEFAULT 0;")
        if "level" not in columns:
            cur.execute("ALTER TABLE users ADD COLUMN level INTEGER NOT NULL DEFAULT 1;")

        cur.execute("SELECT id FROM users WHERE username = ?", ("admin",))
        if not cur.fetchone():
            cur.execute(
                "INSERT INTO users (username, password_hash, role, display_name, score, level) VALUES (?, ?, ?, ?, 0, 1)",
                ("admin", generate_password_hash("admin123"), "admin", "Главный админ"),
            )
        conn.commit()


try:
    ensure_db()
except Exception as e:
    print("DB init warning:", e)


def get_current_user():
    username = request.headers.get("X-Username", "").strip()
    if not username:
        return None
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT id, username, role, display_name, score, level FROM users WHERE username = ?",
            (username,),
        )
        return row_to_dict(cur.fetchone())


def admin_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        user = get_current_user()
        if not user or user["role"] != "admin":
            return jsonify({"error": "Нужны права администратора"}), 403
        return f(*args, **kwargs)

    return wrapper


@app.route("/", methods=["GET"])
def home():
    ensure_db()
    return jsonify({"status": "Backend is working"})


@app.route("/register", methods=["POST"])
def register():
    ensure_db()
    data = request.get_json(force=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    display_name = (data.get("display_name") or username).strip()

    if not username or not password:
        return jsonify({"error": "Заполните логин и пароль"}), 400

    with get_db() as conn:
        cur = conn.cursor()
        cur.execute("SELECT id FROM users WHERE username = ?", (username,))
        if cur.fetchone():
            return jsonify({"error": "Такой логин уже занят"}), 409

        cur.execute(
            "INSERT INTO users (username, password_hash, role, display_name, score, level) VALUES (?, ?, 'user', ?, 0, 1)",
            (username, generate_password_hash(password), display_name),
        )
        user_id = cur.lastrowid
        cur.execute(
            "SELECT id, username, role, display_name, score, level FROM users WHERE id = ?",
            (user_id,),
        )
        created = row_to_dict(cur.fetchone())
        conn.commit()

    return jsonify({"message": "Регистрация успешна", "user": created}), 201


@app.route("/login", methods=["POST"])
def login():
    ensure_db()
    data = request.get_json(force=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if not username or not password:
        return jsonify({"error": "Введите логин и пароль"}), 400

    with get_db() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT id, username, password_hash, role, display_name, score, level FROM users WHERE username = ?",
            (username,),
        )
        user = row_to_dict(cur.fetchone())

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Неверный логин или пароль"}), 401

    return jsonify({
        "user": {
            "id": user["id"],
            "username": user["username"],
            "role": user["role"],
