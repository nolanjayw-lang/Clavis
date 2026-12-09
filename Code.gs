// EASYMAIL - veilige testversie met Google Sheets
// Bestaande sorteerfuncties behouden. Geen toegang tot echte mailboxen.

const CATEGORIES = [
  'school', 'security', 'business', 'personal',
  'socials', 'promotions', 'gaming', 'spam', 'other'
];

function address_(from) {
  return (String(from).match(/<([^>]+)>/) || [null, from])[1]
    .trim().toLowerCase();
}

function normalize_(text) {
  return String(text || '').toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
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

const compiledRules_ = new WeakMap();
function classifySheet_(mail, rules) {
  const scores = {};
  const matches = {};
  const domain = mail.address.split('@').pop() || '';

  let compiled = compiledRules_.get(rules);
  if (!compiled) {
    compiled = rules.map(rule => {
      const keyword = rule.keyword;
      const isDomain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(keyword);
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      return {keyword,category:rule.category,isDomain,rx:isDomain?null:new RegExp('(^|[^a-z0-9])'+escaped+'($|[^a-z0-9])','i')};
    });
    compiledRules_.set(rules,compiled);
  }
  const subject=normalize_(mail.subject), from=normalize_(mail.from), text=normalize_(mail.text);
  compiled.forEach(rule => {
    const keyword=rule.keyword;
    let score=0;
    if(rule.isDomain) { if(domainMatches_(domain,keyword)) score=35; }
    else {
      if(rule.rx.test(subject)) score+=12;
      if(rule.rx.test(from)) score+=8;
      if(rule.rx.test(text)) score+=2;
    }
    if (!score) return;
    // Spam vereist een sterk signaal; losse treffers in tekst zijn niet genoeg.
    if (rule.category === 'spam') return;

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
      'Filterregels: ' + matches[category].join(', ')
    );
  }

  return null;
}

// AUTOMATISCHE CLASSIFICATIE

function classify_(mail, training, manualRules, sheetRules) {
  if (mail.spam)
    return result_('spam', 'Vooraf gemarkeerd als spam');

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

  // Context vóór losse trefwoorden: transacties, beveiliging en afzender.
  const schoolSender = /(^|\.)(school\.test|demo\.magister\.test|fioretti\.nl|fiorettileerling\.nl|magister\.net|magister\.nl|somtoday\.nl|classroom\.google\.com|itslearning\.com|zermelo\.nl)$/.test(domain) || domain.endsWith('.edu');
  const strongSecurity = /\b(verificatiecode|bevestigingscode|authenticatiecode|beveiligingscode|wachtwoord (gewijzigd|resetten|herstellen|vergeten)|nieuw apparaat aangemeld|account geblokkeerd|verdachte inlogpoging|two-factor authentication)\b/.test(subject);
  if (strongSecurity) return result_('security','Specifieke beveiligingsmelding');
  if (schoolSender) return result_('school','Bekende onderwijsafzender');

  // Alleen sterke spam-signalen in het onderwerp; niet een woord in de tekst.
  const fraud = /\b(claim je prijs|claim your winnings|lottery winner|loterij gewonnen|onverwachte erfenis|unclaimed inheritance|nigeriaanse prins|guaranteed profits|gegarandeerd rendement|advance fee|get rich quick|word snel rijk)\b/.test(subject);
  if (fraud && !/waarschuwing|pas op|voorbeeld|uitleg/.test(subject)) return result_('spam','Sterke misleidende prijs- of fraudemelding');

  const transaction = /^(?:(?:re|fw|fwd):\s*)*(factuur|invoice|offerte|betalingsherinnering|betalingsbevestiging|orderbevestiging|bestelbevestiging|bestelling verzonden|pakket bezorgd|retourbevestiging|verzendbevestiging)\b/.test(subject);
  if (transaction) return result_('business','Concreet transactieonderwerp');
  const gamingEvent = /\b(game tournament|match ended|patch notes|game update|season rewards|battle pass|game rewards|nieuwe game-update)\b/.test(subject);
  const commercial = /\b(korting|kortingscode|aanbieding|nieuwsbrief|newsletter|discount|special offer|limited time offer|black friday|cyber monday|actieprijs|laatste kans|premium offer|shop now|gratis verzending|flash sale|nieuwe collectie|koop nu|bestel nu)\b/.test(subject);
  // De bestaande spreadsheetregel voor Chess blijft leidend bij reclame,
  // maar een reguliere wedstrijdmelding is geen spam.
  const spamDomain = sheetRules.some(r => r.category === 'spam' && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(r.keyword) && domainMatches_(domain,r.keyword));
  if (gamingEvent && !commercial) return result_('gaming','Concrete spel- of wedstrijdmelding');
  if (spamDomain && commercial) return result_('spam','Domeinregel gecombineerd met reclame');
  if (commercial) return result_('promotions','Commerciële bedoeling van onderwerp');
  if (/\b(nieuw vriendschapsverzoek|nieuw volgverzoek|nieuwe volger|nieuwe connectie|nieuwe reactie|heeft je getagd|new follower|friend request|commented on your post|new subscriber)\b/.test(subject)) return result_('socials','Concrete sociale melding');
  if (/\b(toets|proefwerk|huiswerk|roosterwijziging|inleveropdracht|lesuitval|toetsweek)\b/.test(subject) && /\b(docent|leerling|klas|wiskunde|les|planning|rooster)\b/.test(subject+' '+text)) return result_('school','Schoolonderwerp met onderwijscontext');

  // Gebruik de filterregels uit de oorspronkelijke spreadsheet.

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

  if (best && best !== 'spam')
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
    ranked[0][0] !== 'spam' && ranked[0][1] >= 5 &&
    ranked[0][1] - ranked[1][1] >= 2
  ) {
    return result_(
      ranked[0][0],
      'Onderwerp, afzender en inhoud'
    );
  }

  // Gebruik eventueel een meegegeven broncategorie.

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


// Testgegevens: verwachte categorie staat los van de sorteeralgoritme-invoer.
const FIXTURES = [
  [
    "T01",
    "Magister (demo)",
    "rooster@demo.magister.test",
    "Roosterwijziging donderdag",
    "De les informatica begint donderdag om 10.00 uur.",
    "school",
    false,
    "Gewoon"
  ],
  [
    "T02",
    "Chess actie (demo)",
    "reclame@demo.chess.com",
    "Toetsweek: gratis premium aanbieding",
    "Oefen voor de toetsweek met een betaald schaakabonnement.",
    "spam",
    false,
    "Lastig: domeinregel zonder voorafgaande spammarkering"
  ],
  [
    "T03",
    "Prijzendienst (demo)",
    "actie@prijs.test",
    "Toetsweek: roosterwijziging, claim je prijs",
    "Claim je prijs. Je hebt zogenaamd een geldprijs gewonnen.",
    "spam",
    false,
    "Lastig: botsende woorden"
  ],
  [
    "T04",
    "Accountservice",
    "melding@account.test",
    "Beveiligingsmelding: nieuwe login",
    "Dit is een verzonnen melding over een nieuw apparaat.",
    "security",
    false,
    "Gewoon"
  ],
  [
    "T05",
    "Webwinkel",
    "boekhouding@winkel.test",
    "Factuur voor bestelling 123",
    "De fictieve factuur bedraagt 25 euro.",
    "business",
    false,
    "Gewoon"
  ],
  [
    "T06",
    "Vriend",
    "vriend@voorbeeld.test",
    "Verjaardag zaterdag",
    "Hoi, kom je zaterdag langs? Groetjes!",
    "personal",
    false,
    "Gewoon"
  ],
  [
    "T07",
    "Sportwinkel",
    "nieuws@sport.test",
    "Korting op sportschoenen",
    "Deze week 20 procent korting.",
    "promotions",
    false,
    "Gewoon"
  ],
  [
    "T08",
    "Sociaal platform",
    "melding@sociaal.test",
    "Nieuwe volger",
    "Je hebt een nieuwe volger.",
    "socials",
    false,
    "Gewoon"
  ],
  [
    "T09",
    "Spelplatform",
    "nieuws@spel.test",
    "Game update en patch notes",
    "De nieuwe spelversie is beschikbaar.",
    "gaming",
    false,
    "Gewoon"
  ],
  [
    "T10",
    "Automatische dienst",
    "noreply@onbekend.test",
    "XQ-17",
    "Automatisch bericht 4711.",
    "other",
    false,
    "Onbekende inhoud"
  ],
  [
    "T11",
    "Mentor",
    "mentor@school.test",
    "Huiswerk voor vrijdag",
    "Neem je boek mee naar de les.",
    "school",
    false,
    "Gewoon"
  ],
  [
    "T12",
    "Prijzendienst",
    "actie@prijs.test",
    "Lottery winner",
    "Claim your winnings. Dit is een verzonnen spambericht.",
    "spam",
    true,
    "Al als spam gemarkeerd"
  ],
  [
    "T13",
    "Chess wedstrijd (demo)",
    "wedstrijd@demo.chess.com",
    "Game tournament: partij afgelopen",
    "De uitslag van de schaakwedstrijd staat klaar. Geen reclame.",
    "gaming",
    false,
    "Lastig: legitieme mail van hetzelfde domein"
  ],
  [
    "T14",
    "Magister (demo)",
    "rooster@demo.magister.test",
    "Inleveropdracht vrijdag",
    "Lever de opdracht vrijdag in.",
    "school",
    false,
    "Zelfde afzender als T01"
  ],
  [
    "T15",
    "Docent (demo)",
    "docent@school.test",
    "Toetsweek: nieuwe mededeling",
    "Bekijk de planning van de toetsweek. Geen reclame.",
    "school",
    false,
    "Controle op te brede spamregel"
  ]
];

// Database: de bestaande EASYMAIL-spreadsheet uit de oorspronkelijke Code.gs.
// Gebruik geen nieuwe spreadsheet en lees nooit het tabblad Logins.
const SPREADSHEET_ID = '1urZEXWZs0LWGoXjvSxvc9nxzLAX0b-ImnXkxpAsCv_k';
const DEMO = { version: 'test-5-smart-inbox', maxAge: 24 * 60 * 60 * 1000, maxSessions: 20, blockSize: 120, maxFixtures: 100, pageSize: 100, firstSessionRow: 22, firstMailboxRow: 802, maxExtra: 20 }; 
const HEADERS = {
  Filterregels: ['zoekwoord','label'],
  Testmails: ['ID','Afzender','Adres','Onderwerp','Bericht','Verwacht','Vooraf spam','Scenario'],
  Mailbox: ['Sessie','ID','Afzender','Adres','Onderwerp','Bericht','Datum (ms)','Ongelezen','Favoriet','Spam','Map'],
  Sessies: ['Sessie','Verloopt (ms)','Regels (JSON)','Training (JSON)','Contacten (JSON)']
};
const LABELS = {
  school:'school', security:'security', beveiliging:'security', business:'business', zakelijk:'business',
  personal:'personal', persoonlijk:'personal', socials:'socials', social:'socials', promotions:'promotions',
  reclame:'promotions', gaming:'gaming', spam:'spam', overig:'other', other:'other'
};
let dbCache_ = null;
const tableCache_ = Object.create(null);

// Eenmalig uitvoeren vanuit de Apps Script-editor.
// Bestaande tabbladen en rijen worden niet overschreven.
function setupDatabase() {
  return locked_(() => {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active && active.getId() !== SPREADSHEET_ID) {
      throw new Error('Dit script is aan een andere spreadsheet gekoppeld. Controleer SPREADSHEET_ID bovenaan het databasegedeelte. Er is niets gewijzigd.');
    }
    const ss = db_();
    // Eerst alle bestaande tabbladen controleren, voordat er iets wordt toegevoegd.
    table_('Filterregels');
    ['Testmails','Mailbox','Sessies'].forEach(name => {
      if (ss.getSheetByName(name)) table_(name);
    });
    const activeRules = rulesFromSheet_();
    if (!activeRules.length) throw new Error('Filterregels bevat geen geldige regels. Er is niets gewijzigd.');
    ['Testmails','Mailbox','Sessies'].forEach(name => {
      if (ss.getSheetByName(name)) return;
      const headers = HEADERS[name];
      const sheet = ss.insertSheet(name);
      sheet.getRange(1,1,1,headers.length).setValues([headers]);
      sheet.getRange(1,1,1,headers.length).setFontWeight('bold').setBackground('#164e83').setFontColor('#ffffff');
      sheet.setFrozenRows(1);
      sheet.setColumnWidths(1,headers.length,145);
      if (name === 'Testmails') {
        sheet.setColumnWidth(4,300); sheet.setColumnWidth(5,400); sheet.setColumnWidth(8,340);
        sheet.getRange(2,1,FIXTURES.length,8).setValues(FIXTURES.map(row => row.map(safeCell_)));
      }
      if (name === 'Mailbox') { sheet.setColumnWidth(1,150); sheet.setColumnWidth(5,300); sheet.setColumnWidth(6,400); }
      if (name === 'Sessies') { sheet.setColumnWidth(1,280); sheet.setColumnWidths(3,3,200); }
    });
    // Vergroot zo nodig alleen de nieuwe testtabbladen. Bestaande data blijft staan.
    const mailbox = table_('Mailbox');
    const needed = DEMO.firstMailboxRow - 1 + DEMO.maxSessions * DEMO.blockSize;
    if (mailbox.getMaxRows() < needed) mailbox.insertRowsAfter(mailbox.getMaxRows(),needed-mailbox.getMaxRows());
    const sessions = table_('Sessies');
    const sessionNeeded=DEMO.firstSessionRow-1+DEMO.maxSessions;
    if (sessions.getMaxRows() < sessionNeeded) sessions.insertRowsAfter(sessions.getMaxRows(),sessionNeeded-sessions.getMaxRows());
    SpreadsheetApp.flush();
    console.log('Bestaande spreadsheet: ' + ss.getUrl());
    console.log(activeRules.length + ' geldige filterregels. Testmails, Mailbox en Sessies zijn beschikbaar. Logins is niet gelezen of gewijzigd.');
  });
}

