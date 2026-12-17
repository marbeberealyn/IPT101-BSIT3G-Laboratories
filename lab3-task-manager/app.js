// app.js
const readline = require('readline');
const taskManager = require('./taskManager');

// ---------- Color support ----------
// Colors are ON by default. Start with "node app.js --no-color" to disable them.
const useColor = !process.argv.includes('--no-color');

const COLORS = {
    green: '\x1b[32m',
    red: '\x1b[31m',
    highlight: '\x1b[43m\x1b[30m',   // yellow background, black text
    reset: '\x1b[0m'
};

/**
 * Wraps text in an ANSI color code (or returns it unchanged if colors are off).
 */
function colorize(text, color) {
    return useColor ? `${COLORS[color]}${text}${COLORS.reset}` : text;
}

/**
 * Highlights every occurrence of the keyword (case-insensitive).
 * restoreCode re-applies the line's color after each highlight.
 */
function highlightMatch(text, keyword, restoreCode = '') {
    if (!useColor || !keyword) return text;
    // Escape special regex characters so the keyword is treated as plain text
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    return text.replace(regex, match => `${COLORS.highlight}${match}${COLORS.reset}${restoreCode}`);
}

/**
 * Builds one display line for a task (used by both list and search).
 */
function formatTask(t, keyword = null) {
    const overdue = taskManager.isOverdue(t);
    const warn = overdue ? '⚠️ ' : '';
    const status = t.completed ? '✅' : '⏳';
    const dueText = t.dueDate ? ` (due ${t.dueDate.slice(0, 10)})` : '';

    const baseColor = t.completed ? 'green' : (overdue ? 'red' : null);
    const restoreCode = baseColor ? COLORS[baseColor] : '';
    const description = keyword
        ? highlightMatch(t.description, keyword, restoreCode)
        : t.description;

    const text = `${warn}${status} [${t.id}] ${description}${dueText}`;
    return baseColor ? colorize(text, baseColor) : text;
}

// ---------- Set up readline ----------
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'task> '
});

// ---------- State for the "clear" confirmation ----------
let awaitingConfirmation = false;

// ---------- Welcome message ----------
console.log('=================================');
console.log('      Task Manager CLI');
console.log('=================================');
console.log('Commands:');
console.log('  add "description" [due:YYYY-MM-DD] - Add a new task');
console.log('  list [all|pending|completed|today] [sorted:id|due|created]');
console.log('                      - Show tasks (filter and/or sort)');
console.log('  search "keyword"    - Find tasks containing a word');
console.log('  complete <id>       - Mark a task as completed');
console.log('  edit <id> "new description" - Change a task description');
console.log('  delete <id>         - Remove a task');
console.log('  clear               - Remove all completed tasks');
console.log('  stats               - Show task statistics');
console.log('  exit                - Quit');
console.log('=================================');
console.log(useColor
    ? 'Colors: ON (start with --no-color to disable)\n'
    : 'Colors: OFF\n');

rl.prompt();

