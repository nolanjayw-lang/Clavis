const CONFIG = {
  SHEET_ID: '1urZEXWZs0LWGoXjvSxvc9nxzLAX0b-ImnXkxpAsCv_k',
  SHEET_NAME: 'Filterregels',
  LOGIN_SHEET: 'Logins',
  LOGIN_INTERVAL: 30,
  PAGE_SIZE: 100,
  MAX_STORAGE: 7500,
  TIMEZONE: 'Europe/Amsterdam'
};

const CATEGORIES = [
  'school', 'security', 'business', 'personal',
  'socials', 'promotions', 'gaming', 'spam', 'other'
];

const LABELS = {
  school: 'school',
  security: 'security',
  beveiliging: 'security',
  business: 'business',
  zakelijk: 'business',
  personal: 'personal',
  persoonlijk: 'personal',
  socials: 'socials',
  social: 'socials',
  promotions: 'promotions',
  reclame: 'promotions',
  gaming: 'gaming',
  spam: 'spam',
  overig: 'other',
  other: 'other'
};

// WEB-APP

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('EASYMAIL — Smart Inbox')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function props_() {
  return PropertiesService.getUserProperties();
}

function read_(key, fallback) {
  try {
    return JSON.parse(props_().getProperty(key)) || fallback;
  } catch (e) {
    return fallback;
  }
}

function size_(value) {
  return Utilities.newBlob(JSON.stringify(value)).getBytes().length;
}

function write_(key, value) {
  if (size_(value) > 8500)
    throw new Error('Opslaglimiet bereikt.');

  props_().setProperty(key, JSON.stringify(value));
}

function thread_(id) {
  const thread = GmailApp.getThreadById(String(id));

  if (!thread)
    throw new Error('Bericht niet gevonden.');

  return thread;
}

function address_(from) {
  return (String(from).match(/<([^>]+)>/) || [null, from])[1]
    .trim().toLowerCase();
}

function normalize_(text) {
  return String(text || '').toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// SPREADSHEET VERBINDING

function spreadsheet_() {
  return SpreadsheetApp.openById(CONFIG.SHEET_ID);
}

// LOGINREGISTRATIE

function registreerGebruiker_() {
  const email = Session.getActiveUser().getEmail()
    .trim().toLowerCase();

  if (!email)
    return 'Geen e-mailadres beschikbaar';

  const now = new Date();
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(10000))
    return 'Loginregistratie tijdelijk bezet';

  try {
    const ss = spreadsheet_();
    let sheet = ss.getSheetByName(CONFIG.LOGIN_SHEET);

    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.LOGIN_SHEET);

      sheet.appendRow([
        'E-mailadres',
        'Eerste keer ingelogd',
        'Laatst gezien',
        'Aantal keer ingelogd'
      ]);

      sheet.getRange(1, 1, 1, 4)
        .setFontWeight('bold')
        .setBackground('#147de9')
        .setFontColor('#ffffff');

      sheet.setFrozenRows(1);
      sheet.setColumnWidth(1, 260);
      sheet.setColumnWidth(2, 180);
      sheet.setColumnWidth(3, 180);
      sheet.setColumnWidth(4, 170);
    }

    const rows = sheet.getDataRange().getValues();

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim().toLowerCase() !== email)
        continue;

      const previous = new Date(rows[i][2]).getTime();

      const elapsed = Number.isFinite(previous)
        ? (now.getTime() - previous) / 60000
        : Infinity;

      let count = Number(rows[i][3]) || 1;

      // Voorkomt extra logins bij synchroniseren of meer laden.
      if (elapsed >= CONFIG.LOGIN_INTERVAL)
        count++;

      sheet.getRange(i + 1, 3, 1, 2)
        .setValues([[now, count]]);

      sheet.getRange(i + 1, 3)
        .setNumberFormat('dd-MM-yyyy HH:mm:ss');

      SpreadsheetApp.flush();

      return 'Login bijgewerkt';
    }

    sheet.appendRow([email, now, now, 1]);

    sheet.getRange(sheet.getLastRow(), 2, 1, 2)
      .setNumberFormat('dd-MM-yyyy HH:mm:ss');

    SpreadsheetApp.flush();

    return 'Nieuwe gebruiker geregistreerd';

  } catch (e) {
    console.warn('Loginregistratie mislukt: ' + e.message);
    return 'Loginregistratie mislukt: controleer schrijfrechten';

  } finally {
    lock.releaseLock();
  }
}

