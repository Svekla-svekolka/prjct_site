import os
from functools import wraps
from flask import Flask, request, jsonify
from flask_cors import CORS
import psycopg
from psycopg.rows import dict_row
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
CORS(app)

DATABASE_URL = os.environ.get("DATABASE_URL", "")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

def get_db():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)

def ensure_db():
    if not DATABASE_URL:
        return
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    username VARCHAR(80) UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    role VARCHAR(20) NOT NULL DEFAULT 'user',
                    display_name VARCHAR(120) DEFAULT '',
                    score INTEGER NOT NULL DEFAULT 0,
                    level INTEGER NOT NULL DEFAULT 1
                );
            """)
            cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0;")
            cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1;")
            cur.execute("SELECT id FROM users WHERE username = %s", ("admin",))
            if not cur.fetchone():
                cur.execute(
                    "INSERT INTO users (username, password_hash, role, display_name, score, level) VALUES (%s, %s, %s, %s, 0, 1)",
                    ("admin", generate_password_hash("admin123"), "admin", "Главный админ")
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
        with conn.cursor() as cur:
            cur.execute("SELECT id, username, role, display_name, score, level FROM users WHERE username = %s", (username,))
            return cur.fetchone()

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
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE username = %s", (username,))
            if cur.fetchone():
                return jsonify({"error": "Такой логин уже занят"}), 409

            cur.execute(
                "INSERT INTO users (username, password_hash, role, display_name, score, level) VALUES (%s, %s, 'user', %s, 0, 1) RETURNING id, username, role, display_name, score, level",
                (username, generate_password_hash(password), display_name)
            )
            created = cur.fetchone()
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
        with conn.cursor() as cur:
            cur.execute("SELECT id, username, password_hash, role, display_name, score, level FROM users WHERE username = %s", (username,))
            user = cur.fetchone()

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Неверный логин или пароль"}), 401

    return jsonify({
        "user": {
            "id": user["id"],
            "username": user["username"],
            "role": user["role"],
            "display_name": user["display_name"],
            "score": user["score"],
            "level": user["level"]
        }
    })

@app.route("/progress", methods=["POST"])
def save_progress():
    user = get_current_user()
    if not user:
        return jsonify({"error": "Не авторизован"}), 401

    data = request.get_json(force=True) or {}
    score = data.get("score")
    level = data.get("level")

    if not isinstance(score, int) or not isinstance(level, int) or score < 0 or level < 1:
        return jsonify({"error": "Некорректные значения прогресса"}), 400

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE users SET score = %s, level = %s WHERE id = %s RETURNING id, username, role, display_name, score, level",
                (score, level, user["id"])
            )
            updated = cur.fetchone()
        conn.commit()

    return jsonify({"user": updated})

@app.route("/users", methods=["GET"])
@admin_required
def list_users():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, username, role, display_name, score, level FROM users ORDER BY id ASC")
            users = cur.fetchall()
    return jsonify({"users": users})

@app.route("/users/<int:user_id>", methods=["PATCH"])
@admin_required
def update_user(user_id):
    data = request.get_json(force=True) or {}
    role = data.get("role")
    display_name = data.get("display_name")
    score = data.get("score")
    level = data.get("level")

    if role is not None and role not in ("user", "admin"):
        return jsonify({"error": "Некорректная роль"}), 400

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, username, role, display_name, score, level FROM users WHERE id = %s", (user_id,))
            existing = cur.fetchone()
            if not existing:
                return jsonify({"error": "Пользователь не найден"}), 404

            new_role = role if role is not None else existing["role"]
            new_name = display_name.strip() if isinstance(display_name, str) else existing["display_name"]
            new_score = int(score) if isinstance(score, int) and score >= 0 else existing["score"]
            new_level = int(level) if isinstance(level, int) and level >= 1 else existing["level"]

            cur.execute(
                "UPDATE users SET role = %s, display_name = %s, score = %s, level = %s WHERE id = %s RETURNING id, username, role, display_name, score, level",
                (new_role, new_name, new_score, new_level, user_id)
            )
            updated = cur.fetchone()
        conn.commit()

    return jsonify({"user": updated})

@app.route("/users/<int:user_id>", methods=["DELETE"])
@admin_required
def delete_user(user_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM users WHERE id = %s RETURNING id", (user_id,))
            deleted = cur.fetchone()
            if not deleted:
                return jsonify({"error": "Пользователь не найден"}), 404
        conn.commit()
    return jsonify({"deleted_id": deleted["id"]})

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
