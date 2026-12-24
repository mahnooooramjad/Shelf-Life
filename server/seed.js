// Seeds demo readers and a handful of public-domain / original books, typeset as real PDFs.
// Runs automatically on first start (empty database) or manually with `npm run seed`.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { fileURLToPath } from 'node:url';
import { db, PDF_DIR } from './db.js';
import { award } from './stats.js';

const PAPER = rgb(0.973, 0.953, 0.918);
const INK = rgb(0.09, 0.075, 0.06);
const ACCENT = rgb(1, 0.3, 0.18);

const BOOKS = [
  {
    owner: 0, title: 'Sonnets', author: 'William Shakespeare', year: 1609, genre: 'Poetry', category: 'Classic',
    license: 'public-domain', search: 'shakespeare sonnets',
    description: 'Four of the 154 sonnets — on time, love and the stubbornness of verse.',
    sections: [
      ['XVIII', `Shall I compare thee to a summer's day?\nThou art more lovely and more temperate:\nRough winds do shake the darling buds of May,\nAnd summer's lease hath all too short a date;\nSometime too hot the eye of heaven shines,\nAnd often is his gold complexion dimm'd;\nAnd every fair from fair sometime declines,\nBy chance or nature's changing course untrimm'd;\nBut thy eternal summer shall not fade,\nNor lose possession of that fair thou ow'st;\nNor shall Death brag thou wander'st in his shade,\nWhen in eternal lines to time thou grow'st:\n   So long as men can breathe or eyes can see,\n   So long lives this, and this gives life to thee.`],
      ['CXVI', `Let me not to the marriage of true minds\nAdmit impediments. Love is not love\nWhich alters when it alteration finds,\nOr bends with the remover to remove:\nO no! it is an ever-fixed mark\nThat looks on tempests and is never shaken;\nIt is the star to every wandering bark,\nWhose worth's unknown, although his height be taken.\nLove's not Time's fool, though rosy lips and cheeks\nWithin his bending sickle's compass come;\nLove alters not with his brief hours and weeks,\nBut bears it out even to the edge of doom.\n   If this be error and upon me proved,\n   I never writ, nor no man ever loved.`],
      ['CXXX', `My mistress' eyes are nothing like the sun;\nCoral is far more red than her lips' red;\nIf snow be white, why then her breasts are dun;\nIf hairs be wires, black wires grow on her head.\nI have seen roses damask'd, red and white,\nBut no such roses see I in her cheeks;\nAnd in some perfumes is there more delight\nThan in the breath that from my mistress reeks.\nI love to hear her speak, yet well I know\nThat music hath a far more pleasing sound;\nI grant I never saw a goddess go;\nMy mistress, when she walks, treads on the ground:\n   And yet, by heaven, I think my love as rare\n   As any she belied with false compare.`],
    ],
  },
  {
    owner: 1, title: 'Hope is the Thing with Feathers', author: 'Emily Dickinson', year: 1891, genre: 'Poetry', category: 'Classic',
    license: 'public-domain', search: 'emily dickinson poems',
    description: 'Three short poems from the first posthumous collections.',
    sections: [
      ['254', `"Hope" is the thing with feathers -\nThat perches in the soul -\nAnd sings the tune without the words -\nAnd never stops - at all -\n\nAnd sweetest - in the Gale - is heard -\nAnd sore must be the storm -\nThat could abash the little Bird\nThat kept so many warm -\n\nI've heard it in the chillest land -\nAnd on the strangest Sea -\nYet - never - in Extremity,\nIt asked a crumb - of me.`],
      ['288', `I'm Nobody! Who are you?\nAre you - Nobody - too?\nThen there's a pair of us!\nDon't tell! they'd advertise - you know!\n\nHow dreary - to be - Somebody!\nHow public - like a Frog -\nTo tell one's name - the livelong June -\nTo an admiring Bog!`],
    ],
  },
  {
    owner: 0, title: 'Ozymandias & To Autumn', author: 'Percy Bysshe Shelley, John Keats', year: 1819, genre: 'Poetry', category: 'Classic',
    license: 'public-domain', search: 'ozymandias shelley',
    description: 'Two Romantic poems about ruin and ripeness, printed back to back.',
    sections: [
      ['Ozymandias', `I met a traveller from an antique land,\nWho said—"Two vast and trunkless legs of stone\nStand in the desert. . . . Near them, on the sand,\nHalf sunk a shattered visage lies, whose frown,\nAnd wrinkled lip, and sneer of cold command,\nTell that its sculptor well those passions read\nWhich yet survive, stamped on these lifeless things,\nThe hand that mocked them, and the heart that fed;\nAnd on the pedestal, these words appear:\nMy name is Ozymandias, King of Kings;\nLook on my Works, ye Mighty, and despair!\nNothing beside remains. Round the decay\nOf that colossal Wreck, boundless and bare\nThe lone and level sands stretch far away."`],
      ['To Autumn', `Season of mists and mellow fruitfulness,\nClose bosom-friend of the maturing sun;\nConspiring with him how to load and bless\nWith fruit the vines that round the thatch-eves run;\nTo bend with apples the moss'd cottage-trees,\nAnd fill all fruit with ripeness to the core;\nTo swell the gourd, and plump the hazel shells\nWith a sweet kernel; to set budding more,\nAnd still more, later flowers for the bees,\nUntil they think warm days will never cease,\nFor summer has o'er-brimm'd their clammy cells.`],
    ],
  },
  {
    owner: 1, title: 'Songs of Experience', author: 'William Blake', year: 1794, genre: 'Poetry', category: 'Classic',
    license: 'public-domain', search: 'songs of innocence and experience blake',
    description: 'The Tyger, from Blake’s illuminated book of contrary states.',
    sections: [
      ['The Tyger', `Tyger Tyger, burning bright,\nIn the forests of the night;\nWhat immortal hand or eye,\nCould frame thy fearful symmetry?\n\nIn what distant deeps or skies,\nBurnt the fire of thine eyes?\nOn what wings dare he aspire?\nWhat the hand, dare seize the fire?\n\nAnd what shoulder, & what art,\nCould twist the sinews of thy heart?\nAnd when thy heart began to beat,\nWhat dread hand? & what dread feet?\n\nWhat the hammer? what the chain,\nIn what furnace was thy brain?\nWhat the anvil? what dread grasp,\nDare its deadly terrors clasp!\n\nWhen the stars threw down their spears\nAnd water'd heaven with their tears:\nDid he smile his work to see?\nDid he who made the Lamb make thee?\n\nTyger Tyger burning bright,\nIn the forests of the night:\nWhat immortal hand or eye,\nDare frame thy fearful symmetry?`],
    ],
  },
  {
    owner: 0, title: 'Three Fables, Retold', author: 'Ines Marlowe after Aesop', year: 2026, genre: "Children's", category: 'Zine & Independent',
    license: 'own-work', search: null,
    description: 'Aesop’s oldest stories, retold short enough to read aloud before the kettle boils.',
    sections: [
      ['The Tortoise and the Hare', `The hare laughed at the tortoise's short legs, so the tortoise offered a race. The hare shot off, looked back at the dot on the horizon, and lay down for a nap under a hedge.\n\nThe tortoise did not stop. Not to admire the view, not to answer the crows, not once. When the hare woke the sun was low and the tortoise was already crossing the line.\n\nSlow and steady wins the race.`],
      ['The Fox and the Grapes', `A hungry fox saw grapes hanging from a high vine. He jumped, and missed. He jumped again, and missed again. At last he walked away with his nose in the air.\n\n"They were sour anyway," he said, to nobody.\n\nIt is easy to despise what you cannot have.`],
      ['The Crow and the Pitcher', `A thirsty crow found a pitcher with a little water at the very bottom. Her beak could not reach it. So she fetched a pebble and dropped it in. Then another. Then another — until the water rose high enough to drink.\n\nLittle by little does the trick.`],
    ],
  },
  {
    owner: 1, title: 'A Field Guide to the Reading Room', author: 'Theo Park', year: 2026, genre: 'Essays', category: 'Zine & Independent',
    license: 'cc', search: null,
    description: 'A tiny zine on how a lending library works — and why giving a book is the best way to keep it.',
    sections: [
      ['On giving', `A book on a shelf is a book asleep. Every book in this room was given by someone who decided that it would do more good open than closed.\n\nGive only what you are allowed to give: things in the public domain, things published under open licences, things you wrote yourself, or things the author has said you may share. Everything else can live in your private drawer — visible to nobody but you.`],
      ['On taking', `Taking a book here costs nothing and removes nothing. The original stays in the room; a copy joins your shelf. The giver is told, quietly, that their book was passed on.\n\nTake generously. Read slowly. Leave a note in the margins of your own library — they are yours alone.`],
      ['On shelves', `Make shelves the way you would arrange a real bookcase: by mood, by season, by who lent you what. "Bedside table". "Books for the train". "Things to argue with".\n\nA shelf is just a list. A list is just a promise to come back.`],
    ],
  },
];

