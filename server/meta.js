// Shared vocabularies. The client fetches these from /api/meta so both sides agree.
export const GENRES = [
  'Fiction', 'Poetry', 'Essays', 'Philosophy', 'Science', 'History',
  'Art & Design', 'Drama', "Children's", 'Other',
];

export const CATEGORIES = [
  'Classic', 'Contemporary', 'Study & Reference', 'Zine & Independent', 'Translation',
];

// Only these licences may be shared publicly. 'none' = private copy only.
export const LICENSES = {
  'public-domain': 'Public domain',
  'cc': 'Creative Commons',
  'own-work': 'My own work',
  'permission': 'Shared with the rights holder’s permission',
  'none': 'Private copy (not shareable)',
};

export const XP = {
  give: 50,      // gave a public book to the room
  take: 10,      // took someone else's book
  save: 5,       // saved an Open Library work
  finish: 40,    // marked a book finished
  read_day: 5,   // read on a given day (streaks)
  shelf: 15,     // made a shelf
};

export const LEVELS = [
  { min: 0, name: 'Visitor' },
  { min: 50, name: 'Reader' },
  { min: 150, name: 'Regular' },
  { min: 350, name: 'Archivist' },
  { min: 700, name: 'Librarian' },
  { min: 1200, name: 'Keeper of the Stacks' },
];
