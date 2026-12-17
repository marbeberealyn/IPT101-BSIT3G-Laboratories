// server.js
const express = require('express');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const { errorHandler } = require('./middleware/errors');
const bookRoutes = require('./routes/books');

const app = express();

// 1. Parse JSON request bodies (must come before the routes that read req.body)
app.use(express.json());

// 2. Swagger setup
const swaggerOptions = {
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'Book Management API',
            version: '1.0.0',
            description: 'A REST API for managing books'
        },
        servers: [
            { url: 'http://localhost:3000', description: 'Development server' }
        ]
    },
    // Where swagger-jsdoc looks for the @swagger comments
    apis: ['./routes/*.js']
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// 3. Logger: prints every request to the terminal
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});

// 4. Routes
app.use('/api/books', bookRoutes);

// 5. 404 handler for any URL that didn't match a route
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// 6. Global error handler (must be LAST)
app.use(errorHandler);

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Book API running on http://localhost:${PORT}`);
    console.log(`API docs: http://localhost:${PORT}/api-docs`);
});