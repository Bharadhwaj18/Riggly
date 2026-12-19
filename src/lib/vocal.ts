/** A vocal group (by its name): its per-song notes are the lyrics. Same check as the app. */
export const isVocalGroup = (name: string) => /vocal|vox|sing|voice|lead\s*v/i.test(name)
