const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

/** A note moved up (or down) by some semitones: shiftNote('E', 2) is F♯. */
export const shiftNote = (note: string, steps: number) => NOTES[(((NOTES.indexOf(note) + steps) % 12) + 12) % 12]
