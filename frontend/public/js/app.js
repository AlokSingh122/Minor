// ═══════════════════════════════════════════════════════
//  VEHICLE SHARING SYSTEM — Global JS Utilities v4.0
//  With Messaging, SOS, and Broadcast Features
// ═══════════════════════════════════════════════════════

const API_BASE = '/api';

// ── API Helper ──────────────────────────────────────────
const api = {
  async request(method, endpoint, body = null, auth = true) {
    const headers = { 'Content-Type': 'application/json' };
    
    if (auth) {
      const token = localStorage.getItem('vs_token');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
    
    const config = { method, headers };
    if (body && method !== 'GET') config.body = JSON.stringify(body);

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, config);
      const data = await res.json();
      
      if (!res.ok) {
        throw { status: res.status, ...data };
      }
      
      return data;
    } catch (err) {
      throw err;
    }
  },
  get:    (url, auth = true) => api.request('GET', url, null, auth),
  post:   (url, body, auth = true) => api.request('POST', url, body, auth),
  put:    (url, body, auth = true) => api.request('PUT', url, body, auth),
  delete: (url, auth = true) => api.request('DELETE', url, null, auth),
};

// ── Auth ─────────────────────────────────────────────────
const auth = {
  getToken: () => localStorage.getItem('vs_token'),
  getUser:  () => {
    try {
      return JSON.parse(localStorage.getItem('vs_user') || 'null');
    } catch (e) {
      return null;
    }
  },
  isLoggedIn: () => {
    const token = localStorage.getItem('vs_token');
    const user = auth.getUser();
    return !!token && !!user;
  },

  login(token, user) {
    localStorage.setItem('vs_token', token);
    localStorage.setItem('vs_user', JSON.stringify(user));
  },
  
  logout() {
    localStorage.removeItem('vs_token');
    localStorage.removeItem('vs_user');
    window.location.href = '/login.html';
  },

  requireAuth(allowedRoles = null) {
    if (!this.isLoggedIn()) {
      window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname)}`;
      return false;
    }
    
    const user = this.getUser();
    if (allowedRoles && !allowedRoles.includes(user?.role)) {
      window.location.href = '/dashboard.html';
      return false;
    }
    
    return true;
  },

  redirectIfLoggedIn() {
    if (this.isLoggedIn()) {
      const user = this.getUser();
      window.location.href = user?.role === 'admin' ? '/admin.html' : '/dashboard.html';
      return true;
    }
    return false;
  }
};

// ── Toast Notifications ──────────────────────────────────
const toast = {
  container: null,

  init() {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.className = 'toast-container';
      document.body.appendChild(this.container);
    }
  },

  show(message, type = 'info', duration = 4000) {
    this.init();
    const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `
      <span class="toast-icon">${icons[type]}</span>
      <span class="toast-msg">${message}</span>
      <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
    `;
    this.container.appendChild(t);
    setTimeout(() => t.style.cssText = 'opacity:0;transform:translateX(110%);transition:all 0.3s', duration);
    setTimeout(() => t.remove(), duration + 300);
  },

  success: (msg, d) => toast.show(msg, 'success', d),
  error:   (msg, d) => toast.show(msg, 'error', d),
  info:    (msg, d) => toast.show(msg, 'info', d),
  warning: (msg, d) => toast.show(msg, 'warning', d),
};

// ── Validation Helpers ────────────────────────────────────
const validate = {
  required: (v) => !!(v && v.toString().trim()),
  email:    (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  phone:    (v) => /^[6-9]\d{9}$/.test(v),
  password: (v) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#]).{8,}$/.test(v),
  minLen:   (v, n) => v && v.length >= n,
  regNo:    (v) => /^[A-Z]{2}[-\s]?\d{2}[-\s]?[A-Z]{1,2}[-\s]?\d{4}$/i.test(v),

  field(inputEl, rule, message) {
    const val = inputEl.value;
    const errEl = inputEl.parentElement?.querySelector('.form-error') ||
                  inputEl.closest('.form-group')?.querySelector('.form-error');
    const valid = rule(val);
    if (!valid) {
      inputEl.classList.add('error');
      if (errEl) { errEl.textContent = message; errEl.classList.add('visible'); }
    } else {
      inputEl.classList.remove('error');
      if (errEl) errEl.classList.remove('visible');
    }
    return valid;
  },

  clearErrors(formEl) {
    formEl?.querySelectorAll('.form-control.error').forEach(el => el.classList.remove('error'));
    formEl?.querySelectorAll('.form-error.visible').forEach(el => el.classList.remove('visible'));
  },

  showServerErrors(formEl, errors) {
    if (!errors) return;
    errors.forEach(({ field, message }) => {
      const input = formEl?.querySelector(`[name="${field}"]`);
      if (input) this.field(input, () => false, message);
    });
  }
};

// ── Password Strength ─────────────────────────────────────
function checkPasswordStrength(pwd) {
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd)) score++;
  if (/[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[@$!%*?&#]/.test(pwd)) score++;
  return Math.min(score, 5);
}

function updatePwdStrength(input, barEl, textEl) {
  const score = checkPasswordStrength(input.value);
  const levels = [
    { pct: 0, color: 'transparent', label: '' },
    { pct: 20, color: '#ef4444', label: 'Very Weak' },
    { pct: 40, color: '#f97316', label: 'Weak' },
    { pct: 60, color: '#eab308', label: 'Fair' },
    { pct: 80, color: '#22c55e', label: 'Strong' },
    { pct: 100, color: '#10b981', label: 'Very Strong' },
  ];
  const lvl = levels[score];
  if (barEl) { barEl.style.width = lvl.pct + '%'; barEl.style.background = lvl.color; }
  if (textEl) { textEl.textContent = lvl.label; textEl.style.color = lvl.color; }
}

// ── DOM Helpers ───────────────────────────────────────────
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

function setLoading(btn, loading) {
  if (!btn) return;
  if (loading) {
    btn._text = btn.innerHTML;
    btn.innerHTML = '<span style="display:inline-flex;align-items:center;gap:6px"><span style="width:14px;height:14px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:spin 0.7s linear infinite;display:inline-block"></span> Loading...</span>';
    btn.disabled = true;
  } else {
    btn.innerHTML = btn._text || 'Submit';
    btn.disabled = false;
  }
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatCurrency(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function formatTimeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr);
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return formatDate(dateStr);
}

function statusBadge(status) {
  const map = {
    confirmed: 'badge-green', pending: 'badge-amber', cancelled: 'badge-red',
    completed: 'badge-blue', scheduled: 'badge-amber', ongoing: 'badge-blue',
    success: 'badge-green', failed: 'badge-red', refunded: 'badge-purple',
    open: 'badge-red', in_progress: 'badge-amber', resolved: 'badge-green', closed: 'badge-gray',
    rider: 'badge-blue', vehicle_owner: 'badge-amber', admin: 'badge-purple'
  };
  return `<span class="badge ${map[status] || 'badge-gray'}">${status?.replace(/_/g, ' ')}</span>`;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>]/g, function(m) {
    if (m === '&') return '&amp;';
    if (m === '<') return '&lt;';
    if (m === '>') return '&gt;';
    return m;
  });
}

// ── Modal Helpers ─────────────────────────────────────────
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

document.addEventListener('click', (e) => {
  if (e.target.classList && e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
    document.body.style.overflow = '';
  }
});

// ── Navbar Builder ────────────────────────────────────────
function buildNavbar(activePage = '') {
  const user = auth.getUser();
  const loggedIn = auth.isLoggedIn();
  const isAdmin = user?.role === 'admin';

  const navEl = document.getElementById('main-navbar');
  if (!navEl) return;

  let navLinks = '';
  if (loggedIn) {
    if (!isAdmin) {
      navLinks = `
        <a href="/search.html" class="nav-link ${activePage==='search'?'active':''}">Search Rides</a>
        <a href="/dashboard.html" class="nav-link ${activePage==='dashboard'?'active':''}">Dashboard</a>
      `;
    }
  } else {
    navLinks = `<a href="/search.html" class="nav-link ${activePage==='search'?'active':''}">Search Rides</a>`;
  }

  let actions = '';
  if (loggedIn) {
    actions = `
      <div style="position:relative">
        <button class="notif-btn" id="chat-btn" title="Messages">💬
          <span class="notif-dot" id="unread-message-badge" style="display:none"></span>
        </button>
      </div>
      <div style="position:relative">
        <button class="notif-btn" id="notif-btn" title="Notifications">🔔
          <span class="notif-dot" id="notif-dot" style="display:none"></span>
        </button>
        <div class="notif-panel" id="notif-panel">
          <div style="padding:14px 16px;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between">
            <span style="font-weight:700;font-size:0.9rem">Notifications</span>
            <button class="btn btn-ghost btn-sm" onclick="markNotifRead()">Mark all read</button>
          </div>
          <div id="notif-list" style="max-height:300px;overflow-y:auto">
            <div class="empty-state" style="padding:24px"><div class="empty-icon">🔔</div><div class="empty-text">No notifications</div></div>
          </div>
        </div>
      </div>
      <div class="user-menu">
        <button class="user-avatar" id="user-menu-btn" title="${user?.name || 'User'}">${(user?.name || 'U')[0].toUpperCase()}</button>
        <div class="dropdown-menu" id="user-dropdown">
          <div style="padding:12px 14px;border-bottom:1px solid var(--border-subtle)">
            <div style="font-weight:600;font-size:0.9rem">${user?.name || 'User'}</div>
            <div style="font-size:0.75rem;color:var(--text-muted)">${user?.role?.replace('_',' ') || 'User'}</div>
          </div>
          ${isAdmin ? `<button class="dropdown-item" onclick="location.href='/admin.html'">⚙️ Admin Panel</button>` :
            `<button class="dropdown-item" onclick="location.href='/dashboard.html'">📊 Dashboard</button>
             <button class="dropdown-item" onclick="location.href='/profile.html'">👤 Profile</button>`}
          <div class="dropdown-divider"></div>
          <button class="dropdown-item danger" onclick="auth.logout()">🚪 Logout</button>
        </div>
      </div>
    `;
  } else {
    actions = `
      <a href="/login.html" class="btn btn-outline btn-sm">Login</a>
      <a href="/register.html" class="btn btn-primary btn-sm">Register</a>
    `;
  }

  navEl.innerHTML = `
    <a href="/" class="navbar-brand">
      <div class="navbar-brand">
        <div class="brand-icon">🚗</div>
        <span>RideShare</span>
      </div>
    </a>
    <nav class="navbar-nav">${navLinks}</nav>
    <div class="navbar-actions">${actions}</div>
  `;

  // Notification panel events
  const notifBtn = document.getElementById('notif-btn');
  const notifPanel = document.getElementById('notif-panel');
  if (notifBtn) {
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      notifPanel?.classList.toggle('open');
      if (notifPanel?.classList.contains('open')) loadNotifications();
    });
  }

  // Chat button event
  const chatBtn = document.getElementById('chat-btn');
  if (chatBtn) {
    chatBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showConversationsList();
    });
  }

  // User dropdown
  const menuBtn = document.getElementById('user-menu-btn');
  const dropdown = document.getElementById('user-dropdown');
  if (menuBtn) {
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown?.classList.toggle('open');
    });
  }

  document.addEventListener('click', () => {
    notifPanel?.classList.remove('open');
    dropdown?.classList.remove('open');
  });

  if (loggedIn) {
    loadNotificationCount();
    loadUnreadMessageCount();
  }
}

// ── Notifications ─────────────────────────────────────────
async function loadNotificationCount() {
  try {
    const res = await api.get('/notifications');
    const dot = document.getElementById('notif-dot');
    if (dot && res.unread_count > 0) dot.style.display = 'block';
  } catch (err) {
    console.error('Failed to load notification count:', err);
  }
}

async function loadNotifications() {
  try {
    const res = await api.get('/notifications');
    const list = document.getElementById('notif-list');
    if (!list) return;
    if (!res.data?.length) {
      list.innerHTML = '<div class="empty-state" style="padding:24px"><div class="empty-icon">🔔</div><div class="empty-text">No notifications</div></div>';
      return;
    }
    list.innerHTML = res.data.map(n => `
      <div class="notif-item ${n.is_read ? '' : 'unread'}">
        <span style="font-size:1.1rem">${n.type === 'booking' ? '🎫' : n.type === 'payment' ? '💳' : n.type === 'complaint' ? '📋' : n.type === 'message' ? '💬' : n.type === 'sos' ? '🚨' : n.type === 'broadcast' ? '📢' : '🔔'}</span>
        <div>
          <div style="font-size:0.825rem;font-weight:600;color:var(--text-primary)">${n.title}</div>
          <div style="font-size:0.775rem;color:var(--text-muted)">${n.message}</div>
          <div style="font-size:0.7rem;color:var(--text-muted);margin-top:3px">${formatTimeAgo(n.created_at)}</div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Failed to load notifications:', err);
  }
}

