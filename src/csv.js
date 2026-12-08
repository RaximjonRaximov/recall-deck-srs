// RFC-4180-ish CSV parse/serialize (quoted fields, escaped quotes, CRLF).
function parseCSV(text) {
  const rows = []; let row = [], field = '', i = 0, q = false;
  text = String(text).replace(/^\uFEFF/, '');
  while (i < text.length) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
    i++;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(f => f.trim()));
}
const esc = v => /[",\n\r;]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
const toCSV = rows => rows.map(r => r.map(esc).join(',')).join('\n');
module.exports = { parseCSV, toCSV };
