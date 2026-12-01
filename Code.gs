function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('EASYMAIL — Slimme AI E-mail Sorter')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Registreert wie er inlogt op een apart tabblad 'Logins' in je spreadsheet
function registreerGebruiker(email) {
  if (!email) return;

  try {
    // Gebruikt de gekoppelde spreadsheet, of vul je bestaande Spreadsheet-ID in tussen de aanhalingstekens
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById("PLAK_HIER_JE_BESTAANDE_SHEET_ID");
    
    var sheet = ss.getSheetByName("Logins");
    if (!sheet) {
      sheet = ss.insertSheet("Logins");
      sheet.appendRow(["E-mailadres", "Eerste keer ingelogd", "Laatst gezien", "Aantal keer ingelogd"]);
      sheet.getRange(1, 1, 1, 4).setFontWeight("bold");
    }

    var data = sheet.getDataRange().getValues();
    var nu = Utilities.formatDate(new Date(), "Europe/Amsterdam", "dd-MM-yyyy HH:mm:ss");

    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === email) {
        var huidigAantal = Number(data[i][3]) || 1;
        sheet.getRange(i + 1, 3).setValue(nu);
        sheet.getRange(i + 1, 4).setValue(huidigAantal + 1);
        sheet.autoResizeColumns(1, 4);
        return;
      }
    }

    sheet.appendRow([email, nu, nu, 1]);
    sheet.autoResizeColumns(1, 4);
  } catch (e) {
    Logger.log("Fout bij registreren gebruiker: " + e.message);
  }
}

// Haalt e-mails (incl. HTML voor foto's & bijlagen) en opgeslagen contacten op
function haalDashboardDataOp() {
  var gebruikerEmail = Session.getActiveUser().getEmail();
  
  // Sla de login direct op in je Google Spreadsheet
  registreerGebruiker(gebruikerEmail);

  var inboxThreads = GmailApp.getInboxThreads(0, 25);
  var spamThreads = GmailApp.getSpamThreads(0, 5);
  var emails = [];

  function verwerkThread(thread, isGmailSpam) {
    var berichten = thread.getMessages();
    var laatste = berichten[berichten.length - 1];
    var ruweAfzender = laatste.getFrom();
    var naam = ruweAfzender.replace(/<.*>/, '').replace(/"/g, '').trim() || ruweAfzender;

    var bijlagen = laatste.getAttachments();
    var afbeeldingen = [];
    for (var k = 0; k < bijlagen.length; k++) {
      var type = bijlagen[k].getContentType();
      if (type && type.indexOf('image/') === 0 && bijlagen[k].getSize() < 2000000) {
        var base64 = Utilities.base64Encode(bijlagen[k].getBytes());
        afbeeldingen.push({
          naam: bijlagen[k].getName(),
          dataUrl: "data:" + type + ";base64," + base64
        });
      }
    }

    return {
      id: thread.getId(),
      afzender: naam,
      emailAdres: ruweAfzender,
      onderwerp: laatste.getSubject() || "(Geen onderwerp)",
      snippet: laatste.getPlainBody().substring(0, 110).replace(/\s+/g, ' ').trim(),
      htmlBericht: laatste.getBody(),
      platteTekst: laatste.getPlainBody(),
      afbeeldingen: afbeeldingen,
      datum: Utilities.formatDate(laatste.getDate(), "Europe/Amsterdam", "dd MMM HH:mm"),
      ongelezen: thread.isUnread(),
      isGmailSpam: isGmailSpam
    };
  }

  for (var i = 0; i < inboxThreads.length; i++) {
    emails.push(verwerkThread(inboxThreads[i], false));
  }
  for (var j = 0; j < spamThreads.length; j++) {
    emails.push(verwerkThread(spamThreads[j], true));
  }

  var userProps = PropertiesService.getUserProperties();
  var opgeslagenContacten = JSON.parse(userProps.getProperty('easymail_contacten') || '[]');

  return {
    gebruiker: gebruikerEmail,
    emails: emails,
    contacten: opgeslagenContacten
  };
}

function bewaarContactenInAccount(contactenLijst) {
  var userProps = PropertiesService.getUserProperties();
  userProps.setProperty('easymail_contacten', JSON.stringify(contactenLijst));
  return true;
}

function verstuurEmail(aan, onderwerp, bericht, cc, bcc) {
  var ontvangers = aan 
    ? aan.split(',').map(function(e) { return e.trim(); }).filter(Boolean).join(',')
    : Session.getActiveUser().getEmail();

  var opties = {};
  if (cc && cc.trim() !== "") {
    opties.cc = cc.split(',').map(function(e) { return e.trim(); }).filter(Boolean).join(',');
  }
  if (bcc && bcc.trim() !== "") {
    opties.bcc = bcc.split(',').map(function(e) { return e.trim(); }).filter(Boolean).join(',');
  }

  GmailApp.sendEmail(ontvangers, onderwerp, bericht, opties);
  
  var aantal = ontvangers.split(',').length;
  return "E-mail succesvol verstuurd naar " + aantal + (aantal === 1 ? " ontvanger!" : " ontvangers!");
}

function verwijderThread(threadId) {
  var thread = GmailApp.getThreadById(threadId);
  if (thread) thread.moveToTrash();
  return true;
}

function markeerAlsGelezen(threadId) {
  var thread = GmailApp.getThreadById(threadId);
  if (thread && thread.isUnread()) thread.markRead();
  return true;
}

function markeerAlsOngelezen(threadId) {
  var thread = GmailApp.getThreadById(threadId);
  if (thread && !thread.isUnread()) thread.markUnread();
  return true;
}

function markeerAllesAlsGelezen(threadIds) {
  for (var i = 0; i < threadIds.length; i++) {
    var thread = GmailApp.getThreadById(threadIds[i]);
    if (thread && thread.isUnread()) thread.markRead();
  }
  return true;
}