async function markNotifRead() {
  try {
    await api.put('/notifications/read', {});
    const dot = document.getElementById('notif-dot');
    if (dot) dot.style.display = 'none';
    loadNotifications();
  } catch (err) {
    console.error('Failed to mark notifications as read:', err);
  }
}

// ── Messaging / Chat ──────────────────────────────────────
let currentChatTripId = null;
let currentOtherUserId = null;
let messageRefreshInterval = null;

async function loadUnreadMessageCount() {
  try {
    const res = await api.get('/messages/unread-count');
    const count = res.data.total;
    const badge = document.getElementById('unread-message-badge');
    if (badge) {
      if (count > 0) {
        badge.textContent = count > 9 ? '9+' : count;
        badge.style.display = 'flex';
      } else {
        badge.style.display = 'none';
      }
    }
  } catch (err) {
    console.error('Load unread count error:', err);
  }
}

async function openPrivateChat(userId, userName, tripId = null) {
  if (!auth.isLoggedIn()) {
    window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname)}`;
    return;
  }
  
  currentOtherUserId = userId;
  currentChatTripId = tripId;
  
  let modal = document.getElementById('chat-modal');
  if (!modal) {
    modal = createChatModal();
  }
  
  document.getElementById('chat-header-name').textContent = userName;
  document.getElementById('chat-header-info').textContent = tripId ? `Trip #${tripId}` : 'Direct Message';
  
  openModal('chat-modal');
  await loadPrivateMessages(userId);
  
  if (messageRefreshInterval) clearInterval(messageRefreshInterval);
  messageRefreshInterval = setInterval(() => {
    if (currentOtherUserId && document.getElementById('chat-modal')?.classList.contains('open')) {
      loadPrivateMessages(currentOtherUserId, true);
    }
  }, 5000);
}

