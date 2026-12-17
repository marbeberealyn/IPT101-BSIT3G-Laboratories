const express = require('express');
const http = require('http');
const path = require('path');
const os = require('os');
const { Server } = require('socket.io');
const fs = require('fs');
const fsp = require('fs').promises;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0'; 
app.use(express.static(path.join(__dirname, 'public')));


app.get('/api/info', (req, res) => {
    res.json({ port: PORT, ips: getLocalIPs().map(i => i.address) });
});


const users = new Map();        
const roomHistory = new Map();  
const MAX_HISTORY = 50;
const DEFAULT_ROOM = 'general';


function getUserList(room) {
    return Array.from(users.values())
        .filter(u => u.room === room)
        .map(u => ({ nickname: u.nickname, joinedAt: u.joinedAt }));
}

function broadcastUserList(room) {
    io.to(room).emit('user list', getUserList(room));
}

function getHistory(room) {
    return roomHistory.get(room) || [];
}


const HISTORY_FILE = path.join(__dirname, 'messages.json');
const MAX_FILE_MESSAGES = 200;      // cap for the whole file
let allMessages = [];               // every message, each tagged with its room

function addToRoomHistory(room, entry) {
    if (!roomHistory.has(room)) roomHistory.set(room, []);
    const list = roomHistory.get(room);
    list.push(entry);
    if (list.length > MAX_HISTORY) list.shift();
}


function loadHistory() {
    try {
        const data = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
        if (Array.isArray(data)) {
            allMessages = data.slice(-MAX_FILE_MESSAGES);
            allMessages.forEach(({ room, ...entry }) => addToRoomHistory(room, entry));
            console.log(`Loaded ${allMessages.length} saved messages.`);
        }
    } catch (e) {
        
    }
}


let saving = false;
let savePending = false;
async function saveHistory() {
    if (saving) { savePending = true; return; }
    saving = true;
    try {
        await fsp.writeFile(HISTORY_FILE, JSON.stringify(allMessages));
    } catch (e) {
        console.error('Could not save history:', e.message);
    }
    saving = false;
    if (savePending) { savePending = false; saveHistory(); }
}

function pushHistory(room, entry) {
    addToRoomHistory(room, entry);
    allMessages.push({ room, ...entry });
    if (allMessages.length > MAX_FILE_MESSAGES) allMessages.shift();
    saveHistory();
}

function broadcastSystem(room, text) {
    const entry = { type: 'system', text, timestamp: new Date().toISOString() };
    io.to(room).emit('chat message', entry);
    pushHistory(room, entry);
}

function getLocalIPs() {
    const nets = os.networkInterfaces();
    const results = [];
    for (const name of Object.keys(nets)) {
        for (const net of nets[name]) {
            if (net.family === 'IPv4' && !net.internal) {
                results.push({ iface: name, address: net.address });
            }
        }
    }
    return results;
}

loadHistory();

io.on('connection', (socket) => {
    console.log(`Connection: ${socket.id}`);

    
    socket.on('join', (nickname, callback) => {
        nickname = String(nickname || '').trim().slice(0, 20);
        if (!nickname) {
            return callback({ ok: false, error: 'Nickname cannot be empty.' });
        }

        const taken = Array.from(users.values()).some(
            u => u.nickname.toLowerCase() === nickname.toLowerCase()
        );
        if (taken) {
            return callback({ ok: false, error: `Nickname "${nickname}" is already taken.` });
        }

        users.set(socket.id, {
            nickname,
            joinedAt: new Date().toISOString(),
            room: DEFAULT_ROOM
        });
        socket.join(DEFAULT_ROOM);
        console.log(`  -> ${nickname} joined (${socket.id})`);

        callback({ ok: true, nickname, room: DEFAULT_ROOM, history: getHistory(DEFAULT_ROOM) });

        broadcastSystem(DEFAULT_ROOM, `${nickname} has joined the chat.`);
        broadcastUserList(DEFAULT_ROOM);
    });

    // SWITCH ROOM
    socket.on('join room', (roomName, callback) => {
        const user = users.get(socket.id);
        if (!user) return;

        roomName = String(roomName || '').trim().toLowerCase()
            .replace(/[^a-z0-9_-]/g, '').slice(0, 20);
        if (!roomName) {
            return callback && callback({ ok: false, error: 'Invalid room name. Use letters and numbers.' });
        }
        if (roomName === user.room) {
            return callback && callback({ ok: false, error: `You are already in #${roomName}.` });
        }

        const oldRoom = user.room;
        socket.leave(oldRoom);
        broadcastSystem(oldRoom, `${user.nickname} has left the room.`);
        broadcastUserList(oldRoom);

        user.room = roomName;
        socket.join(roomName);
        if (callback) callback({ ok: true, room: roomName, history: getHistory(roomName) });

        broadcastSystem(roomName, `${user.nickname} has joined the room.`);
        broadcastUserList(roomName);
    });

    
    socket.on('chat message', (text) => {
        const user = users.get(socket.id);
        if (!user) return;

        text = String(text || '').trim().slice(0, 500);
        if (!text) return;

        const entry = {
            type: 'chat',
            nickname: user.nickname,
            text,
            timestamp: new Date().toISOString()
        };
        io.to(user.room).emit('chat message', entry);
        pushHistory(user.room, entry);
    });


    socket.on('private message', ({ to, text } = {}, callback) => {
        const sender = users.get(socket.id);
        if (!sender) {
            return callback && callback({ ok: false, error: 'Not joined.' });
        }

        let recipientId = null;
        for (const [id, u] of users.entries()) {
            if (u.nickname.toLowerCase() === String(to || '').toLowerCase()) {
                recipientId = id;
                break;
            }
        }
        if (!recipientId) {
            return callback && callback({ ok: false, error: `User "${to}" not found.` });
        }

        text = String(text || '').trim().slice(0, 500);
        if (!text) {
            return callback && callback({ ok: false, error: 'Empty message.' });
        }

        const entry = {
            type: 'private',
            from: sender.nickname,
            to: users.get(recipientId).nickname,
            text,
            timestamp: new Date().toISOString()
        };
        io.to(recipientId).emit('private message', entry);
        socket.emit('private message', entry);
        if (callback) callback({ ok: true });
    });

  
    socket.on('typing', (isTyping) => {
        const user = users.get(socket.id);
        if (!user) return;
        socket.to(user.room).emit('user typing', {
            nickname: user.nickname,
            isTyping: !!isTyping
        });
    });

   
    socket.on('disconnect', () => {
        const user = users.get(socket.id);
        if (user) {
            users.delete(socket.id);
            console.log(`  <- ${user.nickname} disconnected (${socket.id})`);
            broadcastSystem(user.room, `${user.nickname} has left the chat.`);
            broadcastUserList(user.room);
            io.to(user.room).emit('user typing', {
                nickname: user.nickname,
                isTyping: false
            });
        }
    });
});


server.listen(PORT, HOST, () => {
    const ips = getLocalIPs();
    console.log('\n=================================================');
    console.log('Chat Room is running');
    console.log('=================================================');
    console.log(`  Local:      http://localhost:${PORT}`);
    ips.forEach(({ iface, address }) => {
        console.log(`  Network:    http://${address}:${PORT}   [${iface}]`);
    });
    console.log('-------------------------------------------------');
    console.log('  Share a Network URL with students.');
    console.log('  They must be on the same Wi-Fi network.');
    console.log('  Press Ctrl+C to stop the server.');
    console.log('=================================================\n');
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use.`);
        console.error('Stop the other process or change the PORT value.');
    } else {
        console.error('Server error:', err.message);
    }
    process.exit(1);
});