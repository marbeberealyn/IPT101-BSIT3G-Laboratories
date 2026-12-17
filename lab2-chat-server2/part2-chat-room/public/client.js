const socket = io();

// ---------- Element references ----------
const loginScreen   = document.getElementById('login-screen');
const chatScreen    = document.getElementById('chat-screen');
const loginForm     = document.getElementById('login-form');
const nicknameInput = document.getElementById('nickname-input');
const loginError    = document.getElementById('login-error');
const userListEl    = document.getElementById('user-list');
const onlineCountEl = document.getElementById('online-count');
const messagesEl    = document.getElementById('messages');
const messageForm   = document.getElementById('message-form');
const messageInput  = document.getElementById('message-input');
const typingEl      = document.getElementById('typing-indicator');
const statusEl      = document.getElementById('connection-status');
const inviteUrlEl   = document.getElementById('invite-url');
const copyInviteBtn = document.getElementById('copy-invite');
const themeToggle   = document.getElementById('theme-toggle');
const roomNameEl    = document.getElementById('room-name');   // Task 4


const notify = new Audio('/notify.mp3');

let myNickname = null;


let privateTarget = null;
const bannerEl      = document.getElementById('private-banner');
const privateNameEl = document.getElementById('private-name');
const privateExitEl = document.getElementById('private-exit');

function setPrivateTarget(nick) {
    privateTarget = nick;
    if (nick) {
        bannerEl.style.display = 'block';
        privateNameEl.textContent = nick;
        messageInput.placeholder = `Private message to ${nick}...`;
    } else {
        bannerEl.style.display = 'none';
        messageInput.placeholder = 'Type a message... (try /msg nickname text or /join room)';
    }
    messageInput.focus();
}
privateExitEl.addEventListener('click', () => setPrivateTarget(null));


function nickColor(nick) {
    let hash = 0;
    for (let i = 0; i < nick.length; i++) {
        hash = nick.charCodeAt(i) + ((hash << 5) - hash);
    }
    return `hsl(${Math.abs(hash) % 360}, 65%, 52%)`;
}

function avatarHtml(nick) {
    const initial = escapeHtml(String(nick).charAt(0) || '?');
    return `<span class="avatar" style="background:${nickColor(nick)}">${initial}</span>`;
}


function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    themeToggle.textContent = theme === 'light' ? '☀️' : '🌙';
}

let savedTheme = 'dark';
try { savedTheme = localStorage.getItem('chat-theme') || 'dark'; } catch (e) {}
applyTheme(savedTheme);

themeToggle.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    try { localStorage.setItem('chat-theme', next); } catch (e) {}
});


let inviteUrl = location.origin;

fetch('/api/info')
    .then((r) => r.json())
    .then((info) => {
        const onLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
        if (onLocalhost && info.ips.length > 0) {
            const best = info.ips.find((ip) => ip.startsWith('192.168.')) || info.ips[0];
            inviteUrl = `http://${best}:${info.port}`;
        }
        inviteUrlEl.textContent = inviteUrl;
    })
    .catch(() => { inviteUrlEl.textContent = inviteUrl; });

copyInviteBtn.addEventListener('click', async () => {
    let copied = false;
    try {
        await navigator.clipboard.writeText(inviteUrl);
        copied = true;
    } catch (e) {
        const range = document.createRange();
        range.selectNodeContents(inviteUrlEl);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        try { copied = document.execCommand('copy'); } catch (e2) {}
    }
    copyInviteBtn.textContent = copied ? 'Copied!' : 'Press Ctrl+C to copy';
    setTimeout(() => { copyInviteBtn.textContent = 'Copy link'; }, 1800);
});


loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nickname = nicknameInput.value.trim();
    if (!nickname) return;

    loginError.textContent = '';

    socket.emit('join', nickname, (response) => {
        if (!response.ok) {
            loginError.textContent = response.error;
            return;
        }
        myNickname = response.nickname;
        roomNameEl.textContent = '# ' + response.room;   // Task 4

       
        loginScreen.classList.remove('active');
        chatScreen.classList.add('active');
        messageInput.focus();

        
        response.history.forEach((entry) => addMessage(entry, true));
    });
});


messageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = messageInput.value.trim();
    if (!text) return;

    
    if (/^\/join(\s|$)/.test(text)) {
        const room = text.slice(5).trim();
        socket.emit('join room', room, (res) => {
            if (!res.ok) {
                addMessage({
                    type: 'system',
                    text: res.error,
                    timestamp: new Date().toISOString()
                }, true);
                return;
            }
            messagesEl.innerHTML = '';
            roomNameEl.textContent = '# ' + res.room;
            typingUsers.clear();
            renderTyping();
            res.history.forEach((entry) => addMessage(entry, true));
        });
        messageInput.value = '';
        return;
    }

   
    if (text.startsWith('/msg ')) {
        const parts = text.slice(5).split(' ');
        const to = parts.shift();
        const body = parts.join(' ');

        if (!to || !body) {
            addMessage({
                type: 'system',
                text: 'Usage: /msg <nickname> <message>',
                timestamp: new Date().toISOString()
            }, true);
            return;
        }

        socket.emit('private message', { to, text: body }, (res) => {
            if (res && !res.ok) {
                addMessage({
                    type: 'system',
                    text: res.error,
                    timestamp: new Date().toISOString()
                }, true);
            }
        });
    } else if (privateTarget) {
        // Task 2: in private mode, messages go only to the chosen user
        socket.emit('private message', { to: privateTarget, text }, (res) => {
            if (res && !res.ok) {
                addMessage({
                    type: 'system',
                    text: res.error,
                    timestamp: new Date().toISOString()
                }, true);
            }
        });
    } else {
        socket.emit('chat message', text);
    }

    messageInput.value = '';
    socket.emit('typing', false);
});


let typingTimer = null;
messageInput.addEventListener('input', () => {
    socket.emit('typing', true);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => socket.emit('typing', false), 1200);
});


socket.on('chat message',    (entry) => addMessage(entry));
socket.on('private message', (entry) => addMessage(entry));

socket.on('user list', (users) => {
    userListEl.innerHTML = '';
    users.forEach((u) => {
        const li = document.createElement('li');
        const isMe = u.nickname === myNickname;
        li.innerHTML = `${avatarHtml(u.nickname)}<span>${escapeHtml(u.nickname)}${isMe ? ' (you)' : ''}</span>`;
        if (isMe) {
            li.classList.add('you');
        } else {
            // Task 2: clicking another user starts a private chat
            li.addEventListener('click', () => setPrivateTarget(u.nickname));
        }
        userListEl.appendChild(li);
    });
    onlineCountEl.textContent = users.length;
    // (Private chat stays active even if that person is in another room,
    //  because private messages work across rooms.)
});

const typingUsers = new Map();
socket.on('user typing', ({ nickname, isTyping }) => {
    if (nickname === myNickname) return;
    if (isTyping) typingUsers.set(nickname, Date.now());
    else          typingUsers.delete(nickname);
    renderTyping();
});

function renderTyping() {
    const now = Date.now();
    for (const [name, ts] of typingUsers.entries()) {
        if (now - ts > 2000) typingUsers.delete(name);
    }
    const names = Array.from(typingUsers.keys());

    if (names.length === 0) {
        typingEl.textContent = '';
    } else if (names.length === 1) {
        typingEl.textContent = `${names[0]} is typing...`;
    } else {
        typingEl.textContent = `${names.join(', ')} are typing...`;
    }
}


function addMessage(entry, silent = false) {
    const div = document.createElement('div');
    div.className = 'message';

    if (entry.type === 'system') {
        div.classList.add('system');
        div.textContent = entry.text;
    } else {
        const own = entry.nickname === myNickname || entry.from === myNickname;
        if (own) div.classList.add('own');
        if (entry.type === 'private') div.classList.add('private');

        
        if (!silent && !own) {
            notify.play().catch(() => {});
        }

        const time = new Date(entry.timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });

        const sender = entry.type === 'private' ? entry.from : entry.nickname;
        const label = entry.type === 'private'
            ? `${entry.from} → ${entry.to}`
            : entry.nickname;

       
        div.title = time;

        div.innerHTML = `
            <div class="meta">
                ${avatarHtml(sender)}
                <span class="nickname">${escapeHtml(label)}</span>
            </div>
            <div class="text">${escapeHtml(entry.text)}</div>
        `;
    }

    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}


socket.on('connect', () => {
    statusEl.textContent = 'Connected';
    statusEl.className = 'status connected';
});

socket.on('disconnect', () => {
    statusEl.textContent = 'Disconnected';
    statusEl.className = 'status disconnected';
});