function createChatModal() {
  const modal = document.createElement('div');
  modal.id = 'chat-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal" style="max-width: 600px; height: 80vh; display: flex; flex-direction: column;">
      <div class="modal-header">
        <div>
          <h3 class="modal-title" id="chat-header-name">Chat</h3>
          <div id="chat-header-info" style="font-size: 0.7rem; color: var(--text-muted);">Loading...</div>
        </div>
        <button class="modal-close" onclick="closeChat()">✕</button>
      </div>
      <div class="modal-body" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;" id="chat-messages">
        <div class="empty-state"><div class="empty-icon">💬</div><div class="empty-text">Loading messages...</div></div>
      </div>
      <div class="modal-footer" style="border-top: 1px solid var(--border-subtle); padding: 16px;">
        <div style="display: flex; gap: 10px; width: 100%;">
          <textarea id="chat-input" class="form-control" rows="2" placeholder="Type your message..." style="resize: none;"></textarea>
          <button class="btn btn-primary" onclick="sendPrivateMessage()" style="align-self: flex-end;">Send</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeChat();
  });
  
  const textarea = document.getElementById('chat-input');
  if (textarea) {
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendPrivateMessage();
      }
    });
  }
  
  return modal;
}

async function loadPrivateMessages(otherUserId, silent = false) {
  try {
    const res = await api.get(`/messages/${otherUserId}`);
    const messages = res.data || [];
    
    const container = document.getElementById('chat-messages');
    const currentUser = auth.getUser();
    
    if (messages.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">💬</div><div class="empty-text">No messages yet. Start the conversation!</div></div>';
      return;
    }
    
    container.innerHTML = messages.map(msg => `
      <div class="chat-message ${msg.sender_id === currentUser.user_id ? 'sent' : 'received'}">
        <div class="chat-bubble">
          <div class="chat-sender">${escapeHtml(msg.sender_name)}</div>
          <div class="chat-text">${escapeHtml(msg.message)}</div>
          <div class="chat-time">${formatTimeAgo(msg.created_at)}</div>
        </div>
      </div>
    `).join('');
    
    container.scrollTop = container.scrollHeight;
    
    if (!silent) {
      loadUnreadMessageCount();
    }
  } catch (err) {
    if (!silent) console.error('Load messages error:', err);
  }
}

async function sendPrivateMessage() {
  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  
  if (!message || !currentOtherUserId) return;
  
  try {
    await api.post('/messages/private', {
      receiver_id: currentOtherUserId,
      message: message,
      trip_id: currentChatTripId
    });
    
    input.value = '';
    await loadPrivateMessages(currentOtherUserId);
  } catch (err) {
    toast.error(err.message || 'Failed to send message.');
  }
}

