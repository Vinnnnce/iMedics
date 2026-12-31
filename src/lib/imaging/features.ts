/** Importing studies from a facility's PACS. Off unless switched on. */
export const pacsImportEnabled = () => process.env.NEXT_PUBLIC_FEATURE_PACS_IMPORT === "true";
