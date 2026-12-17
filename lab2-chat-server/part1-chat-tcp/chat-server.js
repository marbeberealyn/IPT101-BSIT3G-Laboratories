// chat-server.js

const net = require('net');

// Store connected clients
const clients = [];

// Create the TCP server
const server = net.createServer((socket) => {

    console.log(
        `New connection from ${socket.remoteAddress}:${socket.remotePort}`
    );

    // We don't know the nickname yet
    let nickname = null;

    // Ask the client for a nickname
    socket.write('Welcome to the chat server!\n');
    socket.write('Please enter your nickname: ');

    // Handle incoming data
    socket.on('data', (data) => {

        const message = data.toString().trim();

        // First message is the nickname
        if (nickname === null) {

            nickname = message || `User${clients.length + 1}`;

            // Add client to the clients array
            clients.push({
                socket,
                nickname
            });

            // Welcome the client
            socket.write(
                `Hello, ${nickname}! You are now in the chat.\n`
            );

            // Tell everyone else that this user joined
            broadcast(
                `${nickname} has joined the chat.`,
                socket
            );

            return;
        }

        // /users command
        if (message === '/users') {

            const userList = clients
                .map(c => c.nickname)
                .join(', ');

            socket.write(
                `Online users: ${userList}\n`
            );

            return;
        }

        // /quit command
        if (message === '/quit') {

            socket.write('Goodbye!\n');

            socket.end();

            return;
        }

        // Broadcast normal message
        broadcast(
            `${nickname}: ${message}`,
            socket
        );
    });

    // Handle client disconnection
    socket.on('end', () => {

        const index = clients.findIndex(
            c => c.socket === socket
        );

        if (index !== -1) {

            const name = clients[index].nickname;

            // Remove client
            clients.splice(index, 1);

            // Tell everyone else
            broadcast(
                `${name} has left the chat.`
            );
        }

        console.log('Client disconnected');
    });

    // Handle socket errors
    socket.on('error', (err) => {

        console.error(
            'Socket error:',
            err.message
        );
    });
});

// Broadcast function
function broadcast(message, excludeSocket = null) {

    clients.forEach(client => {

        if (client.socket !== excludeSocket) {

            client.socket.write(
                message + '\n'
            );
        }
    });
}

// Start server
const PORT = 4000;

server.listen(PORT, () => {

    console.log(
        `Chat server running on port ${PORT}`
    );

    console.log(
        'Waiting for clients to connect...'
    );
});

// Handle server errors
server.on('error', (err) => {

    console.error(
        'Server error:',
        err.message
    );
});