function closeChat() {
  if (messageRefreshInterval) {
    clearInterval(messageRefreshInterval);
    messageRefreshInterval = null;
  }
  currentOtherUserId = null;
  currentChatTripId = null;
  closeModal('chat-modal');
}

async function openGroupChat(tripId, tripDetails) {
  if (!auth.isLoggedIn()) {
    window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname)}`;
    return;
  }
  
  currentChatTripId = tripId;
  currentOtherUserId = null;
  
  let modal = document.getElementById('group-chat-modal');
  if (!modal) {
    modal = createGroupChatModal();
  }
  
  document.getElementById('group-chat-header-name').textContent = tripDetails || `Trip #${tripId} Group`;
  document.getElementById('group-chat-header-info').textContent = 'Group chat with all trip participants';
  
  openModal('group-chat-modal');
  await loadGroupMessages(tripId);
  
  if (messageRefreshInterval) clearInterval(messageRefreshInterval);
  messageRefreshInterval = setInterval(() => {
    if (currentChatTripId && document.getElementById('group-chat-modal')?.classList.contains('open')) {
      loadGroupMessages(currentChatTripId, true);
    }
  }, 5000);
}

function createGroupChatModal() {
  const modal = document.createElement('div');
  modal.id = 'group-chat-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal" style="max-width: 650px; height: 80vh; display: flex; flex-direction: column;">
      <div class="modal-header">
        <div>
          <h3 class="modal-title" id="group-chat-header-name">Group Chat</h3>
          <div id="group-chat-header-info" style="font-size: 0.7rem; color: var(--text-muted);">Loading...</div>
        </div>
        <button class="modal-close" onclick="closeGroupChat()">✕</button>
      </div>
      <div class="modal-body" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;" id="group-chat-messages">
        <div class="empty-state"><div class="empty-icon">💬</div><div class="empty-text">Loading group messages...</div></div>
      </div>
      <div class="modal-footer" style="border-top: 1px solid var(--border-subtle); padding: 16px;">
        <div style="display: flex; gap: 10px; width: 100%;">
          <textarea id="group-chat-input" class="form-control" rows="2" placeholder="Type your message to the group..." style="resize: none;"></textarea>
          <button class="btn btn-primary" onclick="sendGroupMessage()" style="align-self: flex-end;">Send</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeGroupChat();
  });
  
  const textarea = document.getElementById('group-chat-input');
  if (textarea) {
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendGroupMessage();
      }
    });
  }
  
  return modal;
}

async function loadGroupMessages(tripId, silent = false) {
  try {
    const res = await api.get(`/messages/group/${tripId}`);
    const messages = res.data || [];
    
    const container = document.getElementById('group-chat-messages');
    const currentUser = auth.getUser();
    
    if (messages.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">💬</div><div class="empty-text">No messages yet. Be the first to say something!</div></div>';
      return;
    }
    
    container.innerHTML = messages.map(msg => `
      <div class="chat-message ${msg.sender_id === currentUser.user_id ? 'sent' : 'received'}">
        <div class="chat-bubble">
          <div class="chat-sender">
            ${escapeHtml(msg.sender_name)}
            ${msg.sender_role === 'vehicle_owner' ? '<span class="badge badge-amber" style="font-size: 0.6rem; margin-left: 6px;">Driver</span>' : ''}
          </div>
          <div class="chat-text">${escapeHtml(msg.message)}</div>
          <div class="chat-time">${formatTimeAgo(msg.created_at)}</div>
        </div>
      </div>
    `).join('');
    
    container.scrollTop = container.scrollHeight;
  } catch (err) {
    if (!silent) console.error('Load group messages error:', err);
  }
}

async function sendGroupMessage() {
  const input = document.getElementById('group-chat-input');
  const message = input.value.trim();
  
  if (!message || !currentChatTripId) return;
  
  try {
    await api.post('/messages/group', {
      trip_id: currentChatTripId,
      message: message
    });
    
    input.value = '';
    await loadGroupMessages(currentChatTripId);
  } catch (err) {
    toast.error(err.message || 'Failed to send group message.');
  }
}

function closeGroupChat() {
  if (messageRefreshInterval) {
    clearInterval(messageRefreshInterval);
    messageRefreshInterval = null;
  }
  currentChatTripId = null;
  closeModal('group-chat-modal');
}

async function showConversationsList() {
  try {
    const res = await api.get('/messages/conversations');
    const conversations = res.data || [];
    
    let modal = document.getElementById('conversations-modal');
    if (!modal) {
      modal = createConversationsModal();
    }
    
    const container = document.getElementById('conversations-list');
    if (conversations.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">💬</div><div class="empty-text">No conversations yet</div></div>';
    } else {
      container.innerHTML = conversations.map(c => `
        <div class="conversation-item" onclick="openPrivateChat(${c.other_user_id}, '${escapeHtml(c.other_user_name)}')">
          <div class="conversation-avatar">${c.other_user_name[0].toUpperCase()}</div>
          <div class="conversation-info">
            <div class="conversation-name">${escapeHtml(c.other_user_name)}</div>
            <div class="conversation-last-msg">${escapeHtml(c.last_message || 'No messages')}</div>
          </div>
          ${c.unread_count > 0 ? `<div class="conversation-unread">${c.unread_count}</div>` : ''}
        </div>
      `).join('');
    }
    
    openModal('conversations-modal');
    loadUnreadMessageCount();
  } catch (err) {
    toast.error('Failed to load conversations');
  }
}