// FILTERREGELS UIT GOOGLE SHEETS

function sheetRules_() {
  try {
    const sheet = spreadsheet_()
      .getSheetByName(CONFIG.SHEET_NAME);

    if (!sheet)
      throw new Error('Tabblad Filterregels ontbreekt.');

    const rows = sheet.getDataRange().getDisplayValues();
    const seen = new Set();

    const rules = rows.slice(1).map(row => ({
      keyword: normalize_(row[0]).trim(),
      category: LABELS[normalize_(row[1]).trim()]
    })).filter(rule => {
      if (!rule.keyword || !rule.category)
        return false;

      const key = rule.keyword + ':' + rule.category;

      if (seen.has(key))
        return false;

      seen.add(key);
      return true;
    });

    return {
      rules,
      status: rules.length + ' spreadsheetregels actief'
    };

  } catch (e) {
    return {
      rules: [],
      status: 'Spreadsheet niet bereikbaar: controleer leesrechten'
    };
  }
}

function contains_(text, keyword) {
  const escaped = normalize_(keyword)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return new RegExp(
    '(^|[^a-z0-9])' + escaped + '($|[^a-z0-9])',
    'i'
  ).test(normalize_(text));
}

function domainMatches_(domain, keyword) {
  return domain === keyword ||
    domain.endsWith('.' + keyword);
}

// BERICHTEN OPSCHONEN

function cleanBody_(body, from, subject) {
  let text = String(body || '').replace(/\r\n/g, '\n');

  text = text
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<\/?(?:div|span|p|br|table|tr|td|strong|em|a)\b[^>]*>/gi, '')
    .replace(/!\[[^\]]*\]\([^)\n]*\)/g, '')
    .replace(/\[image:[^\]]*\]/gi, '')
    .replace(/^[ \t]*[=_-]{8,}[ \t]*$/gm, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  const domain = address_(from).split('@').pop();

  if (domainMatches_(domain, 'github.com')) {
    text = text
      .replace(/^[^\n]+(?:left a comment|commented on|replied to)[^\n]*\n*/i, '')
      .replace(/^\s*Reply to this email directly or view it on GitHub:[\s\S]*$/im, '')
      .replace(/^\s*View it on GitHub:[\s\S]*$/im, '')
      .replace(/^\s*Unsubscribe from this thread:[\s\S]*$/im, '')
      .replace(/^\s*You are receiving this because[\s\S]*$/im, '')
      .replace(/^\s*Message ID:\s*<[^>]+>\s*$/gim, '')
      .replace(/\n--\s*$/g, '');
  }

  if (/classroom\.google\.com|classroom/i.test(from)) {
    text = text
      .replace(/^\s*(?:Instellingen voor meldingen|Notification settings)[^\n]*$/gim, '')
      .replace(/^\s*(?:Afmelden voor meldingen|Unsubscribe from notifications)[^\n]*$/gim, '');
  }

  return text.replace(/\n{3,}/g, '\n\n').trim();
}

// ZELFLERENDE SORTERING

function words_(text) {
  const stop = [
    'https','http','deze','voor','naar','niet','meer',
    'with','that','this','your','email','bericht',
    'from','reply','unsubscribe','message','receiving',
    'worden','hebben','zijn','have','will','about'
  ];

  return [...new Set(
    normalize_(text).match(/[a-z]{3,24}/g) || []
  )].filter(word => !stop.includes(word)).slice(0, 45);
}

function result_(category, reason) {
  return { cat: category, reason };
}

// GEWOGEN SPREADSHEETREGELS