function wrap(text, font, size, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { lines.push(''); continue; }
    const indent = para.match(/^\s*/)[0];
    let line = indent;
    for (const word of para.trim().split(/\s+/)) {
      const test = line.trim() ? `${line} ${word}` : `${indent}${word}`;
      if (font.widthOfTextAtSize(test, size) > width && line.trim()) {
        lines.push(line);
        line = `${indent}${word}`;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

export async function typeset(book) {
  const doc = await PDFDocument.create();
  doc.setTitle(book.title);
  doc.setAuthor(book.author);
  doc.setProducer('Shelf Life reading room');
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const W = 396, H = 612, M = 48;
  let pageNo = 0;
  const newPage = () => {
    const p = doc.addPage([W, H]);
    p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: PAPER });
    pageNo++;
    if (pageNo > 1) {
      p.drawText(String(pageNo), { x: W / 2 - 4, y: 26, size: 9, font: serif, color: INK, opacity: 0.6 });
      p.drawText(book.title.toUpperCase(), { x: M, y: H - 30, size: 7, font: serif, color: INK, opacity: 0.5 });
    }
    return p;
  };

  // Title page
  const t = newPage();
  t.drawRectangle({ x: M, y: H - 120, width: 26, height: 26, color: ACCENT });
  let y = H - 200;
  for (const line of wrap(book.title, bold, 30, W - M * 2)) {
    t.drawText(line, { x: M, y, size: 30, font: bold, color: INK });
    y -= 34;
  }
  t.drawText(book.author, { x: M, y: y - 10, size: 14, font: italic, color: INK });
  t.drawLine({ start: { x: M, y: 110 }, end: { x: W - M, y: 110 }, thickness: 0.6, color: INK });
  t.drawText(`${book.year} · ${book.license === 'public-domain' ? 'Public domain' : book.license === 'cc' ? 'CC BY 4.0' : 'Shared by the author'}`,
    { x: M, y: 92, size: 9, font: serif, color: INK });
  t.drawText('Given to the Shelf Life reading room', { x: M, y: 78, size: 9, font: italic, color: INK, opacity: 0.6 });

  for (const [heading, body] of book.sections) {
    let p = newPage();
    y = H - 90;
    p.drawText(heading, { x: M, y, size: 20, font: italic, color: ACCENT });
    y -= 36;
    for (const line of wrap(body, serif, 11.5, W - M * 2)) {
      if (y < 60) { p = newPage(); y = H - 70; }
      if (line) p.drawText(line, { x: M, y, size: 11.5, font: serif, color: INK });
      y -= 16.5;
    }
  }
  return { bytes: Buffer.from(await doc.save()), pages: doc.getPageCount() };
}

async function findCover(q) {
  if (!q) return '';
  try {
    const ctrl = AbortSignal.timeout(5000);
    const r = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=cover_i&limit=5`, {
      signal: ctrl, headers: { 'User-Agent': 'ShelfLife-ReadingRoom/1.0 (student project)' },
    });
    const data = await r.json();
    const hit = data.docs?.find((d) => d.cover_i);
    return hit ? `https://covers.openlibrary.org/b/id/${hit.cover_i}-L.jpg` : '';
  } catch {
    return '';
  }
}

export async function seed({ quiet = false } = {}) {
  const log = (...a) => !quiet && console.log(...a);
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) {
    log('Database already has readers — skipping seed.');
    return;
  }
  const people = [
    { name: 'Ines Marlowe', email: 'ines@shelflife.test' },
    { name: 'Theo Park', email: 'theo@shelflife.test' },
    { name: 'Demo Reader', email: 'demo@shelflife.test' },
  ];
  const hash = bcrypt.hashSync('readingroom', 10);
  const ids = people.map((p) => Number(db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run(p.name, p.email, hash).lastInsertRowid));
  for (const id of ids) {
    db.prepare(`INSERT INTO shelves (user_id, name, color, position) VALUES (?, 'Bedside table', '#FF4D2E', 0)`).run(id);
  }

  for (const b of BOOKS) {
    const { bytes, pages } = await typeset(b);
    const file = `${crypto.randomBytes(12).toString('hex')}.pdf`;
    fs.writeFileSync(path.join(PDF_DIR, file), bytes);
    const cover = await findCover(b.search);
    const id = Number(db.prepare(`INSERT INTO books (owner_id, title, author, description, genre, category, year,
      cover_url, file_name, file_size, pages, visibility, license, rights_confirmed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', ?, 1)`)
      .run(ids[b.owner], b.title, b.author, b.description, b.genre, b.category, b.year, cover, file,
        bytes.length, pages, b.license).lastInsertRowid);
    award(ids[b.owner], 'give', id);
    log(`  gave "${b.title}"${cover ? ' (with Open Library cover)' : ''}`);
  }
  log('Seeded. Sign in as demo@shelflife.test / readingroom');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await seed();
}
