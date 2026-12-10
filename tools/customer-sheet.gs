/**
 * Shaabaz Kitchen: customer list in a Google Sheet.
 *
 * Every order (cart), wedding enquiry and contact-page enquiry sent from the
 * website also adds one row to the "Customers" tab of the Google Sheet this
 * script is attached to. No passwords are ever collected.
 *
 * One-time setup (about 5 minutes):
 *  1. Open the Google Sheet, then Extensions > Apps Script.
 *  2. Delete what is there, paste this whole file, press Save.
 *  3. Deploy > New deployment > type "Web app".
 *     Execute as: Me. Who has access: Anyone. Press Deploy and allow access.
 *  4. Copy the "Web app URL" and put it in js/cart.js as SHEET_URL.
 */
var HEADERS = ["Received", "Type", "Order no.", "Name", "Phone", "Email", "Event date", "Time",
  "Guests", "Delivery / collection", "Address / venue", "Items", "Total (incl. GST)", "Notes", "Page"];

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var d = JSON.parse(e.postData.contents || "{}");
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName("Customers") || ss.insertSheet("Customers");
    if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold"); }
    var clean = function (v) { v = String(v == null ? "" : v).slice(0, 2000); return /^[=+\-@]/.test(v) ? "'" + v : v; };
    sh.appendRow([new Date()].concat([d.type, d.ref, d.name, d.phone, d.email, d.date, d.time, d.guests, d.get,
      d.address, d.items, d.total, d.notes, d.page].map(clean)));
    return ContentService.createTextOutput("ok");
  } finally {
    lock.releaseLock();
  }
}