function createConversationsModal() {
  const modal = document.createElement('div');
  modal.id = 'conversations-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal" style="max-width: 400px;">
      <div class="modal-header">
        <h3 class="modal-title">💬 Messages</h3>
        <button class="modal-close" onclick="closeModal('conversations-modal')">✕</button>
      </div>
      <div class="modal-body" style="padding: 0;">
        <div id="conversations-list"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="closeModal('conversations-modal')">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

// ── SOS Features ──────────────────────────────────────────
let currentLocationWatchId = null;
let currentSOSLocation = null;

function initSOSButton() {
  let sosBtn = document.getElementById('sos-button');
  if (!sosBtn) {
    sosBtn = document.createElement('button');
    sosBtn.id = 'sos-button';
    sosBtn.className = 'sos-button';
    sosBtn.innerHTML = '🚨 SOS';
    sosBtn.onclick = showSOSModal;
    document.body.appendChild(sosBtn);
  }
}

function showSOSModal() {
  let modal = document.getElementById('sos-modal');
  if (!modal) {
    modal = createSOSModal();
  }
  
  getCurrentLocation(async (location, error) => {
    if (error) {
      document.getElementById('sos-location-status').innerHTML = `<span style="color: #ef4444;">⚠️ ${error}. Please enable location services.</span>`;
    } else {
      document.getElementById('sos-location-status').innerHTML = `📍 Location acquired: ${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`;
      currentSOSLocation = location;
    }
  });
  
  loadEmergencyContacts();
  openModal('sos-modal');
}

function createSOSModal() {
  const modal = document.createElement('div');
  modal.id = 'sos-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal" style="max-width: 500px;">
      <div class="modal-header" style="background: linear-gradient(135deg, #ef4444, #dc2626);">
        <h3 class="modal-title" style="color: white;">🚨 EMERGENCY SOS 🚨</h3>
        <button class="modal-close" onclick="closeModal('sos-modal')" style="color: white;">✕</button>
      </div>
      <div class="modal-body">
        <div class="sos-modal-content">
          <p style="color: var(--text-secondary); margin-bottom: 16px;">
            This will immediately notify your emergency contacts and trip participants.
            Only use in genuine emergencies.
          </p>
          
          <div id="sos-location-status" style="background: var(--bg-surface); padding: 10px; border-radius: var(--radius-sm); margin-bottom: 16px; font-size: 0.8rem;">
            📍 Getting your location...
          </div>
          
          <div class="form-group">
            <label class="form-label">Alert Type</label>
            <div class="sos-alert-type" id="sos-alert-type">
              <div class="sos-type-btn" data-type="emergency">
                <div class="sos-type-icon">🚨</div>
                <div>Emergency</div>
              </div>
              <div class="sos-type-btn" data-type="accident">
                <div class="sos-type-icon">💥</div>
                <div>Accident</div>
              </div>
              <div class="sos-type-btn" data-type="breakdown">
                <div class="sos-type-icon">🔧</div>
                <div>Breakdown</div>
              </div>
              <div class="sos-type-btn" data-type="medical">
                <div class="sos-type-icon">🏥</div>
                <div>Medical</div>
              </div>
            </div>
          </div>
          
          <div class="form-group">
            <label class="form-label">Additional Message (optional)</label>
            <textarea id="sos-message" class="form-control" rows="2" placeholder="Describe your situation..."></textarea>
          </div>
          
          <div class="form-group">
            <label class="form-label">Emergency Contacts</label>
            <div id="sos-contacts-list" style="max-height: 150px; overflow-y: auto;">
              <div class="empty-state" style="padding: 20px;">Loading contacts...</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" style="margin-top: 8px; width: 100%;" onclick="openEmergencyContactsModal()">
              + Manage Emergency Contacts
            </button>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="closeModal('sos-modal')">Cancel</button>
        <button class="btn btn-danger" onclick="triggerSOS()" style="background: #ef4444;">🚨 SEND SOS ALERT</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  const typeBtns = modal.querySelectorAll('.sos-type-btn');
  typeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      typeBtns.forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });
  typeBtns[0]?.classList.add('selected');
  
  return modal;
}

async function loadEmergencyContacts() {
  try {
    const res = await api.get('/sos/contacts');
    const contacts = res.data || [];
    const container = document.getElementById('sos-contacts-list');
    
    if (contacts.length === 0) {
      container.innerHTML = '<div class="empty-state" style="padding: 20px;"><div class="empty-icon">📞</div><div class="empty-text">No emergency contacts added. Add one now!</div></div>';
      return;
    }
    
    container.innerHTML = contacts.map(c => `
      <div class="emergency-contact-item">
        <div>
          <strong>${escapeHtml(c.contact_name)}</strong>
          ${c.is_primary ? '<span class="primary-badge">Primary</span>' : ''}
          <div style="font-size: 0.7rem; color: var(--text-muted);">${c.contact_phone}</div>
        </div>
        <button class="btn btn-danger btn-sm" onclick="deleteEmergencyContact(${c.contact_id})">Remove</button>
      </div>
    `).join('');
  } catch (err) {
    console.error('Load emergency contacts error:', err);
  }
}

async function addEmergencyContact() {
  const name = document.getElementById('contact-name')?.value.trim();
  const phone = document.getElementById('contact-phone')?.value.trim();
  const email = document.getElementById('contact-email')?.value.trim();
  const isPrimary = document.getElementById('contact-primary')?.checked || false;
  
  if (!name || !phone) {
    toast.error('Name and phone are required');
    return;
  }
  
  if (!/^[6-9]\d{9}$/.test(phone)) {
    toast.error('Enter a valid 10-digit mobile number');
    return;
  }
  
  try {
    await api.post('/sos/contacts', { contact_name: name, contact_phone: phone, contact_email: email || null, is_primary: isPrimary });
    toast.success('Emergency contact added');
    document.getElementById('add-contact-form')?.reset();
    loadEmergencyContactsList();
    loadEmergencyContacts();
  } catch (err) {
    toast.error(err.message || 'Failed to add contact');
  }
}

