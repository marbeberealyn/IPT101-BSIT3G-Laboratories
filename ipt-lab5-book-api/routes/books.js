// routes/books.js
const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validation');
const { NotFoundError } = require('../middleware/errors');
const booksData = require('../data/books');

const router = express.Router();

/**
 * @swagger
 * components:
 *   schemas:
 *     Book:
 *       type: object
 *       required: [title, author, year, genre]
 *       properties:
 *         id:
 *           type: integer
 *         title:
 *           type: string
 *         author:
 *           type: string
 *         year:
 *           type: integer
 *         genre:
 *           type: string
 *         inStock:
 *           type: boolean
 *     BookInput:
 *       type: object
 *       required: [title, author, year, genre]
 *       properties:
 *         title:
 *           type: string
 *         author:
 *           type: string
 *         year:
 *           type: integer
 *         genre:
 *           type: string
 *         inStock:
 *           type: boolean
 */

// ---------- Reusable validation rules for POST and PUT ----------
const bookBodyRules = [
    body('title')
        .notEmpty().withMessage('Title is required').bail()
        .isString().withMessage('Title must be text'),
    body('author')
        .notEmpty().withMessage('Author is required').bail()
        .isString().withMessage('Author must be text'),
    body('year')
        .isInt({ min: 1000, max: new Date().getFullYear() })
        .withMessage('Year must be a valid year'),
    body('genre')
        .notEmpty().withMessage('Genre is required').bail()
        .isString().withMessage('Genre must be text'),
    body('inStock')
        .optional()
        .isBoolean().withMessage('inStock must be true or false')
        .toBoolean()
];

// ---------- GET /api/books : list with filtering, search, sorting and pagination ----------

/**
 * @swagger
 * /api/books:
 *   get:
 *     summary: List books with filtering, search, sorting and pagination
 *     tags: [Books]
 *     parameters:
 *       - in: query
 *         name: genre
 *         schema:
 *           type: string
 *         description: Filter by genre (case-insensitive, exact match)
 *       - in: query
 *         name: author
 *         schema:
 *           type: string
 *         description: Filter by author name (case-insensitive, partial match)
 *       - in: query
 *         name: inStock
 *         schema:
 *           type: boolean
 *         description: Filter by availability
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 10
 *         description: Number of books per page
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         description: Page number
 *       - in: query
 *         name: sortBy
 *         schema:
 *           type: string
 *           enum: [title, year]
 *           default: title
 *         description: Field to sort by
 *       - in: query
 *         name: sortOrder
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: asc
 *         description: Sort direction
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search title or author (case-insensitive, partial match)
 *     responses:
 *       200:
 *         description: A paginated list of books
 *       422:
 *         description: Invalid query parameters
 *   post:
 *     summary: Create a new book
 *     tags: [Books]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BookInput'
 *     responses:
 *       201:
 *         description: The book was created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Book'
 *       422:
 *         description: Validation failed
 */
router.get('/',
    validate([
        query('limit').optional().isInt({ min: 1, max: 100 }),
        query('page').optional().isInt({ min: 1 }),
        query('inStock').optional().isBoolean(),
        query('sortBy')
            .optional()
            .isIn(['title', 'year'])
            .withMessage('sortBy must be one of: title, year'),
        query('sortOrder')
            .optional()
            .isIn(['asc', 'desc'])
            .withMessage('sortOrder must be one of: asc, desc'),
        query('search')
            .optional()
            .isString()
            .withMessage('search must be text')
    ]),
    (req, res) => {
        const { genre, author, inStock } = req.query;
        const search = (req.query.search || '').trim().toLowerCase();
        const limit = parseInt(req.query.limit) || 10;
        const page = parseInt(req.query.page) || 1;
        const sortBy = req.query.sortBy || 'title';
        const sortOrder = req.query.sortOrder || 'asc';

        let result = booksData.getAllBooks();

        // 1. Filtering
        if (genre) {
            result = result.filter(b => b.genre.toLowerCase() === genre.toLowerCase());
        }
        if (author) {
            result = result.filter(b => b.author.toLowerCase().includes(author.toLowerCase()));
        }
        if (inStock !== undefined) {
            const stock = inStock === 'true';
            result = result.filter(b => b.inStock === stock);
        }

        // 2. Search: partial, case-insensitive match on title OR author
        if (search) {
            result = result.filter(b =>
                b.title.toLowerCase().includes(search) ||
                b.author.toLowerCase().includes(search)
            );
        }

        // 3. Sorting (must happen BEFORE pagination)
        const direction = sortOrder === 'desc' ? -1 : 1;
        result.sort((a, b) => {
            let comparison;
            if (sortBy === 'year') {
                comparison = a.year - b.year;               // numbers
            } else {
                comparison = a.title.localeCompare(b.title); // text
            }
            // If two books tie, fall back to id so the order is always predictable
            if (comparison === 0) comparison = a.id - b.id;
            return comparison * direction;
        });

        // 4. Pagination (always LAST)
        const total = result.length;
        const offset = (page - 1) * limit;
        const paginated = result.slice(offset, offset + limit);

        res.json({
            total,
            page,
            limit,
            books: paginated
        });
    }
);