function classifySheet_(mail, rules) {
  const scores = {};
  const matches = {};
  const domain = mail.address.split('@').pop() || '';

  rules.forEach(rule => {
    const keyword = rule.keyword;

    const isDomain =
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(keyword);

    let score = 0;

    if (isDomain) {
      if (domainMatches_(domain, keyword))
        score = 35;
    } else {
      if (contains_(mail.subject, keyword))
        score += 12;

      if (contains_(mail.from, keyword))
        score += 8;

      if (contains_(mail.text, keyword))
        score += 2;
    }

    if (!score) return;

    if (!scores[rule.category]) {
      scores[rule.category] = [];
      matches[rule.category] = [];
    }

    scores[rule.category].push(score);
    matches[rule.category].push(keyword);
  });

  const ranked = Object.entries(scores)
    .map(([category, values]) => [
      category,
      values.sort((a, b) => b - a)
        .slice(0, 3)
        .reduce((a, b) => a + b, 0)
    ])
    .sort((a, b) => b[1] - a[1]);

  if (
    ranked.length &&
    ranked[0][1] >= 10 &&
    (
      ranked.length === 1 ||
      ranked[0][1] - ranked[1][1] >= 4
    )
  ) {
    const category = ranked[0][0];

    return result_(
      category,
      'Google Sheets: ' + matches[category].join(', ')
    );
  }

  return null;
}

// AUTOMATISCHE CLASSIFICATIE

