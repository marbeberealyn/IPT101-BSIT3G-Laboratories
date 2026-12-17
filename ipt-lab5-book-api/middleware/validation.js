// middleware/validation.js
const { validationResult } = require('express-validator');

/**
 * Takes an array of express-validator rules and returns a middleware that
 * runs them all, then either continues (next) or responds with 422.
 */
function validate(rules) {
    return async (req, res, next) => {
        // Run every rule against the request (in parallel) and wait for all of them
        await Promise.all(rules.map(rule => rule.run(req)));

        // Collect the results
        const errors = validationResult(req);
        if (errors.isEmpty()) {
            return next();
        }

        res.status(422).json({ errors: errors.array() });
    };
}

module.exports = { validate };