// Chat and Messaging Module

let currentChatTripId = null;
let currentOtherUserId = null;
let messageRefreshInterval = null;

// Open private chat modal
async function openPrivateChat(userId, userName, tripId = null) {
    if (!auth.isLoggedIn()) {
        window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname)}`;
        return;
    }
    
    currentOtherUserId = userId;
    currentChatTripId = tripId;
    
    // Create or get chat modal
    let modal = document.getElementById('chat-modal');
    if (!modal) {
        modal = createChatModal();
    }
    
    document.getElementById('chat-header-name').textContent = userName;
    document.getElementById('chat-header-info').textContent = tripId ? `Trip #${tripId}` : 'Direct Message';
    
    openModal('chat-modal');
    await loadPrivateMessages(userId);
    
    // Start polling for new messages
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
    
    // Close chat when clicking outside
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeChat();
    });
    
    // Send message on Enter (Shift+Enter for new line)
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
                    <div class="chat-sender">${msg.sender_name}</div>
                    <div class="chat-text">${escapeHtml(msg.message)}</div>
                    <div class="chat-time">${formatTimeAgo(msg.created_at)}</div>
                </div>
            </div>
        `).join('');
        
        // Scroll to bottom
        container.scrollTop = container.scrollHeight;
        
        if (!silent) {
            // Update unread count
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

// Group Chat Functions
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
    
    // Start polling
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
                        ${msg.sender_name}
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

function closeChat() {
    if (messageRefreshInterval) {
        clearInterval(messageRefreshInterval);
        messageRefreshInterval = null;
    }
    currentOtherUserId = null;
    currentChatTripId = null;
    closeModal('chat-modal');
}

function closeGroupChat() {
    if (messageRefreshInterval) {
        clearInterval(messageRefreshInterval);
        messageRefreshInterval = null;
    }
    currentChatTripId = null;
    closeModal('group-chat-modal');
}

// CSS for chat messages
const chatStyles = `
<style>
.chat-message {
    display: flex;
    margin-bottom: 12px;
}

.chat-message.sent {
    justify-content: flex-end;
}

.chat-message.received {
    justify-content: flex-start;
}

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

.chat-sender {
    font-size: 0.7rem;
    font-weight: 600;
    margin-bottom: 4px;
    opacity: 0.8;
}

.chat-text {
    font-size: 0.875rem;
    word-wrap: break-word;
}

.chat-time {
    font-size: 0.6rem;
    margin-top: 4px;
    opacity: 0.6;
    text-align: right;
}
</style>
`;

document.head.insertAdjacentHTML('beforeend', chatStyles);