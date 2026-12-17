// taskManager.js
const fs = require('fs').promises;
const path = require('path');

// The JSON file where tasks will be stored
const TASKS_FILE = path.join(__dirname, 'tasks.json');

// ---------- Internal helpers ----------

/**
 * Reads the tasks file and returns an array of task objects.
 * If the file does not exist, returns an empty array.
 */
async function loadTasks() {
    try {
        const data = await fs.readFile(TASKS_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        // ENOENT = file not found → start with empty list
        if (error.code === 'ENOENT') return [];
        // Any other error is a real problem
        throw error;
    }
}

/**
 * Writes the tasks array to the file as pretty-printed JSON.
 */
async function saveTasks(tasks) {
    await fs.writeFile(TASKS_FILE, JSON.stringify(tasks, null, 2));
}

/**
 * Returns today's local date as YYYY-MM-DD.
 */
function todayString() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * A task is overdue if it has a due date in the past and is not completed.
 */
function isOverdue(task) {
    return Boolean(task.dueDate)
        && !task.completed
        && task.dueDate.slice(0, 10) < todayString();
}

/**
 * Returns a sorted copy of the tasks array.
 * sortBy: 'id' | 'due' | 'created'
 */
function sortTasks(tasks, sortBy) {
    const sorted = [...tasks];

    if (sortBy === 'id') {
        sorted.sort((a, b) => a.id - b.id);
    } else if (sortBy === 'due') {
        sorted.sort((a, b) => {
            // Tasks without a due date go last
            if (!a.dueDate && !b.dueDate) return a.id - b.id;
            if (!a.dueDate) return 1;
            if (!b.dueDate) return -1;
            // ISO date strings sort correctly as text
            if (a.dueDate < b.dueDate) return -1;
            if (a.dueDate > b.dueDate) return 1;
            return a.id - b.id;
        });
    } else if (sortBy === 'created') {
        sorted.sort((a, b) => {
            if (a.createdAt < b.createdAt) return -1;
            if (a.createdAt > b.createdAt) return 1;
            return a.id - b.id;
        });
    }

    return sorted;
}

// ---------- Public API ----------

/**
 * Adds a new task with an auto-incremented id and optional due date.
 */
async function addTask(description, dueDate = null) {
    if (!description || !description.trim()) {
        throw new Error('Description cannot be empty.');
    }

    // Validate the optional due date (format YYYY-MM-DD)
    let dueISO = null;
    if (dueDate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || isNaN(new Date(dueDate))) {
            throw new Error('Invalid due date. Use YYYY-MM-DD, e.g. due:2026-12-20');
        }
        dueISO = new Date(dueDate).toISOString();
    }

    const tasks = await loadTasks();

    // Compute the next id
    const nextId = tasks.length > 0
        ? Math.max(...tasks.map(t => t.id)) + 1
        : 1;

    const task = {
        id: nextId,
        description: description.trim(),
        completed: false,
        createdAt: new Date().toISOString(),
        dueDate: dueISO
    };

    tasks.push(task);
    await saveTasks(tasks);
    return task;
}

/**
 * Returns tasks, optionally filtered and sorted.
 * filter: 'all' (default), 'pending', 'completed', or 'today' (due today).
 * sortBy: null (file order), 'id', 'due', or 'created'.
 */
async function listTasks(filter = 'all', sortBy = null) {
    const tasks = await loadTasks();
    let result = tasks;

    if (filter === 'completed') {
        result = tasks.filter(t => t.completed);
    } else if (filter === 'pending') {
        result = tasks.filter(t => !t.completed);
    } else if (filter === 'today') {
        const today = todayString();
        result = tasks.filter(t => t.dueDate && t.dueDate.slice(0, 10) === today);
    }

    return sortBy ? sortTasks(result, sortBy) : result;
}

/**
 * Returns tasks whose description contains the keyword (case-insensitive).
 */
async function searchTasks(keyword) {
    if (!keyword || !keyword.trim()) {
        throw new Error('Search keyword cannot be empty.');
    }

    const tasks = await loadTasks();
    const needle = keyword.trim().toLowerCase();
    return tasks.filter(t => t.description.toLowerCase().includes(needle));
}

/**
 * Marks a task as completed.
 */
async function completeTask(id) {
    const tasks = await loadTasks();
    const task = tasks.find(t => t.id === id);
    if (!task) throw new Error(`Task with id ${id} not found.`);
    task.completed = true;
    await saveTasks(tasks);
    return task;
}

/**
 * Updates the description of an existing task and sets updatedAt.
 */
async function editTask(id, newDescription) {
    if (!newDescription || !newDescription.trim()) {
        throw new Error('New description cannot be empty.');
    }

    const tasks = await loadTasks();
    const task = tasks.find(t => t.id === id);
    if (!task) throw new Error(`Task with id ${id} not found.`);

    task.description = newDescription.trim();
    task.updatedAt = new Date().toISOString();

    await saveTasks(tasks);
    return task;
}

/**
 * Deletes a task by id.
 */
async function deleteTask(id) {
    const tasks = await loadTasks();
    const index = tasks.findIndex(t => t.id === id);
    if (index === -1) throw new Error(`Task with id ${id} not found.`);
    const [removed] = tasks.splice(index, 1);
    await saveTasks(tasks);
    return removed;
}

/**
 * Removes all completed tasks and returns the removed ones.
 */
async function clearCompleted() {
    const tasks = await loadTasks();
    const removed = tasks.filter(t => t.completed);
    const remaining = tasks.filter(t => !t.completed);
    await saveTasks(remaining);
    return removed;
}

/**
 * Computes summary statistics from the current task list.
 */
async function getStats() {
    const tasks = await loadTasks();
    const total = tasks.length;
    const completed = tasks.filter(t => t.completed).length;
    const pending = total - completed;
    const overdue = tasks.filter(t => isOverdue(t)).length;
    return { total, completed, pending, overdue };
}

module.exports = {
    addTask,
    listTasks,
    searchTasks,
    completeTask,
    editTask,
    deleteTask,
    clearCompleted,
    getStats,
    isOverdue,
    todayString
};