function db_() {
  // getActiveSpreadsheet is niet beschikbaar in de gepubliceerde web-app.
  if (!dbCache_) dbCache_ = SpreadsheetApp.openById(SPREADSHEET_ID);
  return dbCache_;
}
function table_(name) {
  if (!Object.prototype.hasOwnProperty.call(HEADERS,name)) throw new Error('Ongeldig tabblad.');
  if(tableCache_[name]) return tableCache_[name];
  const sheet = db_().getSheetByName(name);
  if (!sheet) throw new Error('Tabblad ontbreekt: ' + name + '. Voer setupDatabase uit.');
  const headers = sheet.getRange(1,1,1,HEADERS[name].length).getDisplayValues()[0];
  if (name === 'Filterregels') {
    const first = normalize_(headers[0]).trim();
    const second = normalize_(headers[1]).trim();
    if (!['zoekwoord','trefwoord','keyword'].includes(first) || !['label','categorie','category'].includes(second))
      throw new Error('Filterregels moet in A1 zoekwoord en in B1 label hebben. Er is niets gewijzigd.');
  } else if (headers.some((value,i) => normalize_(value).trim().replace(/\s+/g,' ') !== normalize_(HEADERS[name][i]).trim())) {
    throw new Error('Kolomkoppen wijken af in ' + name + '. Er is niets gewijzigd.');
  }
  tableCache_[name]=sheet;
  return sheet;
}
function safeCell_(value) {
  // setValues interpreteert tekst die begint met = als formule. Forceer letterlijke tekst.
  return typeof value === 'string' && /^[\s]*[=+\-@']/.test(value) ? "'" + value : value;
}
function readRows_(name) {
  const sheet = table_(name);
  const n = sheet.getLastRow()-1;
  if (n <= 0) return [];
  if (n > 2000) throw new Error('Te veel rijen in ' + name + '.');
  return sheet.getRange(2,1,n,HEADERS[name].length).getValues().filter(row => row.some(v => v !== ''));
}
function rulesFromSheet_() {
  const seen = new Set();
  // Zelfde normalisatie en ontdubbeling als in de oorspronkelijke Code.gs.
  const sheet = table_('Filterregels');
  const n = sheet.getLastRow()-1;
  if (n <= 0) return [];
  if (n > 2000) throw new Error('Te veel rijen in Filterregels.');
  return sheet.getRange(2,1,n,2).getDisplayValues()
    .map(([keyword,category]) => ({keyword:normalize_(keyword).trim(),category:LABELS[normalize_(category).trim()]}))
    .filter(r => {
      if (!r.keyword || !CATEGORIES.includes(r.category)) return false;
      const key = r.keyword + ':' + r.category;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
}
function fixturesFromSheet_() {
  const rows = readRows_('Testmails');
  if (!rows.length || rows.length > DEMO.maxFixtures) throw new Error('Gebruik 1 tot '+DEMO.maxFixtures+' vaste testmails.');
  const ids = new Set();
  return rows.map(([id,sender,address,subject,text,expected,spam,scenario]) => {
    id = String(id).trim(); address = String(address).trim().toLowerCase(); expected = normalize_(expected).trim();
    const validAddress = /\.(test|invalid)$/i.test(address) || FIXTURES.some(row => row[2] === address);
    if (!/^T[0-9]{2,4}$/.test(id) || ids.has(id) || !validAddress || validate_(address) !== address || !CATEGORIES.includes(expected)) throw new Error('Ongeldige testmail: ' + id);
    ids.add(id);
    const marked = spam === true || /^(true|waar|ja|1)$/i.test(String(spam));
    return [id,requiredText_(sender,60,'Afzender'),address,requiredText_(subject,120,'Onderwerp'),requiredText_(text,600,'Bericht'),expected,marked,String(scenario || 'Eigen test')];
  });
}
function seedMails_(fixtures = fixturesFromSheet_()) {
  return fixtures.map(([id,sender,address,subject,text,expected,spam],i) => ({
    id,sender,address,from:sender+' <'+address+'>',subject,text,
    date:'8 dec 10:00',time:Date.UTC(2026,11,8,9,30)-i*60000,
    unread:i%3!==2,star:i===4,spam,gmailCategory:'',folder:spam?'spam':'inbox'
  }));
}
function doGet(e) {
  if (e && e.parameter && e.parameter.test === '1') {
    return ContentService.createTextOutput(JSON.stringify(testSorter(),null,2)).setMimeType(ContentService.MimeType.JSON);
  }
  return HtmlService.createHtmlOutputFromFile('index').setTitle('EASYMAIL - Testmailbox').addMetaTag('viewport','width=device-width, initial-scale=1');
}
function locked_(fn) {
  const lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function validSession_(id) { return typeof id==='string' && /^[a-f0-9-]{36}$/i.test(id); }
function sessionRows_() { return table_('Sessies').getRange(DEMO.firstSessionRow,1,DEMO.maxSessions,5).getValues(); }
function firstMailRow_(slot) { return DEMO.firstMailboxRow+slot*DEMO.blockSize; }
function freshState_(slot) {
  return {slot,expires:Date.now()+DEMO.maxAge,changes:{},extra:seedMails_(),rules:{},training:[],contacts:[]};
}
function allMails_(state) { return state.extra.map(mail=>Object.assign({},mail,state.changes[mail.id]||{})); }
function findMail_(state,id) {
  const mail=allMails_(state).find(item=>item.id===id);
  if (!mail) throw new Error('Bericht niet gevonden.');
  return mail;
}
let dateFormat_;
function formatDate_(ms) {
  try { if(!dateFormat_) dateFormat_=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}); return dateFormat_.format(new Date(ms)); }
  catch(e) { return Utilities.formatDate(new Date(ms),'Europe/Amsterdam','dd MMM HH:mm'); }
}
function readState_(id) {
  if (!validSession_(id)) return null;
  const rows=sessionRows_();
  const slot=rows.findIndex(row=>row[0]===id && Number(row[1])>Date.now());
  if (slot<0) return null;
  const row=rows[slot];
  const raw=table_('Mailbox').getRange(firstMailRow_(slot),1,DEMO.blockSize,11).getValues();
  if (raw.some(r=>r[0]!=='' && r[0]!==id)) throw new Error('Mailboxgegevens inconsistent. Laat de eigenaar de database controleren.');
  const extra=raw.filter(r=>r[0]===id && r[1]).map(r=>({
    id:String(r[1]),sender:String(r[2]),address:String(r[3]),from:String(r[2])+' <'+String(r[3])+'>',subject:String(r[4]),text:String(r[5]),
    time:Number(r[6]),date:formatDate_(Number(r[6])),
    unread:r[7]===true,star:r[8]===true,spam:r[9]===true,folder:String(r[10]),gmailCategory:''
  }));
  const rowById=new Map(raw.flatMap((r,i)=>r[0]===id&&r[1]?[[String(r[1]),firstMailRow_(slot)+i]]:[]));
  return {slot,expires:Number(row[1]),extra,changes:{},rowById,rules:JSON.parse(row[2]||'{}'),training:JSON.parse(row[3]||'[]'),contacts:JSON.parse(row[4]||'[]')};
}
function saveState_(id,state) {
  const rows=allMails_(state).map(mail=>[id,mail.id,mail.sender,mail.address,mail.subject,mail.text,mail.time,mail.unread,mail.star,mail.spam,mail.folder].map(safeCell_));
  if (rows.length>DEMO.blockSize) throw new Error('Testmailbox vol. Herstel de beginstand.');
  while (rows.length<DEMO.blockSize) rows.push(Array(11).fill(''));
  table_('Mailbox').getRange(firstMailRow_(state.slot),1,DEMO.blockSize,11).setValues(rows);
  saveSession_(id,state);
  SpreadsheetApp.flush();
}
function saveSession_(id,state) {
  table_('Sessies').getRange(DEMO.firstSessionRow+state.slot,1,1,5).setValues([[id,state.expires,JSON.stringify(state.rules),JSON.stringify(state.training),JSON.stringify(state.contacts)]]);
}
// De browser krijgt alleen een willekeurige sleutel voor zijn fictieve mailbox.
function startDemo(previousId) {
  return locked_(() => {
    const sessions=sessionRows_();
    if (validSession_(previousId) && sessions.some(r=>r[0]===previousId && Number(r[1])>Date.now())) return previousId;
    const slot=sessions.findIndex(r=>!r[0] || Number(r[1])<=Date.now());
    if (slot<0) throw new Error('Alle 20 testsessies zijn bezet. Probeer later opnieuw.');
    const id=Utilities.getUuid();
    saveState_(id,freshState_(slot));
    return id;
  });
}
// Persoonlijke demo-instellingen blijven in dezelfde JSON-cel als de bestaande regels.
// Geen echte e-mail, accountgegevens of nieuwe Google-machtigingen.
function preferences_(state) {
  const p = state.rules.$preferences;
  if (!p || typeof p !== 'object' || Array.isArray(p)) {
    state.rules.$preferences = { snooze: {}, senders: {}, automations: [] };
  }
  const prefs = state.rules.$preferences;
  if (!prefs.snooze || typeof prefs.snooze !== 'object') prefs.snooze = {};
  if (!prefs.senders || typeof prefs.senders !== 'object') prefs.senders = {};
  if (!Array.isArray(prefs.automations)) prefs.automations = [];
  return prefs;
}
function matchingAutomation_(mail,prefs,action) {
  return prefs.automations.find(rule => rule.action === action && (
    rule.field === 'sender'
      ? normalize_(mail.address) === normalize_(rule.value)
      : normalize_(mail.subject).includes(normalize_(rule.value))
  ));
}
function classifyDemo_(mail,state) {
  const prefs = preferences_(state);
  if (mail.spam) return result_('spam','Vooraf gemarkeerd als spam');
  const manual = state.rules['t:'+mail.id] || state.rules['s:'+mail.address];
  if (manual && CATEGORIES.includes(manual)) return result_(manual,'Handmatige voorkeur');
  if (mail.folder !== 'sent' && prefs.senders[mail.address] === 'unwanted') {
    return result_('spam','Afzender gemarkeerd als ongewenst');
  }
  const rule = mail.folder === 'sent' ? null : matchingAutomation_(mail,prefs,'category');
  if (rule && CATEGORIES.includes(rule.category)) return result_(rule.category,'Eigen automatisering: '+rule.value);
  return classify_(mail,state.training,state.rules,state.sheetRules || []);
}
function applyArchiveAutomations_(state, persist) {
  const prefs = preferences_(state);
  if (!prefs.automations.some(r=>r.action==='archive')) return 0;
  const matching = allMails_(state).filter(mail=>mail.folder==='inbox' && !mail.spam && matchingAutomation_(mail,prefs,'archive'));
  if (!matching.length) return 0;
  matching.forEach(mail=> {state.changes[mail.id] = Object.assign({},state.changes[mail.id],{folder:'archive'});});
  if (persist) {
    const rows = matching.map(mail=>state.rowById.get(mail.id)).filter(Boolean);
    if (rows.length) {
      table_('Mailbox').getRangeList(rows.map(n=>'K'+n)).setValue('archive');
      SpreadsheetApp.flush();
    }
  }
  return matching.length;
}
function saveDemoPreference_(state, action, args) {
  const p = preferences_(state);
  if (action === 'snoozeMail') {
    const mail = findMail_(state,String(args[0]));
    const minutes = Number(args[1]);
    if (mail.folder !== 'inbox' || ![0,15,60,180,360,720].includes(minutes)) throw new Error('Ongeldige snooze-optie.');
    if (minutes === 0) delete p.snooze[mail.id];
    else p.snooze[mail.id] = Date.now()+minutes*60000;
    return {until:Number(p.snooze[mail.id])||0};
  }
  if (action === 'senderPreference') {
    const mail = findMail_(state,String(args[0]));
    const value = String(args[1]);
    if (!['normal','important','unwanted'].includes(value) || mail.folder==='sent') throw new Error('Ongeldige afzendervoorkeur.');
    if (value === 'normal') delete p.senders[mail.address];
    else p.senders[mail.address]=value;
    return true;
  }
  if (action === 'addAutomation') {
    const input=args[0]||{};
    const field=String(input.field), effect=String(input.action), category=String(input.category||'other');
    const value=requiredText_(input.value,120,'Zoekterm');
    if (!['sender','subject'].includes(field) || !['archive','category'].includes(effect) || !CATEGORIES.includes(category)) throw new Error('Ongeldige regel.');
    if (field==='sender' && (!validate_(value) || value.includes(','))) throw new Error('Vul één afzenderadres in.');
    if (p.automations.length>=15) throw new Error('Maximaal 15 automatiseringen.');
    p.automations.push({id:Utilities.getUuid(),field,value:field==='sender'?value.toLowerCase():value,action:effect,category});
    return p.automations;
  }
  if (action === 'removeAutomation') {
    p.automations=p.automations.filter(rule=>rule.id!==String(args[0]));
    return p.automations;
  }
  throw new Error('Onbekende instelling.');
}
function loadMail_(state,offset,folder) {
  offset=Math.max(0,Math.floor(Number(offset)||0));
  if (!['inbox','spam','sent','snoozed','archive','trash'].includes(folder)) throw new Error('Ongeldige map.');
  const prefs=preferences_(state), now=Date.now();
  // Snooze is afgeleid uit een tijdstip, niet uit een tweede mailboxkopie.
  const snoozed=mail=>mail.folder==='inbox' && Number(prefs.snooze[mail.id])>now;
  const list=allMails_(state).filter(mail=>folder==='snoozed'?snoozed(mail):mail.folder===folder && (folder!=='inbox'||!snoozed(mail))).sort((a,b)=>b.time-a.time);
  const mails=list.slice(offset,offset+DEMO.pageSize).map(mail=>{
    const result=Object.assign({},mail,classifyDemo_(mail,state));
    // Alleen fictieve berichten worden vooraf geladen. Nooit Gmail-data.
    result.body=cleanBody_(mail.text,mail.from,mail.subject);
    result.senderPreference=prefs.senders[mail.address]||'normal';
    result.snoozeUntil=Number(prefs.snooze[mail.id])||0;
    result.priority=result.cat==='spam'?0:(result.senderPreference==='important'?100:0)+(mail.star?35:0)+(result.cat==='security'?25:0)+(mail.unread?10:0);
    delete result.text; return result;
  });
  const waiting=allMails_(state).filter(snoozed);
  const nextWake=waiting.reduce((next,mail)=>Math.min(next,Number(prefs.snooze[mail.id])),Infinity);
  return {mails,more:list.length>offset+DEMO.pageSize,offset:offset+DEMO.pageSize,contacts:state.contacts,trainingCount:state.training.length,
    filterStatus:state.sheetRules.length+' actieve Google Sheets-regels',filterCount:state.sheetRules.length,account:'Fictieve testmailbox',automations:prefs.automations,snoozedCount:waiting.length,nextSnoozeAt:Number.isFinite(nextWake)?nextWake:0};
}

function getMail_(state, id) {
  const mail = findMail_(state, id);
  return { body: cleanBody_(mail.text, mail.from, mail.subject), images: [], replyTo: mail.address, id: mail.id };
}

function mailAction_(state, id, action) {
  const mail = findMail_(state,id);
  const changes = Object.assign({}, state.changes[id] || {});
  switch(action) {
    case 'read': changes.unread = false; break;
    case 'unread': changes.unread = true; break;
    case 'star': changes.star = true; break;
    case 'unstar': changes.star = false; break;
    case 'trash': changes.folder = 'trash'; break;
    case 'archive': changes.folder = 'archive'; break;
    case 'spam': changes.folder = 'spam'; changes.spam = true; break;
    case 'inbox': changes.folder = 'inbox'; changes.spam = false; break;
    default: throw new Error('Ongeldige actie.');
  }
  state.changes[mail.id] = changes;
  return true;
}

function bulkMailAction_(state, ids, action) {
  if (!Array.isArray(ids) || ids.length > 100 || !['read','unread','trash','archive'].includes(action))
    throw new Error('Ongeldige bulkactie.');
  const success = [], failed = [];
  [...new Set(ids.map(String))].forEach(id => {
    try { mailAction_(state, id, action); success.push(id); }
    catch (e) { failed.push(id); }
  });
  return {success, failed};
}

function learn_(state, id, category, remember) {
  if (!CATEGORIES.includes(category)) throw new Error('Ongeldige categorie.');
  const mail = findMail_(state,id);
  if (mail.spam) throw new Error('Verplaats dit bericht eerst uit de spammap.');
  const key = remember ? 's:' + mail.address : 't:' + id;
  state.rules[key] = category;
  if (remember) delete state.rules['t:' + id];
  state.training = state.training.filter(sample => sample.id !== id);
  state.training.push({id, category, words: words_(mail.subject + ' ' + mail.text.slice(0,1200))});
  while (state.training.length > 12) state.training.shift();
  return {rules: state.rules, trainingCount: state.training.length};
}

// Gebruik uitsluitend fictieve adressen. De twee domeinproeven komen uit de vaste dataset.
function demoAddresses_(value) {
  if (String(value || '').length > 1000) throw new Error('Te lange adreslijst.');
  const list = validate_(value).split(',').filter(Boolean);
  const examples = FIXTURES.map(row => row[2].toLowerCase());
  if (list.length > 10 || list.some(a => a.length > 120 || !/\.(test|invalid)$/i.test(a) && !examples.includes(a.toLowerCase())))
    throw new Error('Gebruik fictieve adressen die eindigen op .test, bijvoorbeeld klant@voorbeeld.test.');
  return list.join(',');
}

function requiredText_(value, max, label) {
  const result = String(value || '').trim();
  if (!result || result.length > max) throw new Error(label + ': vul 1 tot ' + max + ' tekens in.');
  return result;
}

function extraMail_(state, sender, address, subject, text, folder) {
  if (state.extra.filter(mail=>mail.id.startsWith('X-')).length >= DEMO.maxExtra || state.extra.length >= DEMO.blockSize) throw new Error('Maximaal '+DEMO.maxExtra+' extra testmails per sessie.');
  const id = 'X-' + Utilities.getUuid();
  state.extra.push({id, sender, address, from: sender + ' <' + address + '>', subject, text,
    date: 'Zojuist', time: Date.now(), unread: folder === 'inbox', star: false, spam: false, gmailCategory: '', folder});
  return id;
}

function addDemoMail_(state, sender, address, subject, text) {
  sender = requiredText_(sender, 60, 'Afzender');
  address = demoAddresses_(address);
  if (!address || address.includes(',')) throw new Error('Vul één fictieve afzender in.');
  subject = requiredText_(subject, 120, 'Onderwerp');
  text = requiredText_(text, 600, 'Bericht');
  const id = extraMail_(state,sender,address,subject,text,'inbox');
  return {id, ...classifyDemo_(findMail_(state,id), state)};
}

function simulatedRecipients_(value) {
  if(String(value||'').length>1000) throw new Error('Te lange adreslijst.');
  const addresses=validate_(value).split(',').filter(Boolean);
  if(addresses.length>10||addresses.some(a=>a.length>120)) throw new Error('Maximaal tien geldige adressen.');
  return addresses.join(',');
}
function sendMail_(state, to, subject, body, cc, bcc, reply) {
  to = simulatedRecipients_(to); cc = simulatedRecipients_(cc); bcc = simulatedRecipients_(bcc);
  if (!to) throw new Error('Vul een ontvanger in.');
  subject = requiredText_(subject,120,'Onderwerp');
  body = requiredText_(body,600,'Bericht');
  if (reply) findMail_(state,reply);
  const info = 'Aan: ' + to + (cc ? '\nCC: '+cc : '') + (bcc ? '\nBCC: '+bcc : '') + '\n\n' + body;
  extraMail_(state,'Aan: '+to,'test@voorbeeld.test',subject,info,'sent');
  return true;
}

function saveContacts_(state, contacts) {
  if (!Array.isArray(contacts) || contacts.length > 10) throw new Error('Maximaal tien testcontacten.');
  state.contacts = contacts.map(contact => {
    const email = demoAddresses_(contact.email);
    if (!email || email.includes(',')) throw new Error('Vul één fictief contactadres in.');
    return {name: requiredText_(contact.name,60,'Naam'), email};
  });
  return true;
}

// Backendproef: laad de echte testmails en regels uit de spreadsheet. Geen UI of correcties.
function fingerprint_(data) {
  let hash=2166136261;
  const text=JSON.stringify(data);
  for(let i=0;i<text.length;i++) hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return (hash>>>0).toString(16).padStart(8,'0');
}
function testSorter() {
  const fixtures=fixturesFromSheet_();
  const rules=rulesFromSheet_();
  const mails=seedMails_(fixtures);
  const tests=fixtures.map(([id,sender,address,subject,text,expected,spam,scenario],i)=>{
    const result=classify_(mails[i],[],{},rules);
    return {id,scenario,address,subject,text,preMarkedSpam:spam,expected,actual:result.cat,reason:result.reason,passed:expected===result.cat};
  });
  const report={version:DEMO.version,testedAt:new Date().toISOString(),dataSource:'Google Sheets',fixtureFingerprint:fingerprint_(fixtures),ruleFingerprint:fingerprint_(rules),filterCount:rules.length,passed:tests.filter(t=>t.passed).length,total:tests.length,tests};
  console.log(JSON.stringify(report,null,2));
  return report;
}

// Extra opslagproef. Gebruikt een eigen vrije sessie en ruimt die weer op.
function testOpslag() { return testOpslag_(); }

function testOpslag_() {
  return locked_(()=>{
    const slot=sessionRows_().findIndex(r=>!r[0] || Number(r[1])<=Date.now());
    if(slot<0) throw new Error('Geen vrije testsessie voor opslagproef.');
    const id=Utilities.getUuid();
    const subject='Opslagproef '+Utilities.getUuid().slice(0,8);
    const state=freshState_(slot);
    state.sheetRules=rulesFromSheet_();
    const added=addDemoMail_(state,'Testwinkel','winkel@opslag.test',subject,'Dit is uitsluitend een fictief bericht.');
    try {
      saveState_(id,state);
      // Opnieuw uit Sheets ophalen, niet uit de bestaande variabele.
      const reloaded=readState_(id);
      const mail=findMail_(reloaded,added.id);
      const initial=mail.subject===subject && mail.folder==='inbox' && mail.unread===true;
      fastMailAction_(id,[added.id],'read');
      const after=findMail_(readState_(id),added.id);
      const report={test:'Opslagproef Google Sheets',input:{id:added.id,subject},expected:{saved:true,unreadAfterRead:false},actual:{saved:initial,unreadAfterRead:after.unread},passed:initial && after.unread===false};
      console.log(JSON.stringify(report,null,2));
      return report;
    } finally {
      table_('Mailbox').getRange(firstMailRow_(slot),1,DEMO.blockSize,11).clearContent();
      table_('Sessies').getRange(DEMO.firstSessionRow+slot,1,1,5).clearContent();
      SpreadsheetApp.flush();
    }
  });
}

// Snelle mutaties: lees alleen de sessie en mail-ID's. Schrijf alleen gewijzigde cellen.
function fastMailAction_(id, ids, action) {
  if(!validSession_(id) || !Array.isArray(ids) || ids.length>100) throw new Error('Ongeldige aanvraag.');
  const slots=sessionRows_();
  const slot=slots.findIndex(row=>row[0]===id&&Number(row[1])>Date.now());
  if(slot<0) throw new Error('Testsessie verlopen. Vernieuw de pagina.');
  const sheet=table_('Mailbox'), first=firstMailRow_(slot);
  const rows=sheet.getRange(first,1,DEMO.blockSize,2).getValues();
  if(rows.some(r=>r[0]!==''&&r[0]!==id)) throw new Error('Mailboxgegevens inconsistent.');
  const lookup=new Map(rows.flatMap((r,i)=>r[0]===id&&r[1]?[[String(r[1]),first+i]]:[]));
  const success=[],failed=[],numbers=[];
  [...new Set(ids.map(String))].forEach(mailId=>{const row=lookup.get(mailId);if(row){success.push(mailId);numbers.push(row)}else failed.push(mailId)});
  const config={read:['H',false],unread:['H',true],star:['I',true],unstar:['I',false],archive:['K','archive'],trash:['K','trash']};
  if(!Object.prototype.hasOwnProperty.call(config,action)&&!['spam','inbox'].includes(action)) throw new Error('Ongeldige actie.');
  if(numbers.length){
    if(config[action]){const [col,val]=config[action];sheet.getRangeList(numbers.map(n=>col+n)).setValue(val);}
    else {sheet.getRangeList(numbers.map(n=>'J'+n)).setValue(action==='spam');sheet.getRangeList(numbers.map(n=>'K'+n)).setValue(action);}
    SpreadsheetApp.flush();
  }
  return {success,failed};
}

// Alleen expliciet toegestane acties. De client kan geen andere serverfuncties uitvoeren.
function demoRpc(id, action, args) {
  if (!Array.isArray(args)) throw new Error('Ongeldige aanvraag.');
  if (action === 'testSorter') return testSorter();
  return locked_(() => {
    if(action==='mailAction'){const r=fastMailAction_(id,[args[0]],args[1]);if(!r.success.length)throw new Error('Bericht niet gevonden.');return true;}
    if(action==='bulkMailAction'){if(!['read','unread','trash','archive'].includes(args[1]))throw new Error('Ongeldige bulkactie.');return fastMailAction_(id,args[0],args[1]);}
    let state = readState_(id);
    if (!state) throw new Error('Testsessie verlopen. Vernieuw de pagina voor een nieuwe beginstand.');
    if(['loadMail','addDemoMail'].includes(action)) state.sheetRules = rulesFromSheet_();
    let result;
    switch(action) {
      case 'loadMail': applyArchiveAutomations_(state,true); return loadMail_(state,...args);
      case 'getMail': {
        const result=getMail_(state,args[0]);
        const mail=findMail_(state,args[0]);
        if(mail.unread){
          const row=state.rowById.get(mail.id);
          if(row){table_('Mailbox').getRange(row,8).setValue(false);SpreadsheetApp.flush();}
        }
        return result;
      }
      case 'learn': result = learn_(state,...args); break;
      case 'resetAI': { const prefs=preferences_(state); state.rules = {$preferences:prefs}; state.training = []; result = true; break; }
      case 'resetDemo': state = freshState_(state.slot); result = true; break;
      case 'saveContacts': result = saveContacts_(state,...args); break;
      case 'sendMail': result = sendMail_(state,...args); break;
      case 'addDemoMail': result = addDemoMail_(state,...args); applyArchiveAutomations_(state,false); break;
      case 'snoozeMail':
      case 'senderPreference':
      case 'addAutomation':
      case 'removeAutomation':
        result=saveDemoPreference_(state,action,args);
        if(action==='addAutomation') applyArchiveAutomations_(state,true);
        break;
      default: throw new Error('Onbekende testactie.');
    }
    if(['learn','resetAI','saveContacts','snoozeMail','senderPreference','addAutomation','removeAutomation'].includes(action)){saveSession_(id,state);SpreadsheetApp.flush();}
    else saveState_(id,state);
    return result;
  });
}

// Tests voor de nieuwe functies. Geen wijziging van de gedeelde spreadsheet.
function testSmartInbox() {
  const make=(id,address,subject,body,cat='other')=>({id,sender:'Demo',address,from:'Demo <'+address+'>',subject,text:body,folder:'inbox',time:Date.now(),date:'Vandaag',unread:true,star:false,spam:false,gmailCategory:''});
  const state={extra:[make('T01','docent@school.test','Huiswerk','Lees hoofdstuk 3.'),make('T02','team@bedrijf.test','Factuur','Factuur 123'),make('T03','demo@winkel.test','Nieuwe collectie','Bekijk de artikelen.')],changes:{},rules:{},training:[],contacts:[],sheetRules:[{keyword:'factuur',category:'business'},{keyword:'nieuwe collectie',category:'promotions'}]};
  const tests=[];
  const check=(name,ok)=>tests.push({name,passed:!!ok});
  check('Berichtinhoud vooraf laden',loadMail_(state,0,'inbox').mails.find(m=>m.id==='T01').body==='Lees hoofdstuk 3.');
  saveDemoPreference_(state,'snoozeMail',['T01',15]);
  check('Snooze verbergt bericht in inbox',!loadMail_(state,0,'inbox').mails.some(m=>m.id==='T01'));
  check('Snooze-map toont bericht',loadMail_(state,0,'snoozed').mails.some(m=>m.id==='T01'));
  preferences_(state).snooze.T01=Date.now()-1;
  check('Na afloop terug in inbox',loadMail_(state,0,'inbox').mails.some(m=>m.id==='T01')&&!loadMail_(state,0,'snoozed').mails.some(m=>m.id==='T01'));
  saveDemoPreference_(state,'senderPreference',['T02','important']);
  check('Belangrijke afzender',loadMail_(state,0,'inbox').mails.find(m=>m.id==='T02').priority>=100);
  saveDemoPreference_(state,'senderPreference',['T03','unwanted']);
  check('Ongewenste afzender',classifyDemo_(findMail_(state,'T03'),state).cat==='spam');
  saveDemoPreference_(state,'senderPreference',['T03','normal']);
  check('Afzender herstellen',classifyDemo_(findMail_(state,'T03'),state).cat==='promotions');
  saveDemoPreference_(state,'addAutomation',[{field:'subject',value:'factuur',action:'category',category:'personal'}]);
  check('Eigen categorieautomatisering',classifyDemo_(findMail_(state,'T02'),state).cat==='personal');
  const rule=preferences_(state).automations[0];saveDemoPreference_(state,'removeAutomation',[rule.id]);
  check('Eigen regel verwijderen',classifyDemo_(findMail_(state,'T02'),state).cat==='business');
  saveDemoPreference_(state,'addAutomation',[{field:'subject',value:'factuur',action:'archive',category:'other'}]);
  check('Automatisch archiveren',applyArchiveAutomations_(state,false)===1&&findMail_(state,'T02').folder==='archive');
  check('Archief terugvinden',loadMail_(state,0,'archive').mails.some(m=>m.id==='T02'));
  check('Geen effect op andere sessie',preferences_({rules:{}}).automations.length===0);
  const report={version:DEMO.version,passed:tests.filter(t=>t.passed).length,total:tests.length,tests};
  console.log(JSON.stringify(report,null,2));
  if(report.passed!==report.total) throw new Error('Een of meer Smart Inbox-tests zijn mislukt.');
  return report;
}
