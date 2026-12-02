const API_URL = "https://prjct-site.onrender.com";

let currentUser = null;
let saveTimer = null;

function showScreen(id) {
  ["screen-start", "screen-register", "screen-login", "screen-user", "screen-admin"]
    .forEach(s => document.getElementById(s).classList.add("hidden"));
  document.getElementById(id).classList.remove("hidden");
}

function setMsg(elId, text, isError = false) {
  const el = document.getElementById(elId);
  el.textContent = text;
  el.className = "msg " + (isError ? "error" : "ok");
}

async function wakeServer() {
  const el = document.getElementById("server-status");
  if (el) el.textContent = "Проверяем сервер (если уснул на бесплатном тарифе, может будиться до 30–50 сек)...";
  try {
    const res = await fetch(`${API_URL}/`);
    if (res.ok && el) {
      el.textContent = "Сервер в сети и готов к работе!";
    }
  } catch (e) {
    if (el) el.textContent = "Сервер ещё просыпается или недоступен. Подождите 30 сек и нажмите ещё раз.";
  }
}

window.addEventListener("DOMContentLoaded", () => {
  wakeServer();
});

async function registerUser() {
  const username = document.getElementById("reg-username").value.trim();
  const display_name = document.getElementById("reg-name").value.trim();
  const password = document.getElementById("reg-password").value;
  const password2 = document.getElementById("reg-password2").value;

  if (!username || !password) {
    return setMsg("reg-msg", "Введите логин и пароль", true);
  }
  if (password !== password2) {
    return setMsg("reg-msg", "Пароли не совпадают", true);
  }

  try {
    const res = await fetch(`${API_URL}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, display_name })
    });
    const data = await res.json();
    if (!res.ok) return setMsg("reg-msg", data.error || "Ошибка регистрации", true);

    setMsg("login-msg", "Регистрация успешна! Теперь войдите.", false);
    showScreen("screen-login");
  } catch (e) {
    setMsg("reg-msg", "Сервер просыпается или недоступен. Подождите 30 сек и нажмите ещё раз.", true);
  }
}

async function loginUser() {
  const username = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value;

  try {
    const res = await fetch(`${API_URL}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) return setMsg("login-msg", data.error || "Ошибка входа", true);

    currentUser = data.user;
    if (currentUser.role === "admin") {
      document.getElementById("a-username").textContent = currentUser.username;
      showScreen("screen-admin");
      loadUsers();
    } else {
      document.getElementById("u-username").textContent = currentUser.username;
      updateClickerUI();
      showScreen("screen-user");
    }
  } catch (e) {
    setMsg("login-msg", "Сервер просыпается или недоступен. Подождите 30 сек и попробуйте снова.", true);
  }
}

function updateClickerUI() {
  document.getElementById("u-score").textContent = currentUser.score;
  document.getElementById("u-level").textContent = currentUser.level;
  document.getElementById("u-per-click").textContent = currentUser.level;
  document.getElementById("btn-upgrade").disabled = currentUser.score < 10;
}

function clickBeet() {
  if (!currentUser) return;
  currentUser.score += currentUser.level;
  updateClickerUI();
  scheduleSave();
}

function upgradeLevel() {
  if (!currentUser || currentUser.score < 10) return;
  currentUser.score -= 10;
  currentUser.level += 1;
  updateClickerUI();
  syncProgressNow();
}

function scheduleSave() {
  document.getElementById("save-status").textContent = "Сохранение...";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(syncProgressNow, 600);
}

async function syncProgressNow() {
  if (!currentUser || currentUser.role !== "user") return;
  try {
    const res = await fetch(`${API_URL}/progress`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Username": currentUser.username
      },
      body: JSON.stringify({
        score: currentUser.score,
        level: currentUser.level
      })
    });
    if (res.ok) {
      document.getElementById("save-status").textContent = "Прогресс сохранён в PostgreSQL";
    }
  } catch (e) {
    document.getElementById("save-status").textContent = "Ошибка сохранения (проверьте сеть)";
  }
}

async function loadUsers() {
  const tbody = document.getElementById("users-table");
  tbody.innerHTML = "<tr><td colspan='7'>Загрузка...</td></tr>";

  const res = await fetch(`${API_URL}/users`, {
    headers: { "X-Username": currentUser.username }
  });
  const data = await res.json();
  if (!res.ok) return setMsg("admin-msg", data.error || "Ошибка загрузки", true);

  tbody.innerHTML = "";
  data.users.forEach(u => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${u.id}</td>
      <td>${u.username}</td>
      <td><input id="name-${u.id}" value="${u.display_name || ""}" style="margin:0" /></td>
      <td><input id="score-${u.id}" type="number" value="${u.score ?? 0}" style="margin:0; width:75px" /></td>
      <td><input id="level-${u.id}" type="number" value="${u.level ?? 1}" style="margin:0; width:65px" /></td>
      <td>
        <select id="role-${u.id}" style="margin:0">
          <option value="user" ${u.role === "user" ? "selected" : ""}>user</option>
          <option value="admin" ${u.role === "admin" ? "selected" : ""}>admin</option>
        </select>
      </td>
      <td>
        <button onclick="saveUser(${u.id})">Сохранить</button>
        <button class="danger" onclick="deleteUser(${u.id})">Удалить</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function saveUser(id) {
  const display_name = document.getElementById(`name-${id}`).value;
  const score = parseInt(document.getElementById(`score-${id}`).value, 10);
  const level = parseInt(document.getElementById(`level-${id}`).value, 10);
  const role = document.getElementById(`role-${id}`).value;

  const res = await fetch(`${API_URL}/users/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Username": currentUser.username
    },
    body: JSON.stringify({ display_name, score, level, role })
  });
  const data = await res.json();
  if (!res.ok) return setMsg("admin-msg", data.error || "Ошибка сохранения", true);
  setMsg("admin-msg", `Пользователь #${id} обновлён`, false);
  loadUsers();
}

async function deleteUser(id) {
  const res = await fetch(`${API_URL}/users/${id}`, {
    method: "DELETE",
    headers: { "X-Username": currentUser.username }
  });
  const data = await res.json();
  if (!res.ok) return setMsg("admin-msg", data.error || "Ошибка удаления", true);
  setMsg("admin-msg", `Пользователь #${id} удалён`, false);
  loadUsers();
}

async function logout() {
  clearTimeout(saveTimer);
  await syncProgressNow();
  currentUser = null;
  showScreen("screen-start");
}
