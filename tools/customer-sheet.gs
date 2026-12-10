/**
 * Shaabaz Kitchen: customer list in a Google Sheet + instant alerts.
 *
 * Every order (cart), wedding enquiry and contact-page enquiry sent from the
 * website adds one row to the "Customers" tab of the Google Sheet this script
 * is attached to, then alerts you straight away:
 *  - an email to you (always on, free), and
 *  - optionally a WhatsApp message to YOUR OWN phone (free, via CallMeBot).
 * No passwords are ever collected.
 *
 * One-time setup (about 5 minutes):
 *  1. Open the Google Sheet, then Extensions > Apps Script.
 *  2. Delete what is there, paste this whole file, press Save.
 *  3. Deploy > New deployment > type "Web app".
 *     Execute as: Me. Who has access: Anyone. Press Deploy and allow access.
 *  4. Copy the "Web app URL" and put it in js/cart.js as SHEET_URL.
 *
 * Optional WhatsApp alert to your own phone:
 *  a. Save +34 644 66 32 62 in your phone contacts (CallMeBot).
 *  b. Send it this WhatsApp message: I allow callmebot to send me messages
 *  c. It replies with an API key. Put your number and the key below, Save,
 *     then Deploy > Manage deployments > edit > Version: New version > Deploy.
 */
var SHEET_ID = "1-ZqHT0ER4dZIHtsB4My49VmYrQULSUZl2oy1ohiUzk8"; // "Shaabaz website customers"
var ALERT_EMAIL = "";              // leave empty to email the sheet owner (you)
var MY_WHATSAPP = "6581832445";    // Kamal's WhatsApp (country code, no + or spaces)
var CALLMEBOT_KEY = "";            // the key CallMeBot sends you

var HEADERS = ["Received", "Type", "Order no.", "Name", "Phone", "Email", "Event date", "Time",
  "Guests", "Delivery / collection", "Address / venue", "Items", "Total (incl. GST)", "Notes", "Page"];

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var d;
  try {
    d = JSON.parse(e.postData.contents || "{}");
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var sh = ss.getSheetByName("Customers") || ss.insertSheet("Customers");
    if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold"); }
    var clean = function (v) { v = String(v == null ? "" : v).slice(0, 2000); return /^[=+\-@]/.test(v) ? "'" + v : v; };
    sh.appendRow([new Date()].concat([d.type, d.ref, d.name, d.phone, d.email, d.date, d.time, d.guests, d.get,
      d.address, d.items, d.total, d.notes, d.page].map(clean)));
  } finally {
    lock.releaseLock();
  }
  alertMe(d);
  return ContentService.createTextOutput("ok");
}

function alertMe(d) {
  var lines = [
    "New " + (d.type || "enquiry") + " from the website" + (d.ref ? " (" + d.ref + ")" : ""),
    "Name: " + (d.name || ""), "Phone: " + (d.phone || "")
  ];
  if (d.email) lines.push("Email: " + d.email);
  if (d.date) lines.push("Date: " + d.date + (d.time ? " " + d.time : ""));
  if (d.guests) lines.push("Guests: " + d.guests);
  if (d.get) lines.push(d.get + (d.address ? ": " + d.address : ""));
  else if (d.address) lines.push("Venue: " + d.address);
  if (d.items) lines.push("Items: " + d.items);
  if (d.total) lines.push("Total (incl. GST): $" + d.total);
  if (d.notes) lines.push("Notes: " + d.notes);
  if (d.phone) lines.push("", "Chat with them: https://wa.me/" + String(d.phone).replace(/\D/g, "").replace(/^(\d{8})$/, "65$1"));
  var text = lines.join("\n");
  try {
    MailApp.sendEmail(ALERT_EMAIL || Session.getEffectiveUser().getEmail(),
      "New " + (d.type || "enquiry") + ": " + (d.name || "") + " " + (d.phone || ""), text);
  } catch (err) { console.error(err); }
  if (MY_WHATSAPP && CALLMEBOT_KEY) {
    try {
      UrlFetchApp.fetch("https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(MY_WHATSAPP) +
        "&text=" + encodeURIComponent(text) + "&apikey=" + encodeURIComponent(CALLMEBOT_KEY), { muteHttpExceptions: true });
    } catch (err) { console.error(err); }
  }
}

// Run once from the Apps Script editor (select "setup", press Run) to grant permissions.
function setup() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName("Customers") || ss.insertSheet("Customers");
  if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold"); }
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.getRequest("https://api.callmebot.com/");
}
