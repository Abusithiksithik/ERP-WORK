const tokenKey = 'nalam_chatbot_token';
const userKey = 'nalam_chatbot_user';
const loginView = document.getElementById('loginView');
const chatView = document.getElementById('chatView');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const chatForm = document.getElementById('chatForm');
const questionInput = document.getElementById('question');
const messages = document.getElementById('messages');

function token() { return sessionStorage.getItem(tokenKey); }
function showChat(user) {
  loginView.hidden = true;
  chatView.hidden = false;
  document.getElementById('userName').textContent = user.full_name || user.email;
  questionInput.focus();
}
function showLogin() {
  sessionStorage.removeItem(tokenKey);
  sessionStorage.removeItem(userKey);
  chatView.hidden = true;
  loginView.hidden = false;
}
async function api(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) showLogin();
  if (!response.ok) throw new Error(data.message || 'Request failed.');
  return data;
}
function addMessage(text, who) {
  const row = document.createElement('div');
  row.className = `message ${who}`;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  row.appendChild(bubble);
  messages.appendChild(row);
  messages.scrollTop = messages.scrollHeight;
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.textContent = '';
  const button = loginForm.querySelector('button');
  button.disabled = true;
  try {
    const data = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: document.getElementById('email').value, password: document.getElementById('password').value })
    });
    sessionStorage.setItem(tokenKey, data.token);
    sessionStorage.setItem(userKey, JSON.stringify(data.user));
    loginForm.reset();
    showChat(data.user);
  } catch (error) {
    loginError.textContent = error.message;
  } finally { button.disabled = false; }
});

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const question = questionInput.value.trim();
  if (!question) return;
  addMessage(question, 'user');
  questionInput.value = '';
  const button = chatForm.querySelector('button');
  button.disabled = true;
  const waiting = document.createElement('div');
  waiting.className = 'message bot';
  waiting.innerHTML = '<div class="bubble typing">Checking Academy records...</div>';
  messages.appendChild(waiting);
  messages.scrollTop = messages.scrollHeight;
  try {
    const data = await api('/api/chat', { method: 'POST', body: JSON.stringify({ question }) });
    waiting.remove();
    addMessage(data.text, 'bot');
  } catch (error) {
    waiting.remove();
    addMessage(error.message, 'bot');
  } finally { button.disabled = false; questionInput.focus(); }
});

document.querySelectorAll('[data-question]').forEach((button) => {
  button.addEventListener('click', () => {
    questionInput.value = button.dataset.question;
    chatForm.requestSubmit();
  });
});
document.getElementById('logoutButton').addEventListener('click', showLogin);

(async function init() {
  if (!token()) return;
  try {
    const data = await api('/api/me');
    showChat(data.user);
  } catch (_) { showLogin(); }
})();
