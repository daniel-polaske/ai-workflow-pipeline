// The items a daily reading can hold, and the label each one is shown under.
//
// Most days, most items are notes: a reading that moved nothing. A note that
// bears on an entry says which way it points, relative to that entry's call,
// and its label says so in words. The stance is a record of the day it was
// written: it is not derived from the entry, which may change later.

/** What an item in the daily log can record. */
export const CHANGE_TYPES = ['moved', 'new', 'retired', 'confidence', 'note', 'model', 'correction'];

/** The types that are about one entry, and so must name it. */
export const TYPES_THAT_NAME_AN_ENTRY = ['moved', 'new', 'retired', 'confidence'];

/** Which way a note points, relative to the call of the entry it names. */
export const NOTE_STANCES = ['for', 'against', 'both', 'context'];

const TYPE_LABEL = { moved: 'Moved', new: 'New', retired: 'Retired', confidence: 'Confidence', model: 'Models', correction: 'Correction' };
const NOTE_LABEL = { for: 'Supports the call', against: 'Against the call', both: 'Cuts both ways', context: 'Context' };

/** A note with no stance: one that bears on no entry. */
export const NOTE_LABEL_WITHOUT_STANCE = 'Noted';

/** The label a log item is shown under, on the pages and in the feed. */
export function changeLabel(item) {
  if (item.type === 'note') return NOTE_LABEL[item.stance] ?? NOTE_LABEL_WITHOUT_STANCE;
  return TYPE_LABEL[item.type];
}