function classify_(mail, training, manualRules, sheetRules) {
  if (mail.spam)
    return result_('spam', 'Gmail-spamfilter');

  const manual = manualRules['t:' + mail.id] ||
    manualRules['s:' + mail.address];

  if (manual && CATEGORIES.includes(manual))
    return result_(manual, 'Handmatige voorkeur');

  const sender = normalize_(mail.from);
  const subject = normalize_(mail.subject);
  const text = normalize_(mail.text);
  const domain = mail.address.split('@').pop() || '';

  // Beveiligingsmeldingen hebben voorrang.

  const security = /beveiligingsmelding|beveiligingswaarschuwing|inlogcode|verificatiecode|security alert|verification code|password reset|new sign-in|nieuwe login|nieuwe inlogpoging|two-factor|one-time password|suspicious activity|account recovery|wachtwoord opnieuw instellen/i;

  if (security.test(subject))
    return result_('security', 'Beveiligingsmelding');

  // Gebruik de Google Sheets-regels.

  const sheetResult = classifySheet_(mail, sheetRules);

  if (sheetResult)
    return sheetResult;

  // Onderwijsplatforms.

  if (
    /magister|somtoday|itslearning|classroom\.google|fioretti|onderwijs|school|\.edu$/.test(domain) ||
    /\(classroom\)|\(somtoday\)|\(magister\)/.test(sender) ||
    /nieuwe mededeling|worden ingeleverd|inleveropdracht|huiswerk|strafwerk|toetsweek|lesrooster|roosterwijziging|new assignment/.test(subject)
  ) {
    return result_('school', 'Onderwijsplatform');
  }

  // Reclame en aanbiedingen.

  if (
    /korting|aanbieding|nieuwsbrief|discount|special offer|limited time|black friday|actieprijs|laatste kans|premium offer|shop now/.test(subject)
  ) {
    return result_('promotions', 'Commerciele aanbieding');
  }

  // Technische en zakelijke notificaties.

  if (
    /(^|\.)(github\.com|gitlab\.com|atlassian\.net|trello\.com|linear\.app)$/.test(domain) ||
    /pull request|merge request|issue\s*#\d+|left a comment/.test(subject)
  ) {
    return result_('business', 'Projectmelding');
  }

  // Social media.

  if (
    /(^|\.)(instagram\.com|facebook\.com|facebookmail\.com|tiktok\.com|snapchat\.com|linkedin\.com|discord\.com|youtube\.com|pinterest\.com|reddit\.com)$/.test(domain)
  ) {
    return result_('socials', 'Socialmediaplatform');
  }

  // Gaming.

  if (
    /(^|\.)(chess\.com|lichess\.org|roblox\.com|steampowered\.com|epicgames\.com|riotgames\.com|playstation\.com|xbox\.com|supercell\.com|rockstargames\.com)$/.test(domain)
  ) {
    return result_('gaming', 'Gamingplatform');
  }

  // Vergelijk met eerdere handmatige correcties.

  const terms = words_(subject + ' ' + text.slice(0, 1200));

  let best = null;
  let similarity = 0.30;

  training.forEach(sample => {
    if (
      !CATEGORIES.includes(sample.category) ||
      !Array.isArray(sample.words)
    ) return;

    const overlap = sample.words.filter(
      word => terms.includes(word)
    ).length;

    const union = new Set([...terms, ...sample.words]).size;
    const score = overlap / (union || 1);

    if (overlap >= 3 && score > similarity) {
      best = sample.category;
      similarity = score;
    }
  });

  if (best)
    return result_(best, 'Vergelijkbaar met eerdere correcties');

  // Aanvullende trefwoorden.

  const keywords = {
    school: [
      'school','huiswerk','docent','leerling','cijfer',
      'toets','classroom','rooster','lesmateriaal',
      'studie','examen','assignment graded',
      'schoolopdracht','mentorles'
    ],

    security: [
      'beveiliging','verificatie','wachtwoord',
      'inlogpoging','authenticatie','security',
      'verification','password','login alert',
      'account recovery','nieuw apparaat'
    ],

    business: [
      'factuur','invoice','offerte','bestelling','betaling',
      'vergadering','meeting','klant','contract','project',
      'order confirmation','github','receipt','shipment',
      'bezorging','afspraakbevestiging','werkzaamheden',
      'sollicitatie','stageovereenkomst','salarisstrook'
    ],

    personal: [
      'verjaardag','birthday','familie','vrienden',
      'persoonlijk bericht','groetjes','hoe gaat het',
      'beterschap','gefeliciteerd','lang niet gesproken'
    ],

    socials: [
      'instagram','tiktok','snapchat','discord','linkedin',
      'facebook','youtube','spotify','nieuwe volger',
      'new follower','pinterest','social media',
      'friend request','follow request'
    ],

    promotions: [
      'korting','discount','nieuwsbrief','newsletter',
      'aanbieding','sale','special offer','actieprijs',
      'exclusive offer','promotie','limited offer',
      'gratis verzending','shop now','black friday'
    ],

    gaming: [
      'chess.com','lichess','roblox','minecraft',
      'fortnite','game update','match ended',
      'partij tegen','gaming','steam','playstation',
      'battle pass','patch notes','game rewards'
    ],

    spam: [
      'claim your winnings','lottery winner',
      'onverwachte erfenis','unclaimed inheritance',
      'nigeriaanse prins','guaranteed profits',
      'get rich quick'
    ]
  };

  const ranked = Object.entries(keywords).map(
    ([category, list]) => [
      category,
      list.reduce((score, word) =>
        score +
        (contains_(subject, word) ? 7 : 0) +
        (contains_(sender, word) ? 5 : 0) +
        (contains_(text, word) ? 1 : 0), 0)
    ]
  ).sort((a, b) => b[1] - a[1]);

  if (
    ranked[0][1] >= 5 &&
    ranked[0][1] - ranked[1][1] >= 2
  ) {
    return result_(
      ranked[0][0],
      'Onderwerp, afzender en inhoud'
    );
  }

  // Gebruik Gmail-categorieën als aanvullende informatie.

  if (mail.gmailCategory === 'promotions')
    return result_('promotions', 'Gmail-categorie');

  if (mail.gmailCategory === 'social')
    return result_('socials', 'Gmail-categorie');

  if (mail.gmailCategory === 'forums')
    return result_('other', 'Forummelding');

  // Persoonlijke berichten.

  if (
    !/noreply|no-reply|notification|automated|mailer-daemon/.test(sender) &&
    /^(hoi|hallo|hey|hi|beste|dear)\b/.test(text.trim())
  ) {
    return result_('personal', 'Waarschijnlijk persoonlijk bericht');
  }

  return result_('other', 'Onvoldoende zekerheid');
}

