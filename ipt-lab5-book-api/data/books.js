// data/books.js

// In-memory "database" (resets every time the server restarts)
let books = [
    { id: 1, title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', year: 1925, genre: 'Fiction', inStock: true },
    { id: 2, title: 'To Kill a Mockingbird', author: 'Harper Lee', year: 1960, genre: 'Fiction', inStock: true },
    { id: 3, title: '1984', author: 'George Orwell', year: 1949, genre: 'Dystopian', inStock: false }
];

// We already have three books, so the next new book gets ID 4
let nextId = 4;

/**
 * Returns a COPY of the books array.
 * (A copy means sorting or filtering in the routes can't change the stored data.)
 */
function getAllBooks() {
    return [...books];
}

/**
 * Returns the book with the given id, or undefined if not found.
 */
function getBookById(id) {
    return books.find(b => b.id === id);
}

/**
 * Creates a new book with an auto-assigned id.
 */
function createBook(bookData) {
    const newBook = { id: nextId++, ...bookData };
    books.push(newBook);
    return newBook;
}

/**
 * Merges the updates into an existing book. Returns null if not found.
 */
function updateBook(id, updates) {
    const index = books.findIndex(b => b.id === id);
    if (index === -1) return null;
    books[index] = { ...books[index], ...updates };
    return books[index];
}

/**
 * Deletes a book. Returns true if deleted, false if not found.
 */
function deleteBook(id) {
    const index = books.findIndex(b => b.id === id);
    if (index === -1) return false;
    books.splice(index, 1);
    return true;
}

/**
 * Returns summary statistics, including the list of distinct genres.
 */
function getStats() {
    const total = books.length;
    const inStock = books.filter(b => b.inStock).length;
    const genres = [...new Set(books.map(b => b.genre))];
    return { total, inStock, outOfStock: total - inStock, genres };
}

module.exports = {
    getAllBooks,
    getBookById,
    createBook,
    updateBook,
    deleteBook,
    getStats
};