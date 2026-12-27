/** Reads and writes spreadsheet files (CSV), the way Excel and Google Sheets make them. */

/** Text to rows of cells. The separator is the one the first line uses. */
export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0];
  const count = (mark) => firstLine.split(mark).length;
  const separator = [',', ';', '\t'].reduce((best, mark) => (count(mark) > count(best) ? mark : best));

  const rows = [[]];
  let cell = '';
  let quoted = false;
  let closed = false; // after a closing quote only a separator or a new line may follow
  const endCell = () => { rows.at(-1).push(cell.trim()); cell = ''; closed = false; };
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i += 1; } else { quoted = false; closed = true; }
    } else if (c === '"' && !closed && cell.trim() === '') { quoted = true; cell = ''; } else if (c === separator) endCell();
    else if (c === '\n') { endCell(); rows.push([]); } else if (closed && c.trim() !== '') {
      throw new Error(`We could not read this file. Look at the quotation marks on line ${rows.length}.`);
    } else if (c !== '\r') cell += c;
  }
  endCell();
  if (quoted) throw new Error('We could not read this file. A quotation mark is opened and never closed.');
  return rows;
}

/** Excel saves either of these. Nigerian names need the first to be right. */
export function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const isFormula = (text) => /^[=+\-@\t\r]/.test(text);

/**
 * Rows to a file. Text that a spreadsheet would run as a formula gets a '
 * in front, because names come from people. Numbers are left as they are.
 */
export function makeCsv(columns, rows) {
  const cell = (value) => {
    const text = typeof value === 'string' && isFormula(value) ? `'${value}` : String(value ?? '');
    return /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return `\uFEFF${[columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}

const DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
/** 5/1/2016 is the 5th of January, as in Nigeria. Anything else is left for the check. */
export function readDate(text) {
  const match = DATE.exec(text);
  return match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : text;
}

/** Spreadsheets drop the first 0 of a phone number, so it is put back. */
export const readPhone = (text) => (/^[789]\d{9}$/.test(text) ? `0${text}` : text);

const READ = { dateOfBirth: readDate, guardianPhone: readPhone, gender: (text) => ({ m: 'male', f: 'female' }[text.toLowerCase()] ?? text.toLowerCase()) };
const simple = (text) => text.toLowerCase().replace(/[^a-z]/g, '');

/**
 * Rows of cells to records. `fields` says which column headings mean what.
 * Answers the records, the line each is on, the columns that were ignored,
 * and where a value goes over more than one line.
 */
export function toRecords(rows, fields) {
  const [header, ...body] = rows;
  const names = header.map((title) => fields.find((f) => [f.title, ...(f.also ?? [])].map(simple).includes(simple(title)))?.name);
  const missing = fields.filter((f) => f.required && !names.includes(f.name)).map((f) => f.title);
  if (missing.length > 0) throw new Error(`These columns are missing: ${missing.join(', ')}. The first row must hold the column names.`);
  if (new Set(names.filter(Boolean)).size !== names.filter(Boolean).length) throw new Error('A column is in the file twice.');

  const records = [];
  const lines = [];
  let broken = null; // the first line with a value that holds a line break
  body.forEach((cells, i) => {
    // Without this, a comma inside a name would move values to the wrong column.
    if (cells.some((text, column) => text !== '' && !header[column])) {
      throw new Error(`Line ${i + 2} has something in a column without a name. A value with a comma in it needs quotation marks around it.`);
    }
    if (cells.some((text) => text.includes('\n'))) broken ??= i + 2;
    const record = {};
    names.forEach((name, column) => {
      const text = (cells[column] ?? '').replace(/^'(?=[=+\-@])/, '');
      if (name && text !== '') record[name] = (READ[name] ?? ((v) => v))(text);
    });
    if (Object.keys(record).length === 0) return;
    records.push(record);
    lines.push(i + 2);
  });
  return { records, lines, broken, ignored: header.filter((title, i) => !names[i] && title !== '') };
}

/** Saves a file on the person's device. */
export function download(name, text) {
  const address = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: address, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
