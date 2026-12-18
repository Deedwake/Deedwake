export function restoreChoiceFocus(
  startedOnChoice: boolean,
  documentFocus: Pick<Document, 'activeElement' | 'body'>,
  activated: HTMLButtonElement,
  choices: readonly HTMLButtonElement[],
  restart: HTMLButtonElement,
): void {
  if (startedOnChoice && activated.disabled &&
      (documentFocus.activeElement === activated || documentFocus.activeElement === documentFocus.body)) {
    const destination = choices.find(choice => !choice.disabled) ?? restart;
    if (!destination.disabled) destination.focus();
  }
}
