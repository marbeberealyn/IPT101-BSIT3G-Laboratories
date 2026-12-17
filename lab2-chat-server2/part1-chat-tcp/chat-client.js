// chat-client.js

const net = require('net');
const readline = require('readline');

// Get nickname from command line
const nickname = process.argv[2] || 'Anonymous';

// Set up readline
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '> '
});

// Connect to the server
const client = net.createConnection(
    { port: 4000 },
    () => {

        console.log('Connected to chat server');

        // Send nickname
        client.write(nickname + '\n');

        // Show prompt
        rl.prompt();
    }
);

// Handle data from server
client.on('data', (data) => {

    console.log(data.toString());

    rl.prompt();
});

// Handle server disconnection
client.on('end', () => {

    console.log('Disconnected from server');

    rl.close();
});

// Handle connection errors
client.on('error', (err) => {

    console.error(
        'Connection error:',
        err.message
    );

    rl.close();
});

// Read user input
rl.on('line', (input) => {

    // Quit command
    if (input.trim() === '/quit') {

        client.end();

        rl.close();

        return;
    }

    // Send message to server
    client.write(input + '\n');
});