// ---------- Handle each line of input ----------
rl.on('line', async (line) => {
    const input = line.trim();

    // If we are waiting for a y/n answer, handle that first
    if (awaitingConfirmation) {
        const answer = input.toLowerCase();

        if (answer !== 'y' && answer !== 'yes' && answer !== 'n' && answer !== 'no') {
            console.log('Please answer y or n. Are you sure? (y/n)');
            rl.prompt();
            return;
        }

        try {
            if (answer === 'y' || answer === 'yes') {
                const removed = await taskManager.clearCompleted();
                console.log(`Cleared ${removed.length} completed task(s).`);
            } else {
                console.log('Cancelled. No tasks were removed.');
            }
        } catch (error) {
            console.error('Error:', error.message);
        }

        awaitingConfirmation = false;
        rl.setPrompt('task> ');
        rl.prompt();
        return;
    }

    if (!input) {
        rl.prompt();
        return;
    }

    const parts = input.split(' ');
    const command = parts[0].toLowerCase();

    try {
        switch (command) {
            case 'add': {
                const rest = parts.slice(1);
                // Find a token like due:2026-12-20
                const dueToken = rest.find(p => p.toLowerCase().startsWith('due:'));
                const dueDate = dueToken ? dueToken.slice(4) : null;
                // Description = everything except the due token, minus surrounding quotes
                const description = rest
                    .filter(p => p !== dueToken)
                    .join(' ')
                    .replace(/^"|"$/g, '');
                if (!description) {
                    console.log('Usage: add "description" [due:YYYY-MM-DD]');
                    break;
                }
                const task = await taskManager.addTask(description, dueDate);
                const dueText = task.dueDate ? ` (due ${task.dueDate.slice(0, 10)})` : '';
                console.log(`Added task [${task.id}]: ${task.description}${dueText}`);
                break;
            }

            case 'list': {
                // Optional arguments: a filter and/or a sort option, in any order
                const validFilters = ['all', 'pending', 'completed', 'today'];
                const validSorts = ['id', 'due', 'created'];

                let filter = 'all';
                let sortBy = null;
                let invalid = false;

                for (const arg of parts.slice(1).map(a => a.toLowerCase())) {
                    if (arg.startsWith('sorted:')) {
                        sortBy = arg.slice(7);
                        if (!validSorts.includes(sortBy)) invalid = true;
                    } else if (validFilters.includes(arg)) {
                        filter = arg;
                    } else {
                        invalid = true;
                    }
                }

                if (invalid) {
                    console.log('Usage: list [all|pending|completed|today] [sorted:id|due|created]');
                    break;
                }

                const tasks = await taskManager.listTasks(filter, sortBy);
                if (tasks.length === 0) {
                    console.log(filter === 'all' ? 'No tasks yet.' : `No ${filter} tasks.`);
                    break;
                }
                tasks.forEach(t => console.log(formatTask(t)));
                break;
            }

            case 'search': {
                // Everything after "search", minus surrounding quotes
                const keyword = parts.slice(1).join(' ').replace(/^"|"$/g, '').trim();
                if (!keyword) {
                    console.log('Usage: search "keyword"');
                    break;
                }

                const matches = await taskManager.searchTasks(keyword);
                if (matches.length === 0) {
                    console.log(`No tasks match "${keyword}".`);
                    break;
                }

                console.log(`Found ${matches.length} task(s) matching "${keyword}":`);
                matches.forEach(t => console.log(formatTask(t, keyword)));
                break;
            }

            case 'complete': {
                const id = parseInt(parts[1], 10);
                if (isNaN(id)) {
                    console.log('Usage: complete <id>');
                    break;
                }
                const task = await taskManager.completeTask(id);
                console.log(`Completed task [${task.id}]: ${task.description}`);
                break;
            }

            case 'edit': {
                const id = parseInt(parts[1], 10);
                if (isNaN(id)) {
                    console.log('Usage: edit <id> "new description"');
                    break;
                }
                // Everything after the id, minus surrounding quotes
                const newDescription = parts.slice(2).join(' ').replace(/^"|"$/g, '');
                const task = await taskManager.editTask(id, newDescription);
                console.log(`Updated task [${task.id}]: ${task.description}`);
                break;
            }

            case 'delete': {
                const id = parseInt(parts[1], 10);
                if (isNaN(id)) {
                    console.log('Usage: delete <id>');
                    break;
                }
                const removed = await taskManager.deleteTask(id);
                console.log(`Deleted task [${removed.id}]: ${removed.description}`);
                break;
            }

            case 'clear': {
                const completed = await taskManager.listTasks('completed');
                if (completed.length === 0) {
                    console.log('No completed tasks to clear.');
                    break;
                }
                console.log(`${completed.length} completed task(s) will be removed.`);
                console.log('Are you sure? (y/n)');
                awaitingConfirmation = true;
                rl.setPrompt('(y/n)> ');
                break;
            }

            case 'stats': {
                const stats = await taskManager.getStats();
                console.log('=== Task Statistics ===');
                console.log(`Total tasks: ${stats.total}`);
                console.log(`Completed:   ${stats.completed}`);
                console.log(`Pending:     ${stats.pending}`);
                console.log(`Overdue:     ${stats.overdue}`);
                console.log('========================');
                break;
            }

            case 'exit':
                console.log('Goodbye!');
                rl.close();
                return;

            default:
                console.log('Unknown command. Try: add, list, search, complete, edit, delete, clear, stats, exit');
        }
    } catch (error) {
        console.error('Error:', error.message);
    }

    rl.prompt();
});

rl.on('close', () => {
    process.exit(0);
});