// Paste into the Apps Script project bound to the results spreadsheet.
// Run setupQuizSheet once, then deploy as a web app executing as the owner.
const TAB_NAME = 'Submissions';
const HEADERS = [
  'TImestamp', 'Name', 'Email',
  'Q1 Answer', 'Q1 Points', 'Q2 Answer', 'Q2 Points',
  'Q3 Answer', 'Q3 Points', 'Q4 Answer', 'Q4 Points',
  'Q5 Answer', 'Q5 Points', 'Q6 Answer', 'Q6 Points',
  'Q7 Answer', 'Q7 Points', 'Total score'
];
const KEY = ['A', 'B', 'B', 'C', 'C', 'B', 'C'];

function setupQuizSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName(TAB_NAME) || book.insertSheet(TAB_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      .setFontWeight('bold').setBackground('#67266e').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 180);
    sheet.setColumnWidth(2, 180);
    sheet.setColumnWidth(3, 250);
    sheet.setColumnWidths(4, 15, 110);
  }
  checkHeaders_(sheet);
  PropertiesService.getScriptProperties().setProperty('QUIZ_SHEET_ID', book.getId());
}

function checkHeaders_(sheet) {
  if (!sheet) throw new Error('Submissions tab is missing.');
  const actual = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  if (HEADERS.some((header, i) => actual[i] !== header)) {
    throw new Error('The Submissions tab has different headers. Rename that tab to preserve it, then rerun setupQuizSheet.');
  }
}

function textCell_(value) {
  // Prevent user input from being interpreted as a spreadsheet formula.
  return /^[=+@'-]/.test(value) ? "'" + value : value;
}

function emailKey_(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function scoreSubmission_(data) {
  if (!data || typeof data.id !== 'string' || !/^[a-f0-9]{32}$/.test(data.id) ||
      typeof data.name !== 'string' ||
      !Array.isArray(data.answers) || data.answers.length !== KEY.length) return null;

  const name = data.name.trim();
  if (!name || name.length > 120 || /[\x00-\x1f]/.test(name)) return null;

  const cells = [textCell_(name), textCell_(data.email.trim())];
  let total = 0;
  for (let i = 0; i < KEY.length; i++) {
    const answer = data.answers[i];
    if (!answer || !Number.isInteger(answer.remaining)) return null;
    const { choice, remaining } = answer;
    if (choice === null) {
      if (remaining !== 0) return null;
    } else if (typeof choice !== 'string' || !/^[A-D]$/.test(choice) ||
               remaining < 1 || remaining > 20) {
      return null;
    }
    const points = choice === KEY[i] ? 10 + remaining : 0;
    cells.push(choice || 'Timed out', points);
    total += points;
  }
  return cells.concat(total);
}

function doPost(e) {
  let data;
  try {
    if (!e || !e.postData || e.postData.contents.length > 4096) return reply_({ok:false});
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply_({ok:false});
  }
  const email = emailKey_(data && data.email);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply_({ok:false});
  const checking = data.action === 'checkEmail';
  if (!checking && data.action !== undefined) return reply_({ok:false});
  const cells = checking ? null : scoreSubmission_(data);
  if (!checking && !cells) return reply_({ok:false});

  const lock = LockService.getScriptLock();
  try {
    // Starting doesn't reserve an address. Serialize the final check and write.
    if (!checking) lock.waitLock(25000);
    const id = PropertiesService.getScriptProperties().getProperty('QUIZ_SHEET_ID');
    const sheet = SpreadsheetApp.openById(id).getSheetByName(TAB_NAME);
    checkHeaders_(sheet);
    const last = sheet.getLastRow();
    const emails = last > 1 ? sheet.getRange(2, 3, last - 1, 1).getValues() : [];
    const completed = emails.some(row => emailKey_(row[0]) === email);
    if (checking) return reply_({ok:true, completed});

    // Store the retry identifier as a note so the sheet keeps exactly 18 columns.
    const marker = 'Quiz ID ' + data.id;
    if (last > 1) {
      const index = sheet.getRange(2, 1, last - 1, 1).getNotes().findIndex(row => row[0] === marker);
      if (index >= 0) {
        return reply_(emailKey_(emails[index][0]) === email ? {ok:true, id:data.id} : {ok:false});
      }
    }
    if (completed) return reply_({ok:false, code:'already_completed'});
    if (last === sheet.getMaxRows()) sheet.insertRowsAfter(last, 100);
    const next = last + 1;
    sheet.getRange(next, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss').setNote(marker);
    sheet.getRange(next, 1, 1, HEADERS.length).setValues([[new Date(), ...cells]]);
    SpreadsheetApp.flush();
    return reply_({ok:true, id:data.id});
  } catch (err) {
    console.error(err.message);
    return reply_({ok:false});
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function reply_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