// GMAIL-CATEGORIEËN

function gmailCategories_(folder, count) {
  const result = {};

  if (folder === 'spam')
    return result;

  ['promotions', 'social', 'updates', 'forums']
    .forEach(category => {
      GmailApp.search(
        'in:inbox category:' + category,
        0,
        Math.min(500, count)
      ).forEach(thread => {
        result[thread.getId()] = category;
      });
    });

  return result;
}

// E-MAILS LADEN

function loadMail(offset, folder) {
  offset = Math.max(0, Math.floor(Number(offset) || 0));

  const pageSize = CONFIG.PAGE_SIZE;

  const threads = folder === 'spam'
    ? GmailApp.getSpamThreads(offset, pageSize + 1)
    : GmailApp.getInboxThreads(offset, pageSize + 1);

  const page = threads.slice(0, pageSize);
  const messages = GmailApp.getMessagesForThreads(page);

  // Registreer gebruiker na succesvolle Gmail-toegang.
  const loginStatus = offset === 0
    ? registreerGebruiker_()
    : '';

  const manualRules = read_('rules', {});
  const training = read_('training', []);
  const sheet = sheetRules_();

  let gmailCategories = {};

  try {
    gmailCategories = gmailCategories_(
      folder, offset + pageSize
    );
  } catch (e) {}

  const mails = page.map((thread, index) => {
    const message = messages[index][messages[index].length - 1];

    const from = message.getFrom();
    const subject = message.getSubject() || '(Geen onderwerp)';

    const body = cleanBody_(
      message.getPlainBody(), from, subject
    );

    const mail = {
      id: thread.getId(),

      sender: from.replace(/<[^>]*>/g, '')
        .replace(/"/g, '').trim() || address_(from),

      from,
      address: address_(from),
      subject,
      text: body.slice(0, 3500),

      date: Utilities.formatDate(
        message.getDate(),
        CONFIG.TIMEZONE,
        'dd MMM HH:mm'
      ),

      time: message.getDate().getTime(),
      unread: thread.isUnread(),
      star: thread.hasStarredMessages(),
      spam: thread.isInSpam(),

      gmailCategory:
        gmailCategories[thread.getId()] || ''
    };

    const classification = classify_(
      mail, training, manualRules, sheet.rules
    );

    // Berichtinhoud niet naar de inboxinterface sturen.
    delete mail.text;

    return Object.assign(mail, classification);
  });

  return {
    mails,
    more: threads.length > pageSize,
    offset: offset + pageSize,
    trainingCount: training.length,
    filterStatus: sheet.status +
      (loginStatus.startsWith('Loginregistratie mislukt')
        ? ' · ' + loginStatus
        : ''),
    filterCount: sheet.rules.length,
    loginStatus,
    contacts: read_('easymail_contacten', []),
    account: Session.getActiveUser().getEmail()
  };
}

// VOLLEDIG BERICHT OPHALEN

function getMail(id) {
  const message = thread_(id).getMessages().pop();

  let budget = 3000000;
  const images = [];

  message.getAttachments({
    includeInlineImages: true,
    includeAttachments: true
  }).forEach(file => {
    if (
      /^image\/(png|jpeg|gif|webp)$/i.test(file.getContentType()) &&
      file.getSize() <= budget &&
      images.length < 6
    ) {
      budget -= file.getSize();

      images.push({
        name: file.getName(),

        url: 'data:' + file.getContentType() +
          ';base64,' +
          Utilities.base64Encode(file.getBytes())
      });
    }
  });

  return {
    body: cleanBody_(
      message.getPlainBody(),
      message.getFrom(),
      message.getSubject()
    ),

    images,

    replyTo: address_(
      message.getReplyTo() || message.getFrom()
    )
  };
}

// LEREN VAN CORRECTIES

function learn(id, category, remember) {
  if (!CATEGORIES.includes(category))
    throw new Error('Ongeldige categorie.');

  const lock = LockService.getUserLock();
  lock.waitLock(5000);

  try {
    const message = thread_(id).getMessages().pop();

    const rules = read_('rules', {});

    const key = remember
      ? 's:' + address_(message.getFrom())
      : 't:' + id;

    delete rules[key];
    rules[key] = category;

    if (remember)
      delete rules['t:' + id];

    const training = read_('training', [])
      .filter(sample => sample.id !== id);

    training.push({
      id,
      category,

      words: words_(
        message.getSubject() + ' ' +
        cleanBody_(
          message.getPlainBody(),
          message.getFrom(),
          message.getSubject()
        ).slice(0, 1200)
      )
    });

    while (size_(training) > CONFIG.MAX_STORAGE)
      training.shift();

    while (size_(rules) > CONFIG.MAX_STORAGE)
      delete rules[Object.keys(rules)[0]];

    write_('rules', rules);
    write_('training', training);

    return {
      rules,
      trainingCount: training.length
    };

  } finally {
    lock.releaseLock();
  }
}

// SORTER RESETTEN

function resetAI() {
  const lock = LockService.getUserLock();
  lock.waitLock(5000);

  try {
    props_().deleteProperty('rules');
    props_().deleteProperty('training');

    return true;

  } finally {
    lock.releaseLock();
  }
}

// INDIVIDUELE E-MAILACTIES

function mailAction(id, action) {
  const thread = thread_(id);

  switch (action) {
    case 'read':
      thread.markRead();
      break;

    case 'unread':
      thread.markUnread();
      break;

    case 'trash':
      thread.moveToTrash();
      break;

    case 'archive':
      thread.moveToArchive();
      break;

    case 'spam':
      thread.moveToSpam();
      break;

    case 'inbox':
      thread.moveToInbox();
      break;

    case 'star':
      thread.getMessages().pop().star();
      break;

    case 'unstar':
      thread.getMessages().forEach(message => message.unstar());
      break;

    default:
      throw new Error('Ongeldige actie.');
  }

  return true;
}

// MEERDERE E-MAILS TEGELIJK BEHEREN

function bulkMailAction(ids, action) {
  if (!['read', 'unread', 'trash', 'archive'].includes(action))
    throw new Error('Ongeldige actie.');

  if (!Array.isArray(ids) || ids.length > 100)
    throw new Error('Maximaal 100 gesprekken per aanvraag.');

  const success = [];
  const failed = [];

  [...new Set(ids.map(String))].forEach(id => {
    try {
      mailAction(id, action);
      success.push(id);
    } catch (e) {
      failed.push(id);
    }
  });

  return { success, failed };
}

// E-MAILADRESSEN CONTROLEREN

function validate_(value) {
  const addresses = String(value || '')
    .split(',')
    .map(address => address.trim())
    .filter(Boolean);

  if (
    addresses.some(address =>
      !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(address)
    )
  ) {
    throw new Error('Ongeldig e-mailadres.');
  }

  return addresses.join(',');
}

// CONTACTEN OPSLAAN

function saveContacts(contacts) {
  if (!Array.isArray(contacts))
    throw new Error('Ongeldige contactenlijst.');

  write_(
    'easymail_contacten',
    contacts.map(contact => ({
      name: String(contact.name).trim().slice(0, 100),
      email: validate_(contact.email)
    }))
  );

  return true;
}

// E-MAILS VERSTUREN EN BEANTWOORDEN

function sendMail(to, subject, body, cc, bcc, reply) {
  to = validate_(to);

  if (
    !to ||
    !String(subject).trim() ||
    !String(body).trim()
  ) {
    throw new Error('Vul alle verplichte velden in.');
  }

  const options = {};

  cc = validate_(cc);
  bcc = validate_(bcc);

  if (cc) options.cc = cc;
  if (bcc) options.bcc = bcc;

  if (reply) {
    const message = thread_(reply).getMessages().pop();

    if (
      address_(message.getReplyTo() || message.getFrom()) ===
      to.toLowerCase()
    ) {
      message.reply(body, options);
      return true;
    }
  }

  GmailApp.sendEmail(to, subject, body, options);

  return true;
}