// ---------- GET /api/books/genres, /stats and /recent ----------
// IMPORTANT: these must come BEFORE /:id, otherwise "genres", "stats" and
// "recent" would be treated as an id and fail validation.

/**
 * @swagger
 * /api/books/genres:
 *   get:
 *     summary: List the distinct genres
 *     tags: [Books]
 *     responses:
 *       200:
 *         description: An object containing an array of genres
 */
router.get('/genres', (req, res) => {
    res.json({ genres: booksData.getStats().genres });
});

/**
 * @swagger
 * /api/books/stats:
 *   get:
 *     summary: Get statistics about the book collection
 *     tags: [Books]
 *     responses:
 *       200:
 *         description: Totals, stock counts, and genres
 */
router.get('/stats', (req, res) => {
    res.json(booksData.getStats());
});

/**
 * @swagger
 * /api/books/recent:
 *   get:
 *     summary: Get the five most recently published books
 *     tags: [Books]
 *     responses:
 *       200:
 *         description: Up to five books, newest publication year first
 */
router.get('/recent', (req, res) => {
    const recent = booksData.getAllBooks()
        .sort((a, b) => (b.year - a.year) || (a.id - b.id))
        .slice(0, 5);
    res.json({ total: recent.length, books: recent });
});

// ---------- GET /api/books/:id : get one book ----------

/**
 * @swagger
 * /api/books/{id}:
 *   get:
 *     summary: Get one book by id
 *     tags: [Books]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: The book
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Book'
 *       404:
 *         description: Book not found
 *       422:
 *         description: Invalid id
 *   put:
 *     summary: Replace a book (full update)
 *     tags: [Books]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BookInput'
 *     responses:
 *       200:
 *         description: The updated book
 *       404:
 *         description: Book not found
 *       422:
 *         description: Validation failed
 *   patch:
 *     summary: Partially update a book
 *     tags: [Books]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *               author:
 *                 type: string
 *               year:
 *                 type: integer
 *               genre:
 *                 type: string
 *               inStock:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: The updated book
 *       404:
 *         description: Book not found
 *       422:
 *         description: Validation failed
 *   delete:
 *     summary: Delete a book
 *     tags: [Books]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Deleted (no content)
 *       404:
 *         description: Book not found
 */
router.get('/:id',
    validate([param('id').isInt().withMessage('id must be an integer')]),
    (req, res, next) => {
        const id = parseInt(req.params.id);
        const book = booksData.getBookById(id);
        if (!book) return next(new NotFoundError('Book'));
        res.json(book);
    }
);

// ---------- POST /api/books : create a book ----------
router.post('/',
    validate(bookBodyRules),
    (req, res) => {
        const { title, author, year, genre, inStock = true } = req.body;

        const newBook = booksData.createBook({
            title: title.trim(),
            author: author.trim(),
            year: parseInt(year),
            genre: genre.trim(),
            inStock
        });

        res.status(201).json(newBook);
    }
);

// ---------- PUT /api/books/:id : replace a book ----------
router.put('/:id',
    validate([
        param('id').isInt().withMessage('id must be an integer'),
        ...bookBodyRules
    ]),
    (req, res, next) => {
        const id = parseInt(req.params.id);
        const { title, author, year, genre, inStock } = req.body;

        const updated = booksData.updateBook(id, {
            title: title.trim(),
            author: author.trim(),
            year: parseInt(year),
            genre: genre.trim(),
            inStock: inStock !== undefined ? inStock : true
        });

        if (!updated) return next(new NotFoundError('Book'));
        res.json(updated);
    }
);

// ---------- PATCH /api/books/:id : partial update ----------
router.patch('/:id',
    validate([
        param('id').isInt().withMessage('id must be an integer'),
        body('title').optional().notEmpty().bail().isString(),
        body('author').optional().notEmpty().bail().isString(),
        body('year').optional().isInt({ min: 1000, max: new Date().getFullYear() }),
        body('genre').optional().notEmpty().bail().isString(),
        body('inStock').optional().isBoolean().toBoolean()
    ]),
    (req, res, next) => {
        const id = parseInt(req.params.id);
        const updates = {};

        if (req.body.title !== undefined) updates.title = req.body.title.trim();
        if (req.body.author !== undefined) updates.author = req.body.author.trim();
        if (req.body.year !== undefined) updates.year = parseInt(req.body.year);
        if (req.body.genre !== undefined) updates.genre = req.body.genre.trim();
        if (req.body.inStock !== undefined) updates.inStock = req.body.inStock;

        const updated = booksData.updateBook(id, updates);
        if (!updated) return next(new NotFoundError('Book'));
        res.json(updated);
    }
);

// ---------- DELETE /api/books/:id : delete a book ----------
router.delete('/:id',
    validate([param('id').isInt().withMessage('id must be an integer')]),
    (req, res, next) => {
        const id = parseInt(req.params.id);
        const deleted = booksData.deleteBook(id);
        if (!deleted) return next(new NotFoundError('Book'));
        res.status(204).send();
    }
);

module.exports = router;