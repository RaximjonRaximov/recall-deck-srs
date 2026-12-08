const fs = require('fs');
const path = require('path');
function createStore(file) {
  let db = { decks: [], cards: [], reviews: [] };
  if (file && fs.existsSync(file)) { try { db = { ...db, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (_) {} }
  let t;
  const save = () => {
    if (!file) return;
    clearTimeout(t);
    t = setTimeout(() => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(db)); fs.renameSync(file + '.tmp', file); }, 100);
  };
  return { db, save, isEmpty: () => !db.decks.length };
}
module.exports = { createStore };
