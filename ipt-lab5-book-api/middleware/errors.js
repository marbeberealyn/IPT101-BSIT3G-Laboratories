// middleware/errors.js

/**
 * Base class for errors we throw on purpose (the "expected" ones).
 */
class AppError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.isOperational = true;
    }
}

/**
 * 422 - the request data failed validation.
 */
class ValidationError extends AppError {
    constructor(errors) {
        super('Validation failed', 422);
        this.errors = errors;
    }
}

/**
 * 404 - the requested resource does not exist.
 */
class NotFoundError extends AppError {
    constructor(resource) {
        super(`${resource} not found`, 404);
        this.resource = resource;
    }
}

/**
 * Global error handler.
 * It MUST have exactly four parameters, or Express won't treat it as an error handler.
 */
function errorHandler(err, req, res, next) {
    // Our own expected errors (404, 422, ...)
    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            error: err.message,
            ...(err.errors && { details: err.errors })
        });
    }

    // Malformed JSON in the request body (e.g. a missing quote or comma)
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON in request body' });
    }

    // Anything else is an unexpected bug: log it, but don't leak details to the client
    console.error('Unexpected error:', err.stack);
    res.status(500).json({ error: 'Internal Server Error' });
}

module.exports = { AppError, ValidationError, NotFoundError, errorHandler };