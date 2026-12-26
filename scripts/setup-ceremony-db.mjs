/**
 * Creates the ceremony builder tables and seeds the readings library.
 * Safe to run again: tables use IF NOT EXISTS and readings seed only once.
 *
 *   node --env-file=.env.local scripts/setup-ceremony-db.mjs
 */
import { neon } from "@neondatabase/serverless";

const url =
  process.env.CEREMONY_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("Set CEREMONY_DATABASE_URL or DATABASE_URL first.");
  process.exit(1);
}

const sql = neon(url);

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ceremonies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL DEFAULT 'Untitled ceremony',
    partner_one text NOT NULL DEFAULT '',
    partner_two text NOT NULL DEFAULT '',
    ceremony_date date,
    ceremony_time text NOT NULL DEFAULT '',
    venue text NOT NULL DEFAULT '',
    officiant text NOT NULL DEFAULT '',
    style text NOT NULL DEFAULT 'modern',
    target_minutes integer NOT NULL DEFAULT 20 CHECK (target_minutes BETWEEN 1 AND 180),
    notes text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','final')),
    sections jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sections) = 'array'),
    print_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  "CREATE INDEX IF NOT EXISTS ceremonies_updated_at_idx ON ceremonies (updated_at DESC)",
  `CREATE TABLE IF NOT EXISTS ceremony_readings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    author text NOT NULL DEFAULT '',
    tradition text NOT NULL DEFAULT 'secular' CHECK (tradition IN ('secular','christian','jewish','interfaith','literary','blessing')),
    body text NOT NULL,
    is_custom boolean NOT NULL DEFAULT true,
    created_by text NOT NULL DEFAULT 'seed',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  "CREATE INDEX IF NOT EXISTS ceremony_readings_tradition_idx ON ceremony_readings (tradition, title)",
];

// Public-domain texts plus two originals written for Tandra's Desk.
const READINGS = [
  {
    author: "William Shakespeare",
    body: `Let me not to the marriage of true minds
Admit impediments. Love is not love
Which alters when it alteration finds,
Or bends with the remover to remove.
O no! it is an ever-fixed mark
That looks on tempests and is never shaken;
It is the star to every wandering bark,
Whose worth's unknown, although his height be taken.
Love's not Time's fool, though rosy lips and cheeks
Within his bending sickle's compass come;
Love alters not with his brief hours and weeks,
But bears it out even to the edge of doom.
If this be error and upon me proved,
I never writ, nor no man ever loved.`,
    title: "Sonnet 116",
    tradition: "literary",
  },
  {
    author: "Elizabeth Barrett Browning",
    body: `How do I love thee? Let me count the ways.
I love thee to the depth and breadth and height
My soul can reach, when feeling out of sight
For the ends of being and ideal grace.
I love thee to the level of every day's
Most quiet need, by sun and candle-light.
I love thee freely, as men strive for right.
I love thee purely, as they turn from praise.
I love thee with the passion put to use
In my old griefs, and with my childhood's faith.
I love thee with a love I seemed to lose
With my lost saints. I love thee with the breath,
Smiles, tears, of all my life; and, if God choose,
I shall but love thee better after death.`,
    title: "How Do I Love Thee? (Sonnet 43)",
    tradition: "literary",
  },
  {
    author: "1 Corinthians 13 (KJV, adapted)",
    body: "Love suffereth long, and is kind; love envieth not; love vaunteth not itself, is not puffed up, doth not behave itself unseemly, seeketh not her own, is not easily provoked, thinketh no evil; rejoiceth not in iniquity, but rejoiceth in the truth; beareth all things, believeth all things, hopeth all things, endureth all things. Love never faileth.",
    title: "Love Is Patient (1 Corinthians 13:4–8)",
    tradition: "christian",
  },
  {
    author: "Book of Ruth (KJV)",
    body: "Intreat me not to leave thee, or to return from following after thee: for whither thou goest, I will go; and where thou lodgest, I will lodge: thy people shall be my people, and thy God my God: where thou diest, will I die, and there will I be buried.",
    title: "Whither Thou Goest (Ruth 1:16–17)",
    tradition: "interfaith",
  },
  {
    author: "Song of Solomon (KJV)",
    body: "Set me as a seal upon thine heart, as a seal upon thine arm: for love is strong as death. Many waters cannot quench love, neither can the floods drown it.",
    title: "Set Me as a Seal (Song of Solomon 8:6–7)",
    tradition: "jewish",
  },
  {
    author: "Ecclesiastes (KJV)",
    body: "Two are better than one; because they have a good reward for their labour. For if they fall, the one will lift up his fellow: but woe to him that is alone when he falleth; for he hath not another to help him up. Again, if two lie together, then they have heat: but how can one be warm alone? And if one prevail against him, two shall withstand him; and a threefold cord is not quickly broken.",
    title: "Two Are Better Than One (Ecclesiastes 4:9–12)",
    tradition: "interfaith",
  },
  {
    author: "Tandra's Desk",
    body: `May your home be a place of rest and of welcome.
May your words to each other be honest and kind.
May you laugh often, forgive quickly, and keep choosing each other
on the ordinary days as gladly as you do today.
And may the love you share spill over to everyone around you.`,
    title: "A Blessing for the Road Ahead",
    tradition: "blessing",
  },
  {
    author: "Tandra's Desk",
    body: "Marriage is not one promise made once. It is a thousand small promises, made again each morning: to listen, to stay curious, to make room, to tell the truth gently, and to turn toward each other when it would be easier to turn away. Today we witness the first of those promises spoken out loud.",
    title: "On Choosing Each Other",
    tradition: "secular",
  },
];

for (const statement of SCHEMA) {
  await sql.query(statement);
}

const [{ count }] = await sql.query(
  "SELECT count(*)::int AS count FROM ceremony_readings WHERE is_custom = false"
);
if (count === 0) {
  for (const reading of READINGS) {
    await sql.query(
      `INSERT INTO ceremony_readings (title, author, tradition, body, is_custom)
       VALUES ($1, $2, $3, $4, false)`,
      [reading.title, reading.author, reading.tradition, reading.body]
    );
  }
  console.log(`Seeded ${READINGS.length} readings.`);
} else {
  console.log(`Readings already seeded (${count}).`);
}

console.log("Ceremony database is ready.");
