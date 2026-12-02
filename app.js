const API_URL = "https://prjct-site.onrender.com";

let currentUser = null;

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
      document.getElementById("u-name").textContent = currentUser.display_name || "-";
      document.getElementById("u-role").textContent = currentUser.role;
      showScreen("screen-user");
    }
  } catch (e) {
    setMsg("login-msg", "Сервер просыпается или недоступен. Подождите 30 сек и попробуйте снова.", true);
  }
}

async function loadUsers() {
  const tbody = document.getElementById("users-table");
  tbody.innerHTML = "<tr><td colspan='5'>Загрузка...</td></tr>";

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
  const role = document.getElementById(`role-${id}`).value;

  const res = await fetch(`${API_URL}/users/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Username": currentUser.username
    },
    body: JSON.stringify({ display_name, role })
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

function logout() {
  currentUser = null;
  showScreen("screen-start");
}