async function deleteEmergencyContact(contactId) {
  if (!confirm('Remove this emergency contact?')) return;
  try {
    await api.delete(`/sos/contacts/${contactId}`);
    toast.success('Contact removed');
    loadEmergencyContactsList();
    loadEmergencyContacts();
  } catch (err) {
    toast.error(err.message || 'Failed to remove contact');
  }
}

function openEmergencyContactsModal() {
  let modal = document.getElementById('emergency-contacts-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'emergency-contacts-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal" style="max-width: 450px;">
        <div class="modal-header">
          <h3 class="modal-title">📞 Emergency Contacts</h3>
          <button class="modal-close" onclick="closeModal('emergency-contacts-modal')">✕</button>
        </div>
        <div class="modal-body">
          <form id="add-contact-form" onsubmit="event.preventDefault(); addEmergencyContact()">
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Name *</label>
                <input type="text" id="contact-name" class="form-control" placeholder="Full name" required>
              </div>
              <div class="form-group">
                <label class="form-label">Phone *</label>
                <input type="tel" id="contact-phone" class="form-control" placeholder="10-digit mobile" required>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Email (optional)</label>
              <input type="email" id="contact-email" class="form-control" placeholder="email@example.com">
            </div>
            <div class="form-group">
              <label>
                <input type="checkbox" id="contact-primary"> Set as primary contact
              </label>
            </div>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Add Contact</button>
          </form>
          
          <hr style="margin: 20px 0; border-color: var(--border-subtle);">
          
          <h4 style="margin-bottom: 12px;">Your Contacts</h4>
          <div id="emergency-contacts-list"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline" onclick="closeModal('emergency-contacts-modal')">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }
  
  loadEmergencyContactsList();
  openModal('emergency-contacts-modal');
}

async function loadEmergencyContactsList() {
  try {
    const res = await api.get('/sos/contacts');
    const contacts = res.data || [];
    const container = document.getElementById('emergency-contacts-list');
    
    if (contacts.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-text">No contacts added yet</div></div>';
      return;
    }
    
    container.innerHTML = contacts.map(c => `
      <div class="emergency-contact-item">
        <div>
          <strong>${escapeHtml(c.contact_name)}</strong>
          ${c.is_primary ? '<span class="primary-badge">Primary</span>' : ''}
          <div>${c.contact_phone}</div>
          ${c.contact_email ? `<div style="font-size: 0.7rem;">${c.contact_email}</div>` : ''}
        </div>
        <button class="btn btn-danger btn-sm" onclick="deleteEmergencyContact(${c.contact_id})">Remove</button>
      </div>
    `).join('');
  } catch (err) {
    console.error('Load contacts list error:', err);
  }
}

async function triggerSOS() {
  const message = document.getElementById('sos-message')?.value.trim();
  const selectedType = document.querySelector('.sos-type-btn.selected')?.dataset.type || 'emergency';
  const location = currentSOSLocation;
  
  if (!location) {
    toast.error('Getting your location... Please wait a moment.');
    return;
  }
  
  let tripId = null;
  try {
    const bookingsRes = await api.get('/bookings/my');
    const activeBooking = (bookingsRes.data || []).find(b => 
      b.booking_status === 'confirmed' && new Date(b.departure_datetime) <= new Date()
    );
    if (activeBooking) tripId = activeBooking.trip_id;
  } catch (err) {
    console.error('Get active trip error:', err);
  }
  
  if (!confirm('⚠️ WARNING: This will send an emergency alert to your contacts and trip participants. Only use in real emergencies. Continue?')) {
    return;
  }
  
  try {
    await api.post('/sos/trigger', {
      trip_id: tripId,
      location_lat: location.lat,
      location_lng: location.lng,
      alert_type: selectedType,
      message: message
    });
    
    closeModal('sos-modal');
    toast.success('🚨 SOS Alert sent! Emergency contacts have been notified.');
    
    const confirmModal = document.createElement('div');
    confirmModal.className = 'modal-overlay';
    confirmModal.id = 'sos-confirm-modal';
    confirmModal.innerHTML = `
      <div class="modal" style="max-width: 380px; text-align: center;">
        <div class="modal-header" style="background: linear-gradient(135deg, #22c55e, #16a34a);">
          <h3 class="modal-title" style="color: white;">✅ SOS Alert Sent</h3>
          <button class="modal-close" onclick="closeModal('sos-confirm-modal')">✕</button>
        </div>
        <div class="modal-body">
          <div style="font-size: 3rem; margin-bottom: 16px;">🚨</div>
          <p style="margin-bottom: 16px;">Your emergency contacts and trip participants have been notified.</p>
          <p style="font-size: 0.8rem; color: var(--text-muted);">Help is on the way. Stay calm and safe.</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary" onclick="closeModal('sos-confirm-modal')">OK</button>
        </div>
      </div>
    `;
    document.body.appendChild(confirmModal);
    openModal('sos-confirm-modal');
    
    setTimeout(() => {
      closeModal('sos-confirm-modal');
      setTimeout(() => confirmModal.remove(), 500);
    }, 5000);
    
  } catch (err) {
    toast.error(err.message || 'Failed to send SOS alert. Please try again.');
  }
}

// ── Broadcast Features ────────────────────────────────────
async function showBroadcasts(tripId) {
  try {
    const res = await api.get(`/broadcasts/trip/${tripId}`);
    const broadcasts = res.data || [];
    
    let modal = document.getElementById('broadcasts-modal');
    if (!modal) {
      modal = createBroadcastsModal();
    }
    
    const container = document.getElementById('broadcasts-list');
    if (broadcasts.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">📢</div><div class="empty-text">No announcements yet</div></div>';
    } else {
      container.innerHTML = broadcasts.map(b => `
        <div class="broadcast-item ${!b.is_read ? 'unread' : ''}" data-broadcast-id="${b.broadcast_id}">
          <div class="broadcast-header">
            <span class="broadcast-type ${b.broadcast_type}">${getBroadcastTypeIcon(b.broadcast_type)} ${b.broadcast_type}</span>
            ${b.is_important ? '<span class="badge badge-red">Important</span>' : ''}
            <span class="broadcast-time">${formatTimeAgo(b.created_at)}</span>
          </div>
          <div class="broadcast-title">${escapeHtml(b.title)}</div>
          <div class="broadcast-message">${escapeHtml(b.message)}</div>
          <div class="broadcast-driver">— ${escapeHtml(b.driver_name)} (Driver)</div>
        </div>
      `).join('');
    }
    
    openModal('broadcasts-modal');
    
    for (const b of broadcasts) {
      if (!b.is_read) {
        await api.put(`/broadcasts/${b.broadcast_id}/read`);
      }
    }
  } catch (err) {
    toast.error(err.message || 'Failed to load broadcasts');
  }
}

function createBroadcastsModal() {
  const modal = document.createElement('div');
  modal.id = 'broadcasts-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal" style="max-width: 550px; max-height: 80vh; overflow-y: auto;">
      <div class="modal-header">
        <h3 class="modal-title">📢 Driver Announcements</h3>
        <button class="modal-close" onclick="closeModal('broadcasts-modal')">✕</button>
      </div>
      <div class="modal-body">
        <div id="broadcasts-list" style="display: flex; flex-direction: column; gap: 16px;"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="closeModal('broadcasts-modal')">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

function getBroadcastTypeIcon(type) {
  const icons = { traffic: '🚦', delay: '⏰', route_change: '🔄', weather: '🌤️', general: '📢' };
  return icons[type] || '📢';
}

function openSendBroadcastModal(tripId, tripName) {
  let modal = document.getElementById('send-broadcast-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'send-broadcast-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal" style="max-width: 500px;">
        <div class="modal-header">
          <h3 class="modal-title">📢 Send Announcement</h3>
          <button class="modal-close" onclick="closeModal('send-broadcast-modal')">✕</button>
        </div>
        <div class="modal-body">
          <form id="broadcast-form" onsubmit="event.preventDefault(); sendBroadcast()">
            <div class="form-group">
              <label class="form-label">Title *</label>
              <input type="text" id="broadcast-title" class="form-control" placeholder="e.g., Traffic Update" required>
            </div>
            <div class="form-group">
              <label class="form-label">Type</label>
              <select id="broadcast-type" class="form-control">
                <option value="general">General</option>
                <option value="traffic">Traffic Update</option>
                <option value="delay">Delay Alert</option>
                <option value="route_change">Route Change</option>
                <option value="weather">Weather Alert</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Message *</label>
              <textarea id="broadcast-message" class="form-control" rows="4" placeholder="Your announcement details..." required></textarea>
            </div>
            <div class="form-group">
              <label>
                <input type="checkbox" id="broadcast-important"> Mark as Important
              </label>
            </div>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Send Announcement</button>
          </form>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline" onclick="closeModal('send-broadcast-modal')">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }
  
  document.getElementById('broadcast-form')?.reset();
  window.currentBroadcastTripId = tripId;
  openModal('send-broadcast-modal');
}

async function sendBroadcast() {
  const title = document.getElementById('broadcast-title')?.value.trim();
  const message = document.getElementById('broadcast-message')?.value.trim();
  const type = document.getElementById('broadcast-type')?.value;
  const isImportant = document.getElementById('broadcast-important')?.checked;
  const tripId = window.currentBroadcastTripId;
  
  if (!title || !message) {
    toast.error('Title and message are required');
    return;
  }
  
  try {
    await api.post('/broadcasts', {
      trip_id: tripId,
      title: title,
      message: message,
      broadcast_type: type,
      is_important: isImportant
    });
    
    closeModal('send-broadcast-modal');
    toast.success('Announcement sent to all trip participants!');
  } catch (err) {
    toast.error(err.message || 'Failed to send announcement');
  }
}

// ── GPS / Location Utilities ──────────────────────────────
function getCurrentLocation(callback) {
  if (!navigator.geolocation) {
    if (callback) callback(null, 'Geolocation not supported');
    return;
  }
  
  navigator.geolocation.getCurrentPosition(
    (position) => {
      callback({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
        timestamp: position.timestamp
      }, null);
    },
    (error) => {
      let message = 'Location error';
      switch(error.code) {
        case error.PERMISSION_DENIED:
          message = 'Please allow location access to use this feature';
          break;
        case error.POSITION_UNAVAILABLE:
          message = 'Location unavailable';
          break;
        case error.TIMEOUT:
          message = 'Location request timeout';
          break;
      }
      callback(null, message);
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function watchLocation(callback, onError) {
  if (!navigator.geolocation) {
    if (onError) onError('Geolocation not supported');
    return null;
  }
  
  return navigator.geolocation.watchPosition(
    (position) => {
      callback({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
        speed: position.coords.speed,
        heading: position.coords.heading,
        timestamp: position.timestamp
      });
    },
    (error) => {
      if (onError) onError(error);
    },
    { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
  );
}

function stopLocationWatch(watchId) {
  if (watchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(watchId);
  }
}

async function updateTripLiveLocation(tripId, lat, lng, status = null) {
  const data = { current_lat: lat, current_lng: lng };
  if (status) data.status = status;
  return await api.put(`/trips/${tripId}/location`, data);
}

// ── CSS Injection for New Features ────────────────────────
const featureStyles = `
<style>
/* Chat Styles */
.chat-message {
  display: flex;
  margin-bottom: 12px;
}
.chat-message.sent { justify-content: flex-end; }
.chat-message.received { justify-content: flex-start; }
.chat-bubble {
  max-width: 70%;
  padding: 10px 14px;
  border-radius: 18px;
  position: relative;
}
.chat-message.sent .chat-bubble {
  background: linear-gradient(135deg, var(--amber-500), var(--amber-600));
  color: #000;
  border-bottom-right-radius: 4px;
}
.chat-message.received .chat-bubble {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-bottom-left-radius: 4px;
}
.chat-sender { font-size: 0.7rem; font-weight: 600; margin-bottom: 4px; opacity: 0.8; }
.chat-text { font-size: 0.875rem; word-wrap: break-word; }
.chat-time { font-size: 0.6rem; margin-top: 4px; opacity: 0.6; text-align: right; }

/* Conversation List */
.conversation-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-subtle);
  cursor: pointer;
  transition: background 0.2s;
}
.conversation-item:hover { background: var(--bg-hover); }
.conversation-avatar {
  width: 45px;
  height: 45px;
  background: linear-gradient(135deg, var(--amber-500), var(--amber-600));
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 1.1rem;
  color: #000;
  flex-shrink: 0;
}
.conversation-info { flex: 1; }
.conversation-name { font-weight: 600; margin-bottom: 4px; }
.conversation-last-msg {
  font-size: 0.75rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 200px;
}
.conversation-unread {
  background: var(--amber-500);
  color: #000;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 12px;
  min-width: 22px;
  text-align: center;
}

/* SOS Button */
.sos-button {
  position: fixed;
  bottom: 24px;
  right: 24px;
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: linear-gradient(135deg, #ef4444, #dc2626);
  border: none;
  color: white;
  font-size: 1.3rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 15px rgba(239, 68, 68, 0.4);
  z-index: 1000;
  transition: all 0.3s ease;
  animation: sosPulse 2s infinite;
}
.sos-button:hover { transform: scale(1.1); box-shadow: 0 6px 20px rgba(239, 68, 68, 0.6); }
@keyframes sosPulse {
  0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7); }
  70% { box-shadow: 0 0 0 15px rgba(239, 68, 68, 0); }
  100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
}

.sos-alert-type {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  margin: 20px 0;
}
.sos-type-btn {
  padding: 14px;
  border: 2px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  cursor: pointer;
  transition: all 0.2s;
  text-align: center;
}
.sos-type-btn:hover, .sos-type-btn.selected {
  border-color: #ef4444;
  background: rgba(239, 68, 68, 0.1);
}
.sos-type-icon { font-size: 1.8rem; margin-bottom: 6px; }

.emergency-contact-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
  border-bottom: 1px solid var(--border-subtle);
}
.primary-badge {
  background: var(--amber-500);
  color: #000;
  font-size: 0.6rem;
  padding: 2px 6px;
  border-radius: 10px;
  margin-left: 8px;
}

/* Broadcast Styles */
.broadcast-item {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 16px;
  transition: all 0.2s;
}
.broadcast-item.unread {
  border-left: 3px solid var(--amber-500);
  background: rgba(245, 158, 11, 0.05);
}
.broadcast-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  flex-wrap: wrap;
}
.broadcast-type {
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 12px;
  background: var(--bg-hover);
}
.broadcast-type.traffic { background: rgba(59, 130, 246, 0.2); color: #3b82f6; }
.broadcast-type.delay { background: rgba(245, 158, 11, 0.2); color: #f59e0b; }
.broadcast-type.route_change { background: rgba(139, 92, 246, 0.2); color: #8b5cf6; }
.broadcast-type.weather { background: rgba(16, 185, 129, 0.2); color: #10b981; }
.broadcast-title { font-weight: 700; font-size: 1rem; margin-bottom: 8px; }
.broadcast-message { font-size: 0.875rem; color: var(--text-secondary); margin-bottom: 10px; }
.broadcast-driver { font-size: 0.7rem; color: var(--text-muted); text-align: right; }
.broadcast-time { font-size: 0.65rem; color: var(--text-muted); margin-left: auto; }
</style>
`;
document.head.insertAdjacentHTML('beforeend', featureStyles);

// Initialize SOS button on page load if user is logged in
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if (auth.isLoggedIn()) initSOSButton();
  });
} else {
  if (auth.isLoggedIn()) initSOSButton();
}

// Export for global use
window.api = api;
window.auth = auth;
window.toast = toast;
window.validate = validate;
window.updatePwdStrength = updatePwdStrength;
window.setLoading = setLoading;
window.formatDate = formatDate;
window.formatDateTime = formatDateTime;
window.formatCurrency = formatCurrency;
window.formatTimeAgo = formatTimeAgo;
window.statusBadge = statusBadge;
window.escapeHtml = escapeHtml;
window.buildNavbar = buildNavbar;
window.openModal = openModal;
window.closeModal = closeModal;
window.markNotifRead = markNotifRead;
window.loadNotifications = loadNotifications;
window.loadNotificationCount = loadNotificationCount;
window.loadUnreadMessageCount = loadUnreadMessageCount;
window.openPrivateChat = openPrivateChat;
window.openGroupChat = openGroupChat;
window.closeChat = closeChat;
window.closeGroupChat = closeGroupChat;
window.showConversationsList = showConversationsList;
window.sendPrivateMessage = sendPrivateMessage;
window.sendGroupMessage = sendGroupMessage;
window.initSOSButton = initSOSButton;
window.showSOSModal = showSOSModal;
window.triggerSOS = triggerSOS;
window.addEmergencyContact = addEmergencyContact;
window.deleteEmergencyContact = deleteEmergencyContact;
window.openEmergencyContactsModal = openEmergencyContactsModal;
window.loadEmergencyContacts = loadEmergencyContacts;
window.showBroadcasts = showBroadcasts;
window.openSendBroadcastModal = openSendBroadcastModal;
window.sendBroadcast = sendBroadcast;
window.getCurrentLocation = getCurrentLocation;
window.watchLocation = watchLocation;
window.stopLocationWatch = stopLocationWatch;
window.updateTripLiveLocation = updateTripLiveLocation;