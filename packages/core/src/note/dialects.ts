/** Output syntax of one channel. The traversal in render.ts is shared by all of them. */
export type Dialect = {
  text: (value: string) => string;
  link: (label: string, url: string) => string;
  bold: (value: string) => string;
};

/** What Discord reads as markup, mentions and emoji: every character that could start one. */
const DISCORD_SPECIAL = /[\\`*_[\]()<>|~#]/g;
/** What Markdown reads in running text. A parenthesis only matters after a link label, which this text never follows. */
const MARKDOWN_SPECIAL = /[\\`*_[\]<>]/g;

const escapeWith = (special: RegExp) => (value: string) => value.replace(special, '\\$&');
const escapeMarkdown = escapeWith(MARKDOWN_SPECIAL);
const escapeDiscord = escapeWith(DISCORD_SPECIAL);

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The parsed form drops newlines and tabs and encodes spaces, quotes and angle brackets. */
function safeHref(url: string): string {
  return new URL(url).href;
}

function percentEncode(value: string, characters: RegExp): string {
  return value.replace(characters, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

const markdown: Dialect = {
  text: escapeMarkdown,
  link: (label, url) => `[${escapeMarkdown(label)}](${percentEncode(safeHref(url), /[()[\]]/g)})`,
  bold: (value) => `**${value}**`,
};

/** A zero-width space after the at sign stops @everyone, @here and <@id> from pinging. */
function breakMentions(value: string): string {
  return value.replace(/@/g, '@​');
}

/** Discord's `<url>` form keeps the link from unfolding into a preview card. */
const discord: Dialect = {
  text: (value) => breakMentions(escapeDiscord(value)),
  link: (label, url) =>
    `[${breakMentions(escapeDiscord(label))}](<${percentEncode(safeHref(url), /[<>()[\]]/g)}>)`,
  bold: markdown.bold,
};

const telegram: Dialect = {
  text: escapeHtml,
  link: (label, url) =>
    `<a href="${escapeHtml(safeHref(url)).replace(/"/g, '&quot;')}">${escapeHtml(label)}</a>`,
  bold: (value) => `<b>${value}</b>`,
};

export const DIALECTS = { markdown, telegram, discord } as const;
export type NoteFormat = keyof typeof DIALECTS;
