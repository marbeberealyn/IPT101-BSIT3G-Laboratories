const http = require('http');
const fs = require('fs').promises;
const path = require('path');

// Location of access.log
const logFilePath = path.join(__dirname, 'access.log');

// Function for logging requests
async function logRequest(req, statusCode) {

    try {

        const timestamp = new Date().toISOString();

        const logLine =
            `[${timestamp}] ${req.method} ${req.url} - ${statusCode}\n`;

        await fs.appendFile(logFilePath, logLine);

    } catch (error) {

        console.error('Failed to write log:', error.message);
    }
}

// Create the server
const server = http.createServer(async (req, res) => {

    let statusCode = 200;

    try {

        // Homepage
        if (req.url === '/') {

            statusCode = 200;

            res.writeHead(200, {
                'Content-Type': 'text/html'
            });

            res.end(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>File Reader Service</title>

                    <style>
                        body {
                            font-family: Arial, sans-serif;
                            text-align: center;
                            margin-top: 50px;
                        }

                        a {
                            display: inline-block;
                            padding: 10px 20px;
                            background: #3498db;
                            color: white;
                            text-decoration: none;
                            border-radius: 5px;
                        }
                    </style>
                </head>

                <body>

                    <h1>File Reader Service</h1>

                    <p>
                        Click the link below to read the contents of data.txt
                    </p>

                    <a href="/read">
                        📄 Read data.txt
                    </a>

                </body>
                </html>
            `);

        }

        // Read data.txt
        else if (req.url === '/read') {

            try {

                const filePath =
                    path.join(__dirname, 'data.txt');

                const fileContent =
                    await fs.readFile(filePath, 'utf8');

                statusCode = 200;

                res.writeHead(200, {
                    'Content-Type': 'text/plain'
                });

                res.end(fileContent);

            } catch (error) {

                if (error.code === 'ENOENT') {

                    statusCode = 404;

                    res.writeHead(404, {
                        'Content-Type': 'text/plain'
                    });

                    res.end(
                        'File not found. Please create data.txt in the project folder.'
                    );

                } else {

                    statusCode = 500;

                    console.error(
                        'Error reading file:',
                        error
                    );

                    res.writeHead(500, {
                        'Content-Type': 'text/plain'
                    });

                    res.end('Internal server error.');
                }
            }

        }

        // Unknown route
        else {

            statusCode = 404;

            res.writeHead(404, {
                'Content-Type': 'text/plain'
            });

            res.end('404 - Not Found');
        }

    } catch (error) {

        statusCode = 500;

        console.error('Unhandled error:', error);

        res.writeHead(500, {
            'Content-Type': 'text/plain'
        });

        res.end('Internal server error.');
    }

    // Log the request
    await logRequest(req, statusCode);
});

// Start server
const PORT = 3000;

server.listen(PORT, () => {

    console.log(
        `Server running at http://localhost:${PORT}`
    );

    console.log(
        `Test the file reader at http://localhost:${PORT}/read`
    );

    console.log(
        `Requests will be logged to: ${logFilePath}`
    );

    console.log(
        'Press Ctrl+C to stop the server'
    );
});