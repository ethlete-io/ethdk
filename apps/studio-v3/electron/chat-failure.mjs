/** Tells the person in the chat `key` what a failure means for the design as `text`; the error itself goes to the log only. */
export const tellFailure = (emit, key, text, error) => {
  console.error(`Studio v3: ${key}: ${text} ${error?.stack ?? error}`);
  emit({ key, type: 'error', text });
};
